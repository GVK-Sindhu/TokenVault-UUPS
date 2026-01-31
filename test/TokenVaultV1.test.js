const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");

describe("TokenVaultV1", function () {
    let TokenVaultV1, tokenVault, mockToken, owner, user1, user2;
    const depositFee = 500; // 5%

    beforeEach(async function () {
        [owner, user1, user2] = await ethers.getSigners();

        const MockERC20 = await ethers.getContractFactory("MockERC20");
        mockToken = await MockERC20.deploy("Mock", "MCK");
        await mockToken.waitForDeployment();

        TokenVaultV1 = await ethers.getContractFactory("TokenVaultV1");
        tokenVault = await upgrades.deployProxy(TokenVaultV1, [mockToken.target, owner.address, depositFee], { initializer: 'initialize' });
        await tokenVault.waitForDeployment();

        // Mint tokens to users
        await mockToken.mint(user1.address, ethers.parseEther("1000"));
        await mockToken.mint(user2.address, ethers.parseEther("1000"));

        // Approve vault
        await mockToken.connect(user1).approve(tokenVault.target, ethers.MaxUint256);
        await mockToken.connect(user2).approve(tokenVault.target, ethers.MaxUint256);
    });

    it("should initialize with correct parameters", async function () {
        expect(await tokenVault.token()).to.equal(mockToken.target);
        expect(await tokenVault.getDepositFee()).to.equal(depositFee);
        expect(await tokenVault.hasRole(await tokenVault.DEFAULT_ADMIN_ROLE(), owner.address)).to.be.true;
        expect(await tokenVault.getImplementationVersion()).to.equal("1.0.0");
    });

    it("should allow deposits and update balances", async function () {
        const depositAmount = ethers.parseEther("100");
        const fee = (depositAmount * BigInt(depositFee)) / 10000n;
        const expectedBalance = depositAmount - fee;

        await expect(tokenVault.connect(user1).deposit(depositAmount))
            .to.emit(tokenVault, "Deposit")
            .withArgs(user1.address, expectedBalance, fee);

        expect(await tokenVault.balanceOf(user1.address)).to.equal(expectedBalance);
        expect(await tokenVault.totalDeposits()).to.equal(expectedBalance);
    });

    it("should deduct deposit fee correctly", async function () {
        const depositAmount = ethers.parseEther("100"); // 100 tokens
        // 5% fee = 5 tokens
        // User gets 95
        await tokenVault.connect(user1).deposit(depositAmount);

        expect(await tokenVault.balanceOf(user1.address)).to.equal(ethers.parseEther("95"));

        // Check contract token balance is 100 (95 credited + 5 fee held)
        expect(await mockToken.balanceOf(tokenVault.target)).to.equal(depositAmount);
    });

    it("should allow withdrawals and update balances", async function () {
        const depositAmount = ethers.parseEther("100");
        await tokenVault.connect(user1).deposit(depositAmount); // Bal: 95

        const withdrawAmount = ethers.parseEther("50");
        await expect(tokenVault.connect(user1).withdraw(withdrawAmount))
            .to.emit(tokenVault, "Withdrawal")
            .withArgs(user1.address, withdrawAmount);

        expect(await tokenVault.balanceOf(user1.address)).to.equal(ethers.parseEther("45"));
    });

    it("should prevent withdrawal of more than balance", async function () {
        const depositAmount = ethers.parseEther("100");
        await tokenVault.connect(user1).deposit(depositAmount); // Bal: 95

        await expect(tokenVault.connect(user1).withdraw(ethers.parseEther("100")))
            .to.be.revertedWith("Insufficient balance");
    });

    it("should prevent reinitialization", async function () {
        await expect(tokenVault.initialize(mockToken.target, owner.address, depositFee))
            .to.be.revertedWithCustomError(tokenVault, "InvalidInitialization");
    });
});
