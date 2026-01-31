# Submission Questionnaire

### 1. Implementation Approach
**Q: Why did you choose the UUPS pattern over Transparent Proxy?**
A: I chose UUPS (Universal Upgradeable Proxy Standard) for its gas efficiency and simplified architecture. The upgrade logic resides in the implementation contract allows for removing upgradeability in future versions if desired, and typically saves gas on every function call compared to Transparent Proxies which require an Admin slot check.

### 2. Design Decisions
**Q: How did you handle the "Internal Function Pattern" for overrides?**
A: Since Solidity does not support `super` calls for `external` functions, and `TokenVault` required external interfaces, I refactored the core logic into internal virtual functions (`_deposit`, `_withdraw`). This allowed V2 and V3 to override the logic, add hooks (like yield claiming), and still call `super._deposit`/`super._withdraw` to execute the base logic correctly.

**Q: How is storage collision preventing ensured?**
A: I utilized explicit storage gaps (`__gap`) in every contract version. Each contract reserves a fixed chunk of storage (50 slots) for its own variables. When new variables are added in an upgrade, they take up slots from the "free" space before the gap, or theoretically reduce the gap size if modifying the file directly (though with inheritance, we simply start a new segment). By strictly appending variables via inheritance and using gaps, layout alignment is preserved.

### 3. Security Considerations
**Q: What measures prevent initialization attacks?**
A: Implementation contracts contain a constructor calling `_disableInitializers()`, locking the implementation instance forever. The proxy interacts via `initialize()`, which is protected by the `initializer` modifier. Multi-step upgrades (V2, V3) use `reinitializer(version)` to ensure initialization runs exactly once for each version update.

**Q: How are authorized upgrades enforced?**
A: The `_authorizeUpgrade` function is overridden in `TokenVaultV1` and protected by `onlyRole(UPGRADER_ROLE)`. This ensures that only an account with the specific upgrader permission can point the proxy to a new implementation address.
