// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;
import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
contract TestToken is ERC20 {
    constructor() ERC20("FUSE Test Dollar", "FUSD") {
        _mint(msg.sender, 1000000 * 10 ** 6);
    }
    function decimals() public pure override returns (uint8) {
        return 6;
    }
}
