// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;
import "reactive/src/base/AbstractCallback.sol";
import "reactive/src/interfaces/IPayable.sol";

interface IDependency {
    function latest() external view returns (int256 value, uint64 updatedAt, uint8 status);
}

/// @notice Probe on Unichain Sepolia. Reads the dependency ON-CHAIN and emits a numbered, timestamped observation.
/// @dev Triggered by Reactive callbacks (Cron on Lasna). The content is derived on-chain, so the caller cannot
///      falsify it; only the authenticated coordinator (or the owner, for labelled demo probes) can trigger it.
contract ObservationSource is AbstractCallback {
    address public immutable owner;
    bytes32 public immutable dependencyId;
    IDependency public immutable dependency;
    uint64 public seq;
    bool public probeEnabled = true;

    event Observation(
        bytes32 indexed dependencyId,
        uint64 indexed seq,
        uint64 observedAt,
        uint64 sourceUpdatedAt,
        int256 value,
        uint8 status
    );
    event ProbeSkipped(uint64 timestamp);
    event ProbeEnabled(bool enabled);

    constructor(address proxy, address coordinator, IDependency dep, bytes32 depId)
        payable
        AbstractCallback(IPayable(payable(proxy)), coordinator)
    {
        owner = msg.sender;
        dependency = dep;
        dependencyId = depId;
    }

    modifier onlyOwner() {
        require(msg.sender == owner, "owner");
        _;
    }

    /// @notice Reactive callback (first argument is replaced by the proxy with the requesting reactive contract).
    function observe(address reactive_) external onlyServiceProvider onlyCallbackSender(reactive_) {
        _observe();
    }

    /// @notice Owner-triggered probe (labelled as manual in the evidence; same on-chain content rules).
    function observeManual() external onlyOwner {
        _observe();
    }

    /// @notice Fault injection: stop (or resume) emitting observations. A disabled probe never reverts a callback.
    function setProbeEnabled(bool enabled) external onlyOwner {
        probeEnabled = enabled;
        emit ProbeEnabled(enabled);
    }

    function coverDebt() external {
        _coverDebt();
    }

    function _observe() internal {
        if (!probeEnabled) {
            emit ProbeSkipped(uint64(block.timestamp));
            return;
        }
        seq += 1;
        // One consistent, gas-capped read. A failing or misbehaving dependency yields an INVALID observation, so the
        // registry closes immediately instead of waiting for the lease to run out.
        try dependency.latest{gas: 50000}() returns (int256 v, uint64 updatedAt, uint8 st) {
            emit Observation(dependencyId, seq, uint64(block.timestamp), updatedAt, v, st);
        } catch {
            emit Observation(dependencyId, seq, uint64(block.timestamp), 0, 0, 2);
        }
    }
}
