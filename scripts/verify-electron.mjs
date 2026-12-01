import { _electron as electron, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs/promises";
import path from "node:path";
import { createServer } from "node:net";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const execute = promisify(execFile);
const root = process.cwd();
const base = path.join(root, ".test-tmp");
await fs.mkdir(base, { recursive: true });
const fixture = await fs.mkdtemp(path.join(base, "electron-"));
const workspace = path.join(fixture, "workspace");
const project = path.join(workspace, "Synthetic & Workbench");
await fs.mkdir(project, { recursive: true });
const reserve = createServer();
await new Promise((resolve) => reserve.listen(0, "127.0.0.1", resolve));
const port = reserve.address().port;
await new Promise((resolve) => reserve.close(resolve));
await fs.writeFile(
  path.join(project, "package.json"),
  JSON.stringify({
    name: "synthetic-workbench",
    scripts: {
      test: "node -e \"console.log('synthetic validation passed')\"",
      typecheck: "node --version",
      dev: `node server.cjs --port ${port}`,
    },
    dependencies: { next: "16.4.6" },
  }),
);
await fs.writeFile(
  path.join(project, "server.cjs"),
  "require('node:http').createServer((q,r)=>r.end('synthetic')).listen(Number(process.argv.at(-1)),'127.0.0.1',()=>console.log('synthetic server ready'));\n",
);
await fs.writeFile(
  path.join(project, "README.md"),
  "# Synthetic project instructions\n" +
    "This is test documentation, not private project data.\n".repeat(40),
);
await fs.writeFile(
  path.join(project, ".env"),
  "SYNTHETIC_TEST_ONLY=never-include-in-context\n",
);
await execute("git.exe", ["init", project], { windowsHide: true });
const env = {
  ...process.env,
  DEV_HUB_TEST_DATA: path.join(root, ".test-runtime", `qa-${Date.now()}`),
};
delete env.ELECTRON_RUN_AS_NODE;
const application = await electron.launch({
  args: ["."],
  cwd: root,
  env,
  timeout: 60000,
});
const reports = [];
try {
  const page = await application.firstWindow();
  page.setDefaultTimeout(15000);
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await expect(
    page.getByRole("heading", { name: "Workspace", exact: true }),
  ).toBeVisible();
  expect(await page.evaluate(() => typeof window.require)).toBe("undefined");
  expect(await page.evaluate(() => typeof window.process)).toBe("undefined");
  const preferences = await application.evaluate(({ BrowserWindow }) => {
    const p =
      BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences();
    return {
      nodeIntegration: p.nodeIntegration,
      contextIsolation: p.contextIsolation,
      sandbox: p.sandbox,
    };
  });
  expect(preferences).toEqual({
    nodeIntegration: false,
    contextIsolation: true,
    sandbox: true,
  });
  await application.evaluate(({ dialog, clipboard }, directory) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [directory],
    });
    clipboard.writeText = (value) => {
      globalThis.__DEV_HUB_QA_CONTEXT = value;
    };
  }, workspace);
  await page
    .getByRole("button", { name: "Connect workspace", exact: true })
    .click();
  await expect(page.locator(".notice")).toContainText("Found 1 projects");
  await page.getByRole("button", { name: /synthetic-workbench/ }).click();
  await page
    .getByRole("button", { name: "Favorite project", exact: true })
    .click();
  await page.getByRole("button", { name: "Favorites", exact: true }).click();
  await expect(page.locator(".project")).toHaveCount(1);
  await page.getByRole("button", { name: "Documents", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Document", exact: true })
    .selectOption("README.md");
  await page
    .getByRole("button", { name: "Read document", exact: true })
    .click();
  await expect(
    page.getByLabel("Document contents", { exact: true }),
  ).toContainText("Synthetic project instructions");
  await page.getByLabel("Document contents", { exact: true }).focus();
  await expect(
    page.getByLabel("Document contents", { exact: true }),
  ).toBeFocused();
  await page
    .getByRole("button", { name: "Copy project context", exact: true })
    .click();
  const context = await application.evaluate(
    () => globalThis.__DEV_HUB_QA_CONTEXT,
  );
  expect(context).toContain("synthetic-workbench");
  expect(context).not.toContain("SYNTHETIC_TEST_ONLY");
  expect(context).not.toContain("synthetic validation passed");
  const projectId = await page.evaluate(
    async () => (await window.dev.state()).projects[0].id,
  );
  const rejected = await page.evaluate(async (id) => {
    try {
      await window.dev.start(id, "arbitrary");
      return false;
    } catch {
      return true;
    }
  }, projectId);
  expect(rejected).toBe(true);
  await page.getByRole("button", { name: "Commands", exact: true }).click();
  await application.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({
      response: 0,
      checkboxChecked: false,
    });
  });
  await page.getByRole("button", { name: "Run test", exact: true }).click();
  expect(
    await page.evaluate(async () => (await window.dev.state()).tasks.length),
  ).toBe(0);
  await application.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({
      response: 1,
      checkboxChecked: false,
    });
  });
  await page.getByRole("button", { name: "Run test", exact: true }).click();
  await page
    .getByRole("button", { name: "Managed tasks", exact: true })
    .click();
  await expect(page.locator(".task-state").first()).toHaveText("succeeded");
  await expect(
    page.getByLabel("test task output", { exact: true }),
  ).toContainText("synthetic validation passed");
  await page.getByRole("button", { name: "Commands", exact: true }).click();
  await page
    .getByRole("button", { name: "Read Git status", exact: true })
    .click();
  await expect(
    page.getByLabel("Git status output", { exact: true }),
  ).toContainText("##");
  await page.getByRole("button", { name: "Run dev", exact: true }).click();
  await page
    .getByRole("button", { name: "Managed tasks", exact: true })
    .click();
  await expect(
    page.getByLabel("dev task output", { exact: true }),
  ).toContainText("synthetic server ready");
  await expect(
    page.getByRole("button", { name: "Connect workspace", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Commands", exact: true }).click();
  await page
    .getByLabel("Check a local port", { exact: true })
    .fill(String(port));
  await page.getByRole("button", { name: "Check port", exact: true }).click();
  await expect(page.locator(".port-result")).toContainText(
    "occupied or unavailable",
  );
  await expect(
    page.getByRole("button", { name: "Run test", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Managed tasks", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Stop owned task", exact: true })
    .click();
  await expect(page.locator(".task-state").first()).toHaveText("stopped");
  await page.getByRole("button", { name: "Commands", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Run test", exact: true }),
  ).toBeEnabled();
  await fs.mkdir("docs/screenshots", { recursive: true });
  for (const theme of ["light", "dark"]) {
    if (theme === "dark")
      await page
        .getByRole("button", { name: "Switch appearance", exact: true })
        .click();
    for (const width of [1440, 768, 360]) {
      await page.setViewportSize({ width, height: 960 });
      expect(
        await page.evaluate(
          () => window.document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      const report = await new AxeBuilder({ page })
        .setLegacyMode()
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze();
      reports.push({ theme, width, violations: report.violations });
      await page.screenshot({
        path: `docs/screenshots/workspace-${theme}-${width}.png`,
        fullPage: true,
      });
    }
    await page.setViewportSize({ width: 1440, height: 960 });
  }
  expect(pageErrors).toEqual([]);
  expect(reports.flatMap((r) => r.violations)).toEqual([]);
  await fs.writeFile(
    "docs/electron-validation.json",
    JSON.stringify(
      {
        date: "2026-12-01",
        preferences,
        pageErrors,
        reports,
        journeys: [
          "authorized discovery",
          "favorites",
          "allowlisted docs keyboard",
          "context without secrets/script bodies",
          "reject arbitrary template",
          "cancel approved task",
          "run test and capture result",
          "explicit Git status",
          "run dev",
          "family conflict",
          "occupied port",
          "stop owned tree",
        ],
      },
      null,
      2,
    ),
  );
  console.log(
    "Dev Hub Electron workflow and six responsive/accessibility states passed.",
  );
} finally {
  await application
    .evaluate(({ dialog }) => {
      dialog.showMessageBox = async () => ({
        response: 1,
        checkboxChecked: false,
      });
    })
    .catch(() => {});
  await application.close();
  if (!fixture.startsWith(base + path.sep))
    throw Error("Unsafe fixture cleanup");
  await fs.rm(fixture, { recursive: true, force: true });
}
