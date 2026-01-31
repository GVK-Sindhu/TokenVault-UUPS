const { ethers, upgrades } = require("hardhat");
const fs = require("fs");

async function main() {
    const [deployer] = await ethers.getSigners();
    console.log("Deploying contracts with the account:", deployer.address);

    // 1. Deploy Mock Token first (for demo purposes)
    const MockERC20 = await ethers.getContractFactory("MockERC20");
    const mockToken = await MockERC20.deploy("Mock Token", "MCK");
    await mockToken.waitForDeployment();
    console.log("MockToken deployed to:", mockToken.target);

    // 2. Deploy TokenVaultV1
    const TokenVaultV1 = await ethers.getContractFactory("TokenVaultV1");
    const depositFee = 500; // 5%

    const tokenVault = await upgrades.deployProxy(TokenVaultV1, [mockToken.target, deployer.address, depositFee], { initializer: 'initialize' });
    await tokenVault.waitForDeployment();
    console.log("TokenVaultV1 deployed to:", tokenVault.target);

    // Save info for upgrade scripts
    const deploymentInfo = {
        proxy: tokenVault.target,
        token: mockToken.target,
        network: network.name
    };

    fs.writeFileSync("deployment-info.json", JSON.stringify(deploymentInfo, null, 2));
}

main()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error(error);
        process.exit(1);
    });
