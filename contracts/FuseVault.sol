// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;
import "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "reactive/src/base/AbstractCallback.sol";
import "reactive/src/interfaces/IPayable.sol";
/// @notice A fixed spending mandate whose authenticated hard breaches revoke it.
/// @dev Scope: fixed-balance, six-decimal demo token; no cross-chain atomicity.
contract FuseVault is EIP712, ReentrancyGuard, AbstractCallback {
    using SafeERC20 for IERC20;
    address public immutable owner;
    struct Session {
        address agent;
        address token;
        uint256 quota;
        uint256 spent;
        uint256 maximum;
        uint256 expiry;
        bytes32 policyHash;
        bool revoked;
    }
    struct Intent {
        bytes32 sessionId;
        address token;
        address recipient;
        uint256 amount;
        uint256 nonce;
        uint256 deadline;
        bytes32 policyHash;
    }
    bytes32 constant TYPEHASH = keccak256(
        "Intent(bytes32 sessionId,address token,address recipient,uint256 amount,uint256 nonce,uint256 deadline,bytes32 policyHash)"
    );
    mapping(bytes32 => Session) public sessions;
    mapping(bytes32 => mapping(address => bool)) public recipients;
    mapping(bytes32 => mapping(uint256 => bool)) public used;
    mapping(bytes32 => bytes32) public incidents;
    event SessionCreated(bytes32 indexed sessionId, bytes32 policyHash);
    event PaymentExecuted(
        bytes32 indexed sessionId,
        uint256 nonce,
        address recipient,
        uint256 amount
    );
    event PaymentRejected(
        bytes32 indexed sessionId,
        uint256 nonce,
        uint8 reason
    );
    event SecurityIncident(
        bytes32 indexed sessionId,
        bytes32 indexed incidentId,
        uint256 nonce,
        uint8 reason
    );
    event SessionRevoked(bytes32 indexed sessionId, bytes32 incidentId);
    modifier onlyOwner() {
        require(msg.sender == owner, "owner");
        _;
    }
    constructor(
        address owner_,
        address proxy,
        address coordinator
    )
        payable
        EIP712("FUSE", "1")
        AbstractCallback(IPayable(payable(proxy)), coordinator)
    {
        require(owner_ != address(0));
        owner = owner_;
    }
    function createSession(
        bytes32 sid,
        address agent,
        address token,
        address[] calldata allowed,
        uint256 quota,
        uint256 maximum,
        uint256 expiry
    ) external onlyOwner {
        require(
            sid != bytes32(0) &&
                sessions[sid].agent == address(0) &&
                agent != address(0),
            "session"
        );
        require(
            token.code.length > 0 &&
                quota > 0 &&
                maximum > 0 &&
                maximum <= quota &&
                expiry > block.timestamp &&
                allowed.length > 0 &&
                allowed.length <= 20,
            "policy"
        );
        bytes32 ph = keccak256(
            abi.encode(sid, agent, token, allowed, quota, maximum, expiry)
        );
        sessions[sid] = Session(
            agent,
            token,
            quota,
            0,
            maximum,
            expiry,
            ph,
            false
        );
        for (uint i; i < allowed.length; i++) {
            require(allowed[i] != address(0), "recipient");
            recipients[sid][allowed[i]] = true;
        }
        emit SessionCreated(sid, ph);
    }
    function execute(
        Intent calldata a,
        bytes calldata signature
    ) external nonReentrant returns (bool) {
        Session storage s = sessions[a.sessionId];
        bytes32 digest = _hashTypedDataV4(
            keccak256(
                abi.encode(
                    TYPEHASH,
                    a.sessionId,
                    a.token,
                    a.recipient,
                    a.amount,
                    a.nonce,
                    a.deadline,
                    a.policyHash
                )
            )
        );
        require(
            s.agent != address(0) &&
                ECDSA.recover(digest, signature) == s.agent,
            "signature"
        );
        require(
            a.policyHash == s.policyHash && !used[a.sessionId][a.nonce],
            "replay or policy"
        );
        require(
            !s.revoked &&
                block.timestamp < s.expiry &&
                block.timestamp <= a.deadline,
            "inactive"
        );
        used[a.sessionId][a.nonce] = true;
        uint8 reason =
            a.token != s.token
                ? 1
                : !recipients[a.sessionId][a.recipient]
                    ? 2
                    : a.amount > s.maximum
                        ? 3
                        : 0;
        // Do not revert: Reactive must observe this persisted incident event.
        if (reason != 0) {
            bytes32 id = keccak256(
                abi.encode(block.chainid, address(this), a.sessionId, a.nonce)
            );
            s.revoked = true;
            incidents[id] = a.sessionId;
            emit SecurityIncident(a.sessionId, id, a.nonce, reason);
            emit SessionRevoked(a.sessionId, id);
            return false;
        }
        if (
            a.amount == 0 ||
            a.amount > s.quota - s.spent ||
            IERC20(s.token).balanceOf(address(this)) < a.amount
        ) {
            emit PaymentRejected(a.sessionId, a.nonce, 4);
            return false;
        }
        s.spent += a.amount;
        IERC20(s.token).safeTransfer(a.recipient, a.amount);
        emit PaymentExecuted(a.sessionId, a.nonce, a.recipient, a.amount);
        return true;
    }
    /// @dev Both the transport proxy AND the injected originating contract are authenticated.
    function revoke(
        address reactive_,
        bytes32 sid,
        bytes32 incident
    ) external onlyServiceProvider onlyCallbackSender(reactive_) {
        require(sessions[sid].agent != address(0), "unknown session");
        sessions[sid].revoked = true;
        emit SessionRevoked(sid, incident);
    }
    function emergencyRevoke(bytes32 sid) external onlyOwner {
        require(sessions[sid].agent != address(0));
        sessions[sid].revoked = true;
        emit SessionRevoked(sid, bytes32(0));
    }
    function reannounce(bytes32 incident) external onlyOwner {
        bytes32 sid = incidents[incident];
        require(sid != bytes32(0));
        emit SecurityIncident(sid, incident, 0, 5);
    }
    function withdraw(
        address token,
        uint256 amount
    ) external onlyOwner nonReentrant {
        IERC20(token).safeTransfer(owner, amount);
    }
    function coverDebt() external {
        _coverDebt();
    }
}
