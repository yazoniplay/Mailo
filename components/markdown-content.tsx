import type { ReactNode } from "react";

type Token = { type: "text" | "code" | "bold" | "italic" | "strike" | "link"; value: string; href?: string };

function safeHref(value: string) {
  try {
    const url = new URL(value);
    return ["https:", "http:", "mailto:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

function inlineTokens(source: string): Token[] {
  const pattern = /`([^`\n]+)`|\*\*([^*\n]+)\*\*|__([^_\n]+)__|~~([^~\n]+)~~|\*([^*\n]+)\*|_([^_\n]+)_|\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g;
  const tokens: Token[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source))) {
    if (match.index > cursor) tokens.push({ type: "text", value: source.slice(cursor, match.index) });
    if (match[1]) tokens.push({ type: "code", value: match[1] });
    else if (match[2] || match[3]) tokens.push({ type: "bold", value: match[2] || match[3] });
    else if (match[4]) tokens.push({ type: "strike", value: match[4] });
    else if (match[5] || match[6]) tokens.push({ type: "italic", value: match[5] || match[6] });
    else if (match[7] && match[8]) {
      const href = safeHref(match[8]);
      tokens.push(href ? { type: "link", value: match[7], href } : { type: "text", value: match[0] });
    }
    cursor = pattern.lastIndex;
  }
  if (cursor < source.length) tokens.push({ type: "text", value: source.slice(cursor) });
  return tokens;
}

function Inline({ value }: { value: string }) {
  return <>{inlineTokens(value).map((token, index) => {
    if (token.type === "code") return <code key={index}>{token.value}</code>;
    if (token.type === "bold") return <strong key={index}>{token.value}</strong>;
    if (token.type === "italic") return <em key={index}>{token.value}</em>;
    if (token.type === "strike") return <del key={index}>{token.value}</del>;
    if (token.type === "link" && token.href) return <a key={index} href={token.href} target="_blank" rel="noopener noreferrer">{token.value}</a>;
    return <span key={index}>{token.value}</span>;
  })}</>;
}

function isUnordered(line: string) { return /^\s*[-*+]\s+/.test(line); }
function isOrdered(line: string) { return /^\s*\d+[.)]\s+/.test(line); }
function isBlockStart(line: string) {
  return /^\s*(#{1,6})\s+/.test(line) || /^\s*```/.test(line) || /^\s*>/.test(line) ||
    /^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line) || isUnordered(line) || isOrdered(line);
}

export default function MarkdownContent({ content, className = "" }: { content: string; className?: string }) {
  const lines = content.replace(/\r\n?/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) { index++; continue; }

    const fence = line.match(/^\s*```\s*([\w+-]*)/);
    if (fence) {
      const language = fence[1] || "text";
      index++;
      const code: string[] = [];
      while (index < lines.length && !/^\s*```\s*$/.test(lines[index])) code.push(lines[index++]);
      if (index < lines.length) index++;
      blocks.push(<pre key={blocks.length} data-language={language}><code>{code.join("\n")}</code></pre>);
      continue;
    }

    const heading = line.match(/^\s*(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      const level = heading[1].length;
      const Tag = (`h${level}`) as keyof JSX.IntrinsicElements;
      blocks.push(<Tag key={blocks.length}><Inline value={heading[2]} /></Tag>);
      index++;
      continue;
    }

    if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
      blocks.push(<hr key={blocks.length} />);
      index++;
      continue;
    }

    if (/^\s*>/.test(line)) {
      const quote: string[] = [];
      while (index < lines.length && /^\s*>/.test(lines[index])) quote.push(lines[index++].replace(/^\s*>\s?/, ""));
      blocks.push(<blockquote key={blocks.length}><MarkdownContent content={quote.join("\n")} /></blockquote>);
      continue;
    }

    if (isUnordered(line) || isOrdered(line)) {
      const ordered = isOrdered(line);
      const items: string[] = [];
      while (index < lines.length && (ordered ? isOrdered(lines[index]) : isUnordered(lines[index]))) {
        items.push(lines[index].replace(ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*+]\s+/, ""));
        index++;
      }
      const List = ordered ? "ol" : "ul";
      blocks.push(<List key={blocks.length}>{items.map((item, itemIndex) => <li key={itemIndex}><Inline value={item} /></li>)}</List>);
      continue;
    }

    const paragraph: string[] = [line.trim()];
    index++;
    while (index < lines.length && lines[index].trim() && !isBlockStart(lines[index])) paragraph.push(lines[index++].trim());
    blocks.push(<p key={blocks.length}><Inline value={paragraph.join(" ")} /></p>);
  }
  return <div className={["mailo-markdown", className].filter(Boolean).join(" ")}>{blocks}</div>;
}
