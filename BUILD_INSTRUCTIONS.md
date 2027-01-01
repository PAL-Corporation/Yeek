# Windows build and install guide

## Install Yeek

1. Extract `Yeek-Complete-Windows-Release.zip`.
2. Double-click `SETUP.bat`.
3. Follow the installer prompts. The app will be installed for your Windows account.

You can also open `release\Yeek-Setup-<version>.exe` directly. This build is unsigned, so Windows may display an unknown-publisher notice.

## Build Yeek from source

1. Extract the ZIP to a folder where your account can create files.
2. Make sure the computer is connected to the internet for the first build.
3. Double-click `BUILD.bat`.
4. Wait for the script to finish. It prints the exact path to the installer.

The script checks Node.js and npm. If needed, it tries to install Node.js with winget; if that is not available, it downloads the official Node.js 22 LTS ZIP into `%LOCALAPPDATA%\YeekTools\node`. It then installs dependencies (including development tools), checks TypeScript, builds the app, packages a 64-bit Windows installer, and verifies that the installer and packaged app files exist.

If Windows Package Manager asks for elevated permission and is declined or unavailable, the script tries its per-user portable Node.js fallback. A network connection is required for any missing Node.js runtime or npm package.

## Install prerequisites manually

For development outside `BUILD.bat`, install Node.js 22.12 or newer for Windows x64. npm is included with Node.js. Then open a terminal in the project folder and run:

```bat
npm ci
npm run dev
```

To create the installer manually:

```bat
npm run typecheck
npm run package:win
```

## Where files are written

- Built installer: `release\Yeek-Setup-<version>.exe`
- Build checks: `verify-build.cjs` and `verify-installer.cjs`
- Yeek server data, configuration, console logs, Java runtimes, and backups: Electron's per-user application data directory

## Download the current GitHub Beta

The [Yeek builds](https://github.com/yeekdev/Yeek/releases) provide each `Yeek-Setup-<version>.exe` installer directly. The repository is public, so downloads do not require GitHub sign-in. GitHub Actions also keeps a 30-day artifact for each successful Beta build. Stable releases require an explicitly requested version and a manual workflow run.

For tested and untested items, see [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).
