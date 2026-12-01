export type Template = "dev" | "build" | "test" | "typecheck";
export interface Project {
  id: string;
  family: string;
  name: string;
  relative: string;
  kind: string;
  scripts: Partial<Record<Template, string>>;
  dependencies: { name: string; version: string }[];
  docs: string[];
  git: { repository: boolean; branch?: string; commit?: string };
}
export interface Task {
  id: string;
  projectId: string;
  family: string;
  project: string;
  template: Template;
  pid?: number;
  state: "running" | "succeeded" | "failed" | "stopped";
  startedAt: string;
  endedAt?: string;
  output: string;
}
export interface Workspace {
  root: string | null;
  projects: Project[];
  favorites: string[];
  recent: string[];
  notice: string;
  busy: boolean;
  editors: string[];
  tasks: Task[];
}
export interface DevBridge {
  choose(): Promise<Workspace>;
  state(): Promise<Workspace>;
  scan(): Promise<Workspace>;
  favorite(id: string): Promise<Workspace>;
  open(
    id: string,
    target: "folder" | "vscode" | "antigravity" | "terminal",
  ): Promise<void>;
  document(id: string, name: string): Promise<string>;
  context(id: string): Promise<void>;
  git(id: string): Promise<string>;
  start(id: string, template: Template): Promise<Workspace>;
  stop(id: string): Promise<Workspace>;
  port(port: number): Promise<boolean>;
}
declare global {
  interface Window {
    dev: DevBridge;
  }
}
