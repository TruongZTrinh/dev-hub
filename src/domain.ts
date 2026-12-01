import path from "node:path";
import type { Project, Template } from "./contracts.js";
export const templates: readonly Template[] = [
  "dev",
  "build",
  "test",
  "typecheck",
];
export const allowedDocuments = [
  "README.md",
  "AGENTS.md",
  "CHANGELOG.md",
  "IMPLEMENTATION_PLAN.md",
  "ARCHITECTURE.md",
  "DEVELOPMENT_PROGRESS.md",
  "BACKLOG.md",
  "SECURITY.md",
  "docs/SECURITY.md",
  "docs/ARCHITECTURE.md",
  "docs/IMPLEMENTATION_PLAN.md",
  "docs/DEVELOPMENT_PROGRESS.md",
  "docs/BACKLOG.md",
  "docs/VALIDATION.md",
  "ECOSYSTEM_PROGRESS.md",
  "ECOSYSTEM_ROADMAP.md",
  "ECOSYSTEM_BACKLOG.md",
  "ECOSYSTEM_EXECUTION_STATE.md",
] as const;
export function contained(root: string, target: string) {
  const relative = path.relative(root, target);
  return (
    relative === "" ||
    (!path.isAbsolute(relative) &&
      relative !== ".." &&
      !relative.startsWith(`..${path.sep}`))
  );
}
export function manifestInfo(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("Invalid project manifest.");
  const p = value as Record<string, unknown>;
  const scripts: Partial<Record<Template, string>> = {};
  if (p.scripts && typeof p.scripts === "object")
    for (const name of templates) {
      const raw = (p.scripts as Record<string, unknown>)[name];
      if (
        typeof raw === "string" &&
        raw.length <= 4000 &&
        !/[\x00\r\n]/.test(raw)
      )
        scripts[name] = raw;
    }
  const dependencies = [p.dependencies, p.devDependencies]
    .flatMap((raw) =>
      raw && typeof raw === "object" && !Array.isArray(raw)
        ? Object.entries(raw)
            .filter(
              ([name, version]) =>
                name.length <= 160 &&
                typeof version === "string" &&
                version.length <= 200,
            )
            .map(([name, version]) => ({
              name,
              version: String(version).replace(
                /:\/\/[^/@\s]+:[^/@\s]+@/g,
                "://[redacted]@",
              ),
            }))
        : [],
    )
    .slice(0, 1000);
  const names = new Set(dependencies.map((d) => d.name));
  const kind = names.has("electron")
    ? "Electron"
    : names.has("expo")
      ? "Expo"
      : names.has("next")
        ? "Next.js"
        : names.has("react")
          ? "React"
          : "Node.js";
  return {
    name: typeof p.name === "string" ? p.name.slice(0, 160) : "Unnamed project",
    scripts,
    dependencies,
    kind,
  };
}
export function redactOutput(value: string) {
  return value
    .replace(/(authorization\s*:\s*)(?:Bearer\s+)?[^\s\r\n]+/gi, "$1[redacted]")
    .replace(/:\/\/[^/@\s]+:[^/@\s]+@/g, "://[redacted]@")
    .replace(
      /((?:api[_ -]?key|access[_ -]?token|secret|password|authorization)\s*[:=]\s*)\S+/gi,
      "$1[redacted]",
    )
    .replace(/\b(?:ghp_|sk-)[A-Za-z0-9_-]{12,}\b/g, "[redacted]");
}
export function projectContext(project: Project) {
  return [
    `# ${project.name}`,
    `Project: ${project.relative || "."}`,
    `Stack: ${project.kind}`,
    `Branch: ${project.git.branch ?? "unavailable"}`,
    "",
    "Available approved script names:",
    ...templates.filter((t) => project.scripts[t]).map((t) => `- ${t}`),
    "",
    "Read this project's AGENTS.md, implementation plan, progress and backlog where present. Inspect actual source before changing it. Use isolated work and coordinate the active milestone; do not run overlapping modifications. Run meaningful tests/typecheck/build. Keep private data local and preserve existing previews.",
    "",
    "No document contents, environment variables or credentials are included automatically.",
  ].join("\n");
}
export function portHint(script: string): number | undefined {
  const match = script.match(/(?:--port(?:=|\s+)|\bPORT=)(\d{1,5})(?:\b|$)/);
  const port = match ? Number(match[1]) : undefined;
  return port && port <= 65535 ? port : undefined;
}
