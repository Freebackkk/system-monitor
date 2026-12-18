# System Monitor v0.4.0

Moderný lokálny monitor systému pre Windows 10/11 x64. Tauri 2, React, TypeScript, Rust. Slovenčina / English.

## Vývoj / Development

Windows prerequisites: Node.js 24 LTS, Rust stable (MSVC), Visual Studio Build Tools with Desktop development with C++, WebView2 Runtime. See [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

```powershell
npm ci
npm test
npm run build
npm run tauri dev
```

Local test installer (updater disabled): `npm run tauri build -- --bundles nsis`. Browser-only preview: `npm run dev` (no fake hardware data). Native metrics only in Tauri. Actual native Windows build must be verified via CI or on Windows.

For a CI test installer, open the successful run under [Actions](https://github.com/Freebackkk/system-monitor/actions), then download its Windows test artifact and extract the EXE. These unsigned builds are for manual testing, not automatic updates or production releases.

## First signed release (one-time setup)

The public `Freebackkk/system-monitor` repository is already initialized. When ready, generate signing keys on your trusted computer, outside the repo:

```powershell
npm.cmd ci
npm.cmd run tauri signer generate -- -w "$env:USERPROFILE\system-monitor-signing.key"
```

Keep the private key and its password safely backed up. DO NOT post them in chat or commit them. In GitHub repo Settings → Secrets and variables → Actions:
- Variable: `TAURI_UPDATER_PUBLIC_KEY` = complete contents of generated .pub file.
- Secret: `TAURI_SIGNING_PRIVATE_KEY` = complete contents of private key file.
- Secret: `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` = key password (if set).

Allow GitHub Actions to create releases. Update signatures are not Windows Authenticode signatures: Windows SmartScreen may still warn on unsigned installers. Do not bypass untrusted software warnings.

After CI passes and you approve release, ensure your chosen version is on main, then create its matching tag (example for 0.2.0):
```powershell
git tag v0.2.0
git push origin v0.2.0
```

Workflow builds NSIS x64 for current user and creates a draft. It validates latest.json before publishing stable release. Download the first installer from Releases and install. The release includes the trusted updater public key and endpoint; a local unsigned development installer does NOT auto-update.

## Future releases

1. Change version in package.json / package-lock.json / src-tauri/Cargo.toml / tauri.conf.json. Update CHANGELOG.md.
2. Merge reviewed code into main after CI passes.
3. Tag matching stable version, e.g. v0.1.1, push tag. Workflow signs and publishes.
4. App checks at launch, every 30 minutes and when connectivity returns. Default auto-install with passive installer. Manual confirmation mode available; off disables automatic polling but manual checks remain possible. Settings persist locally. A failed check is recoverable; no credentials are embedded in client. No automatic rollback or downgrade support in v0.1.0.
5. Test installed v0.1.0 → v0.1.1 in a Windows VM. Verify settings retained, no invalid signatures accepted, network failure recoverable, new instance starts. Do not approve production distribution until smoke-tested.

## Current limitations

CPU and RAM monitoring includes total and per-core CPU usage, frequency, core counts, available memory and swap. GPU monitoring enumerates hardware adapters through DXGI and reads WMI GPU performance counters: busiest-engine utilization, dedicated and shared memory usage and capacity. The GPU worker samples independently about every 3 seconds, supports multiple GPUs by adapter LUID, and reports unavailable counters rather than synthetic measurements. Storage reports local and removable logical volumes (drive letters), capacity, used/free space, file system, per-volume read/write rates and active time from Windows WMI, with short transfer history. Physical drive models, SSD/HDD identification, SMART health, network, GPU temperature/clock speeds and long-term logging are not implemented. History is session-local. The initial Windows CI build passed, but real hardware readings and the installer still need a Windows smoke test. The first signed public release needs signing-key setup. Keep the repository public for the unauthenticated release endpoint; a private repository requires a separate public update distribution endpoint.

No external metrics telemetry. License not yet selected; public visibility is not an open-source license.

## Startup troubleshooting

Unsigned builds do not initialize the updater plugin. If the application exits on startup, open `%LOCALAPPDATA%\System Monitor\startup.log` and inspect the local diagnostic output. No data is sent remotely.
