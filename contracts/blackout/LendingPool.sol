// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "./IGate.sol";

/// @notice Test-token lending pool. Risk-increasing operations (borrow; withdraw while in debt) require a valid
///         authorization from the gate, which also supplies the collateral price (8 decimals). Repay never does.
contract LendingPool is ReentrancyGuard {
    using SafeERC20 for IERC20;
    bytes32 public constant OP_BORROW = keccak256("BORROW");
    bytes32 public constant OP_WITHDRAW = keccak256("WITHDRAW");

    IGate public immutable gate;
    IERC20 public immutable collateralToken;
    IERC20 public immutable debtToken;
    uint256 public immutable ltvBps; // e.g. 5000 = 50%

    mapping(address => uint256) public collateralOf;
    mapping(address => uint256) public debtOf;

    error Refused(bytes32 op, uint8 reason);
    error Undercollateralised(uint256 required, uint256 allowed);

    event Deposited(address indexed user, uint256 amount);
    event Borrowed(address indexed user, uint256 amount, int256 price);
    event Repaid(address indexed user, uint256 amount);
    event Withdrawn(address indexed user, uint256 amount, bool gated);

    constructor(IGate gate_, IERC20 collateral_, IERC20 debt_, uint256 ltvBps_) {
        require(ltvBps_ > 0 && ltvBps_ < 10000, "ltv");
        gate = gate_;
        collateralToken = collateral_;
        debtToken = debt_;
        ltvBps = ltvBps_;
    }

    function deposit(uint256 amount) external nonReentrant {
        require(amount > 0, "amount");
        collateralOf[msg.sender] += amount;
        collateralToken.safeTransferFrom(msg.sender, address(this), amount);
        emit Deposited(msg.sender, amount);
    }

    function borrow(uint256 amount) external nonReentrant {
        require(amount > 0, "amount");
        int256 price = _authorized(OP_BORROW);
        _requireSolvent(collateralOf[msg.sender], debtOf[msg.sender] + amount, price);
        debtOf[msg.sender] += amount;
        debtToken.safeTransfer(msg.sender, amount);
        emit Borrowed(msg.sender, amount, price);
    }

    /// @notice Always available, including during an outage (R7).
    function repay(uint256 amount) external nonReentrant {
        uint256 d = debtOf[msg.sender];
        uint256 paid = amount < d ? amount : d;
        require(paid > 0, "nothing to repay");
        debtOf[msg.sender] = d - paid;
        debtToken.safeTransferFrom(msg.sender, address(this), paid);
        emit Repaid(msg.sender, paid);
    }

    /// @notice Free when there is no debt; otherwise risk-increasing and gated + solvency-checked.
    function withdraw(uint256 amount) external nonReentrant {
        uint256 c = collateralOf[msg.sender];
        require(amount > 0 && amount <= c, "amount");
        bool gated = debtOf[msg.sender] > 0;
        if (gated) _requireSolvent(c - amount, debtOf[msg.sender], _authorized(OP_WITHDRAW));
        collateralOf[msg.sender] = c - amount;
        collateralToken.safeTransfer(msg.sender, amount);
        emit Withdrawn(msg.sender, amount, gated);
    }

    function _authorized(bytes32 op) internal view returns (int256 price) {
        (bool ok, int256 value, uint8 reason) = gate.check(op);
        if (!ok) revert Refused(op, reason);
        if (value <= 0) revert Refused(op, GateReasons.INVALID_STATUS);
        return value;
    }

    function _requireSolvent(uint256 collateral, uint256 debt, int256 price) internal view {
        uint256 allowed = (collateral * uint256(price) * ltvBps) / (1e8 * 10000);
        if (debt > allowed) revert Undercollateralised(debt, allowed);
    }
}
