// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./TokenVaultV2.sol";

contract TokenVaultV3 is TokenVaultV2 {
    
    struct WithdrawalRequest {
        uint256 amount;
        uint256 requestTime;
    }

    uint256 public withdrawalDelay;
    mapping(address => WithdrawalRequest) public withdrawalRequests;

    // Storage gap
    // 2 variables used. 50 - 2 = 48.
    uint256[48] private __gap;

    event WithdrawalRequested(address indexed user, uint256 amount, uint256 releaseTime);
    event WithdrawalExecuted(address indexed user, uint256 amount);

    function initializeV3(uint256 _withdrawalDelay) external reinitializer(3) {
        withdrawalDelay = _withdrawalDelay;
    }

    function setWithdrawalDelay(uint256 _delaySeconds) external onlyRole(DEFAULT_ADMIN_ROLE) {
        withdrawalDelay = _delaySeconds;
    }

    function getWithdrawalDelay() external view returns (uint256) {
        return withdrawalDelay;
    }

    function requestWithdrawal(uint256 amount) external {
        require(amount > 0, "Amount must be > 0");
        require(this.balanceOf(msg.sender) >= amount, "Insufficient balance");
        
        withdrawalRequests[msg.sender] = WithdrawalRequest({
            amount: amount,
            requestTime: block.timestamp
        });
        
        emit WithdrawalRequested(msg.sender, amount, block.timestamp + withdrawalDelay);
    }
    
    function getWithdrawalRequest(address user) external view returns (uint256 amount, uint256 requestTime) {
        WithdrawalRequest memory req = withdrawalRequests[user];
        return (req.amount, req.requestTime);
    }

    function executeWithdrawal() external returns (uint256) {
        WithdrawalRequest memory req = withdrawalRequests[msg.sender];
        require(req.amount > 0, "No pending withdrawal");
        require(block.timestamp >= req.requestTime + withdrawalDelay, "Withdrawal delay not met");
        require(this.balanceOf(msg.sender) >= req.amount, "Insufficient balance"); 
        
        delete withdrawalRequests[msg.sender];
        
        // Execute logic via internal function (inherits V2's yield logic)
        _withdraw(req.amount);
        
        emit WithdrawalExecuted(msg.sender, req.amount);
        return req.amount;
    }

    function withdraw(uint256) external override {
        revert("Use requestWithdrawal/executeWithdrawal in V3");
    }

    function emergencyWithdraw() external returns (uint256) {
        uint256 balance = this.balanceOf(msg.sender);
        require(balance > 0, "No balance");
        
        _withdraw(balance);
        
        return balance;
    }

    function getImplementationVersion() external pure override returns (string memory) {
        return "3.0.0";
    }
}
