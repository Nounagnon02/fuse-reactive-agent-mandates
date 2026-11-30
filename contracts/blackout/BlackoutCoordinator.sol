// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;
import "reactive/src/base/AbstractReactive.sol";
import "reactive/src/interfaces/ISystemContract.sol";

/// @notice Reactive Lasna coordinator. Cron ticks request probes on Unichain; observations from the registered probe
///         are forwarded as renewal callbacks to the registered destinations on Base. It holds no authority of its own:
///         destinations re-check sequence, time and recovery rules.
contract BlackoutCoordinator is AbstractReactive {
    address internal constant CRON_SOURCE = 0x0000000000000000000000000000000000fffFfF;
    uint256 internal constant OBS_TOPIC = uint256(keccak256("Observation(bytes32,uint64,uint64,uint64,int256,uint8)"));
    uint64 internal constant PROBE_GAS = 200000;
    uint64 internal constant RENEW_GAS = 600000;

    address public immutable owner;
    bool public configured;
    uint256 public sourceChainId;
    address public source;
    uint256 public destChainId;
    address[] public destinations;
    uint256 public cronTopic;
    uint256 public probeEvery; // probe every N cron ticks
    uint256 public ticks;
    uint64 public lastSeqForwarded;
    bool public probePaused; // fault injection: no probe requests
    bool public renewalPaused; // fault injection: observations are not forwarded

    event ProbeRequested(uint256 tick);
    event TickIgnored(uint256 tick);
    event RenewalRequested(bytes32 indexed dependencyId, uint64 indexed seq, uint256 destinations);
    event ObservationDropped(bytes32 indexed dependencyId, uint64 indexed seq, uint8 why); // 1 old/duplicate, 2 paused
    event FaultInjection(string lever, bool active);

    constructor() payable {
        owner = msg.sender;
    }

    modifier onlyOwner() {
        require(msg.sender == owner, "owner");
        _;
    }

    function configure(
        uint256 sourceChainId_,
        address source_,
        uint256 destChainId_,
        address[] calldata destinations_,
        uint256 cronTopic_,
        uint256 probeEvery_
    ) external onlyOwner {
        require(!configured && source_ != address(0) && destinations_.length > 0 && destinations_.length <= 3 && probeEvery_ > 0, "config");
        configured = true;
        sourceChainId = sourceChainId_;
        source = source_;
        destChainId = destChainId_;
        destinations = destinations_;
        cronTopic = cronTopic_;
        probeEvery = probeEvery_;
        SYSTEM.subscribe(sourceChainId_, source_, OBS_TOPIC, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        SYSTEM.subscribe(block.chainid, CRON_SOURCE, cronTopic_, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
    }

    function setProbePaused(bool paused) external onlyOwner {
        probePaused = paused;
        emit FaultInjection("probe", paused);
    }

    function setRenewalPaused(bool paused) external onlyOwner {
        renewalPaused = paused;
        emit FaultInjection("renewal", paused);
    }

    function react(LogRecord memory log) external onlySystem {
        require(configured, "not configured");
        if (log.contractAddress == CRON_SOURCE && log.topic0 == cronTopic && log.chainId == block.chainid) {
            ticks += 1;
            if (probePaused || ticks % probeEvery != 0) {
                emit TickIgnored(ticks);
                return;
            }
            SYSTEM.requestCallbackV_1_0(
                ISystemContract.CallbackConfiguration_V_1_0({
                    chainId: sourceChainId,
                    recipient: source,
                    gasLimit: PROBE_GAS,
                    payload: abi.encodeWithSignature("observe(address)", address(0))
                })
            );
            emit ProbeRequested(ticks);
            return;
        }
        require(log.chainId == sourceChainId && log.contractAddress == source && log.topic0 == OBS_TOPIC, "origin");
        bytes32 dependencyId = bytes32(log.topic1);
        uint64 seq = uint64(log.topic2);
        if (renewalPaused) {
            emit ObservationDropped(dependencyId, seq, 2);
            return;
        }
        if (seq <= lastSeqForwarded) {
            emit ObservationDropped(dependencyId, seq, 1);
            return;
        }
        lastSeqForwarded = seq;
        (uint64 observedAt, uint64 sourceUpdatedAt, int256 value, uint8 status) = abi.decode(log.data, (uint64, uint64, int256, uint8));
        bytes memory payload = abi.encodeWithSignature(
            "renew(address,bytes32,uint64,uint64,uint64,int256,uint8)",
            address(0),
            dependencyId,
            seq,
            observedAt,
            sourceUpdatedAt,
            value,
            status
        );
        for (uint256 i; i < destinations.length; i++)
            SYSTEM.requestCallbackV_1_0(
                ISystemContract.CallbackConfiguration_V_1_0({chainId: destChainId, recipient: destinations[i], gasLimit: RENEW_GAS, payload: payload})
            );
        emit RenewalRequested(dependencyId, seq, destinations.length);
    }

    function coverDebt() external {
        _coverDebt();
    }
}
