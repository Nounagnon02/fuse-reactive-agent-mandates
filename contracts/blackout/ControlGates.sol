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

    constructor(
        address proxy,
        address coordinator
    ) payable AbstractCallback(IPayable(payable(proxy)), coordinator) {}

    function renew(
        address reactive_,
        bytes32,
        uint64 seq,
        uint64,
        uint64,
        int256 value_,
        uint8
    ) external onlyServiceProvider onlyCallbackSender(reactive_) {
        value = value_;
        received = true;
        lastSeq = seq;
    }

    function check(bytes32) external view returns (bool, int256, uint8) {
        return
            received
                ? (true, value, GateReasons.OK)
                : (false, int256(0), GateReasons.NO_LEASE);
    }

    function coverDebt() external {
        _coverDebt();
    }
}

/// @notice CONTROL VERSION 2 — freshness + valid status. Monotonic sequences, bounded clock skew, immediate
///         INVALID close. No recovery hysteresis or configuration binding (the comparison is deliberate).
contract FreshnessGate is AbstractCallback, IGate {
    uint64 public immutable maxAge;
    uint64 public lastSeq;
    bool public valid;
    int256 public value;
    uint64 public sourceUpdatedAt;

    constructor(
        address proxy,
        address coordinator,
        uint64 maxAge_
    ) payable AbstractCallback(IPayable(payable(proxy)), coordinator) {
        maxAge = maxAge_;
    }

    function renew(
        address reactive_,
        bytes32,
        uint64 seq,
        uint64,
        uint64 sourceUpdatedAt_,
        int256 value_,
        uint8 status
    ) external onlyServiceProvider onlyCallbackSender(reactive_) {
        if (seq <= lastSeq) return;
        lastSeq = seq;
        if (status != 1) {
            valid = false;
            return;
        }
        if (
            sourceUpdatedAt_ > block.timestamp + 30 ||
            sourceUpdatedAt_ < sourceUpdatedAt
        ) return;
        sourceUpdatedAt =
            sourceUpdatedAt_ < block.timestamp
                ? sourceUpdatedAt_
                : uint64(block.timestamp);
        value = value_;
        valid = true;
    }

    function check(bytes32) external view returns (bool, int256, uint8) {
        if (lastSeq == 0) return (false, 0, GateReasons.NO_LEASE);
        if (!valid) return (false, 0, GateReasons.INVALID_STATUS);
        if (block.timestamp >= uint256(sourceUpdatedAt) + maxAge)
            return (false, 0, GateReasons.EXPIRED);
        return (true, value, GateReasons.OK);
    }

    function coverDebt() external {
        _coverDebt();
    }
}
