// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./TokenVaultV1.sol";
import "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

contract TokenVaultV2 is TokenVaultV1, PausableUpgradeable {
    using SafeERC20 for IERC20;
    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");

    uint256 public yieldRate; // Basis points: 500 = 5%
    mapping(address => uint256) public lastClaimTime;

    // Storage gap
    // 2 variables used. 50 - 2 = 48.
    uint256[48] private __gap;

    event YieldClaimed(address indexed user, uint256 amount);
    event YieldRateUpdated(uint256 newRate);

    function initializeV2(uint256 _yieldRate) external reinitializer(2) {
        __Pausable_init();
        yieldRate = _yieldRate;
    }

    function setYieldRate(uint256 _yieldRate) external onlyRole(DEFAULT_ADMIN_ROLE) {
        yieldRate = _yieldRate;
        emit YieldRateUpdated(_yieldRate);
    }

    function getYieldRate() external view returns (uint256) {
        return yieldRate;
    }

    function calculateYield(address user) public view returns (uint256) {
        if (lastClaimTime[user] == 0) return 0;
        uint256 timeElapsed = block.timestamp - lastClaimTime[user];
        if (timeElapsed == 0) return 0;
        
        uint256 balance = this.balanceOf(user);
        return (balance * yieldRate * timeElapsed) / (365 days * 10000);
    }
    
    function getUserYield(address user) external view returns (uint256) {
        if (lastClaimTime[user] == 0) return 0;
        return calculateYield(user);
    }

    function claimYield() external returns (uint256) {
        if (lastClaimTime[msg.sender] == 0) {
            lastClaimTime[msg.sender] = block.timestamp;
            return 0;
        }

        uint256 yield = calculateYield(msg.sender);
        require(yield > 0, "No yield to claim");

        lastClaimTime[msg.sender] = block.timestamp;
        
        token.safeTransfer(msg.sender, yield);
        emit YieldClaimed(msg.sender, yield);
        return yield;
    }

    function pauseDeposits() external onlyRole(PAUSER_ROLE) {
        _pause();
    }

    function unpauseDeposits() external onlyRole(PAUSER_ROLE) {
        _unpause();
    }

    function isDepositsPaused() external view returns (bool) {
        return paused();
    }

    // Overrides
    
    function deposit(uint256 amount) external override whenNotPaused {
        _deposit(amount);
    }

    function _deposit(uint256 amount) internal override {
        if (lastClaimTime[msg.sender] == 0) {
            lastClaimTime[msg.sender] = block.timestamp;
        } else {
             _claimYield(msg.sender);
        }
        
        super._deposit(amount);
    }
    
    function withdraw(uint256 amount) external virtual override {
        _withdraw(amount);
    }

    function _withdraw(uint256 amount) internal override {
        if (lastClaimTime[msg.sender] != 0) {
             _claimYield(msg.sender);
        } else {
             lastClaimTime[msg.sender] = block.timestamp;
        }
        super._withdraw(amount);
    }
    
    function _claimYield(address user) internal {
        uint256 yield = calculateYield(user);
        if (yield > 0) {
            token.safeTransfer(user, yield);
            emit YieldClaimed(user, yield);
        }
        lastClaimTime[user] = block.timestamp;
    }

    function getImplementationVersion() external pure virtual override returns (string memory) {
        return "2.0.0";
    }
}
