import type { ReactNode } from "react";

interface MarkdownViewProps {
  markdown: string;
  onOpenLink: (url: string) => void;
}

function unescapeInline(text: string): string {
  return text.replace(/\\([\\`*_{}[\]()#+\-.!|~<>])/g, "$1");
}

function renderInline(text: string, onOpenLink: (url: string) => void, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern =
    /(`+)(.+?)\1|\[([^\]]+)\]\(<?(https?:\/\/[^)>\s]+)>?\)|\*\*([^*]+)\*\*|~~([^~]+)~~|_([^_]+)_|(https?:\/\/[^\s<>)]+)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(unescapeInline(text.slice(lastIndex, match.index)));
    }
    const key = `${keyPrefix}-${idx++}`;
    if (match[1] && match[2] !== undefined) {
      nodes.push(<code key={key}>{match[2].trim()}</code>);
    } else if (match[3] && match[4]) {
      const href = match[4];
      nodes.push(
        <button key={key} type="button" className="md-link" onClick={() => onOpenLink(href)}>
          {unescapeInline(match[3])}
        </button>,
      );
    } else if (match[5]) {
      nodes.push(<strong key={key}>{renderInline(match[5], onOpenLink, key)}</strong>);
    } else if (match[6]) {
      nodes.push(<del key={key}>{renderInline(match[6], onOpenLink, key)}</del>);
    } else if (match[7]) {
      nodes.push(<em key={key}>{renderInline(match[7], onOpenLink, key)}</em>);
    } else if (match[8]) {
      const href = match[8];
      nodes.push(
        <button key={key} type="button" className="md-link" onClick={() => onOpenLink(href)}>
          {href}
        </button>,
      );
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(unescapeInline(text.slice(lastIndex)));
  }
  return nodes;
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

/** Lightweight, zero-XSS Markdown renderer tailored to Jira Cloud ADF Markdown output. */
export function MarkdownView({ markdown, onOpenLink }: MarkdownViewProps) {
  const source = markdown.trim();
  if (!source) {
    return <p className="field-hint">No description provided.</p>;
  }

  const lines = source.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i++;
      continue;
    }

    // Fenced code block
    const fenceMatch = /^(`{3,})(.*)$/.exec(line.trim());
    if (fenceMatch) {
      const fence = fenceMatch[1];
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence)) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(
        <pre key={`code-${i}`}>
          <code>{codeLines.join("\n")}</code>
        </pre>,
      );
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
      blocks.push(<hr key={`hr-${i}`} />);
      i++;
      continue;
    }

    // Heading
    const headingMatch = /^(#{1,6})\s+(.*)$/.exec(line);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = renderInline(headingMatch[2], onOpenLink, `h-${i}`);
      if (level === 1) blocks.push(<h1 key={`h-${i}`}>{content}</h1>);
      else if (level === 2) blocks.push(<h2 key={`h-${i}`}>{content}</h2>);
      else if (level === 3) blocks.push(<h3 key={`h-${i}`}>{content}</h3>);
      else blocks.push(<h4 key={`h-${i}`}>{content}</h4>);
      i++;
      continue;
    }

    // Blockquote
    if (line.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].startsWith(">")) {
        quoteLines.push(lines[i].replace(/^>\s?/, ""));
        i++;
      }
      blocks.push(
        <blockquote key={`bq-${i}`}>
          <MarkdownView markdown={quoteLines.join("\n")} onOpenLink={onOpenLink} />
        </blockquote>,
      );
      continue;
    }

    // GFM Table
    if (
      line.trim().startsWith("|") &&
      i + 1 < lines.length &&
      /^\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1].trim())
    ) {
      const headers = splitTableRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      blocks.push(
        <table key={`tbl-${i}`}>
          {headers.some(Boolean) ? (
            <thead>
              <tr>
                {headers.map((cell, idx) => (
                  <th key={idx}>{renderInline(cell.replace(/<br>/g, " "), onOpenLink, `th-${i}-${idx}`)}</th>
                ))}
              </tr>
            </thead>
          ) : null}
          <tbody>
            {rows.map((row, rIdx) => (
              <tr key={rIdx}>
                {row.map((cell, cIdx) => (
                  <td key={cIdx}>
                    {cell.split("<br>").map((part, pIdx) => (
                      <div key={pIdx}>
                        {renderInline(part, onOpenLink, `td-${i}-${rIdx}-${cIdx}-${pIdx}`)}
                      </div>
                    ))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>,
      );
      continue;
    }

    // Unordered list
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ""));
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`}>
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, onOpenLink, `uli-${i}-${idx}`)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ""));
        i++;
      }
      blocks.push(
        <ol key={`ol-${i}`}>
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, onOpenLink, `oli-${i}-${idx}`)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    // Paragraph
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(`{3,}|#{1,6}\s|>\s?|\s*[-*]\s+|\s*\d+\.\s+|(-{3,}|\*{3,}|_{3,})$)/.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    blocks.push(
      <p key={`p-${i}`}>
        {paraLines.map((pl, idx) => (
          <span key={idx}>
            {idx > 0 ? <br /> : null}
            {renderInline(pl.replace(/\s{2}$/, ""), onOpenLink, `p-${i}-${idx}`)}
          </span>
        ))}
      </p>,
    );
  }

  return <div className="md-body">{blocks}</div>;
}
