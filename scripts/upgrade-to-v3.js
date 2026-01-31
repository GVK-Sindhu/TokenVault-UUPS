const { ethers, upgrades } = require("hardhat");
const fs = require("fs");

async function main() {
    if (!fs.existsSync("deployment-info.json")) {
        throw new Error("deployment-info.json not found. Run deploy-v1.js first.");
    }

    const deploymentInfo = JSON.parse(fs.readFileSync("deployment-info.json"));
    const proxyAddress = deploymentInfo.proxy;

    console.log("Upgrading TokenVault at:", proxyAddress);

    const TokenVaultV3 = await ethers.getContractFactory("TokenVaultV3");

    // Upgrade to V3 and call initializeV3
    const withdrawalDelay = 60 * 60 * 24; // 1 day

    const tokenVault = await upgrades.upgradeProxy(proxyAddress, TokenVaultV3, {
        call: { fn: 'initializeV3', args: [withdrawalDelay] }
    });

    await tokenVault.waitForDeployment();

    console.log("TokenVault upgraded to V3");
    console.log("Withdrawal Delay set to:", await tokenVault.getWithdrawalDelay());
    console.log("Implementation Version:", await tokenVault.getImplementationVersion());
}

main()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error(error);
        process.exit(1);
    });
