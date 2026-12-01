import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";
import { createServer } from "node:net";
import { contained, redactOutput } from "../src/domain.js";
import { TaskRunner, pnpmTool, portUnavailable } from "../src/tasks.js";
import type { Project } from "../src/contracts.js";
const base = path.resolve(".test-tmp");
let fixture: string, runner: TaskRunner;
const project: Project = {
  id: "synthetic",
  family: "fixture-family",
  name: "synthetic-task-fixture",
  relative: "",
  kind: "Node.js",
  scripts: {},
  dependencies: [],
  docs: [],
  git: { repository: false },
};
beforeEach(async () => {
  await fs.mkdir(base, { recursive: true });
  fixture = await fs.mkdtemp(path.join(base, "tasks-"));
  runner = new TaskRunner(await pnpmTool());
});
afterEach(async () => {
  await runner.stopAll();
  if (!contained(base, fixture) || fixture === base)
    throw Error("Unsafe fixture cleanup");
  await fs.rm(fixture, { recursive: true, force: true });
});
async function waitFor(predicate: () => boolean | Promise<boolean>) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw Error("Synthetic managed task did not reach the expected state.");
}
describe("owned bounded task execution", () => {
  it("runs only the approved template and collects the actual result", async () => {
    const script = "node -e \"console.log('fixture passed')\"";
    await fs.writeFile(
      path.join(fixture, "package.json"),
      JSON.stringify({ name: project.name, scripts: { test: script } }),
    );
    const p = { ...project, scripts: { test: script } };
    await expect(
      runner.start(p, fixture, "build", "arbitrary"),
    ).rejects.toThrow();
    await runner.start(p, fixture, "test", script);
    await waitFor(() => runner.state()[0].state !== "running");
    expect(runner.state()[0].state).toBe("succeeded");
    expect(runner.state()[0].output).toContain("fixture passed");
    await expect(runner.stop("12345")).rejects.toThrow(/owned/);
  }, 25000);
  it("serializes project-family starts and stops only its own child tree", async () => {
    const reserve = createServer();
    await new Promise<void>((resolve) =>
      reserve.listen(0, "127.0.0.1", resolve),
    );
    const address = reserve.address();
    if (!address || typeof address === "string") throw Error("No port");
    const port = address.port;
    await new Promise<void>((resolve) => reserve.close(() => resolve()));
    await fs.writeFile(
      path.join(fixture, "server.cjs"),
      "require('node:http').createServer((q,r)=>r.end('synthetic')).listen(Number(process.argv.at(-1)),'127.0.0.1',()=>console.log('fixture ready'));\n",
    );
    const script = `node server.cjs --port ${port}`;
    await fs.writeFile(
      path.join(fixture, "package.json"),
      JSON.stringify({ name: project.name, scripts: { dev: script } }),
    );
    const p = { ...project, scripts: { dev: script } };
    const results = await Promise.allSettled([
      runner.start(p, fixture, "dev", script),
      runner.start(p, fixture, "dev", script),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
    await waitFor(() => runner.state()[0].output.includes("fixture ready"));
    expect(await portUnavailable(port)).toBe(true);
    await runner.stop(runner.state()[0].id);
    await waitFor(() => runner.state()[0].state === "stopped");
    await waitFor(async () => !(await portUnavailable(port)));
  }, 25000);
  it("refuses a conflicting configured port and redacts common output secrets", async () => {
    const server = createServer();
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const address = server.address();
    if (!address || typeof address === "string") throw Error("No port");
    const script = `serve --port ${address.port}`;
    try {
      await expect(
        runner.start(
          { ...project, scripts: { dev: script } },
          fixture,
          "dev",
          script,
        ),
      ).rejects.toThrow(/unavailable/);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    expect(
      redactOutput(
        "Authorization: Bearer SYNTHETIC_ONLY\nhttps://test:SYNTHETIC@localhost",
      ),
    ).not.toContain("SYNTHETIC");
  });
});
