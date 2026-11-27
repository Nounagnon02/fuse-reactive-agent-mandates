// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;
import "reactive/src/base/AbstractReactive.sol";
import "reactive/src/interfaces/ISystemContract.sol";
/// @notice Propagates authenticated vault incidents to a fixed pair of destinations.
/// @dev A callback is asynchronous; the destination can spend before it arrives.
contract FuseCoordinator is AbstractReactive {
    address public immutable owner;
    bool public locked;
    uint256 constant TOPIC = uint256(
        keccak256("SecurityIncident(bytes32,bytes32,uint256,uint8)")
    );
    struct Destination {
        uint256 chainId;
        address vault;
    }
    Destination[] public destinations;
    mapping(bytes32 => bool) public origins;
    mapping(bytes32 => bytes32) public incidents;
    mapping(bytes32 => mapping(uint256 => uint256)) public attempts;
    mapping(bytes32 => mapping(uint256 => uint256)) public lastAttempt;
    event RevocationRequested(
        bytes32 indexed incident,
        bytes32 indexed sessionId,
        uint256 chainId,
        address vault
    );
    modifier onlyOwner() {
        require(msg.sender == owner, "owner");
        _;
    }
    constructor() payable {
        owner = msg.sender;
    }
    function configure(uint256 chain, address vault) external onlyOwner {
        require(!locked && vault != address(0) && destinations.length < 2);
        bytes32 key = keccak256(abi.encode(chain, vault));
        require(!origins[key]);
        origins[key] = true;
        destinations.push(Destination(chain, vault));
        SYSTEM.subscribe(
            chain,
            vault,
            TOPIC,
            REACTIVE_IGNORE,
            REACTIVE_IGNORE,
            REACTIVE_IGNORE
        );
    }
    function lock() external onlyOwner {
        require(destinations.length == 2);
        locked = true;
    }
    function react(LogRecord memory log) external onlySystem {
        require(
            locked &&
                origins[
                    keccak256(abi.encode(log.chainId, log.contractAddress))
                ] &&
                log.topic0 == TOPIC,
            "origin"
        );
        bytes32 sid = bytes32(log.topic1);
        bytes32 incident = bytes32(log.topic2);
        require(sid != bytes32(0) && incident != bytes32(0));
        if (incidents[incident] != bytes32(0)) return;
        incidents[incident] = sid;
        for (uint i; i < destinations.length; i++) _request(incident, sid, i);
    }
    function _request(bytes32 incident, bytes32 sid, uint256 index) internal {
        Destination memory d = destinations[index];
        lastAttempt[incident][index] = block.timestamp;
        SYSTEM.requestCallbackV_1_0(
            ISystemContract.CallbackConfiguration_V_1_0({
                chainId: d.chainId,
                recipient: d.vault,
                gasLimit: 500000,
                payload: abi.encodeWithSignature(
                    "revoke(address,bytes32,bytes32)",
                    address(0),
                    sid,
                    incident
                )
            })
        );
        emit RevocationRequested(incident, sid, d.chainId, d.vault);
    }
    function retryRevocation(
        bytes32 incident,
        uint256 index
    ) external onlyOwner {
        require(
            incidents[incident] != bytes32(0) &&
                index < destinations.length &&
                attempts[incident][index] < 3 &&
                block.timestamp >= lastAttempt[incident][index] + 30,
            "retry"
        );
        attempts[incident][index]++;
        _request(incident, incidents[incident], index);
    }
    function coverDebt() external {
        _coverDebt();
    }
}
