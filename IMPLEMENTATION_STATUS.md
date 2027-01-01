# Implementation and verification status

## Current Beta changes

- Routine `main` builds are labeled Beta and use increasing `0.1.2-beta.<run>` versions. Stable release publishing is behind a manual workflow option and requires an explicit version. Git tags no longer publish releases automatically.
- Server metadata writes are serialized and preserve a previous index copy. Yeek attempts recovery from a damaged index and preserves the damaged file for inspection.
- Restore and server deletion keep rollback data until their replacement metadata is saved. Backup file operations derive paths from the server and backup IDs.
- Windows batch launch, Java selection, version catalogs, RAM values, file conflicts, configuration editing, backups and Modrinth installs have additional validation and regression coverage.
- Electron renderer sandboxing, content security policy, sender checks and external link handling were tightened.
- The Studio uses a consistent illustrated surface treatment, shows server startup, protects unsaved edits and adds search and pause controls to the console.
- In-app updates check stable releases by default. The Settings switch explicitly opts into the Beta channel, and is saved locally on the device.

## Current verification

- Build, TypeScript, asset checks, continuation encryption tests, Beta numbering tests, server recovery tests and Windows lifecycle and UI regression tests passed.
- Official 1.21.1 installers for all five server software families completed without accepting the EULA. Modrinth search, plugin and mod installation and removal passed.
- Managed Java 17 and Java 16 downloads, checksums, extraction and runtime checks passed. Java 16 used the verified Azul fallback after Temurin had no package.
- Minecraft gameplay, world-save acknowledgements from real supported servers, and update recovery from an installed older app still need end-to-end testing. The live backup acknowledgement test uses a controlled Java fixture; no Minecraft EULA was accepted.

## Included in this release

- Yeek-branded login and dashboard shell, custom window controls, and server navigation.
- Persistent local server profiles for Paper, Fabric, Vanilla, Forge, and NeoForge, with saved Favorites.
- Version lookup, automatic compatible Java setup during server creation, server software installation, and per-server memory settings.
- Favorite servers cannot be deleted until unfavorited. Running servers must be stopped before deletion; the app also asks before removing local server files and backups.
- The window opens within the display work area, adapts down to 560×480, and uses pointer depth plus restrained 3D hover motion on the dashboard and server cards.
- Server process start, stop, restart, force stop, live console output and command input, log files, status, and Windows CPU/RAM sampling.
- Server properties editing and an internal file browser with search, sorting, breadcrumbs, preview, upload, download, rename, delete, and folder creation.
- Modrinth search, project and version details, compatible version filters, JAR downloads, dependency handling, removal, and Fabric `.mrpack` server-pack installation.
- Per-server backups, scheduled intervals, pre-change backups, backup history, rename, delete, and restore.
- YAML and TOML editor parsing/validation, line numbers, unsaved-change indication, save, and revert.
- `BUILD.bat`, `SETUP.bat`, dependency repair scripts, and build verification scripts.
- Each successful main build creates a versioned GitHub preview release with a direct Setup executable, updater metadata, and a block map. `BUILD.bat` remains in the repository.
- The Latest Updates section checks for releases, reports the current version, downloads available updates with progress, and offers a restart-and-install action.

These features are present in the implementation. The checks below distinguish build/startup verification from live Minecraft integration testing.

## Verified on this Windows machine

- `BUILD.bat` ran from the project folder and installed the locked npm dependencies.
- The missing-Node setup path in BUILD.bat was not exercised because Node.js was already present on the test machine.
- TypeScript checks passed.
- Electron main, preload, and renderer production builds completed.
- The build output check passed for the Electron entry files and referenced assets.
- Electron Builder created the x64 NSIS installer. `verify-installer.cjs` confirmed the installer, `release\win-unpacked\Yeek.exe`, and `resources\app.asar` exist. The Electron 45 installer is 119.9 MiB.
- The installer was silently installed into a disposable temporary folder. The installed app executable started and stayed running for an 8-second startup smoke check.
- The development app was launched and the login screen rendered.
- The installed app startup log had no `ERROR` or `FATAL` lines.
- Read-only HTTP checks to Mojang, Fabric, Paper, Forge, NeoForge, and Modrinth returned HTTP 200.
- YAML/TOML parser smoke checks accepted valid examples, and the YAML parser rejected malformed input.
- GitHub Actions runs 4 and 5 passed Windows packaging and published direct Setup executables. The public `v0.1.1-preview.5` release includes `latest.yml` and a block map; the workflow retains a 30-day Actions artifact.
- The updater package and UI passed TypeScript checks. A packaged NSIS installer was created, and its `latest.yml` file names the same normalized installer asset that the release workflow uploads.
- Electron 45.8.3 packaged successfully as a local `0.1.1-preview.6` build. Installer verification found the Windows executable and `app.asar`; a packaged app startup check stayed open for 8 seconds and its updater reached the public GitHub feed.
- The packaged UI was checked at 1672×941, 1280×720, 850×600, and 560×480 with no horizontal overflow in the page scroll area. Tests confirmed favorite controls, migration of a legacy server without a favorite field, saved favorite state, rejection of favorite deletion, and deletion after unfavoriting.
- Pointer tests confirmed 3D server-card hover motion and the dashboard hero’s parallax response.
- `npm audit` reports zero known vulnerabilities in the locked dependency tree.
- A simulated preview version (`0.1.1-preview.77`) packaged successfully and generated update metadata with the matching installer name. The version files were reset to the stable base version after that check.

## Not live-tested

The following need a real server workflow, network access to their upstream services, and/or deliberate user actions. They were not exercised end-to-end in this run:

- Downloading Java and installing/launching a Paper, Fabric, Vanilla, Forge, or NeoForge server.
- Live Minecraft console commands, process shutdown, and performance readings.
- Modrinth project browsing and downloads, dependency installation, and importing a real Fabric server pack.
- File upload/download and server file edits through the running UI.
- Automatic backups, scheduled backups, backup restore, and compatibility with a populated world.
- YAML/TOML editing through the running UI and every navigation path.
- The Minecraft EULA acceptance flow. The app requires the user to review and accept the EULA before starting a server; it was not accepted during testing.
- Downloading an actual Java runtime while creating a server and installing/starting a real Minecraft server. The app checks for a compatible installed runtime and downloads the matching Temurin runtime if none is found, but that download path still needs a live test.
- Receiving an available update from an older installed version, downloading it with the UI progress bar, and installing it after restart. The packaged app reached the public feed, but this update path still needs an end-to-end test.

The app build and installer passed. The items above are implemented paths, but this report does not claim their live service behavior was verified.

## Known limitations

- Download and installation of an update have not been live-verified from an older installed app. The updater uses the public GitHub release feed without embedding a shared token; install the latest Setup manually if an update check fails.
- Older preview installs cannot use the new channel switch until they install a build that contains it once; their existing updater remains on the legacy preview channel.
- This release is unsigned; Windows may display an unknown-publisher notice.
- Minecraft and Modrinth operations require network access. Upstream versions, artifacts, and availability can change.
- Forge/NeoForge installers, automatic Java downloads, and real-world backup restoration still need a dedicated server test before relying on them for important worlds.

