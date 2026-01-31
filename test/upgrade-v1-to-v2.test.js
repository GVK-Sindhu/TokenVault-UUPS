const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("Upgrade V1 to V2", function () {
    let TokenVaultV1, TokenVaultV2, tokenVault, mockToken, owner, user1;
    const depositFee = 500; // 5%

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

        // Deposit in V1
        await tokenVault.connect(user1).deposit(ethers.parseEther("100")); // 95 balance
    });

    it("should preserve user balances after upgrade", async function () {
        const balanceV1 = await tokenVault.balanceOf(user1.address);
        expect(balanceV1).to.equal(ethers.parseEther("95"));

        // Upgrade to V2
        TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");
        tokenVault = await upgrades.upgradeProxy(tokenVault.target, TokenVaultV2, {
            call: { fn: 'initializeV2', args: [0] }
        });

        expect(await tokenVault.balanceOf(user1.address)).to.equal(balanceV1);
        expect(await tokenVault.getImplementationVersion()).to.equal("2.0.0");
    });

    it("should preserve total deposits after upgrade", async function () {
        const totalV1 = await tokenVault.totalDeposits();

        TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");
        tokenVault = await upgrades.upgradeProxy(tokenVault.target, TokenVaultV2, {
            call: { fn: 'initializeV2', args: [0] }
        });

        expect(await tokenVault.totalDeposits()).to.equal(totalV1);
    });

    it("should maintain admin access control after upgrade", async function () {
        TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");
        tokenVault = await upgrades.upgradeProxy(tokenVault.target, TokenVaultV2, {
            call: { fn: 'initializeV2', args: [0] }
        });

        expect(await tokenVault.hasRole(await tokenVault.DEFAULT_ADMIN_ROLE(), owner.address)).to.be.true;
    });

    it("should allow setting yield rate in V2", async function () {
        TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");
        tokenVault = await upgrades.upgradeProxy(tokenVault.target, TokenVaultV2, {
            call: { fn: 'initializeV2', args: [1000] } // 10%
        });

        expect(await tokenVault.getYieldRate()).to.equal(1000);

        await tokenVault.setYieldRate(2000);
        expect(await tokenVault.getYieldRate()).to.equal(2000);
    });

    it("should prevent non-admin from setting yield rate", async function () {
        TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");
        tokenVault = await upgrades.upgradeProxy(tokenVault.target, TokenVaultV2, {
            call: { fn: 'initializeV2', args: [1000] }
        });

        await expect(tokenVault.connect(user1).setYieldRate(500))
            .to.be.revertedWithCustomError(tokenVault, "AccessControlUnauthorizedAccount");
    });

    it("should calculate yield correctly", async function () {
        // Upgrade with 10% yield
        TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");
        tokenVault = await upgrades.upgradeProxy(tokenVault.target, TokenVaultV2, {
            call: { fn: 'initializeV2', args: [1000] } // 10% = 1000 bps
        });

        // Setup yield claim checkpoint by depositing or claiming
        // V2 says: yield starts from lastClaimTime.
        // If lastClaimTime is 0, claimYield sets it to now and returns 0.
        await tokenVault.connect(user1).claimYield();

        // Advance time by 365 days
        await time.increase(365 * 24 * 60 * 60);

        // Balance is 95. Yield 10% = 9.5
        const expectedYield = ethers.parseEther("9.5");

        // Check calculation
        // Allow small margin due to block time precision
        const calculatedYield = await tokenVault.calculateYield(user1.address);
        expect(calculatedYield).to.be.closeTo(expectedYield, ethers.parseEther("0.1"));
    });

    it("should allow pausing deposits in V2", async function () {
        TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");
        tokenVault = await upgrades.upgradeProxy(tokenVault.target, TokenVaultV2, {
            call: { fn: 'initializeV2', args: [0] }
        });

        // Need PAUSER_ROLE. In V2 initialize, we didn't grant it.
        // But Owner has DEFAULT_ADMIN_ROLE.
        await tokenVault.grantRole(await tokenVault.PAUSER_ROLE(), owner.address);

        await tokenVault.pauseDeposits();
        expect(await tokenVault.isDepositsPaused()).to.be.true;

        await expect(tokenVault.connect(user1).deposit(100))
            .to.be.revertedWithCustomError(tokenVault, "EnforcedPause");
    });
});
