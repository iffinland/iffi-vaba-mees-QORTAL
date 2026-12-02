# iffi vaba mees (Qortal qApp)

Personal website and Q-App on the Qortal Data Network (QDN). Vite + React, HashRouter.
The production build goes to `dist/` and is packaged as the Qortal app ZIP.

## Reference
- PROJECT_ROADMAP.md: decisions, QDN identifier prefixes, feature status. Check it before changing features or data formats.
- agents/qortal-runtime-performance-rules.md: read before changing data loading, QDN readiness, or UI states.
- README.md: user-facing features and the download process.

## Commands
- Install: `npm ci` (Node.js 22.12 or later)
- Dev server: `npm run dev`
- Checks before committing: `npm run lint`, `node --test tests/gallery-publishing.test.mjs`, `npm run build`

## Code rules
- Code, comments, commit messages, and docs are in English. Talk to the owner in Estonian.
- Owner-only publishing controls appear only for the Qortal name `iffi vaba mees`.
- Keep QDN identifier prefixes from PROJECT_ROADMAP.md.
- Sanitize rich text before rendering.
- Keep Qortal and QDN calls in service or helper files, not in components.
- Treat QDN resources as asynchronous: show a loading or fallback state instead of a blank page.

## Git
- Work on a branch named `fix/<short-description>` or `feat/<short-description>`.
- Ask before pushing to `main`.
- Commit messages: short imperative English summary.
- Never commit `.env` files, keys, or secrets.

## Releases
- Do not change the download URL in README.md.
- After the owner approves the runtime behavior, update `downloads/iffi-vaba-mees-latest.zip` in the same commit as the source changes, and add a CHANGELOG.md entry.
- The ZIP must contain `index.html` at its root.

## Testing limits
- QDN publishing and wallet payments need a running Qortal client. If you cannot verify them, say so explicitly rather than claiming success.
