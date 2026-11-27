// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;
import "reactive/src/interfaces/IReactive.sol";
import "reactive/src/interfaces/ISystemContract.sol";
// LOCAL TEST HARNESS ONLY. Never deploy as a production trust boundary.
contract LocalSystem {
    event Requested(
        address indexed coordinator,
        uint256 chainId,
        address recipient,
        bytes payload
    );
    function subscribe(
        uint256,
        address,
        uint256,
        uint256,
        uint256,
        uint256
    ) external {}
    function requestCallbackV_1_0(
        ISystemContract.CallbackConfiguration_V_1_0 calldata c
    ) external {
        emit Requested(msg.sender, c.chainId, c.recipient, c.payload);
    }
    function deliver(
        address target,
        IReactive.LogRecord calldata log
    ) external {
        IReactive(payable(target)).react(log);
    }
}
contract LocalProxy {
    address immutable owner = msg.sender;
    function forward(address target, bytes calldata payload) external {
        require(msg.sender == owner);
        (bool ok, bytes memory reason) = target.call(payload);
        if (!ok)
            assembly {
                revert(add(reason, 32), mload(reason))
            }
    }
}
