# Dev Hub

<img src="docs/assets/dev-hub-icon.png" width="88" height="88" alt="Dev Hub product icon" />

An explicit, local workspace browser and development-task launcher for Windows. Developed by TPT.

Choose a trusted workspace, inspect projects and launch approved development tasks without turning the renderer into a shell.

[Productivity Suite](https://github.com/TruongZTrinh/productivity-suite) · [Architecture](docs/ARCHITECTURE.md) · [Validation](docs/VALIDATION.md) · [Remaining work](docs/BACKLOG.md)

## Actual application preview

![Actual Dev Hub Windows interface with synthetic QA data](docs/screenshots/workspace-light-1440.png)

The screenshot is an actual Electron capture using synthetic data. Narrow screenshots in docs/screenshots show a resized Windows window, not an Android application. The owner-provided product icon above is for this README; the existing native executable icon has not been changed.

## What the preview does

Windows preview: `artifacts/windows/dev-hub-0.1.0-win32-x64/DevHub.exe`. Keep the entire folder together. Opening the app requires no development server or separate Node installation. Running project scripts requires that project's local Node/pnpm toolchain. If your parent terminal defines `ELECTRON_RUN_AS_NODE`, remove it before launching Electron.

Choose a trusted workspace, browse discovered Node/Electron/React/Next/Expo projects, search or favorite them, inspect real manifests and allowlisted documentation, copy a small project-context template, and open folders, installed supported IDEs or a terminal. Dev/build/test/typecheck scripts require native confirmation showing their current body and directory. Stop controls target only tasks started by Dev Hub. Git status requires its own approval; discovery reads Git metadata without running Git.


## Engineering decisions

Bounded project discovery, canonical path validation, indexed IPC, current-script native confirmation and owned child-process management. The renderer receives project/template IDs instead of arbitrary commands. Git status is an explicit trusted-project action, and stopping targets only processes started by Dev Hub.

## Privacy and moving computers

Workspace metadata stores authorized roots, favorites and recent project identifiers. Do not select untrusted projects: their scripts are executable code. Script output redaction is best effort; avoid scripts that print secrets.

## Clone and develop

Use Windows, Node.js 22 and pnpm 10.23.0. Git source can be cloned independently of the other apps:

~~~powershell
git clone https://github.com/TruongZTrinh/dev-hub.git DevHub
cd DevHub
pnpm.cmd install --frozen-lockfile
pnpm.cmd exec install-electron
pnpm.cmd typecheck
pnpm.cmd test
pnpm.cmd build
Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
pnpm.cmd start
~~~

Run synthetic Electron workflows with `node scripts/verify-electron.mjs`. They use isolated QA data and a clipboard stub, not personal projects or clipboard content. Generate a versioned portable folder with `pnpm.cmd package:preview`; packaging refuses to replace an existing version. Keep the complete runtime folder together.

The clone does not contain node_modules, generated builds, packaged executables or personal app data. Existing local preview artifacts and their [hash receipt](docs/windows-preview.json) are preserved. No binary release or installer is published by this source upload.

## Validation and current limits

Historical Windows validation recorded nine unit/fixture tests, strict types, a production build and actual Electron workflows. Six light/dark rendered states at 360/768/1440px were checked with axe. See [the validation record](docs/VALIDATION.md) for scope; these are not physical-device or assistive-technology certification claims. A Windows GitHub Actions workflow runs install, types, tests, build and the Electron harness; see Actions for current remote results.

Development preview. Real IDE/terminal launch, clean-machine toolchain detection, packaged executable startup and long-lived/detached process behavior still need owner acceptance. Dev Hub does not supervise external IDE/agent tasks, enforce external edit conflicts or execute agents automatically.

Source availability does not imply an audited production release or a reuse license. Review repository licensing and bundled third-party notices before redistribution.
