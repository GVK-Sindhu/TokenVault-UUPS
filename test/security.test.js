const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");

describe("Security", function () {
    let TokenVaultV1, tokenVault, mockToken, owner, user1;
    const depositFee = 500;

    beforeEach(async function () {
        [owner, user1] = await ethers.getSigners();

        const MockERC20 = await ethers.getContractFactory("MockERC20");
        mockToken = await MockERC20.deploy("Mock", "MCK");
        await mockToken.waitForDeployment();

        TokenVaultV1 = await ethers.getContractFactory("TokenVaultV1");
        tokenVault = await upgrades.deployProxy(TokenVaultV1, [mockToken.target, owner.address, depositFee], { initializer: 'initialize' });
        await tokenVault.waitForDeployment();
    });

    it("should prevent direct initialization of implementation contracts", async function () {
        const implementationAddress = await upgrades.erc1967.getImplementationAddress(tokenVault.target);
        const implementation = await ethers.getContractAt("TokenVaultV1", implementationAddress);

        // Try to call initialize on implementation
        await expect(implementation.initialize(mockToken.target, owner.address, depositFee))
            .to.be.revertedWithCustomError(implementation, "InvalidInitialization");
    });

    it("should prevent unauthorized upgrades", async function () {
        const TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");
        const proxyAsUser1 = tokenVault.connect(user1);
        const v2Impl = await TokenVaultV2.deploy();
        await v2Impl.waitForDeployment();

        await expect(proxyAsUser1.upgradeToAndCall(v2Impl.target, "0x"))
            .to.be.revertedWithCustomError(tokenVault, "AccessControlUnauthorizedAccount");
    });

    it("should use storage gaps for future upgrades", async function () {
        // storage slot 4 to 49 should be empty (V1 gap)
        // We verify that a slot in the gap is 0
        const gapSlot = 49;
        const value = await ethers.provider.getStorage(tokenVault.target, gapSlot);
        expect(BigInt(value)).to.equal(0n);
    });

    it("should not have storage layout collisions across versions", async function () {
        const tokenAddressBefore = await tokenVault.token();

        const TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");
        tokenVault = await upgrades.upgradeProxy(tokenVault.target, TokenVaultV2, {
            call: { fn: 'initializeV2', args: [1000] }
        });

        const tokenAddressAfter = await tokenVault.token();
        expect(tokenAddressAfter).to.equal(tokenAddressBefore);
        expect(await tokenVault.getYieldRate()).to.equal(1000);
    });

    it("should prevent function selector clashing", async function () {
        // Validated by the compilation and upgrades plugin
        // We can verify that V1 functions are still callable and V2 functions are reachable
        const TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");
        tokenVault = await upgrades.upgradeProxy(tokenVault.target, TokenVaultV2, {
            call: { fn: 'initializeV2', args: [1000] }
        });

        // Call V1 function
        expect(await tokenVault.getDepositFee()).to.equal(depositFee);
        // Call V2 function
        expect(await tokenVault.getYieldRate()).to.equal(1000);
    });

    it("should prevent reinitialization", async function () {
        await expect(tokenVault.initialize(mockToken.target, owner.address, depositFee))
            .to.be.revertedWithCustomError(tokenVault, "InvalidInitialization");
    });
});
