const hre = require("hardhat");

async function main() {
    try {
        await hre.run("compile");
        console.log("Compilation successful");
    } catch (error) {
        console.error("Compilation failed:");
        console.error(error);
    }
}

main();
