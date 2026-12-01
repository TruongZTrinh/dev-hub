import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  protocol,
  net,
  session,
  shell,
  clipboard,
} from "electron";
import fs, { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import { ProjectService } from "./projects.js";
import { contained, redactOutput, templates } from "./domain.js";
import { pnpmTool, portUnavailable, TaskRunner } from "./tasks.js";
import type { Template, Workspace } from "./contracts.js";
const execute = promisify(execFile);
const directory = path.dirname(fileURLToPath(import.meta.url));
protocol.registerSchemesAsPrivileged([
  {
    scheme: "app",
    privileges: { standard: true, secure: true, supportFetchAPI: true },
  },
]);
app.setName("Dev Hub");
app.setAppUserModelId("tpt.devhub");
if (!app.isPackaged && process.env.DEV_HUB_TEST_DATA) {
  const target = path.resolve(process.env.DEV_HUB_TEST_DATA);
  if (!contained(path.join(app.getAppPath(), ".test-runtime"), target))
    throw Error("Invalid test storage directory.");
  mkdirSync(target, { recursive: true });
  app.setPath("userData", target);
}
async function start() {
  const projects = new ProjectService(
    path.join(app.getPath("userData"), "workspace-v1.json"),
  );
  await projects.restore();
  const runner = new TaskRunner(await pnpmTool());
  const editorPaths: Record<string, string> = {
    vscode: path.join(
      process.env.LOCALAPPDATA ?? "",
      "Programs/Microsoft VS Code/Code.exe",
    ),
    antigravity: path.join(
      process.env.LOCALAPPDATA ?? "",
      "Programs/Antigravity IDE/Antigravity IDE.exe",
    ),
  };
  const editors = Object.keys(editorPaths).filter((key) =>
    fs.existsSync(editorPaths[key]),
  );
  const renderer = path.resolve(directory, "../renderer");
  protocol.handle("app", (request) => {
    try {
      const url = new URL(request.url);
      const target = path.resolve(
        renderer,
        `.${decodeURIComponent(url.pathname)}`,
      );
      if (
        url.host !== "dev-hub" ||
        !contained(renderer, target) ||
        !/\.(html|js|css|svg|png|woff2)$/.test(target)
      )
        return new Response("Denied", { status: 403 });
      return net.fetch(pathToFileURL(target).toString());
    } catch {
      return new Response("Denied", { status: 403 });
    }
  });
  session.defaultSession.setPermissionRequestHandler(
    (_web, _permission, callback) => callback(false),
  );
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.webRequest.onHeadersReceived((details, callback) =>
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        "Content-Security-Policy": [
          "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'none'; img-src 'self' data:; object-src 'none'; frame-src 'none'; base-uri 'none'",
        ],
      },
    }),
  );
  const window = new BrowserWindow({
    width: 1380,
    height: 920,
    minWidth: 360,
    minHeight: 640,
    show: false,
    title: "Dev Hub",
    webPreferences: {
      preload: path.join(directory, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });
  const state = (): Workspace => ({
    ...projects.state(),
    editors,
    tasks: runner.state(),
  });
  function handle(channel: string, fn: (...args: unknown[]) => unknown) {
    ipcMain.handle(channel, (event, ...args: unknown[]) => {
      if (
        event.senderFrame !== window.webContents.mainFrame ||
        !event.senderFrame.url.startsWith("app://dev-hub/")
      )
        throw Error("Untrusted request.");
      return fn(...args);
    });
  }
  const id = (value: unknown) => {
    if (typeof value !== "string" || !/^[a-f0-9]{24}$/.test(value))
      throw Error("Invalid indexed project.");
    return value;
  };
  handle("dev:state", state);
  handle("dev:choose", async () => {
    if (runner.active())
      throw Error(
        "Stop managed tasks before changing the connected workspace.",
      );
    const result = await dialog.showOpenDialog(window, {
      title: "Connect an authorized developer workspace",
      properties: ["openDirectory"],
    });
    if (!result.canceled && result.filePaths[0])
      await projects.connect(result.filePaths[0]);
    return state();
  });
  handle("dev:scan", async () => {
    await projects.scan();
    return state();
  });
  handle("dev:favorite", async (value) => {
    await projects.favorite(id(value));
    return state();
  });
  handle("dev:document", (value, name) => {
    if (typeof name !== "string") throw Error("Invalid document.");
    return projects.document(id(value), name);
  });
  handle("dev:context", async (value) => {
    clipboard.writeText(await projects.context(id(value)));
  });
  handle("dev:port", (value) => {
    if (typeof value !== "number") throw Error("Invalid port.");
    return portUnavailable(value);
  });
  handle("dev:open", async (value, target) => {
    const { absolute } = await projects.location(id(value));
    if (target === "folder") {
      const error = await shell.openPath(absolute);
      if (error) throw Error(error);
    } else {
      const terminal = target === "terminal";
      if (
        !terminal &&
        (typeof target !== "string" || !editors.includes(target))
      )
        throw Error("That editor was not detected.");
      const child = spawn(
        terminal
          ? path.join(
              process.env.SystemRoot ?? "C:/Windows",
              "System32/cmd.exe",
            )
          : editorPaths[target as string],
        terminal ? ["/d", "/k"] : [absolute],
        {
          cwd: absolute,
          detached: true,
          stdio: "ignore",
          windowsHide: !terminal,
        },
      );
      await new Promise<void>((resolve, reject) => {
        child.once("spawn", () => {
          child.unref();
          resolve();
        });
        child.once("error", reject);
      });
    }
    await projects.opened(id(value));
  });
  handle("dev:git", async (value) => {
    const { absolute, project } = await projects.location(id(value));
    if (!project.git.repository)
      throw Error("No Git repository marker in this project.");
    const answer = await dialog.showMessageBox(window, {
      type: "question",
      buttons: ["Cancel", "Run Git status"],
      defaultId: 0,
      cancelId: 0,
      message: "Run Git status in this trusted project?",
      detail: `${absolute}\n\nFixed local status command. Repository-configured helpers can be code; approve only a project you trust. No network or repository-changing command is requested.`,
    });
    if (answer.response !== 1) return "Git status cancelled.";
    await projects.location(id(value));
    const { stdout } = await execute(
      "git.exe",
      [
        "--no-optional-locks",
        "-c",
        "core.fsmonitor=false",
        "-c",
        `core.hooksPath=${path.join(app.getPath("userData"), "disabled-hooks")}`,
        "-C",
        absolute,
        "status",
        "--short",
        "--branch",
        "--untracked-files=no",
        "--ignore-submodules=all",
      ],
      { timeout: 10000, windowsHide: true, maxBuffer: 64000 },
    );
    return redactOutput(stdout || "Working tree clean.");
  });
  handle("dev:start", async (value, template) => {
    if (
      typeof template !== "string" ||
      !(templates as readonly string[]).includes(template)
    )
      throw Error("Only the displayed command templates can run.");
    const projectId = id(value);
    const command = await projects.command(projectId, template as Template);
    const answer = await dialog.showMessageBox(window, {
      type: "warning",
      buttons: ["Cancel", `Run ${template}`],
      defaultId: 0,
      cancelId: 0,
      message: `Run pnpm run ${template} in this trusted project?`,
      detail: `${command.absolute}\n\n${command.script}\n\nThis executes the project's local code. One managed task per project family is allowed.`,
    });
    if (answer.response === 1) {
      const latest = await projects.command(projectId, template as Template);
      await runner.start(
        latest.project,
        latest.absolute,
        template as Template,
        latest.script,
      );
    }
    return state();
  });
  handle("dev:stop", async (taskId) => {
    if (typeof taskId !== "string" || taskId.length > 80)
      throw Error("Invalid managed task.");
    await runner.stop(taskId);
    return state();
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  window.webContents.on("will-attach-webview", (event) =>
    event.preventDefault(),
  );
  let closing = false;
  window.on("close", (event) => {
    if (!closing && runner.active()) {
      event.preventDefault();
      void dialog
        .showMessageBox(window, {
          type: "question",
          buttons: ["Cancel", "Stop managed tasks and quit"],
          defaultId: 0,
          cancelId: 0,
          message: "Managed tasks are still running.",
        })
        .then(async (answer) => {
          if (answer.response === 1) {
            await runner.stopAll();
            closing = true;
            window.close();
          }
        })
        .catch((error) => {
          void dialog.showMessageBox(window, {
            type: "error",
            message:
              "Could not stop all managed tasks. Review them before quitting.",
            detail: String(error.message),
          });
        });
    }
  });
  window.once("ready-to-show", () => {
    if (!process.env.DEV_HUB_TEST_DATA) window.show();
  });
  await window.loadURL("app://dev-hub/index.html");
  if (projects.state().root) void projects.scan().catch(() => {});
  app.on("window-all-closed", () => app.quit());
}
void app
  .whenReady()
  .then(start)
  .catch((error) => {
    console.error(
      "Dev Hub startup failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    app.quit();
  });
