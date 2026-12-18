# v0.2.0 verification status

- PASS: npm install; npm dependency lock generated.
- PASS: TypeScript validation and production Vite build.
- PASS: five automated release configuration tests (signed metadata shape, wrong tag, absent key, invalid repository, prerelease rejection).
- PASS: Tauri base config validated against installed CLI JSON schema.
- PASS: YAML parsed for both GitHub workflows.
- PASS: v0.1.0 native Rust compilation and Windows NSIS build in GitHub Actions CI #1.
- PASS: first v0.2.0 commit compiled and built Windows NSIS in GitHub Actions CI #2. The follow-up frequency refresh and artifact export require another CI run.
- NOT VERIFIED: two-version in-app update, real Windows hardware metrics, installer restart and settings survival. Requires actual Windows VM/PC and signed release secrets.
- Browser preview screenshot not available: the local Chromium executable is missing. No screenshot is presented as proof.
- GitHub repository and PR #1 exist; no signed release has been published.

No generated signing private key is included. Release generation fails when signing key or public-key variable is missing. The first signed release must be installed before automatic updating is available.
