import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";
import { createServer } from "node:net";
import { ProjectService } from "../src/projects.js";
import {
  contained,
  manifestInfo,
  portHint,
  projectContext,
  redactOutput,
} from "../src/domain.js";
import { portUnavailable } from "../src/tasks.js";
const base = path.resolve(".test-tmp");
let fixture: string, root: string, service: ProjectService;
beforeEach(async () => {
  await fs.mkdir(base, { recursive: true });
  fixture = await fs.mkdtemp(path.join(base, "projects-"));
  root = path.join(fixture, "workspace");
  await fs.mkdir(root);
  service = new ProjectService(path.join(fixture, "state.json"));
});
afterEach(async () => {
  if (!contained(base, fixture) || fixture === base)
    throw Error("Unsafe fixture cleanup");
  await fs.rm(fixture, { recursive: true, force: true });
});
async function project(
  relative: string,
  scripts: Record<string, string> = { test: "node --version" },
) {
  const target = path.join(root, relative);
  await fs.mkdir(target, { recursive: true });
  await fs.writeFile(
    path.join(target, "package.json"),
    JSON.stringify({
      name: relative,
      scripts,
      dependencies: { next: "16.4.6" },
    }),
  );
  return target;
}
describe("authorized project discovery and preparation", () => {
  it("detects frameworks and permits only bounded known templates", () => {
    const info = manifestInfo({
      name: "synthetic",
      dependencies: { expo: "55" },
      scripts: {
        dev: "expo start",
        custom: "arbitrary",
        test: "x".repeat(4001),
        build: "bad\nscript",
      },
    });
    expect(info.kind).toBe("Expo");
    expect(info.scripts).toEqual({ dev: "expo start" });
    expect(() => manifestInfo([])).toThrow();
    expect(portHint("next dev --port 3200")).toBe(3200);
    expect(portHint("serve --port 99999")).toBeUndefined();
  });
  it("discovers nested families and skips dependency/linked folders", async () => {
    await project("Root");
    await project("Root/apps/web");
    await project("Root/node_modules/hidden");
    const outside = path.join(fixture, "outside");
    await fs.mkdir(outside);
    await fs.writeFile(
      path.join(outside, "package.json"),
      '{"name":"unapproved"}',
    );
    await fs.symlink(
      outside,
      path.join(root, "escape"),
      process.platform === "win32" ? "junction" : "dir",
    );
    const state = await service.connect(root);
    expect(state.projects).toHaveLength(2);
    expect(new Set(state.projects.map((p) => p.family)).size).toBe(1);
    expect(state.projects[0].kind).toBe("Next.js");
  });
  it("reads only allowlisted bounded docs and rejects traversal/secrets", async () => {
    const target = await project("App");
    await fs.writeFile(
      path.join(target, "README.md"),
      "Synthetic instructions",
    );
    await fs.writeFile(path.join(target, ".env"), "SYNTHETIC_ONLY=value");
    const p = (await service.connect(root)).projects[0];
    expect(await service.document(p.id, "README.md")).toBe(
      "Synthetic instructions",
    );
    await expect(service.document(p.id, ".env")).rejects.toThrow();
    await expect(service.document(p.id, "../README.md")).rejects.toThrow();
    await expect(service.location("unindexed")).rejects.toThrow();
  });
  it("rechecks script changes before launching and persists favorites/recent", async () => {
    const target = await project("App");
    const p = (await service.connect(root)).projects[0];
    await service.favorite(p.id);
    await service.opened(p.id);
    expect((await service.command(p.id, "test")).script).toBe("node --version");
    await fs.writeFile(
      path.join(target, "package.json"),
      '{"name":"App","scripts":{"test":"changed"}}',
    );
    await expect(service.command(p.id, "test")).rejects.toThrow(/changed/);
    const restored = new ProjectService(path.join(fixture, "state.json"));
    await restored.restore();
    expect(restored.state().favorites).toEqual([p.id]);
    expect(restored.state().recent).toEqual([p.id]);
  });
  it("reads branch/commit without running a Git process during discovery", async () => {
    const target = await project("App");
    await fs.mkdir(path.join(target, ".git/refs/heads"), { recursive: true });
    await fs.writeFile(
      path.join(target, ".git/HEAD"),
      "ref: refs/heads/main\n",
    );
    await fs.writeFile(
      path.join(target, ".git/refs/heads/main"),
      "a".repeat(40),
    );
    const p = (await service.connect(root)).projects[0];
    expect(p.git).toEqual({
      repository: true,
      branch: "main",
      commit: "a".repeat(40),
    });
    expect(projectContext(p)).not.toContain("SYNTHETIC_ONLY");
    expect(projectContext(p)).toContain("No document contents");
  });
  it("redacts common secrets and detects occupied loopback ports", async () => {
    expect(
      redactOutput("api_key=synthetic123 password: synthetic456"),
    ).not.toContain("synthetic");
    const server = createServer();
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const address = server.address();
    if (!address || typeof address === "string") throw Error("No test port");
    try {
      expect(await portUnavailable(address.port)).toBe(true);
      await expect(portUnavailable(0)).rejects.toThrow();
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((e) => (e ? reject(e) : resolve())),
      );
    }
  });
});
