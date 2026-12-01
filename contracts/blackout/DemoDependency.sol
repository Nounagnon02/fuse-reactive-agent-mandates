// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

/// @notice Controllable demo dependency on Unichain Sepolia (a price feed). TEST ONLY.
/// @dev Its operator can update the value (refreshing `updatedAt`), stop updating (data goes stale while the
///      probe keeps running) or flag it invalid. These are the fault-injection levers of the demonstration.
contract DemoDependency {
    uint8 public constant OK = 1;
    uint8 public constant INVALID = 2;
    address public immutable operator;
    int256 public value;
    uint64 public updatedAt;
    uint8 public status;

    event DependencyUpdated(int256 value, uint64 updatedAt, uint8 status);

    constructor(int256 initialValue) {
        operator = msg.sender;
        value = initialValue;
        updatedAt = uint64(block.timestamp);
        status = OK;
        emit DependencyUpdated(value, updatedAt, status);
    }

    modifier onlyOperator() {
        require(msg.sender == operator, "operator");
        _;
    }

    /// @notice Publishes a fresh datum (and marks the dependency valid).
    function publish(int256 newValue) external onlyOperator {
        value = newValue;
        updatedAt = uint64(block.timestamp);
        status = OK;
        emit DependencyUpdated(value, updatedAt, status);
    }

    /// @notice Single consistent read used by the probe.
    function latest() external view returns (int256, uint64, uint8) {
        return (value, updatedAt, status);
    }

    /// @notice Flags the dependency state; does NOT refresh `updatedAt`.
    function setStatus(uint8 newStatus) external onlyOperator {
        require(newStatus == OK || newStatus == INVALID, "status");
        status = newStatus;
        emit DependencyUpdated(value, updatedAt, status);
    }
}
