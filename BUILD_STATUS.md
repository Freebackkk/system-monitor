# v0.2.0 verification status

- PASS: npm install; npm dependency lock generated.
- PASS: TypeScript validation and production Vite build.
- PASS: five automated release configuration tests (signed metadata shape, wrong tag, absent key, invalid repository, prerelease rejection).
- PASS: Tauri base config validated against installed CLI JSON schema.
- PASS: YAML parsed for both GitHub workflows.
- PASS: v0.1.0 native Rust compilation and Windows NSIS build in GitHub Actions CI #1.
- NOT VERIFIED: v0.2.0 native Rust compilation and Windows NSIS installer until this branch CI runs.
- NOT VERIFIED: two-version in-app update, real Windows hardware metrics, installer restart and settings survival. Requires actual Windows VM/PC and signed release secrets.
- Browser preview screenshot not available: the local Chromium executable is missing. No screenshot is presented as proof.
- GitHub repository has not yet been created/authorized; no remote commit or published release was made.

No generated signing private key is included. Release generation fails when signing key or public-key variable is missing. The first signed release must be installed before automatic updating is available.
