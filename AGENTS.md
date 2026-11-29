# AGENTS.md

- This project is a verbatim copy of the SOMOS Protocol monorepo (github.com/josemichaelsilva-web/somos-protocol, branch feat/frontend). Keep its original architecture; do not port to TanStack/Lovable template. Why: user exports changes back to the official repo.
- The root `dev` script is the only Lovable-specific addition: it serves apps/somos-app with Vite on port 8080 for the preview. Why: preview needs a dev server on 8080.
- programs/, services/, firmware/ cannot be built or run in the Lovable sandbox; edits there are unverified.
