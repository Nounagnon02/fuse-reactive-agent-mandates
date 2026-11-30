// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

/// @notice Authorization gate consulted by an application before a risk-increasing operation.
/// @dev `check` must be called by the application itself (leases are scoped to msg.sender where applicable).
interface IGate {
    /// @return ok      true only if the operation is currently authorized
    /// @return value   the observed dependency value bound to that authorization (e.g. a price, 8 decimals)
    /// @return reason  0 = OK, otherwise a refusal code (see GateReasons)
    function check(bytes32 op) external view returns (bool ok, int256 value, uint8 reason);
}

library GateReasons {
    uint8 internal constant OK = 0;
    uint8 internal constant UNKNOWN_APP = 1;
    uint8 internal constant NO_LEASE = 2;
    uint8 internal constant EXPIRED = 3;
    uint8 internal constant RECOVERING = 4;
    uint8 internal constant CONFIG_MISMATCH = 5;
    uint8 internal constant INVALID_STATUS = 6;
}
