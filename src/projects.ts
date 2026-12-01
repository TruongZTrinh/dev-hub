import fs from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import {
  allowedDocuments,
  contained,
  manifestInfo,
  projectContext,
} from "./domain.js";
import type { Project, Template, Workspace } from "./contracts.js";
const ignored = new Set([
  "node_modules",
  "artifacts",
  "dist",
  "out",
  "build",
  "android",
  "ios",
  "vendor",
  "coverage",
  "test-results",
  "QA",
]);
export class ProjectService {
  private value: Omit<Workspace, "tasks" | "editors"> = {
    root: null,
    projects: [],
    favorites: [],
    recent: [],
    notice: "Connect a workspace folder.",
    busy: false,
  };
  constructor(private storage: string) {}
  state() {
    return structuredClone(this.value);
  }
  private async persist() {
    await fs.mkdir(path.dirname(this.storage), { recursive: true });
    const temp = `${this.storage}.${randomUUID()}.tmp`;
    await fs.writeFile(
      temp,
      JSON.stringify({
        version: 1,
        root: this.value.root,
        favorites: this.value.favorites,
        recent: this.value.recent,
      }),
      { flag: "wx" },
    );
    await fs.rename(temp, this.storage);
  }
  async restore() {
    try {
      if ((await fs.stat(this.storage)).size > 100000) return;
      const data = JSON.parse(await fs.readFile(this.storage, "utf8"));
      if (
        data.version !== 1 ||
        typeof data.root !== "string" ||
        (await fs.realpath(data.root)) !== data.root
      )
        return;
      this.value.root = data.root;
      for (const key of ["favorites", "recent"] as const)
        this.value[key] = Array.isArray(data[key])
          ? data[key]
              .filter(
                (v: unknown) =>
                  typeof v === "string" && /^[a-f0-9]{24}$/.test(v),
              )
              .slice(0, 500)
          : [];
    } catch {}
  }
  async connect(selected: string) {
    if (this.value.busy) throw Error("Wait for the current scan.");
    const stat = await fs.lstat(selected);
    if (!stat.isDirectory() || stat.isSymbolicLink())
      throw Error("Choose a real directory.");
    this.value.root = await fs.realpath(selected);
    this.value.projects = [];
    return this.scan();
  }
  private async root() {
    if (
      !this.value.root ||
      (await fs.realpath(this.value.root)) !== this.value.root
    )
      throw Error("Workspace access changed. Connect it again.");
    return this.value.root;
  }
  async location(id: string) {
    const root = await this.root();
    const project = this.value.projects.find((p) => p.id === id);
    if (!project) throw Error("Project is not in this workspace index.");
    const absolute = path.resolve(root, project.relative);
    const stat = await fs.lstat(absolute);
    const canonical = await fs.realpath(absolute);
    if (
      !stat.isDirectory() ||
      stat.isSymbolicLink() ||
      canonical !== absolute ||
      !contained(root, canonical)
    )
      throw Error(
        "Project escapes or changed within the authorized workspace.",
      );
    return { project, absolute, root };
  }
  private async read(file: string, base: string, max = 256000) {
    const stat = await fs.lstat(file);
    if (
      !stat.isFile() ||
      stat.isSymbolicLink() ||
      stat.size > max ||
      !contained(base, await fs.realpath(file))
    )
      throw Error("File is unavailable, linked or exceeds the local limit.");
    return fs.readFile(file, "utf8");
  }
  private async git(directory: string, root: string): Promise<Project["git"]> {
    try {
      const marker = path.join(directory, ".git");
      const stat = await fs.lstat(marker);
      if (stat.isSymbolicLink()) return { repository: false };
      let gitDirectory = marker;
      if (stat.isFile()) {
        const value = await this.read(marker, root, 4000);
        const match = value.match(/^gitdir: (.+)\s*$/);
        if (!match) return { repository: false };
        gitDirectory = path.resolve(directory, match[1]);
      }
      if (!contained(root, await fs.realpath(gitDirectory)))
        return { repository: true };
      const head = (
        await this.read(path.join(gitDirectory, "HEAD"), root, 4000)
      ).trim();
      if (/^[a-f0-9]{40,64}$/.test(head))
        return { repository: true, branch: "detached", commit: head };
      const ref = head.match(/^ref: (refs\/heads\/[^\s\x00-\x1f]+)$/)?.[1];
      if (!ref) return { repository: true };
      const refPath = path.resolve(gitDirectory, ref);
      let commit: string | undefined;
      if (contained(gitDirectory, refPath)) {
        try {
          const value = (await this.read(refPath, root, 4000)).trim();
          if (/^[a-f0-9]{40,64}$/.test(value)) commit = value;
        } catch {}
      }
      return {
        repository: true,
        branch: ref.slice("refs/heads/".length),
        commit,
      };
    } catch {
      return { repository: false };
    }
  }
  async scan() {
    if (this.value.busy) throw Error("Workspace scan already running.");
    this.value.busy = true;
    try {
      const root = await this.root();
      const projects: Project[] = [];
      let visited = 0;
      const visit = async (
        directory: string,
        depth: number,
        family?: string,
      ): Promise<void> => {
        if (depth > 5 || visited++ >= 10000 || projects.length >= 300) return;
        if (!contained(root, await fs.realpath(directory))) return;
        const id = createHash("sha256")
          .update(directory)
          .digest("hex")
          .slice(0, 24);
        let info: ReturnType<typeof manifestInfo> | undefined;
        try {
          info = manifestInfo(
            JSON.parse(
              await this.read(
                path.join(directory, "package.json"),
                root,
                512000,
              ),
            ),
          );
        } catch {}
        const git = await this.git(directory, root);
        if (info || git.repository) {
          const docs: string[] = [];
          for (const name of allowedDocuments) {
            try {
              const file = path.join(directory, name);
              const stat = await fs.lstat(file);
              if (
                stat.isFile() &&
                !stat.isSymbolicLink() &&
                stat.size <= 256000 &&
                contained(root, await fs.realpath(file))
              )
                docs.push(name);
            } catch {}
          }
          projects.push({
            id,
            family: family ?? id,
            relative: path.relative(root, directory),
            name: info?.name ?? path.basename(directory),
            kind: info?.kind ?? "Git repository",
            scripts: info?.scripts ?? {},
            dependencies: info?.dependencies ?? [],
            docs,
            git,
          });
          family ??= id;
        }
        try {
          for await (const entry of await fs.opendir(directory)) {
            if (visited >= 10000 || projects.length >= 300) break;
            if (
              entry.isDirectory() &&
              !entry.isSymbolicLink() &&
              !entry.name.startsWith(".") &&
              !ignored.has(entry.name)
            )
              await visit(path.join(directory, entry.name), depth + 1, family);
          }
        } catch {}
      };
      await visit(root, 0);
      this.value.projects = projects.sort((a, b) =>
        a.name.localeCompare(b.name),
      );
      this.value.notice = `Found ${projects.length} projects in ${visited} folders. Discovery does not execute project commands.`;
      await this.persist();
    } finally {
      this.value.busy = false;
    }
    return this.state();
  }
  async favorite(id: string) {
    await this.location(id);
    this.value.favorites = this.value.favorites.includes(id)
      ? this.value.favorites.filter((v) => v !== id)
      : [...this.value.favorites, id].slice(-500);
    await this.persist();
    return this.state();
  }
  async opened(id: string) {
    await this.location(id);
    this.value.recent = [
      id,
      ...this.value.recent.filter((v) => v !== id),
    ].slice(0, 100);
    await this.persist();
  }
  async document(id: string, name: string) {
    if (!(allowedDocuments as readonly string[]).includes(name))
      throw Error("This document is not allowed.");
    const { absolute } = await this.location(id);
    return this.read(path.join(absolute, name), absolute);
  }
  async command(id: string, template: Template) {
    const { project, absolute } = await this.location(id);
    const latest = manifestInfo(
      JSON.parse(
        await this.read(path.join(absolute, "package.json"), absolute, 512000),
      ),
    );
    const script = latest.scripts[template];
    if (!script || script !== project.scripts[template])
      throw Error(
        "The script changed or is unavailable. Rescan and review it again.",
      );
    return { project, absolute, script };
  }
  async context(id: string) {
    const { project } = await this.location(id);
    return projectContext(project);
  }
}
