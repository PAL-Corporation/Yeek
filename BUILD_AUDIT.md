# Yeek build audit

## Build contract

- Electron main process: `out/main/main.js`
- Preload bridge: `out/preload/preload.js`
- Renderer: `out/renderer/index.html`
- Windows target: x64 NSIS installer in `release/`

`clean-build.cjs` clears stale output before compilation. `verify-build.cjs` checks the main/preload/renderer outputs and renderer-referenced assets. `verify-installer.cjs` checks the installer signature/header, installed app executable, and `resources/app.asar`.

## Verified build

The Windows `BUILD.bat` completed on this machine:

- Locked npm dependencies installed.
- TypeScript checks passed.
- Production Electron main, preload, and renderer builds passed.
- Build output validation passed.
- Electron Builder produced `release\Yeek Setup 0.1.0.exe` (about 81.6 MB).
- Installer verification passed and found `release\win-unpacked\Yeek.exe` and `release\win-unpacked\resources\app.asar`.
- A silent install into a disposable temporary folder succeeded; the installed app stayed running through an 8-second startup smoke test.

## Remaining verification limits

A successful package/startup check does not verify live Minecraft downloads, Java provisioning, server lifecycle, Modrinth downloads, file operations, or backup integrity. Those paths are listed as not live-tested in `IMPLEMENTATION_STATUS.md`. The installer is unsigned, and Electron Builder used its default Electron icon.
