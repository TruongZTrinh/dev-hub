import { spawn, execFile, type ChildProcess } from "node:child_process";
import { promisify } from "node:util";
import { createServer } from "node:net";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { portHint, redactOutput } from "./domain.js";
import type { Project, Task, Template } from "./contracts.js";
const execute = promisify(execFile);
export async function pnpmTool(): Promise<string | undefined> {
  try {
    if (process.platform !== "win32") return "pnpm";
    const { stdout } = await execute(
      path.join(process.env.SystemRoot ?? "C:/Windows", "System32/where.exe"),
      ["pnpm.cmd"],
      { windowsHide: true, timeout: 5000 },
    );
    const candidate = stdout.trim().split(/\r?\n/)[0];
    return candidate &&
      !/[&|<>^%!"\r\n]/.test(candidate) &&
      path.basename(candidate).toLowerCase() === "pnpm.cmd"
      ? candidate
      : undefined;
  } catch {
    return undefined;
  }
}
export async function portUnavailable(port: number): Promise<boolean> {
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error("Enter a port between 1 and 65535.");
  return new Promise((resolve) => {
    const server = createServer();
    server.once("error", () => resolve(true));
    server.listen(port, "127.0.0.1", () => server.close(() => resolve(false)));
  });
}
export class TaskRunner {
  private tasks: Task[] = [];
  private children = new Map<string, ChildProcess>();
  private stopping = new Set<string>();
  private starting = new Set<string>();
  private closed = false;
  constructor(private tool: string | undefined) {}
  state() {
    return structuredClone(this.tasks);
  }
  active() {
    return (
      this.starting.size > 0 || this.tasks.some((t) => t.state === "running")
    );
  }
  async start(
    project: Project,
    cwd: string,
    template: Template,
    script: string,
  ) {
    if (this.closed) throw Error("Dev Hub is closing; no new task can start.");
    if (!this.tool)
      throw Error(
        "Install pnpm in your local development toolchain before starting tasks.",
      );
    if (
      !["dev", "build", "test", "typecheck"].includes(template) ||
      !project.scripts[template] ||
      project.scripts[template] !== script
    )
      throw Error("Task does not match the approved template.");
    if (
      this.starting.has(project.family) ||
      this.tasks.some(
        (t) => t.family === project.family && t.state === "running",
      )
    )
      throw Error(
        "A managed task is already running in this project family. Stop it first.",
      );
    if (
      this.starting.size +
        this.tasks.filter((task) => task.state === "running").length >=
      4
    )
      throw Error(
        "Four managed tasks are already starting or running. Stop a task first.",
      );
    this.starting.add(project.family);
    try {
      const port = portHint(script);
      if (port && (await portUnavailable(port)))
        throw Error(
          `Port ${port} is unavailable. Dev Hub will not stop an unknown process.`,
        );
      if (this.closed)
        throw Error("Dev Hub is closing; task launch cancelled.");
      const task: Task = {
        id: randomUUID(),
        projectId: project.id,
        family: project.family,
        project: project.name,
        template,
        state: "running",
        startedAt: new Date().toISOString(),
        output: "",
      };
      const windows = process.platform === "win32";
      const child = windows
        ? spawn(
            path.join(
              process.env.SystemRoot ?? "C:/Windows",
              "System32/cmd.exe",
            ),
            ["/d", "/s", "/c", `""${this.tool}" run ${template}"`],
            {
              cwd,
              windowsHide: true,
              windowsVerbatimArguments: true,
              stdio: ["ignore", "pipe", "pipe"],
              env: { ...process.env, FORCE_COLOR: "0" },
            },
          )
        : spawn(this.tool, ["run", template], {
            cwd,
            stdio: ["ignore", "pipe", "pipe"],
          });
      task.pid = child.pid;
      this.tasks = [
        ...this.tasks.filter((t) => t.state !== "running").slice(-45),
        ...this.tasks.filter((t) => t.state === "running"),
        task,
      ];
      this.children.set(task.id, child);
      const append = (value: unknown) => {
        task.output = redactOutput(task.output + String(value)).slice(-64000);
      };
      child.stdout?.on("data", append);
      child.stderr?.on("data", append);
      child.once("error", (error) => {
        append(`\nTask could not start: ${error.message}`);
        task.state = "failed";
        task.endedAt = new Date().toISOString();
        this.children.delete(task.id);
      });
      child.once("exit", (code) => {
        task.state = this.stopping.has(task.id)
          ? "stopped"
          : code === 0
            ? "succeeded"
            : "failed";
        task.endedAt = new Date().toISOString();
        this.children.delete(task.id);
        this.stopping.delete(task.id);
      });
      return task.id;
    } finally {
      this.starting.delete(project.family);
    }
  }
  async stop(id: string) {
    const child = this.children.get(id);
    const task = this.tasks.find((t) => t.id === id);
    if (
      !child ||
      !task ||
      task.state !== "running" ||
      child.exitCode !== null ||
      !child.pid
    )
      throw Error("That task is not a live child owned by Dev Hub.");
    this.stopping.add(id);
    try {
      if (process.platform === "win32")
        await execute(
          path.join(
            process.env.SystemRoot ?? "C:/Windows",
            "System32/taskkill.exe",
          ),
          ["/PID", String(child.pid), "/T", "/F"],
          { windowsHide: true, timeout: 10000, maxBuffer: 64000 },
        );
      else child.kill("SIGTERM");
    } catch (error) {
      if (child.exitCode === null) {
        this.stopping.delete(id);
        throw error;
      }
    }
  }
  async stopAll() {
    this.closed = true;
    await Promise.all(
      this.state()
        .filter((t) => t.state === "running")
        .map((t) => this.stop(t.id)),
    );
  }
}
