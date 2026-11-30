import { useEffect, useMemo, useState } from "react";
import type { App } from "@modelcontextprotocol/ext-apps";
import { Copy, FolderOpen, Loader2 } from "lucide-react";
import {
  defaultPrompt,
  type AgyModel,
  type PublicSettings,
  type TicketListItem,
} from "../../shared/types";
import {
  callTool,
  copyToClipboard,
  readCapabilities,
  sendMessageToConversation,
} from "../api";
import { CustomSelect } from "./CustomSelect";
import { DirectoryPickerModal } from "./DirectoryPicker";
import { Modal } from "./Modal";

function basenameOf(dirPath: string): string {
  const parts = dirPath.replace(/[\\/]+$/, "").split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || dirPath;
}

export function StartModal({
  app,
  ticket,
  settings,
  onSettingsUpdated,
  onClose,
  onToast,
}: {
  app: App;
  ticket: TicketListItem;
  settings: PublicSettings;
  onSettingsUpdated: (next: PublicSettings) => void;
  onClose: () => void;
  onToast: (message: string, variant?: "success" | "error") => void;
}) {
  const caps = readCapabilities(app);
  const [prompt, setPrompt] = useState(() => defaultPrompt(ticket.key, ticket.url));
  const [projectPath, setProjectPath] = useState(() => settings.recentProjects[0] ?? "");
  const [browsingDir, setBrowsingDir] = useState(false);

  const [models, setModels] = useState<AgyModel[]>([]);
  const [modelsLoading, setModelsLoading] = useState(true);
  const [agyAvailable, setAgyAvailable] = useState(false);
  const [model, setModel] = useState(() => settings.lastModel || "");

  const [useWorktree, setUseWorktree] = useState(false);
  const [branches, setBranches] = useState<string[]>([]);
  const [baseBranch, setBaseBranch] = useState("");
  const [branchesLoading, setBranchesLoading] = useState(false);
  const [branchError, setBranchError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load available Antigravity models via local agy CLI.
  useEffect(() => {
    let active = true;
    setModelsLoading(true);
    callTool<{ available: boolean; models: AgyModel[] }>(app, "app_list_models")
      .then((res) => {
        if (!active) return;
        setAgyAvailable(res.available);
        setModels(res.models);
        setModel((prev) => {
          if (prev && res.models.some((m) => m.id === prev)) return prev;
          return res.models[0]?.id ?? "";
        });
      })
      .catch(() => {
        if (active) setAgyAvailable(false);
      })
      .finally(() => {
        if (active) setModelsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [app]);

  // Auto-fetch origin remote branches whenever Use worktree is turned on for a project.
  useEffect(() => {
    if (!useWorktree || !projectPath.trim()) {
      setBranches([]);
      setBaseBranch("");
      setBranchError(null);
      return;
    }
    let active = true;
    setBranchesLoading(true);
    setBranchError(null);
    callTool<{ defaultBranch: string | null; branches: string[] }>(app, "app_remote_branches", {
      cwd: projectPath.trim(),
    })
      .then((res) => {
        if (!active) return;
        setBranches(res.branches);
        setBaseBranch(res.defaultBranch ?? res.branches[0] ?? "");
      })
      .catch((err) => {
        if (!active) return;
        setBranches([]);
        setBaseBranch("");
        setBranchError((err as Error).message);
      })
      .finally(() => {
        if (active) setBranchesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [app, useWorktree, projectPath]);

  const projectOptions = useMemo(() => {
    const list = [...settings.recentProjects];
    if (projectPath && !list.some((p) => p.toLowerCase() === projectPath.toLowerCase())) {
      list.unshift(projectPath);
    }
    return list.map((dir) => ({
      value: dir,
      label: basenameOf(dir),
      sublabel: dir,
    }));
  }, [settings.recentProjects, projectPath]);

  const modelOptions = useMemo(
    () => models.map((m) => ({ value: m.id, label: m.label, group: m.group })),
    [models],
  );

  const branchOptions = useMemo(
    () =>
      branches.map((b) => ({
        value: b,
        group: b.startsWith("origin/") ? "origin" : undefined,
        label: b.replace(/^origin\//, ""),
      })),
    [branches],
  );

  function rememberProject(dir: string) {
    const normalized = dir.trim();
    if (!normalized) return;
    setProjectPath(normalized);
    setUseWorktree(false);
    setBaseBranch("");
    setBranchError(null);
    const nextRecent = [
      normalized,
      ...settings.recentProjects.filter((p) => p.toLowerCase() !== normalized.toLowerCase()),
    ].slice(0, 12);
    void callTool<{ settings: PublicSettings }>(app, "app_save_settings", {
      recentProjects: nextRecent,
    })
      .then((res) => onSettingsUpdated(res.settings))
      .catch(() => {});
  }

  function validate(): string | null {
    if (!prompt.trim()) return "Enter a prompt.";
    if (!caps.canSendMessage && !projectPath.trim()) {
      return "Choose a project directory.";
    }
    if (useWorktree) {
      if (!projectPath.trim()) return "Choose a project directory for worktree mode.";
      if (branchesLoading) return "Loading remote branches…";
      if (branchError) return branchError;
      if (!baseBranch) return "Choose a base branch.";
    }
    return null;
  }

  async function handleStart() {
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      let finalPrompt = prompt.trim();
      let launchCwd = projectPath.trim();

      if (useWorktree) {
        const wt = await callTool<{ worktreePath: string; branch: string; reused: boolean }>(
          app,
          "app_create_worktree",
          {
            cwd: projectPath.trim(),
            branch: ticket.key,
            baseBranch,
          },
        );
        launchCwd = wt.worktreePath;
        if (!finalPrompt.includes(wt.worktreePath)) {
          finalPrompt = `${finalPrompt}\nWork in git worktree: ${wt.worktreePath}`;
        }
      }

      // Aux pane: prefer native Antigravity new conversation in the active workspace.
      if (caps.canSendMessage) {
        await sendMessageToConversation(app, finalPrompt, "new");
        onToast(`Started agent for ${ticket.key}`, "success");
        onClose();
        return;
      }

      // Global sidebar: launch directly via local agy CLI in the chosen project/worktree directory.
      if (agyAvailable) {
        const res = await callTool<{ pid: number | null; cwd: string; settings?: PublicSettings }>(
          app,
          "app_launch_agy",
          {
            cwd: launchCwd,
            prompt: finalPrompt,
            ...(model ? { model } : {}),
          },
        );
        if (res.settings) onSettingsUpdated(res.settings);
        onToast(`Started agent for ${ticket.key}`, "success");
        onClose();
        return;
      }

      // Graceful fallback when neither aux pane messaging nor local agy CLI is available.
      await copyToClipboard(finalPrompt);
      onToast(`Copied prompt for ${ticket.key} (install agy CLI to launch directly)`, "success");
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <Modal
        title={`Start ${ticket.key}`}
        onClose={onClose}
        closeDisabled={submitting || browsingDir}
        footer={
          <>
            <button type="button" className="btn" disabled={submitting} onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={submitting || (useWorktree && branchesLoading)}
              onClick={() => void handleStart()}
            >
              {submitting ? (
                <>
                  <Loader2 size={13} className="spin" />
                  Starting…
                </>
              ) : (
                "Start"
              )}
            </button>
          </>
        }
      >
        <div style={{ fontSize: 14, fontWeight: 500 }}>{ticket.title}</div>

        {/* 1. Prompt */}
        <div className="field">
          <div className="row-between">
            <label className="field-label" htmlFor="start-prompt">
              Prompt
            </label>
            <button
              type="button"
              className="icon-btn"
              title="Copy prompt"
              style={{ width: 24, height: 24 }}
              onClick={() =>
                void copyToClipboard(prompt.trim()).then(() =>
                  onToast("Prompt copied", "success"),
                )
              }
            >
              <Copy size={12} />
            </button>
          </div>
          <textarea
            id="start-prompt"
            className="textarea"
            value={prompt}
            disabled={submitting}
            onChange={(e) => setPrompt(e.target.value)}
          />
        </div>

        {/* 2. Project */}
        <div className="field">
          <label className="field-label" htmlFor="start-project">
            Project
          </label>
          <div className="row-inline" style={{ flexWrap: "nowrap" }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <CustomSelect
                id="start-project"
                value={projectPath}
                options={projectOptions}
                placeholder="Choose a project directory…"
                disabled={submitting || projectOptions.length === 0}
                searchable={projectOptions.length > 5}
                searchPlaceholder="Filter recent projects…"
                onChange={(nextPath) => {
                  setProjectPath(nextPath);
                  setUseWorktree(false);
                  setBaseBranch("");
                  setBranchError(null);
                  setError(null);
                }}
              />
            </div>
            <button
              type="button"
              className="btn"
              disabled={submitting}
              onClick={() => setBrowsingDir(true)}
            >
              <FolderOpen size={14} />
              Browse
            </button>
          </div>
        </div>

        {/* 3. Model */}
        <div className="field">
          <label className="field-label" htmlFor="start-model">
            Model
          </label>
          {modelsLoading ? (
            <div className="row-inline field-hint" style={{ padding: "6px 2px" }}>
              <Loader2 size={13} className="spin" />
              <span>Loading models…</span>
            </div>
          ) : modelOptions.length > 0 ? (
            <CustomSelect
              id="start-model"
              value={model}
              options={modelOptions}
              placeholder="Choose model"
              disabled={submitting}
              searchable
              searchPlaceholder="Search models…"
              onChange={(nextModel) => {
                setModel(nextModel);
                void callTool<{ settings: PublicSettings }>(app, "app_save_settings", {
                  lastModel: nextModel,
                })
                  .then((res) => onSettingsUpdated(res.settings))
                  .catch(() => {});
              }}
            />
          ) : (
            <div className="field-hint">Using Antigravity default model.</div>
          )}
        </div>

        {/* 4. Use worktree switch */}
        <div className="switch-card">
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 500 }}>Use worktree</div>
            <div className="field-hint">New branch {ticket.key} from a remote branch</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={useWorktree}
            aria-label="Use worktree"
            disabled={submitting || !projectPath.trim()}
            className={`switch-track ${useWorktree ? "checked" : ""}`}
            onClick={() => {
              setUseWorktree((prev) => !prev);
              setError(null);
            }}
          >
            <span className="switch-thumb" />
          </button>
        </div>

        {/* 5. Base branch (auto-fetched when worktree is ON) */}
        {useWorktree ? (
          <div className="field">
            <label className="field-label" htmlFor="start-base-branch">
              Base branch
            </label>
            {branchesLoading ? (
              <div className="row-inline field-hint" style={{ padding: "6px 2px" }}>
                <Loader2 size={13} className="spin" />
                <span>Fetching origin branches…</span>
              </div>
            ) : branchError ? (
              <div className="banner error">{branchError}</div>
            ) : (
              <CustomSelect
                id="start-base-branch"
                value={baseBranch}
                options={branchOptions}
                placeholder="Choose base branch"
                disabled={submitting || branchOptions.length === 0}
                searchable
                searchPlaceholder="Filter branches…"
                onChange={setBaseBranch}
              />
            )}
          </div>
        ) : null}

        {error ? <div className="banner error">{error}</div> : null}
      </Modal>

      {browsingDir ? (
        <DirectoryPickerModal
          app={app}
          initialPath={projectPath || undefined}
          onClose={() => setBrowsingDir(false)}
          onSelect={(chosen) => {
            rememberProject(chosen);
            setBrowsingDir(false);
          }}
        />
      ) : null}
    </>
  );
}
