import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, ChevronUp, Search } from "lucide-react";

export interface SelectOption {
  value: string;
  label: string;
  sublabel?: string;
  group?: string;
}

interface CustomSelectProps {
  id?: string;
  value: string;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  onChange: (value: string) => void;
}

export function CustomSelect({
  id,
  value,
  options,
  placeholder = "Select…",
  disabled = false,
  searchable = false,
  searchPlaceholder = "Filter options…",
  onChange,
}: CustomSelectProps) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const [highlighted, setHighlighted] = useState(0);
  const [menuStyle, setMenuStyle] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  );

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.sublabel?.toLowerCase().includes(q) ?? false) ||
        (opt.group?.toLowerCase().includes(q) ?? false),
    );
  }, [options, filter]);

  const reposition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const gap = 4;
    const margin = 12;
    const spaceBelow = window.innerHeight - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const desired = Math.min(280, Math.max(120, spaceBelow));
    const openUpward = spaceBelow < 180 && spaceAbove > spaceBelow;
    const maxHeight = Math.min(280, Math.max(120, (openUpward ? spaceAbove : spaceBelow) - gap));
    const top = openUpward
      ? Math.max(margin, rect.top - gap - Math.min(desired, maxHeight))
      : rect.bottom + gap;
    setMenuStyle({
      top,
      left: rect.left,
      width: rect.width,
      maxHeight,
    });
  };

  useLayoutEffect(() => {
    if (!open) return;
    reposition();
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    return () => {
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
    };
  }, [open, filtered.length]);

  useEffect(() => {
    if (!open) {
      setFilter("");
      return;
    }
    const currentIndex = filtered.findIndex((opt) => opt.value === value);
    setHighlighted(currentIndex >= 0 ? currentIndex : 0);
    if (searchable) {
      setTimeout(() => searchInputRef.current?.focus(), 0);
    }
  }, [open, searchable]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      } else if (event.key === "ArrowDown") {
        event.preventDefault();
        setHighlighted((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        setHighlighted((prev) =>
          filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0,
        );
      } else if (event.key === "Enter" && filtered[highlighted]) {
        event.preventDefault();
        onChange(filtered[highlighted].value);
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, filtered, highlighted, onChange]);

  const groupedRender = useMemo(() => {
    const sections: { group: string; items: { opt: SelectOption; flatIndex: number }[] }[] = [];
    const byGroup = new Map<string, { opt: SelectOption; flatIndex: number }[]>();
    filtered.forEach((opt, flatIndex) => {
      const key = opt.group ?? "";
      let list = byGroup.get(key);
      if (!list) {
        list = [];
        byGroup.set(key, list);
        sections.push({ group: key, items: list });
      }
      list.push({ opt, flatIndex });
    });
    return sections;
  }, [filtered]);

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className={`custom-select-trigger ${open ? "open" : ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className={`custom-select-value ${selected ? "" : "placeholder"}`}>
          {selected
            ? selected.group
              ? `${selected.group} · ${selected.label}`
              : selected.label
            : placeholder}
        </span>
        {open ? (
          <ChevronUp size={14} className="custom-select-chevron" />
        ) : (
          <ChevronDown size={14} className="custom-select-chevron" />
        )}
      </button>

      {open && menuStyle
        ? createPortal(
            <>
              <div
                className="custom-select-backdrop"
                onMouseDown={(event) => {
                  event.stopPropagation();
                  setOpen(false);
                }}
              />
              <div
                className="custom-select-popover"
                role="listbox"
                style={{
                  top: menuStyle.top,
                  left: menuStyle.left,
                  width: menuStyle.width,
                  maxHeight: menuStyle.maxHeight,
                }}
                onMouseDown={(event) => event.stopPropagation()}
              >
                {searchable ? (
                  <div className="custom-select-search">
                    <Search size={13} />
                    <input
                      ref={searchInputRef}
                      className="custom-select-search-input"
                      value={filter}
                      placeholder={searchPlaceholder}
                      onChange={(e) => {
                        setFilter(e.target.value);
                        setHighlighted(0);
                      }}
                    />
                  </div>
                ) : null}
                <div className="custom-select-list">
                  {filtered.length === 0 ? (
                    <div className="custom-select-empty">No matching options</div>
                  ) : (
                    groupedRender.map((section) => (
                      <div key={section.group || "__default__"}>
                        {section.group ? (
                          <div className="menu-group-label">{section.group}</div>
                        ) : null}
                        {section.items.map(({ opt, flatIndex }) => {
                          const isSelected = opt.value === value;
                          const isActive = flatIndex === highlighted;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              role="option"
                              aria-selected={isSelected}
                              className={`custom-select-option ${isSelected ? "selected" : ""} ${isActive ? "active" : ""}`}
                              onMouseEnter={() => setHighlighted(flatIndex)}
                              onClick={() => {
                                onChange(opt.value);
                                setOpen(false);
                                triggerRef.current?.focus();
                              }}
                            >
                              <span className="custom-select-option-text">
                                <span className="custom-select-option-label">{opt.label}</span>
                                {opt.sublabel ? (
                                  <span className="custom-select-option-sublabel">
                                    {opt.sublabel}
                                  </span>
                                ) : null}
                              </span>
                              {isSelected ? <Check size={13} className="custom-select-check" /> : null}
                            </button>
                          );
                        })}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </>,
            document.body,
          )
        : null}
    </>
  );
}
