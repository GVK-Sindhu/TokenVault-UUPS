const { ethers, upgrades } = require("hardhat");
const fs = require("fs");

async function main() {
    if (!fs.existsSync("deployment-info.json")) {
        throw new Error("deployment-info.json not found. Run deploy-v1.js first.");
    }

    const deploymentInfo = JSON.parse(fs.readFileSync("deployment-info.json"));
    const proxyAddress = deploymentInfo.proxy;

    console.log("Upgrading TokenVault at:", proxyAddress);

    const TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");

    // Upgrade to V2 and call initializeV2
    const yieldRate = 1000; // 10%

    const tokenVault = await upgrades.upgradeProxy(proxyAddress, TokenVaultV2, {
        call: { fn: 'initializeV2', args: [yieldRate] }
    });

    await tokenVault.waitForDeployment();

    console.log("TokenVault upgraded to V2");
    console.log("Yield Rate set to:", await tokenVault.getYieldRate());
    console.log("Implementation Version:", await tokenVault.getImplementationVersion());
}

main()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error(error);
        process.exit(1);
    });
