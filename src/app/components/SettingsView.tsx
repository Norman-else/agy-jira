import { useEffect, useRef, useState } from "react";
import type { App } from "@modelcontextprotocol/ext-apps";
import { CheckCircle2, Download, Loader2, RefreshCw, Save, Search } from "lucide-react";
import {
  DEFAULT_JQL,
  type Board,
  type PublicSettings,
} from "../../shared/types";
import { callTool } from "../api";
import { Modal } from "./Modal";

type UpdateAvailable = {
  status: "available";
  source: string;
  mode: "git" | "archive";
  currentRevision: string;
  targetRevision: string;
  summary: string;
  confirmation: string;
};

type UpdateCheckResponse =
  | { status: "current"; message: string; currentRevision?: string }
  | UpdateAvailable;

function shortRev(rev: string): string {
  return /^[a-f0-9]{12,}$/i.test(rev) ? rev.slice(0, 7) : rev;
}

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

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [boardsLoading, setBoardsLoading] = useState(false);
  const [boardsSaving, setBoardsSaving] = useState(false);
  const [boardsFilter, setBoardsFilter] = useState("");
  const [boardsError, setBoardsError] = useState<string | null>(null);
  const [boards, setBoards] = useState<Board[]>([]);
  const boardIdsRef = useRef<number[]>(settings.boardIds);
  const boardSaveSeq = useRef(0);

  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [applyingUpdate, setApplyingUpdate] = useState(false);
  const [availableUpdate, setAvailableUpdate] = useState<UpdateAvailable | null>(null);
  const [updateBanner, setUpdateBanner] = useState<{
    tone: "success" | "error" | "info";
    text: string;
  } | null>(null);

  useEffect(() => {
    setBaseUrl(settings.baseUrl);
    setEmail(settings.email);
    setDefaultJql(settings.defaultJql || DEFAULT_JQL);
    setBoardIds(settings.boardIds);
    boardIdsRef.current = settings.boardIds;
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
        boardIds: boardIdsRef.current,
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

  async function handleCheckUpdate() {
    setCheckingUpdate(true);
    setUpdateBanner(null);
    try {
      const res = await callTool<UpdateCheckResponse>(app, "app_check_plugin_update");
      if (res.status === "available") {
        setAvailableUpdate(res);
      } else {
        setUpdateBanner({ tone: "info", text: res.message });
      }
    } catch (err) {
      setUpdateBanner({ tone: "error", text: (err as Error).message });
    } finally {
      setCheckingUpdate(false);
    }
  }

  async function handleConfirmUpdate() {
    if (!availableUpdate) return;
    const confirmation = availableUpdate.confirmation;
    setApplyingUpdate(true);
    setUpdateBanner(null);
    try {
      const res = await callTool<{ status: "updated"; message: string }>(
        app,
        "app_apply_plugin_update",
        { confirmation },
      );
      setAvailableUpdate(null);
      setUpdateBanner({ tone: "success", text: res.message });
      onToast("Jira plugin updated", "success");
    } catch (err) {
      setAvailableUpdate(null);
      setUpdateBanner({ tone: "error", text: (err as Error).message });
    } finally {
      setApplyingUpdate(false);
    }
  }

  async function toggleBoard(id: number) {
    const prev = boardIdsRef.current;
    const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
    boardIdsRef.current = next;
    setBoardIds(next);

    const seq = ++boardSaveSeq.current;
    setBoardsSaving(true);
    setBoardsError(null);
    try {
      const res = await callTool<{ settings: PublicSettings }>(app, "app_save_settings", {
        boardIds: next,
      });
      if (seq === boardSaveSeq.current) {
        onSettingsUpdated(res.settings);
      }
    } catch (err) {
      if (seq === boardSaveSeq.current) {
        boardIdsRef.current = prev;
        setBoardIds(prev);
        const msg = (err as Error).message;
        setBoardsError(msg);
        onToast(msg, "error");
      }
    } finally {
      if (seq === boardSaveSeq.current) {
        setBoardsSaving(false);
      }
    }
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

      {/* Plugin updates */}
      <div className="settings-card">
        <div className="row-between">
          <div>
            <div className="settings-card-title">Plugin updates</div>
            <div className="field-hint">
              Review the update source and version before downloading and installing a new version
              of Jira.
            </div>
          </div>
          <button
            type="button"
            className="btn"
            disabled={checkingUpdate || applyingUpdate || Boolean(availableUpdate)}
            onClick={() => void handleCheckUpdate()}
          >
            {checkingUpdate || applyingUpdate ? (
              <Loader2 size={13} className="spin" />
            ) : (
              <Download size={13} />
            )}
            {applyingUpdate ? "Updating…" : checkingUpdate ? "Checking…" : "Check updates"}
          </button>
        </div>
        {updateBanner ? (
          <div
            className={`banner ${updateBanner.tone === "info" ? "" : updateBanner.tone}`}
          >
            <span>{updateBanner.text}</span>
          </div>
        ) : null}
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
            <div className="row-inline">
              <div className="settings-card-title">Sprint Boards</div>
              {boardsSaving ? (
                <span className="count-pill">Saving…</span>
              ) : boardIds.length > 0 ? (
                <span className="count-pill" style={{ color: "var(--accent)" }}>
                  {boardIds.length} selected
                </span>
              ) : null}
            </div>
            <div className="field-hint">
              Select Scrum boards whose active and upcoming sprints appear in the sprint switcher.
              Changes save automatically.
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
          <>
            {boards.length > 6 ? (
              <div className="search-bar" style={{ minHeight: 34 }}>
                <Search size={13} />
                <input
                  className="search-input"
                  style={{ padding: "5px 0", fontSize: 12.5 }}
                  value={boardsFilter}
                  onChange={(e) => setBoardsFilter(e.target.value)}
                  placeholder="Filter boards…"
                />
              </div>
            ) : null}
            <div className="scroll-box">
              {boards
                .filter((b) => {
                  const q = boardsFilter.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    b.name.toLowerCase().includes(q) ||
                    (b.project?.toLowerCase().includes(q) ?? false)
                  );
                })
                .map((board) => {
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
                          onChange={() => void toggleBoard(board.id)}
                        />
                        <span style={{ fontWeight: checked ? 600 : 400 }}>{board.name}</span>
                      </span>
                      {board.project ? <span className="count-pill">{board.project}</span> : null}
                    </label>
                  );
                })}
            </div>
          </>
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
        <div className="field-hint">Used by ticket search when no query is supplied.</div>
      </div>

      {/* Confirm update modal */}
      {availableUpdate ? (
        <Modal
          title="Update Jira?"
          onClose={() => setAvailableUpdate(null)}
          closeDisabled={applyingUpdate}
          footer={
            <>
              <button
                type="button"
                className="btn"
                disabled={applyingUpdate}
                onClick={() => setAvailableUpdate(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={applyingUpdate}
                onClick={() => void handleConfirmUpdate()}
              >
                {applyingUpdate ? (
                  <>
                    <Loader2 size={13} className="spin" />
                    Downloading &amp; installing…
                  </>
                ) : (
                  <>
                    <Download size={13} />
                    Download and install
                  </>
                )}
              </button>
            </>
          }
        >
          <div>Download and install this version of the Jira plugin?</div>

          <div className="settings-card" style={{ padding: 11, gap: 8 }}>
            <div className="field">
              <span className="details-label">Update source</span>
              <span style={{ fontFamily: "var(--mono)", fontSize: 12 }}>
                {availableUpdate.source}
              </span>
            </div>
            <div className="grid-2">
              <div className="field">
                <span className="details-label">Installed version</span>
                <span style={{ fontFamily: "var(--mono)", fontSize: 12 }}>
                  {shortRev(availableUpdate.currentRevision)}
                </span>
              </div>
              <div className="field">
                <span className="details-label">New version</span>
                <span style={{ fontFamily: "var(--mono)", fontSize: 12, color: "var(--accent)" }}>
                  {shortRev(availableUpdate.targetRevision)}
                </span>
              </div>
            </div>
            {availableUpdate.summary ? (
              <div className="field">
                <span className="details-label">Latest changes</span>
                <pre
                  style={{
                    margin: 0,
                    padding: "6px 8px",
                    borderRadius: 6,
                    background: "var(--bg-0)",
                    border: "1px solid var(--border-0)",
                    fontFamily: "var(--mono)",
                    fontSize: 11.5,
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {availableUpdate.summary}
                </pre>
              </div>
            ) : null}
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
