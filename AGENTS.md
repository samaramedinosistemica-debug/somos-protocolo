# AGENTS.md

- This project is a verbatim copy of the SOMOS Protocol monorepo (github.com/josemichaelsilva-web/somos-protocol, branch feat/frontend). Keep its original architecture; do not port to TanStack/Lovable template. Why: user exports changes back to the official repo.
- Lovable-specific additions: root package.json "workspaces": ["apps/somos-app"] + root bun.lock (so a root install provides the app deps for typecheck), scripts (dev on port 8080, build/build:dev output to root dist/) and root tsconfig.json extending apps/somos-app. Why: the preview and platform checks run from the repo root.
- programs/, services/, firmware/ cannot be built or run in the Lovable sandbox; edits there are unverified.
- Publish unlock-only lifecycle events from the transaction client to App without changing mobile callback contracts; retain signature and blockhash validity separately from acknowledged submission so uncertain RPC outcomes cannot enable duplicate unlocks.
