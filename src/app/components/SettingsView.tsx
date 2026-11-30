import { useEffect, useState } from "react";
import type { App } from "@modelcontextprotocol/ext-apps";
import { CheckCircle2, FolderGit2, Loader2, Plus, RefreshCw, Save, Trash2 } from "lucide-react";
import {
  DEFAULT_JQL,
  type Board,
  type LocalProject,
  type PublicSettings,
} from "../../shared/types";
import { callTool } from "../api";

export function SettingsView({
  app,
  settings,
  onSettingsUpdated,
  onDone,
  onToast,
}: {
  app: App;
  settings: PublicSettings;
  onSettingsUpdated: (next: PublicSettings) => void;
  onDone: () => void;
  onToast: (message: string, variant?: "success" | "error") => void;
}) {
  const [baseUrl, setBaseUrl] = useState(settings.baseUrl);
  const [email, setEmail] = useState(settings.email);
  const [apiToken, setApiToken] = useState("");
  const [defaultJql, setDefaultJql] = useState(settings.defaultJql || DEFAULT_JQL);
  const [boardIds, setBoardIds] = useState<number[]>(settings.boardIds);
  const [projects, setProjects] = useState<LocalProject[]>(settings.projects);

  const [newProjName, setNewProjName] = useState("");
  const [newProjPath, setNewProjPath] = useState("");
  const [newProjBase, setNewProjBase] = useState("");

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [boardsLoading, setBoardsLoading] = useState(false);
  const [boardsError, setBoardsError] = useState<string | null>(null);
  const [boards, setBoards] = useState<Board[]>([]);

  useEffect(() => {
    setBaseUrl(settings.baseUrl);
    setEmail(settings.email);
    setDefaultJql(settings.defaultJql || DEFAULT_JQL);
    setBoardIds(settings.boardIds);
    setProjects(settings.projects);
  }, [settings]);

  async function loadBoards() {
    setBoardsLoading(true);
    setBoardsError(null);
    try {
      const res = await callTool<{ boards: Board[] }>(app, "app_list_boards");
      setBoards(res.boards);
    } catch (err) {
      setBoardsError((err as Error).message);
    } finally {
      setBoardsLoading(false);
    }
  }

  useEffect(() => {
    if (settings.configured) {
      void loadBoards();
    }
  }, [settings.configured]);

  async function handleSave() {
    setSaving(true);
    try {
      const res = await callTool<{ settings: PublicSettings }>(app, "app_save_settings", {
        baseUrl: baseUrl.trim(),
        email: email.trim(),
        ...(apiToken.trim() ? { apiToken: apiToken.trim() } : {}),
        defaultJql: defaultJql.trim() || DEFAULT_JQL,
        boardIds,
        projects,
      });
      setApiToken("");
      onSettingsUpdated(res.settings);
      onToast("Jira settings saved", "success");
      if (res.settings.configured && boards.length === 0) {
        void loadBoards();
      }
    } catch (err) {
      onToast((err as Error).message, "error");
    } finally {
      setSaving(false);
    }
  }

  async function handleTest() {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await callTool<{ displayName: string }>(app, "app_test_connection", {
        baseUrl: baseUrl.trim(),
        email: email.trim(),
        ...(apiToken.trim() ? { apiToken: apiToken.trim() } : {}),
      });
      setTestResult({ ok: true, text: `Connected as ${res.displayName}` });
    } catch (err) {
      setTestResult({ ok: false, text: (err as Error).message });
    } finally {
      setTesting(false);
    }
  }

  function toggleBoard(id: number) {
    setBoardIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }

  function addProject() {
    const path = newProjPath.trim();
    if (!path) return;
    const fallbackName = path.split(/[\\/]/).filter(Boolean).pop() || "Repository";
    const entry: LocalProject = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: newProjName.trim() || fallbackName,
      path,
      defaultBaseBranch: newProjBase.trim(),
    };
    setProjects((prev) => [...prev, entry]);
    setNewProjName("");
    setNewProjPath("");
    setNewProjBase("");
  }

  function removeProject(id: string) {
    setProjects((prev) => prev.filter((p) => p.id !== id));
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div className="row-between">
        <div>
          <div style={{ fontSize: 15, fontWeight: 600 }}>Jira Settings</div>
          <div className="field-hint">
            Credentials are stored locally in Antigravity plugin data and never sent to the model.
          </div>
        </div>
        <div className="row-inline">
          <button type="button" className="btn" onClick={onDone}>
            Back to Board
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            {saving ? <Loader2 size={13} className="spin" /> : <Save size={13} />}
            {saving ? "Saving…" : "Save settings"}
          </button>
        </div>
      </div>

      {/* Connection */}
      <div className="settings-card">
        <div className="settings-card-title">Jira Cloud Connection</div>
        <div className="grid-2">
          <div className="field">
            <label className="field-label" htmlFor="cfg-url">
              Jira URL
            </label>
            <input
              id="cfg-url"
              className="input"
              placeholder="https://your-site.atlassian.net"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="cfg-email">
              Email
            </label>
            <input
              id="cfg-email"
              className="input"
              placeholder="you@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
        </div>
        <div className="field">
          <div className="row-between">
            <label className="field-label" htmlFor="cfg-token">
              API Token
            </label>
            {settings.hasApiToken ? (
              <span className="count-pill" style={{ color: "var(--success)" }}>
                Token saved
              </span>
            ) : null}
          </div>
          <input
            id="cfg-token"
            type="password"
            className="input"
            placeholder={
              settings.hasApiToken
                ? "Leave blank to keep existing saved API token"
                : "Paste your Atlassian API token"
            }
            value={apiToken}
            onChange={(e) => setApiToken(e.target.value)}
          />
        </div>
        <div className="row-inline">
          <button
            type="button"
            className="btn"
            disabled={testing || !baseUrl.trim() || !email.trim()}
            onClick={() => void handleTest()}
          >
            {testing ? <Loader2 size={13} className="spin" /> : <CheckCircle2 size={13} />}
            Test connection
          </button>
          {testResult ? (
            <span style={{ color: testResult.ok ? "var(--success)" : "var(--danger)" }}>
              {testResult.text}
            </span>
          ) : null}
        </div>
      </div>

      {/* Sprint boards */}
      <div className="settings-card">
        <div className="row-between">
          <div>
            <div className="settings-card-title">Sprint Boards</div>
            <div className="field-hint">
              Select Scrum boards whose active and upcoming sprints appear in the sprint switcher.
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            disabled={boardsLoading || !settings.configured}
            onClick={() => void loadBoards()}
          >
            <RefreshCw size={12} className={boardsLoading ? "spin" : ""} />
            Load boards
          </button>
        </div>
        {!settings.configured ? (
          <div className="field-hint">Save your Jira connection first to load Scrum boards.</div>
        ) : boardsError ? (
          <div className="banner error">{boardsError}</div>
        ) : boardsLoading && boards.length === 0 ? (
          <div className="row-inline field-hint">
            <Loader2 size={13} className="spin" />
            <span>Loading Scrum boards…</span>
          </div>
        ) : boards.length === 0 ? (
          <div className="field-hint">No Scrum boards found.</div>
        ) : (
          <div className="scroll-box">
            {boards.map((board) => {
              const checked = boardIds.includes(board.id);
              return (
                <label
                  key={board.id}
                  className="scroll-item toggle-row"
                  style={{ flexDirection: "row", justifyContent: "space-between" }}
                >
                  <span className="row-inline">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleBoard(board.id)}
                    />
                    <span style={{ fontWeight: checked ? 600 : 400 }}>{board.name}</span>
                  </span>
                  {board.project ? <span className="count-pill">{board.project}</span> : null}
                </label>
              );
            })}
          </div>
        )}
      </div>

      {/* Default JQL */}
      <div className="settings-card">
        <div className="row-between">
          <div className="settings-card-title">Default Search JQL</div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setDefaultJql(DEFAULT_JQL)}
          >
            Reset default
          </button>
        </div>
        <input
          className="input"
          value={defaultJql}
          onChange={(e) => setDefaultJql(e.target.value)}
        />
        <div className="field-hint">
          Used by ticket search when no query is supplied.
        </div>
      </div>

      {/* Local Git Projects for Worktree mode */}
      <div className="settings-card">
        <div>
          <div className="settings-card-title">Local Git Projects (Worktree Mode)</div>
          <div className="field-hint">
            Save local git repositories so you can pick a project and remote base branch when
            starting a ticket in a fresh git worktree.
          </div>
        </div>
        {projects.length > 0 ? (
          <div className="scroll-box">
            {projects.map((project) => (
              <div
                key={project.id}
                className="scroll-item"
                style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}
              >
                <div style={{ minWidth: 0 }}>
                  <div className="row-inline">
                    <FolderGit2 size={13} />
                    <strong>{project.name}</strong>
                    {project.defaultBaseBranch ? (
                      <span className="count-pill">{project.defaultBaseBranch}</span>
                    ) : null}
                  </div>
                  <div className="field-hint" style={{ fontFamily: "var(--mono)" }}>
                    {project.path}
                  </div>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Remove ${project.name}`}
                  onClick={() => removeProject(project.id)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        ) : null}

        <div className="grid-2">
          <input
            className="input"
            placeholder="Project name (optional)"
            value={newProjName}
            onChange={(e) => setNewProjName(e.target.value)}
          />
          <input
            className="input"
            placeholder="Default base branch (e.g. origin/main)"
            value={newProjBase}
            onChange={(e) => setNewProjBase(e.target.value)}
          />
        </div>
        <div className="row-inline">
          <input
            className="input"
            style={{ flex: 1 }}
            placeholder="Local repo path (e.g. K:\PersonalWorkspace\my-app)"
            value={newProjPath}
            onChange={(e) => setNewProjPath(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") addProject();
            }}
          />
          <button
            type="button"
            className="btn"
            disabled={!newProjPath.trim()}
            onClick={addProject}
          >
            <Plus size={14} />
            Add project
          </button>
        </div>
      </div>
    </div>
  );
}
