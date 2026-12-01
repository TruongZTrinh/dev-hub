import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
const root = process.cwd();
const metadata = JSON.parse(await fs.readFile("package.json", "utf8"));
const directory = path.join(
  root,
  `artifacts/windows/dev-hub-${metadata.version}-win32-x64`,
);
try {
  await fs.access(directory);
  throw Error("Preserve the existing artifact; select a new version.");
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
await fs.mkdir(path.dirname(directory), { recursive: true });
await fs.cp(path.join(root, "node_modules/electron/dist"), directory, {
  recursive: true,
});
await fs.rename(
  path.join(directory, "electron.exe"),
  path.join(directory, "DevHub.exe"),
);
const app = path.join(directory, "resources/app");
await fs.mkdir(app, { recursive: true });
await fs.cp(path.join(root, "dist"), path.join(app, "dist"), {
  recursive: true,
});
await fs.writeFile(
  path.join(app, "package.json"),
  JSON.stringify(
    {
      name: metadata.name,
      productName: "Dev Hub",
      version: metadata.version,
      type: "module",
      main: metadata.main,
      author: "TPT",
      private: true,
    },
    null,
    2,
  ),
);
const files = {};
async function inspect(folder) {
  for (const item of await fs.readdir(folder, { withFileTypes: true })) {
    const target = path.join(folder, item.name);
    if (item.isDirectory()) await inspect(target);
    else
      files[path.relative(directory, target).replaceAll("\\", "/")] =
        createHash("sha256")
          .update(await fs.readFile(target))
          .digest("hex");
  }
}
await inspect(app);
await fs.writeFile(
  "docs/windows-preview.json",
  JSON.stringify(
    {
      version: metadata.version,
      platform: "win32-x64",
      path: path.relative(root, directory),
      exeSha256: createHash("sha256")
        .update(await fs.readFile(path.join(directory, "DevHub.exe")))
        .digest("hex"),
      appFilesSha256: files,
      signing: "bundled Electron runtime; no owner Authenticode signing",
      requiresNodeInstallationToOpen: false,
      requiresDevServer: false,
      taskToolchain:
        "Approved project scripts require the project's local Node/pnpm/tools.",
      sourceCommit: null,
    },
    null,
    2,
  ),
);
console.log(directory);
