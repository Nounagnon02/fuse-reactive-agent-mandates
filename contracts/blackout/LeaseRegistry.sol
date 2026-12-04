// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;
import "reactive/src/base/AbstractCallback.sol";
import "reactive/src/interfaces/IPayable.sol";
import "./IGate.sol";

/// @notice BLACKOUT lease registry on Base Sepolia.
/// @dev Leases are written ONLY by the authenticated Reactive callback `renew`. The owner can register apps, change
///      configuration (which invalidates leases and restarts recovery) and close an app, but can never open one.
contract LeaseRegistry is AbstractCallback, IGate {
    uint8 public constant STATUS_OK = 1;
    uint256 public constant MAX_SUBSCRIBERS = 4; // worst case (4 apps x 4 ops) is tested to fit the callback gas limit
    uint256 public constant MAX_OPS = 4;

    // Rejection / event reason codes (on-chain evidence).
    uint8 public constant R_DUPLICATE_OR_OLD_SEQ = 1;
    uint8 public constant R_UNKNOWN_DEPENDENCY = 2;
    uint8 public constant R_FUTURE_TIMESTAMP = 3;
    uint8 public constant R_SOURCE_TIME_BACKWARDS = 4;
    uint8 public constant R_STALE_DATA = 5;
    uint8 public constant R_INVALID_STATUS = 6;
    uint8 public constant R_NO_NEW_DATA = 7;

    struct AppConfig {
        bytes32 dependencyId;
        uint64 ttl; // seconds of validity after the SOURCE timestamp
        uint64 maxFutureSkew; // tolerated source-clock lead over Base block time
        uint32 recoveryK; // distinct fresh observations needed to (re)open
        uint64 recoverySpacing; // minimum seconds between counted source timestamps
        uint64 version;
        bool exists;
    }
    struct Lease {
        bytes32 dependencyId;
        uint64 sourceUpdatedAt;
        uint64 expiresAt;
        uint64 seq;
        uint64 configVersion;
        int256 value;
    }
    struct Recovery {
        bool active;
        uint32 count;
        uint64 lastCounted; // (effective) source timestamp of the last counted observation
        uint32 needed; // observations required; after a config change: max(old K, new K)
    }
    struct DependencyState {
        uint64 lastSeq;
        uint64 lastSourceUpdatedAt;
        uint64 maxFutureSkew; // strictest skew among subscribers, checked BEFORE any state update
    }

    address public immutable owner;
    mapping(address => AppConfig) public configs;
    mapping(address => bytes32[]) internal appOps;
    mapping(address => mapping(bytes32 => bool)) public isOp;
    // One lease per app: all registered operations of an app share the same observation, expiry and config version.
    mapping(address => Lease) internal appLease;
    mapping(address => Recovery) public recovery;
    mapping(bytes32 => DependencyState) public dependencies;
    mapping(bytes32 => address[]) internal subscribers;

    event AppRegistered(
        address indexed app,
        bytes32 indexed dependencyId,
        bytes32[] ops
    );
    event ConfigChanged(
        address indexed app,
        uint64 version,
        uint64 ttl,
        uint64 maxFutureSkew,
        uint32 recoveryK,
        uint64 recoverySpacing
    );
    event ObservationAccepted(
        bytes32 indexed dependencyId,
        uint64 indexed seq,
        uint64 sourceUpdatedAt,
        uint64 observedAt
    );
    event ObservationRejected(
        bytes32 indexed dependencyId,
        uint64 indexed seq,
        uint8 reason
    );
    event LeaseRenewed(
        address indexed app,
        bytes32 indexed op,
        uint64 seq,
        uint64 sourceUpdatedAt,
        uint64 expiresAt,
        uint64 configVersion
    );
    event AppRejected(address indexed app, uint64 indexed seq, uint8 reason);
    event RecoveryStarted(address indexed app, uint8 cause); // 0 never opened, 3 expired, 5 stale data, 6 invalid status, 8 config change, 9 owner close
    event RecoveryProgress(
        address indexed app,
        uint32 count,
        uint32 needed,
        uint64 sourceUpdatedAt
    );
    event Reopened(address indexed app, uint64 seq, uint64 expiresAt);
    event Closed(address indexed app, uint8 cause);

    constructor(
        address proxy,
        address coordinator
    ) payable AbstractCallback(IPayable(payable(proxy)), coordinator) {
        owner = msg.sender;
    }

    modifier onlyOwner() {
        require(msg.sender == owner, "owner");
        _;
    }

    // ----------------------------------------------------------------- administration (can close, never open)

    function registerApp(
        address app,
        bytes32 dependencyId,
        bytes32[] calldata ops,
        uint64 ttl,
        uint64 maxFutureSkew,
        uint32 recoveryK,
        uint64 recoverySpacing
    ) external onlyOwner {
        require(
            app != address(0) &&
                !configs[app].exists &&
                ops.length > 0 &&
                ops.length <= MAX_OPS,
            "app"
        );
        _validate(ttl, maxFutureSkew, recoveryK, recoverySpacing);
        configs[app] = AppConfig(
            dependencyId,
            ttl,
            maxFutureSkew,
            recoveryK,
            recoverySpacing,
            1,
            true
        );
        appOps[app] = ops;
        for (uint256 i; i < ops.length; i++) isOp[app][ops[i]] = true;
        require(
            subscribers[dependencyId].length < MAX_SUBSCRIBERS,
            "subscribers"
        );
        subscribers[dependencyId].push(app);
        recovery[app] = Recovery(true, 0, 0, recoveryK);
        _refreshSkew(dependencyId);
        emit AppRegistered(app, dependencyId, ops);
        emit ConfigChanged(
            app,
            1,
            ttl,
            maxFutureSkew,
            recoveryK,
            recoverySpacing
        );
        emit RecoveryStarted(app, 0);
    }

    /// @notice Changes an app's parameters. Bumps the version: every existing lease becomes invalid (R6) and the app
    ///         must recover under the new configuration.
    function setConfig(
        address app,
        uint64 ttl,
        uint64 maxFutureSkew,
        uint32 recoveryK,
        uint64 recoverySpacing
    ) external onlyOwner {
        AppConfig storage c = configs[app];
        require(c.exists, "app");
        _validate(ttl, maxFutureSkew, recoveryK, recoverySpacing);
        // A configuration change can never weaken the recovery that follows it: max(old K, new K).
        uint32 needed = recoveryK > c.recoveryK ? recoveryK : c.recoveryK;
        if (recovery[app].active && recovery[app].needed > needed)
            needed = recovery[app].needed;
        _validate(ttl, maxFutureSkew, needed, recoverySpacing);
        c.ttl = ttl;
        c.maxFutureSkew = maxFutureSkew;
        c.recoveryK = recoveryK;
        c.recoverySpacing = recoverySpacing;
        c.version += 1;
        recovery[app] = Recovery(true, 0, 0, needed);
        _refreshSkew(c.dependencyId);
        emit ConfigChanged(
            app,
            c.version,
            ttl,
            maxFutureSkew,
            recoveryK,
            recoverySpacing
        );
        emit RecoveryStarted(app, 8);
    }

    /// @notice Emergency close. There is intentionally no matching "open" function.
    function emergencyClose(address app) external onlyOwner {
        require(configs[app].exists, "app");
        _close(app, 9);
    }

    function _refreshSkew(bytes32 dependencyId) internal {
        address[] storage subs = subscribers[dependencyId];
        uint64 m = type(uint64).max;
        for (uint256 i; i < subs.length; i++)
            if (configs[subs[i]].maxFutureSkew < m)
                m = configs[subs[i]].maxFutureSkew;
        dependencies[dependencyId].maxFutureSkew = m;
    }

    function _validate(
        uint64 ttl,
        uint64 maxFutureSkew,
        uint32 recoveryK,
        uint64 recoverySpacing
    ) internal pure {
        require(
            ttl > 0 &&
                ttl <= 1 days &&
                maxFutureSkew <= 300 &&
                recoveryK > 0 &&
                recoveryK <= 20,
            "params"
        );
        require(
            recoverySpacing <= ttl && (recoveryK == 1 || recoverySpacing < ttl),
            "spacing"
        );
    }

    // ----------------------------------------------------------------- authenticated renewal (Reactive callback)

    function renew(
        address reactive_,
        bytes32 dependencyId,
        uint64 seq,
        uint64 observedAt,
        uint64 sourceUpdatedAt,
        int256 value,
        uint8 status
    ) external onlyServiceProvider onlyCallbackSender(reactive_) {
        DependencyState storage d = dependencies[dependencyId];
        address[] storage subs = subscribers[dependencyId];
        if (subs.length == 0)
            return _reject(dependencyId, seq, R_UNKNOWN_DEPENDENCY);
        if (seq <= d.lastSeq)
            return _reject(dependencyId, seq, R_DUPLICATE_OR_OLD_SEQ); // R4: duplicates / reordering
        d.lastSeq = seq;
        if (status != STATUS_OK) {
            // Authenticated invalid state (newer sequence): fail closed for every subscriber. Closing never reopens.
            emit ObservationAccepted(
                dependencyId,
                seq,
                sourceUpdatedAt,
                observedAt
            );
            for (uint256 i; i < subs.length; i++) {
                emit AppRejected(subs[i], seq, R_INVALID_STATUS);
                _close(subs[i], 6);
            }
            return;
        }
        // A future-dated source time must never become the reference (it would block honest observations).
        if (sourceUpdatedAt > uint64(block.timestamp) + d.maxFutureSkew)
            return _reject(dependencyId, seq, R_FUTURE_TIMESTAMP);
        if (sourceUpdatedAt < d.lastSourceUpdatedAt)
            return _reject(dependencyId, seq, R_SOURCE_TIME_BACKWARDS); // R4
        // Ordering reference = min(source, now): an accepted future-dated datum cannot block later honest data.
        uint64 effective =
            sourceUpdatedAt < uint64(block.timestamp)
                ? sourceUpdatedAt
                : uint64(block.timestamp);
        d.lastSourceUpdatedAt = effective;
        emit ObservationAccepted(
            dependencyId,
            seq,
            sourceUpdatedAt,
            observedAt
        );
        for (uint256 i; i < subs.length; i++)
            _apply(
                subs[i],
                dependencyId,
                seq,
                sourceUpdatedAt,
                effective,
                value
            );
    }

    function _apply(
        address app,
        bytes32 dependencyId,
        uint64 seq,
        uint64 sourceUpdatedAt,
        uint64 effective,
        int256 value
    ) internal {
        AppConfig storage c = configs[app];
        Recovery storage r = recovery[app];
        Lease storage current = appLease[app];
        if (sourceUpdatedAt > uint64(block.timestamp) + c.maxFutureSkew)
            return _appReject(app, seq, R_FUTURE_TIMESTAMP);
        uint64 expiresAt = effective + c.ttl; // R3: from the SOURCE timestamp, never from arrival time
        if (expiresAt <= block.timestamp) {
            // Probe alive, data stale. A stale datum also interrupts an ongoing stabilisation (count restarts).
            if (
                (!r.active && current.expiresAt <= block.timestamp) ||
                (r.active && r.count > 0)
            ) _startRecovery(app, 5);
            return _appReject(app, seq, R_STALE_DATA);
        }
        if (!r.active && current.expiresAt <= block.timestamp)
            _startRecovery(app, 3); // lapsed since last renewal
        if (r.active) {
            // A tolerated clock lead may refresh an open lease, but cannot establish recovery.
            // Count source time only once it has occurred on Base; arrival time is not a new datum.
            if (sourceUpdatedAt > block.timestamp)
                return _appReject(app, seq, R_NO_NEW_DATA);
            // Counted observations must be recent: a count older than one ttl is discarded (no reopening on
            // observations hours apart after a silent coordinator).
            if (r.count > 0 && r.lastCounted + c.ttl <= block.timestamp) {
                r.count = 0;
                emit RecoveryStarted(app, 3);
            }
            bool distinct =
                r.count == 0 ||
                    (effective > r.lastCounted &&
                        effective - r.lastCounted >= c.recoverySpacing);
            if (!distinct) return _appReject(app, seq, R_NO_NEW_DATA);
            r.count += 1;
            r.lastCounted = effective;
            uint32 needed = r.needed > c.recoveryK ? r.needed : c.recoveryK;
            emit RecoveryProgress(app, r.count, needed, effective);
            if (r.count < needed) return;
            r.active = false;
            _write(
                app,
                dependencyId,
                seq,
                effective,
                expiresAt,
                value,
                c.version
            );
            emit Reopened(app, seq, expiresAt);
            return;
        }
        if (
            effective <= current.sourceUpdatedAt &&
            current.configVersion == c.version
        ) return _appReject(app, seq, R_NO_NEW_DATA);
        _write(app, dependencyId, seq, effective, expiresAt, value, c.version);
    }

    function _write(
        address app,
        bytes32 dependencyId,
        uint64 seq,
        uint64 sourceUpdatedAt,
        uint64 expiresAt,
        int256 value,
        uint64 version
    ) internal {
        appLease[app] = Lease(
            dependencyId,
            sourceUpdatedAt,
            expiresAt,
            seq,
            version,
            value
        );
        emit LeaseRenewed(
            app,
            bytes32(0),
            seq,
            sourceUpdatedAt,
            expiresAt,
            version
        ); // op 0 = all registered ops
    }

    function _close(address app, uint8 cause) internal {
        if (appLease[app].expiresAt > block.timestamp)
            appLease[app].expiresAt = uint64(block.timestamp);
        _startRecovery(app, cause);
        emit Closed(app, cause);
    }

    function _startRecovery(address app, uint8 cause) internal {
        uint32 needed = configs[app].recoveryK;
        if (recovery[app].active && recovery[app].needed > needed)
            needed = recovery[app].needed;
        recovery[app] = Recovery(true, 0, 0, needed);
        emit RecoveryStarted(app, cause);
    }

    function _reject(bytes32 dependencyId, uint64 seq, uint8 reason) internal {
        emit ObservationRejected(dependencyId, seq, reason);
    }

    function _appReject(address app, uint64 seq, uint8 reason) internal {
        emit AppRejected(app, seq, reason);
    }

    // ----------------------------------------------------------------- reads

    /// @inheritdoc IGate
    function check(
        bytes32 op
    ) external view returns (bool ok, int256 value, uint8 reason) {
        return statusOf(msg.sender, op);
    }

    function statusOf(
        address app,
        bytes32 op
    ) public view returns (bool ok, int256 value, uint8 reason) {
        AppConfig storage c = configs[app];
        if (!c.exists) return (false, 0, GateReasons.UNKNOWN_APP);
        if (!isOp[app][op]) return (false, 0, GateReasons.UNKNOWN_APP);
        Lease storage l = appLease[app];
        if (l.expiresAt == 0) return (false, 0, GateReasons.NO_LEASE);
        if (recovery[app].active) return (false, 0, GateReasons.RECOVERING);
        if (l.configVersion != c.version)
            return (false, 0, GateReasons.CONFIG_MISMATCH);
        if (block.timestamp >= l.expiresAt)
            return (false, 0, GateReasons.EXPIRED); // R2: invalid at the exact instant
        return (true, l.value, GateReasons.OK);
    }

    /// @notice The lease that applies to (app, op); empty if the operation is not registered for that app.
    function leases(
        address app,
        bytes32 op
    ) external view returns (Lease memory) {
        Lease memory empty;
        return isOp[app][op] ? appLease[app] : empty;
    }

    function opsOf(address app) external view returns (bytes32[] memory) {
        return appOps[app];
    }

    function coverDebt() external {
        _coverDebt();
    }
}
