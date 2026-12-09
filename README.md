# StudioPhone R32.10 — Correction release candidate

Single React/TypeScript/Vite project. See `R32.10-REPORT.txt` for changes, test scope and outstanding blockers. Earlier reports are organized in `docs/release-history/`.

Requires Node.js 22.12+ and working access to the npm registry:

```sh
npm ci
npm run test:source
node scripts/test-r327.cjs
node scripts/test-r328.cjs
node scripts/test-r329.cjs
npm run lint
npm run build
npm run dev
```

This is a local frontend preview, not the live R14 backend. Email, SMS, WhatsApp and Bluetooth provider connections are not live. Scanner UI was refined; the extraction services remain unchanged. PDF viewer limitations and blocked full-build checks are documented in the release report. Mock data stays in optional separate modules in `src/data`. The existing R32 storage namespace is retained so saved leads, drafts and settings are not discarded on update. Older preferences are validated before being loaded. No standalone build is included.

Browser fixture tests in `scripts/` use Python Playwright and Chromium. They do not mount the full React app. `npm run build:standalone` is an optional build from the same source; it also requires the real dependencies.
