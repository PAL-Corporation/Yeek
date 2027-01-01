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

Every push to `main` creates a GitHub **Beta** build with a version such as `0.1.2-beta.13`, a directly downloadable Setup installer and updater metadata. Stable releases only publish when an owner manually starts the workflow, selects the stable release option and provides its version. Release tags do not trigger automatic publishing. The in-app updater checks stable releases by default; enable **Beta updates** in Settings to receive early Beta builds. The Latest Updates section shows download progress and offers to install a downloaded update. Older preview installs need a current installer once to get the new channel setting. GitHub Actions also keeps a 30-day installer artifact. See the [Yeek builds and releases](https://github.com/PAL-Corporation/Yeek/releases).

See [BUILD_INSTRUCTIONS.md](BUILD_INSTRUCTIONS.md) and [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) for details and test limits.

## Development commands

Run these from the project folder after installing Node.js 22.12 or newer:

```bat
npm run dev
npm run typecheck
npm run package:win
```

Yeek stores server files, settings, logs, Java runtimes, and backups under Electron's per-user application data folder.

