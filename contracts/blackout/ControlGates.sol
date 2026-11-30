// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;
import "reactive/src/base/AbstractCallback.sol";
import "reactive/src/interfaces/IPayable.sol";
import "./IGate.sol";

/// @notice CONTROL VERSION 1 — naive relay: the last received value is used forever (no expiry, last write wins).
contract NaiveGate is AbstractCallback, IGate {
    int256 public value;
    bool public received;
    uint64 public lastSeq;

    constructor(address proxy, address coordinator) payable AbstractCallback(IPayable(payable(proxy)), coordinator) {}

    function renew(address reactive_, bytes32, uint64 seq, uint64, uint64, int256 value_, uint8) external onlyServiceProvider onlyCallbackSender(reactive_) {
        value = value_;
        received = true;
        lastSeq = seq;
    }

    function check(bytes32) external view returns (bool, int256, uint8) {
        return received ? (true, value, GateReasons.OK) : (false, int256(0), GateReasons.NO_LEASE);
    }

    function coverDebt() external {
        _coverDebt();
    }
}

/// @notice CONTROL VERSION 2 — classic freshness check: keep the newest datum by source timestamp and allow while
///         `now < sourceUpdatedAt + maxAge`. No status handling, no recovery hysteresis, no config binding.
contract FreshnessGate is AbstractCallback, IGate {
    uint64 public immutable maxAge;
    int256 public value;
    uint64 public sourceUpdatedAt;

    constructor(address proxy, address coordinator, uint64 maxAge_) payable AbstractCallback(IPayable(payable(proxy)), coordinator) {
        maxAge = maxAge_;
    }

    function renew(address reactive_, bytes32, uint64, uint64, uint64 sourceUpdatedAt_, int256 value_, uint8) external onlyServiceProvider onlyCallbackSender(reactive_) {
        if (sourceUpdatedAt_ <= sourceUpdatedAt) return;
        sourceUpdatedAt = sourceUpdatedAt_;
        value = value_;
    }

    function check(bytes32) external view returns (bool, int256, uint8) {
        if (sourceUpdatedAt == 0) return (false, 0, GateReasons.NO_LEASE);
        if (block.timestamp >= uint256(sourceUpdatedAt) + maxAge) return (false, 0, GateReasons.EXPIRED);
        return (true, value, GateReasons.OK);
    }

    function coverDebt() external {
        _coverDebt();
    }
}
