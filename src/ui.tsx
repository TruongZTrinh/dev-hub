import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  FolderOpen,
  Terminal,
  Play,
  Square,
  Star,
  RefreshCw,
  Code2,
  SunMoon,
  ClipboardCopy,
} from "lucide-react";
import type { Workspace, Template, Project } from "./contracts.js";
import "./style.css";
const empty: Workspace = {
  root: null,
  projects: [],
  favorites: [],
  recent: [],
  notice: "Connect a workspace folder.",
  busy: false,
  tasks: [],
  editors: [],
};
const labels: Record<Template, string> = {
  dev: "dev",
  build: "build",
  test: "test",
  typecheck: "typecheck",
};
function DevHub() {
  const [data, setData] = useState(empty),
    [selected, setSelected] = useState(""),
    [query, setQuery] = useState(""),
    [view, setView] = useState("all"),
    [tab, setTab] = useState("commands"),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [working, setWorking] = useState(false),
    [document, setDocument] = useState(""),
    [documentName, setDocumentName] = useState(""),
    [git, setGit] = useState(""),
    [port, setPort] = useState(""),
    [portResult, setPortResult] = useState(""),
    [dark, setDark] = useState(
      localStorage.getItem("dev-hub-theme") === "dark",
    );
  useEffect(() => {
    window.document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.setItem("dev-hub-theme", dark ? "dark" : "light");
  }, [dark]);
  useEffect(() => {
    let active = true;
    const refresh = () =>
      void window.dev
        .state()
        .then((state) => {
          if (active) setData(state);
        })
        .catch(() => {});
    refresh();
    const timer = setInterval(refresh, 700);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  const project = data.projects.find((p) => p.id === selected);
  useEffect(() => {
    setDocument("");
    setDocumentName(project?.docs[0] ?? "");
    setGit("");
    setError("");
  }, [selected]);
  async function run(action: () => Promise<Workspace | void>, success = "") {
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const state = await action();
      setData(state ?? (await window.dev.state()));
      if (success) setNotice(success);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setWorking(false);
    }
  }
  const shown = data.projects
    .filter(
      (p) =>
        `${p.name} ${p.relative} ${p.kind}`
          .toLowerCase()
          .includes(query.toLowerCase()) &&
        (view === "all" ||
          (view === "favorites"
            ? data.favorites.includes(p.id)
            : data.recent.includes(p.id))),
    )
    .sort((a, b) =>
      view === "recent"
        ? data.recent.indexOf(a.id) - data.recent.indexOf(b.id)
        : a.name.localeCompare(b.name),
    );
  const running = data.tasks.filter((t) => t.state === "running");
  const owned = project
    ? data.tasks
        .filter((t) => t.family === project.family)
        .slice()
        .reverse()
    : [];
  function open(target: "folder" | "vscode" | "antigravity" | "terminal") {
    if (project) void run(() => window.dev.open(project.id, target));
  }
  return (
    <div className="dev-app">
      <a className="skip" href="#main">
        Skip to projects
      </a>
      <aside className="rail">
        <div className="brand">
          <Code2 aria-hidden="true" />
          <strong>Dev Hub</strong>
        </div>
        <p>A place for the work in progress.</p>
        <nav aria-label="Project views">
          {[
            ["all", "All projects"],
            ["favorites", "Favorites"],
            ["recent", "Recently opened"],
          ].map(([key, label]) => (
            <button
              className={view === key ? "active" : ""}
              key={key}
              onClick={() => setView(key)}
            >
              {label}
            </button>
          ))}
        </nav>
        <div className="rail-status">
          <span>{running.length} managed tasks running</span>
          <small>Only processes started here are managed here.</small>
        </div>
        <button
          className="theme"
          aria-label="Switch appearance"
          onClick={() => setDark(!dark)}
        >
          <SunMoon size={18} aria-hidden="true" />
          Appearance
        </button>
        <small className="author">Developed by TPT</small>
      </aside>
      <main id="main">
        <header>
          <div>
            <h1>Workspace</h1>
            <p>
              {data.root ??
                "Connect a folder to discover projects, scripts and documentation."}
            </p>
          </div>
          <div className="actions">
            <button
              disabled={working || data.busy || !data.root}
              onClick={() => void run(() => window.dev.scan())}
            >
              <RefreshCw size={17} aria-hidden="true" />
              Refresh
            </button>
            <button
              className="primary"
              disabled={working || data.busy || running.length > 0}
              onClick={() => void run(() => window.dev.choose())}
            >
              <FolderOpen size={18} aria-hidden="true" />
              Connect workspace
            </button>
          </div>
        </header>
        <p className="notice" role="status">
          {notice || data.notice}
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="workbench">
          <section className="directory" aria-label="Discovered projects">
            <label>
              Find a project
              <input
                type="search"
                placeholder="Name, framework or path…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <div className="directory-title">
              <h2>Projects</h2>
              <span>{shown.length} shown</span>
            </div>
            {shown.map((p) => (
              <button
                key={p.id}
                className={`project ${selected === p.id ? "selected" : ""}`}
                onClick={() => setSelected(p.id)}
                aria-pressed={selected === p.id}
              >
                <span>
                  <strong>{p.name}</strong>
                  <small>{p.relative || "."}</small>
                </span>
                <span className="kind">
                  {p.kind}
                  {data.favorites.includes(p.id) && (
                    <Star size={13} aria-label="Favorite" />
                  )}
                </span>
              </button>
            ))}
            {!shown.length && (
              <div className="empty">
                <FolderOpen size={32} aria-hidden="true" />
                <h3>
                  {data.root
                    ? "No matching projects"
                    : "Start with your workspace"}
                </h3>
                <p>
                  Connect an authorized folder, then find a project by name or
                  framework. Hidden/dependency folders and linked paths are
                  skipped.
                </p>
              </div>
            )}
          </section>
          <section className="detail" aria-label="Project workbench">
            {project ? (
              <>
                <div className="project-heading">
                  <div>
                    <span className="stack-label">{project.kind}</span>
                    <h2>{project.name}</h2>
                    <p className="path">{project.relative || "."}</p>
                  </div>
                  <button
                    className="favorite"
                    aria-label={
                      data.favorites.includes(project.id)
                        ? "Remove favorite"
                        : "Favorite project"
                    }
                    aria-pressed={data.favorites.includes(project.id)}
                    onClick={() =>
                      void run(() => window.dev.favorite(project.id))
                    }
                  >
                    <Star size={18} aria-hidden="true" />
                  </button>
                </div>
                <div className="project-actions">
                  <button onClick={() => open("folder")} disabled={working}>
                    <FolderOpen size={16} aria-hidden="true" />
                    Open folder
                  </button>
                  {data.editors.includes("vscode") && (
                    <button onClick={() => open("vscode")} disabled={working}>
                      VS Code
                    </button>
                  )}
                  {data.editors.includes("antigravity") && (
                    <button
                      onClick={() => open("antigravity")}
                      disabled={working}
                    >
                      Antigravity
                    </button>
                  )}
                  <button onClick={() => open("terminal")} disabled={working}>
                    <Terminal size={16} aria-hidden="true" />
                    Terminal
                  </button>
                  <button
                    onClick={() =>
                      void run(
                        () => window.dev.context(project.id),
                        "Project context copied. Document contents and environment variables were not included.",
                      )
                    }
                    disabled={working}
                  >
                    <ClipboardCopy size={16} aria-hidden="true" />
                    Copy project context
                  </button>
                </div>
                <dl className="git-strip">
                  <div>
                    <dt>Branch</dt>
                    <dd>
                      {project.git.branch ??
                        (project.git.repository
                          ? "Not available"
                          : "No Git repository")}
                    </dd>
                  </div>
                  <div>
                    <dt>Commit</dt>
                    <dd>
                      {project.git.commit?.slice(0, 12) ?? "Not available"}
                    </dd>
                  </div>
                  <div>
                    <dt>Dependencies</dt>
                    <dd>{project.dependencies.length}</dd>
                  </div>
                </dl>
                <nav className="tabs" aria-label="Project panels">
                  {[
                    ["commands", "Commands"],
                    ["docs", "Documents"],
                    ["tasks", "Managed tasks"],
                    ["dependencies", "Dependencies"],
                  ].map(([key, label]) => (
                    <button
                      className={tab === key ? "active" : ""}
                      aria-pressed={tab === key}
                      key={key}
                      onClick={() => setTab(key)}
                    >
                      {label}
                    </button>
                  ))}
                </nav>
                {tab === "commands" && (
                  <section className="panel" aria-label="Approved commands">
                    <h3>Review, then run.</h3>
                    <p>
                      Each task needs native confirmation of the actual script
                      and project folder.
                    </p>
                    {(Object.keys(labels) as Template[])
                      .filter((name) => project.scripts[name])
                      .map((name) => (
                        <div className="command" key={name}>
                          <div>
                            <strong>pnpm run {name}</strong>
                            <code>{project.scripts[name]}</code>
                          </div>
                          <button
                            className="primary"
                            disabled={
                              working ||
                              running.some((t) => t.family === project.family)
                            }
                            onClick={() =>
                              void run(() => window.dev.start(project.id, name))
                            }
                          >
                            <Play size={15} aria-hidden="true" />
                            Run {name}
                          </button>
                        </div>
                      ))}
                    {!Object.keys(project.scripts).length && (
                      <p>
                        No supported script template was found. Open the project
                        in your editor to inspect it.
                      </p>
                    )}
                    <div className="port-check">
                      <label>
                        Check a local port
                        <input
                          type="number"
                          min={1}
                          max={65535}
                          placeholder="For example, 3200…"
                          value={port}
                          onChange={(e) => setPort(e.target.value)}
                        />
                      </label>
                      <button
                        disabled={!port || working}
                        onClick={() =>
                          void run(async () => {
                            const unavailable = await window.dev.port(
                              Number(port),
                            );
                            setPortResult(
                              unavailable
                                ? `Last check: port ${port} was occupied or unavailable. No process was stopped.`
                                : `Port ${port} was available at the time of this check.`,
                            );
                          })
                        }
                      >
                        Check port
                      </button>
                    </div>
                    {portResult && (
                      <p className="port-result" role="status">
                        {portResult}
                      </p>
                    )}
                    {project.git.repository && (
                      <div className="git-status">
                        <button
                          disabled={working}
                          onClick={() =>
                            void run(async () =>
                              setGit(await window.dev.git(project.id)),
                            )
                          }
                        >
                          Read Git status
                        </button>
                        {git && (
                          <pre tabIndex={0} aria-label="Git status output">
                            {git}
                          </pre>
                        )}
                      </div>
                    )}
                  </section>
                )}
                {tab === "docs" && (
                  <section className="panel" aria-label="Project documents">
                    <div className="doc-controls">
                      <label>
                        Document
                        <select
                          value={documentName}
                          onChange={(e) => setDocumentName(e.target.value)}
                        >
                          <option value="">Choose a document</option>
                          {project.docs.map((name) => (
                            <option key={name}>{name}</option>
                          ))}
                        </select>
                      </label>
                      <button
                        disabled={!documentName || working}
                        onClick={() =>
                          void run(async () =>
                            setDocument(
                              await window.dev.document(
                                project.id,
                                documentName,
                              ),
                            ),
                          )
                        }
                      >
                        Read document
                      </button>
                    </div>
                    {document ? (
                      <pre
                        className="document"
                        tabIndex={0}
                        aria-label="Document contents"
                      >
                        {document}
                      </pre>
                    ) : (
                      <p>
                        Read only allowlisted project instructions,
                        architecture, progress, validation and backlogs.
                        Environment/credential files are not included.
                      </p>
                    )}
                  </section>
                )}
                {tab === "dependencies" && (
                  <section className="panel" aria-label="Project dependencies">
                    <h3>Declared dependencies</h3>
                    <p>
                      From the current indexed manifest. No installation or
                      vulnerability scan is implied.
                    </p>
                    <div className="dependency-list">
                      {project.dependencies.map((d, i) => (
                        <div key={`${d.name}-${i}`}>
                          <strong>{d.name}</strong>
                          <code>{d.version}</code>
                        </div>
                      ))}
                    </div>
                    {!project.dependencies.length && (
                      <p>No package dependencies were found.</p>
                    )}
                  </section>
                )}
                {tab === "tasks" && (
                  <section className="panel" aria-label="Managed task history">
                    <h3>Tasks in this project family</h3>
                    <p>
                      Live output stays in memory; redaction is best effort.
                      Detached processes outside a managed child tree are not
                      supervised.
                    </p>
                    {owned.map((task) => (
                      <article className="task" key={task.id}>
                        <div className="task-head">
                          <div>
                            <strong>
                              {task.project}: {task.template}
                            </strong>
                            <span className={`task-state ${task.state}`}>
                              {task.state}
                            </span>
                            <small>
                              {new Intl.DateTimeFormat(undefined, {
                                timeStyle: "medium",
                              }).format(new Date(task.startedAt))}
                              {task.pid ? ` · PID ${task.pid}` : ""}
                            </small>
                          </div>
                          {task.state === "running" && (
                            <button
                              className="danger"
                              onClick={() =>
                                void run(() => window.dev.stop(task.id))
                              }
                            >
                              <Square size={14} aria-hidden="true" />
                              Stop owned task
                            </button>
                          )}
                        </div>
                        <pre
                          tabIndex={0}
                          aria-label={`${task.template} task output`}
                        >
                          {task.output || "Waiting for output…"}
                        </pre>
                      </article>
                    ))}
                    {!owned.length && (
                      <p>No managed task has run in this project family.</p>
                    )}
                  </section>
                )}
                {tab !== "tasks" &&
                  owned.some((t) => t.state === "running") && (
                    <div className="running-note" role="status">
                      A task is running in this project family. Open Managed
                      tasks for output or stopping.
                    </div>
                  )}
              </>
            ) : (
              <div className="welcome">
                <Code2 size={42} aria-hidden="true" />
                <h2>Choose a project to continue</h2>
                <p>
                  Inspect real commands and docs before starting work. Nothing
                  executes during workspace discovery.
                </p>
              </div>
            )}
          </section>
        </div>
        <footer>Independent by design. Powerful together.</footer>
      </main>
    </div>
  );
}
createRoot(window.document.getElementById("root")!).render(<DevHub />);
