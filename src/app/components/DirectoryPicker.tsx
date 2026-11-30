import { useCallback, useEffect, useMemo, useState } from "react";
import type { App } from "@modelcontextprotocol/ext-apps";
import { ArrowUp, Check, Folder, FolderGit2, Loader2, Search } from "lucide-react";
import type { DirectoryListing } from "../../shared/types";
import { callTool } from "../api";
import { Modal } from "./Modal";

interface DirectoryPickerModalProps {
  app: App;
  initialPath?: string;
  onSelect: (path: string) => void;
  onClose: () => void;
}

export function DirectoryPickerModal({
  app,
  initialPath,
  onSelect,
  onClose,
}: DirectoryPickerModalProps) {
  const [listing, setListing] = useState<DirectoryListing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [pathInput, setPathInput] = useState(initialPath ?? "");

  const loadDir = useCallback(
    async (targetPath?: string) => {
      setLoading(true);
      setError(null);
      try {
        const res = await callTool<DirectoryListing>(app, "app_browse_directory", {
          ...(targetPath ? { path: targetPath } : {}),
        });
        setListing(res);
        setPathInput(res.currentPath);
        setFilter("");
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [app],
  );

  useEffect(() => {
    void loadDir(initialPath || undefined);
  }, [loadDir, initialPath]);

  const filteredEntries = useMemo(() => {
    const entries = listing?.entries ?? [];
    const q = filter.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((entry) => entry.name.toLowerCase().includes(q));
  }, [listing, filter]);

  return (
    <Modal
      title="Choose project directory"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!listing?.currentPath}
            onClick={() => {
              if (listing?.currentPath) onSelect(listing.currentPath);
            }}
          >
            <Check size={13} />
            Use this folder
          </button>
        </>
      }
    >
      {/* Drive roots / quick roots */}
      {listing && listing.roots.length > 1 ? (
        <div className="row-inline">
          {listing.roots.map((root) => {
            const currentLower = listing.currentPath.toLowerCase();
            // Highlight the most specific matching root (e.g. Home over / on macOS/Linux).
            const bestRoot = [...listing.roots]
              .filter((r) => currentLower.startsWith(r.toLowerCase()))
              .sort((a, b) => b.length - a.length)[0];
            const active = bestRoot === root;
            const label =
              root === "/"
                ? "/"
                : root.startsWith("/")
                  ? "~"
                  : root.replace(/\\$/, "");
            return (
              <button
                key={root}
                type="button"
                className={`chip-btn ${active ? "active" : ""}`}
                title={root}
                onClick={() => void loadDir(root)}
              >
                {label}
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Path jump bar */}
      <form
        className="row-inline"
        onSubmit={(e) => {
          e.preventDefault();
          void loadDir(pathInput.trim());
        }}
      >
        <button
          type="button"
          className="btn btn-sm"
          title="Parent folder"
          disabled={loading || !listing?.parentPath}
          onClick={() => {
            if (listing?.parentPath) void loadDir(listing.parentPath);
          }}
        >
          <ArrowUp size={13} />
          Up
        </button>
        <input
          className="input"
          style={{ flex: 1, fontFamily: "var(--mono)", fontSize: 12 }}
          value={pathInput}
          onChange={(e) => setPathInput(e.target.value)}
          placeholder="Enter directory path and press Enter"
        />
      </form>

      {/* Current folder indicator */}
      {listing ? (
        <div className="row-between">
          <span className="field-hint" style={{ fontFamily: "var(--mono)" }}>
            {listing.currentPath}
          </span>
          {listing.isGitRepo ? (
            <span className="count-pill" style={{ color: "var(--accent)" }}>
              Git repo
            </span>
          ) : null}
        </div>
      ) : null}

      {/* Filter current folder */}
      <div className="search-bar" style={{ minHeight: 34 }}>
        <Search size={13} />
        <input
          className="search-input"
          style={{ padding: "5px 0", fontSize: 12.5 }}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter folders…"
        />
      </div>

      {error ? <div className="banner error">{error}</div> : null}

      {loading ? (
        <div className="row-inline field-hint" style={{ padding: "12px 2px" }}>
          <Loader2 size={14} className="spin" />
          <span>Loading directories…</span>
        </div>
      ) : (
        <div className="scroll-box" style={{ maxHeight: 280 }}>
          {filteredEntries.length === 0 ? (
            <div className="scroll-item field-hint">No subdirectories found.</div>
          ) : (
            filteredEntries.map((entry) => (
              <div key={entry.path} className="dir-entry-row">
                <button
                  type="button"
                  className="dir-entry-nav"
                  onClick={() => void loadDir(entry.path)}
                  title={`Open ${entry.name}`}
                >
                  {entry.isGitRepo ? (
                    <FolderGit2 size={14} style={{ color: "var(--accent)", flexShrink: 0 }} />
                  ) : (
                    <Folder size={14} style={{ color: "var(--text-1)", flexShrink: 0 }} />
                  )}
                  <span className="dir-entry-name">{entry.name}</span>
                  {entry.isGitRepo ? <span className="count-pill">git</span> : null}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onSelect(entry.path)}
                >
                  Select
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </Modal>
  );
}
