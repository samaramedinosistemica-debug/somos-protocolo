# AGENTS.md

- Preserve the SOMOS Protocol monorepo architecture and component boundaries. Why: frontend changes must remain compatible with the official repository.
- Keep root package.json workspaces targeting apps/somos-app, root bun.lock, dev on port 8080, build/build:dev output in root dist/, and root tsconfig.json extending apps/somos-app. Why: dependency installation and project checks run from the repository root.
- Limit implementation changes to apps/somos-app; do not edit programs/, services/, or firmware/. Why: those modules belong to other team members and require separate validation environments.
- Publish unlock-only lifecycle events from the transaction client to App without changing mobile callback contracts; retain signature and blockhash validity separately from acknowledged submission so uncertain RPC outcomes cannot enable duplicate unlocks.
