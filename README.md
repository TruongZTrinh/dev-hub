# Dev Hub

Local workspace browser and explicit development-task launcher. Developed by TPT.

Windows preview: `artifacts/windows/dev-hub-0.1.0-win32-x64/DevHub.exe`. Keep the entire folder together. Opening the app requires no development server or separate Node installation. Running project scripts requires that project's local Node/pnpm toolchain. If your parent terminal defines `ELECTRON_RUN_AS_NODE`, remove it before launching Electron.

Choose a trusted workspace, browse discovered Node/Electron/React/Next/Expo projects, search or favorite them, inspect real manifests and allowlisted documentation, copy a small project-context template, and open folders, installed supported IDEs or a terminal. Dev/build/test/typecheck scripts require native confirmation showing their current body and directory. Stop controls target only tasks started by Dev Hub. Git status requires its own approval; discovery reads Git metadata without running Git.

The provisional code symbol is original and has not been approved as a product icon. No agent control, remote command execution, automatic installation or public publishing is included.

## Develop

Use Node 22 and pnpm 10.23.0 on Windows:

```powershell
pnpm install --frozen-lockfile
pnpm exec install-electron
pnpm typecheck
pnpm test
pnpm build
Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
pnpm start
node scripts/verify-electron.mjs
pnpm package:preview
```

Packaging refuses to replace an existing version. [Validation](docs/VALIDATION.md), [architecture](docs/ARCHITECTURE.md), [remaining work](docs/BACKLOG.md), [artifact hashes](docs/windows-preview.json).
