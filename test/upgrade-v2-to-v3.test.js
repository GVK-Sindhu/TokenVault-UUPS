const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("Upgrade V2 to V3", function () {
    let TokenVaultV1, TokenVaultV2, TokenVaultV3, tokenVault, mockToken, owner, user1;
    const depositFee = 500; // 5%
    const yieldRate = 1000; // 10%
    const withdrawalDelay = 60 * 60 * 24 * 3; // 3 days

    beforeEach(async function () {
        [owner, user1] = await ethers.getSigners();

        const MockERC20 = await ethers.getContractFactory("MockERC20");
        mockToken = await MockERC20.deploy("Mock", "MCK");
        await mockToken.waitForDeployment();

        // Deploy V1
        TokenVaultV1 = await ethers.getContractFactory("TokenVaultV1");
        tokenVault = await upgrades.deployProxy(TokenVaultV1, [mockToken.target, owner.address, depositFee], { initializer: 'initialize' });
        await tokenVault.waitForDeployment();

        // Setup User
        await mockToken.mint(user1.address, ethers.parseEther("1000"));
        await mockToken.connect(user1).approve(tokenVault.target, ethers.MaxUint256);
        await tokenVault.connect(user1).deposit(ethers.parseEther("100")); // 95 balance

        // Upgrade to V2
        TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");
        tokenVault = await upgrades.upgradeProxy(tokenVault.target, TokenVaultV2, {
            call: { fn: 'initializeV2', args: [yieldRate] }
        });
    });

    it("should preserve all V2 state after upgrade", async function () {
        expect(await tokenVault.getYieldRate()).to.equal(yieldRate);
        const balance = await tokenVault.balanceOf(user1.address);
        expect(balance).to.equal(ethers.parseEther("95"));

        // Upgrade to V3
        TokenVaultV3 = await ethers.getContractFactory("TokenVaultV3");
        tokenVault = await upgrades.upgradeProxy(tokenVault.target, TokenVaultV3, {
            call: { fn: 'initializeV3', args: [withdrawalDelay] }
        });

        expect(await tokenVault.getYieldRate()).to.equal(yieldRate);
        expect(await tokenVault.balanceOf(user1.address)).to.equal(balance);
        expect(await tokenVault.getImplementationVersion()).to.equal("3.0.0");
    });

    it("should allow setting withdrawal delay", async function () {
        TokenVaultV3 = await ethers.getContractFactory("TokenVaultV3");
        tokenVault = await upgrades.upgradeProxy(tokenVault.target, TokenVaultV3, {
            call: { fn: 'initializeV3', args: [withdrawalDelay] }
        });

        expect(await tokenVault.getWithdrawalDelay()).to.equal(withdrawalDelay);

        const newDelay = 60 * 60; // 1 hour
        await tokenVault.setWithdrawalDelay(newDelay);
        expect(await tokenVault.getWithdrawalDelay()).to.equal(newDelay);
    });

    it("should handle withdrawal requests correctly", async function () {
        TokenVaultV3 = await ethers.getContractFactory("TokenVaultV3");
        tokenVault = await upgrades.upgradeProxy(tokenVault.target, TokenVaultV3, {
            call: { fn: 'initializeV3', args: [withdrawalDelay] }
        });

        const amount = ethers.parseEther("10");
        await expect(tokenVault.connect(user1).requestWithdrawal(amount))
            .to.emit(tokenVault, "WithdrawalRequested");

        const req = await tokenVault.getWithdrawalRequest(user1.address);
        expect(req.amount).to.equal(amount);
        // Be careful with timestamp equality
        const blockTime = await time.latest();
        expect(req.requestTime).to.be.closeTo(blockTime, 5);
    });

    it("should enforce withdrawal delay", async function () {
        TokenVaultV3 = await ethers.getContractFactory("TokenVaultV3");
        tokenVault = await upgrades.upgradeProxy(tokenVault.target, TokenVaultV3, {
            call: { fn: 'initializeV3', args: [withdrawalDelay] }
        });

        const amount = ethers.parseEther("10");
        await tokenVault.connect(user1).requestWithdrawal(amount);

        await expect(tokenVault.connect(user1).executeWithdrawal())
            .to.be.revertedWith("Withdrawal delay not met");

        // Advance time partly
        await time.increase(withdrawalDelay - 100);
        await expect(tokenVault.connect(user1).executeWithdrawal())
            .to.be.revertedWith("Withdrawal delay not met");

        // Advance full time
        await time.increase(200);
        await expect(tokenVault.connect(user1).executeWithdrawal())
            .to.emit(tokenVault, "WithdrawalExecuted")
            .withArgs(user1.address, amount);
    });

    it("should allow emergency withdrawals", async function () {
        TokenVaultV3 = await ethers.getContractFactory("TokenVaultV3");
        tokenVault = await upgrades.upgradeProxy(tokenVault.target, TokenVaultV3, {
            call: { fn: 'initializeV3', args: [withdrawalDelay] }
        });

        // Check balance
        const balance = await tokenVault.balanceOf(user1.address);
        expect(balance).to.be.gt(0);

        // Emergency withdraw bypasses request flow
        await expect(tokenVault.connect(user1).emergencyWithdraw())
            .to.changeTokenBalance(mockToken, user1, balance); // Withdraws all

        expect(await tokenVault.balanceOf(user1.address)).to.equal(0);
    });

    it("should prevent premature withdrawal execution", async function () {
        TokenVaultV3 = await ethers.getContractFactory("TokenVaultV3");
        tokenVault = await upgrades.upgradeProxy(tokenVault.target, TokenVaultV3, {
            call: { fn: 'initializeV3', args: [withdrawalDelay] }
        });

        await tokenVault.connect(user1).requestWithdrawal(ethers.parseEther("10"));

        await expect(tokenVault.connect(user1).executeWithdrawal())
            .to.be.revertedWith("Withdrawal delay not met");
    });
});
