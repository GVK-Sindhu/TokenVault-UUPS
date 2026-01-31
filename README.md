# Upgradeable TokenVault (UUPS)

This project implements a production-grade upgradeable smart contract system using the UUPS (Universal Upgradeable Proxy Standard) pattern. It features a robust upgrade lifecycle (V1 -> V2 -> V3) with preservation of state, complex access control, and security best practices.

## Installation and Setup

1. **Install Dependencies**
   ```bash
   npm install
   ```

2. **Compile Contracts**
   ```bash
   npx hardhat compile
   ```

3. **Run Tests**
   ```bash
   ```
   npx hardhat test
   ```
   **Note**: Test coverage focuses on critical upgrade paths, access control, and state preservation across versions.

## Security Considerations

- All implementation contracts disable initializers using `_disableInitializers()` to prevent direct initialization attacks.
- UUPS upgrades are restricted via `UPGRADER_ROLE` and enforced through `_authorizeUpgrade`.
- Storage layout follows an append-only strategy with explicit gaps to prevent storage collisions.
- External entry points follow checks-effects-interactions where applicable.
- Emergency withdrawal logic preserves internal accounting by delegating to parent `_withdraw` logic.

## Events

The system emits events for critical state changes including:
- Deposits and withdrawals
- Yield claims
- Pausing/unpausing deposits
- Upgrade-related configuration changes

These events support off-chain indexing and monitoring in production environments.

## Deployment and Upgrades

Scripts are provided to handle the full lifecycle.

1. **Deploy V1**
   ```bash
   npx hardhat run scripts/deploy-v1.js --network localhost
   ```
   This deploys the mocked token, the implementation, and the proxy. It saves the deployment info to `deployment-info.json`.

2. **Upgrade to V2**
   ```bash
   npx hardhat run scripts/upgrade-to-v2.js --network localhost
   ```
   Upgrades the proxy to V2 implementation and initializes V2 settings (Yield Rate).

3. **Upgrade to V3**
   ```bash
   npx hardhat run scripts/upgrade-to-v3.js --network localhost
   ```
   Upgrades to V3 and initializes V3 settings (Withdrawal Delay).

## Storage Layout Strategy

To ensure safe upgrades without storage collisions, we adhere to the **Append-Only with Gaps** strategy:
- **Inheritance**: Each version inherits the previous version's contract (e.g., `TokenVaultV2 is TokenVaultV1`).
- **Storage Gaps**: Each implementation contract declares a fixed-size storage gap (`uint256[N] __gap`) at the end of its storage layout.
  - V1 reserves 50 slots total (4 used, 46 gap).
  - V2 reserves 50 slots total (2 used, 48 gap).
  - V3 reserves 50 slots total (2 used, 48 gap).
- **New Variables**: New state variables are always added *after* the previous version's variables (due to inheritance order) and before the new gap.

This alignment ensures compatibility even if OpenZeppelin base contracts introduce additional storage variables in future versions.

## Access Control Design

We use `AccessControlUpgradeable` for granular permission management:
- **DEFAULT_ADMIN_ROLE**: Grants/Revokes other roles. Assigned to the deployer in `initialize`.
- **UPGRADER_ROLE**: Required to authorize UUPS upgrades (`_authorizeUpgrade`). This prevents unauthorized implementation updates.
- **PAUSER_ROLE**: Introduced in V2. Allows pausing/unpausing deposits. Separation of duties ensures day-to-day operations (pausing) don't require admin privileges.

## Known Limitations / Design Decisions

- **Internal Function Pattern**: `deposit` and `withdraw` logic is implemented in internal virtual functions (`_deposit`, `_withdraw`). This allows child contracts to override behavior (like V2 adding yield logic) while safely invoking parent logic, and avoids Solidity's limitation on calling `super` for external functions.
- **Yield Calculation**: V2 yield is simple interest based on `balance * rate * time`. It does not auto-compound. To prevent gaming, checking points are updated on every balance change.
- **Emergency Withdraw (V3)**: Bypasses the withdrawal delay but does *not* bypass the internal state update (balance reduction). It utilizes `super._withdraw` to ensure accounting remains consistent.

