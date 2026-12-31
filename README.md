# Yeek for Windows

Yeek is a local desktop app for managing Minecraft servers. The Windows installer is in `release/` when included in a release ZIP.

## Install the packaged app

1. Extract the ZIP.
2. Double-click `SETUP.bat`, or launch the current `release\Yeek-Setup-<version>.exe` directly.
3. Follow the Windows installer prompts.

The installer is currently unsigned. Windows may show an unknown-publisher notice.

## Build the Windows installer

1. Extract the ZIP to a folder you can write to.
2. Double-click `BUILD.bat`.
3. Wait for the checks and packaging to finish. The installer is written to `release\Yeek-Setup-<version>.exe`.

`BUILD.bat` checks for Node.js 22.12+ and npm, tries winget when needed, then falls back to a per-user portable Node.js 22 LTS download. It installs project and development dependencies, runs TypeScript checks, builds Yeek, packages the x64 installer, and checks the resulting files. Internet access is needed when a runtime or package is missing.

Every push to `main` creates a versioned preview GitHub Release with the direct `Yeek-Setup-<version>.exe` download and update metadata. The Latest Updates section checks releases, shows download progress, and offers to install a downloaded update. The repository is public, so release downloads and update checks do not require GitHub sign-in. The update check, download, and install flow still needs an end-to-end test from an installed older version. Version tags and the manual publish option create stable GitHub Releases with the installer attached directly; the source repository retains `BUILD.bat` for rebuilding. The Actions run also keeps a 30-day installer artifact for troubleshooting. See the [Yeek releases](https://github.com/yeekdev/Yeek/releases).

See [BUILD_INSTRUCTIONS.md](BUILD_INSTRUCTIONS.md) and [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) for details and test limits.

## Development commands

Run these from the project folder after installing Node.js 22.12 or newer:

```bat
npm run dev
npm run typecheck
npm run package:win
```

Yeek stores server files, settings, logs, Java runtimes, and backups under Electron's per-user application data folder.

