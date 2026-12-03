"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Archive, Bell, CalendarClock, Check, ChevronDown, ChevronRight, CircleHelp,
  ClipboardCheck, Command, Copy, Inbox, Layers3, Mail, Menu, MoreHorizontal,
  Plus, RefreshCw, Search, Send, Settings2, ShieldCheck, Star, Tag, Clock3,
  CircleCheck, CircleAlert, ListTodo, X
} from "lucide-react";

type View = "inbox" | "starred" | "sent" | "scheduled" | "actions";
type GmailMessage = {
  provider_message_id: string;
  from_address: { name?: string; address?: string } | string | null;
  subject: string | null;
  snippet: string | null;
  received_at: string;
  is_read: boolean;
  is_starred: boolean;
  labels?: string[] | null;
};
type Message = {
  id: string; sender: string; email: string; initials: string; subject: string;
  snippet: string; receivedAt: string; unread: boolean; starred: boolean; labels: string[];
};
type LocalTask = { id: string; title: string; sender: string; sourceId: string; done: boolean };

function senderDetails(from: GmailMessage["from_address"]) {
  if (typeof from === "string") return { name: from, email: "" };
  return { name: from?.name || from?.address || "Unknown sender", email: from?.address || "" };
}
function initialsFor(name: string) {
  return name.split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "?";
}
function cleanPreview(value: string | null | undefined) {
  if (!value) return "No preview available for this message.";
  const entities: Record<string, string> = {
    "&amp;": "&", "&quot;": '"', "&apos;": "'", "&#39;": "'", "&#x27;": "'",
    "&lt;": "<", "&gt;": ">", "&nbsp;": " "
  };
  return value
    .replace(/&(amp|quot|apos|lt|gt|nbsp);|&#39;|&#x27;/gi, (entity) => entities[entity.toLowerCase()] ?? entity)
    .replace(/&#(\d+);/g, (_, code: string) => {
      const point = Number(code);
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : "";
    })
    .replace(/&#x([\da-f]+);/gi, (_, code: string) => {
      const point = Number.parseInt(code, 16);
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : "";
    })
    .replace(/<[^>]*>/g, " ")
    .replace(/[\u200B\u200C\u200D\uFEFF]/g, "")
    .replace(/[\s\u00a0]+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim();
}
function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toDateString() === new Date().toDateString()
    ? new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" }).format(date)
    : new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(date);
}
function getSignals(message: Message) {
  const text = (message.subject + " " + message.snippet).toLowerCase();
  const signals: string[] = [];
  if (/deploy(?:ment)? (?:has )?failed|failed to deploy|production build failed|build failed|release failed|pipeline failed|ci(?:\/cd)? failed|vercel.{0,30}failed/.test(text)) signals.push("Deployment failure");
  if (/security code|verification code|one[- ]time (?:code|password)|\botp\b|two[- ]factor|2fa|new sign[- ]in|unusual sign[- ]in|password reset|suspicious activity/.test(text)) signals.push("Security / verification");
  if (/account alert|account suspended|account disabled|unusual activity|quota exceeded|service outage|service degraded|payment failed|billing issue/.test(text)) signals.push("Account alert");
  if (/urgent|asap|immediately|time.sensitive|priority|action required/.test(text)) signals.push("Possibly urgent");
  if (/\?|could you|can you|please (send|confirm|review|share|let me know)/.test(text)) signals.push("Response may be needed");
  if (/meeting|calendar|schedule|appointment|call at/.test(text)) signals.push("Scheduling");
  if (/invoice|payment|receipt|billing|€|\$|sek/.test(text)) signals.push("Finance");
  if (/deadline|due by|by (monday|tuesday|wednesday|thursday|friday|tomorrow|today)|eod/.test(text)) signals.push("Deadline mentioned");
  if (message.starred) signals.push("Starred");
  return signals;
}
function suggestedNextStep(message: Message, signals: string[]) {
  if (signals.includes("Security / verification")) return "Check whether you initiated this sign-in or verification request. Never share a security code with anyone; use the official account site if it looks unexpected.";
  if (signals.includes("Deployment failure")) return "Open the deployment provider and inspect the failed build or deployment logs. Confirm the production status before retrying.";
  if (signals.includes("Account alert")) return "Verify this alert directly in the service's official dashboard before changing account or billing settings.";
  if (signals.includes("Possibly urgent")) return "Review this message soon. The preview contains urgency-related wording.";
  if (signals.includes("Deadline mentioned")) return "Check the full email for the exact deadline and decide whether it needs a task.";
  if (signals.includes("Response may be needed")) return "Review the question or request and decide whether a reply is needed.";
  if (signals.includes("Scheduling")) return "Check whether this message requires a calendar update.";
  if (signals.includes("Finance")) return "Verify the amount and payment context before taking action.";
  return "Read the full conversation in Gmail and decide whether it needs a follow-up.";
}

export default function InboxPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<View>("inbox");
  const [query, setQuery] = useState("");
  const [account, setAccount] = useState("");
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [selectedRows, setSelectedRows] = useState<string[]>([]);
  const [tasks, setTasks] = useState<LocalTask[]>([]);

  const loadMessages = useCallback(async (runSync = false) => {
    setError("");
    if (runSync) setSyncing(true); else setLoading(true);
    try {
      if (runSync) {
        const syncResponse = await fetch("/api/integrations/gmail/sync", { method: "POST" });
        if (!syncResponse.ok) throw new Error("Gmail sync failed. Try again in a moment.");
      }
      const response = await fetch("/api/integrations/gmail/messages", { cache: "no-store" });
      if (response.status === 401) throw new Error("Your Mailo session has expired. Sign in again.");
      if (!response.ok) throw new Error("Mailo could not load your inbox.");
      const data = await response.json() as { connected?: boolean; account?: string; lastSyncedAt?: string; messages?: GmailMessage[] };
      if (!data.connected) {
        setMessages([]); setAccount(""); setLastSyncedAt(null); return;
      }
      const next = (data.messages ?? []).map((item) => {
        const sender = senderDetails(item.from_address);
        return {
          id: item.provider_message_id, sender: cleanPreview(sender.name), email: sender.email,
          initials: initialsFor(sender.name), subject: cleanPreview(item.subject) || "(no subject)",
          snippet: cleanPreview(item.snippet), receivedAt: item.received_at,
          unread: !item.is_read, starred: item.is_starred, labels: item.labels ?? []
        };
      });
      setMessages(next); setAccount(data.account ?? "Gmail connected");
      setLastSyncedAt(data.lastSyncedAt ?? null);
      setSelectedId((current) => current && next.some((item) => item.id === current) ? current : next[0]?.id ?? null);
      setSelectedRows([]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong while loading your inbox.");
    } finally { setLoading(false); setSyncing(false); }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const connected = params.get("gmail") === "connected";
    void loadMessages(connected);
    if (params.has("gmail")) window.history.replaceState({}, "", window.location.pathname);
  }, [loadMessages]);

  const unreadCount = messages.filter((message) => message.unread).length;
  const starredCount = messages.filter((message) => message.starred).length;
  const viewTitle: Record<View, string> = { inbox: "Inbox", starred: "Starred", sent: "Sent", scheduled: "Scheduled", actions: "Action queue" };
  const visibleMessages = useMemo(() => {
    const term = query.trim().toLowerCase();
    return messages.filter((message) => {
      const inView = activeView === "inbox" ? !message.labels.includes("SENT")
        : activeView === "starred" ? message.starred
        : activeView === "sent" ? message.labels.includes("SENT") : false;
      const matches = !term || [message.sender, message.email, message.subject, message.snippet].some((value) => value.toLowerCase().includes(term));
      return inView && matches;
    });
  }, [activeView, messages, query]);
  const selected = messages.find((message) => message.id === selectedId) ?? null;
  const selectedSignals = selected ? getSignals(selected) : [];
  const openTasks = tasks.filter((task) => !task.done);

  function notify(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 2600);
  }
  function setView(view: View) {
    setActiveView(view); setMobileNavOpen(false); setSelectedRows([]);
    if (view === "inbox" || view === "starred" || view === "sent") {
      const first = messages.find((message) => view === "inbox" ? !message.labels.includes("SENT") : view === "starred" ? message.starred : message.labels.includes("SENT"));
      setSelectedId(first?.id ?? null);
    } else setSelectedId(null);
  }
  function toggleRow(id: string) {
    setSelectedRows((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  }
  function addTasks(ids: string[]) {
    const additions = messages.filter((message) => ids.includes(message.id) && !tasks.some((task) => task.sourceId === message.id))
      .map((message) => ({ id: message.id, title: message.subject, sender: message.sender, sourceId: message.id, done: false }));
    if (!additions.length) { notify("Those messages are already in your action queue."); return; }
    setTasks((current) => [...current, ...additions]);
    setSelectedRows([]);
    notify(additions.length + " item" + (additions.length === 1 ? "" : "s") + " added to this session's action queue.");
  }
  async function copySelected() {
    const selectedMessages = messages.filter((message) => selectedRows.includes(message.id));
    if (!selectedMessages.length) return;
    const content = selectedMessages.map((message) => [message.sender, message.subject, message.snippet].join("\n")).join("\n\n");
    try { await navigator.clipboard.writeText(content); notify("Selected message summaries copied."); }
    catch { notify("Clipboard access is unavailable in this browser."); }
  }

  return (
    <main className="mailo-command">
      <aside className={mobileNavOpen ? "mailo-rail rail-open" : "mailo-rail"}>
        <a href="/inbox" className="mailo-monogram" aria-label="Mailo inbox">M</a>
        <button className="rail-compose" onClick={() => notify("Sending and composing are disabled while Mailo is read-only.")} aria-label="Compose"><Plus size={19} /></button>
        <div className="rail-group"><span className="rail-caption">MAIL</span>
          <button className={activeView === "inbox" ? "rail-link active" : "rail-link"} onClick={() => setView("inbox")} title="Inbox" aria-label="Inbox"><Inbox size={19} />{unreadCount > 0 && <i>{unreadCount}</i>}</button>
          <button className={activeView === "starred" ? "rail-link active" : "rail-link"} onClick={() => setView("starred")} title={"Starred (" + starredCount + ")"} aria-label="Starred"><Star size={19} /></button>
          <button className={activeView === "sent" ? "rail-link active" : "rail-link"} onClick={() => setView("sent")} title="Sent" aria-label="Sent"><Send size={19} /></button>
          <button className={activeView === "scheduled" ? "rail-link active" : "rail-link"} onClick={() => setView("scheduled")} title="Scheduled" aria-label="Scheduled"><CalendarClock size={19} /></button>
        </div>
        <div className="rail-divider" />
        <div className="rail-group"><span className="rail-caption">FOCUS</span>
          <button className={activeView === "actions" ? "rail-link active" : "rail-link"} onClick={() => setView("actions")} title={"Action queue (" + openTasks.length + ")"} aria-label="Action queue"><ClipboardCheck size={19} />{openTasks.length > 0 && <i>{openTasks.length}</i>}</button>
          <button className="rail-link" onClick={() => notify("Smart folders will be available when intent classification is added.")} title="Smart folders" aria-label="Smart folders"><Layers3 size={19} /></button>
        </div>
        <div className="rail-spacer" />
        <div className="rail-group rail-bottom">
          <button className="rail-link" onClick={() => notify("Labels are not synced into Mailo yet.")} title="Labels" aria-label="Labels"><Tag size={19} /></button>
          <button className="rail-link" onClick={() => notify("Account settings are managed in your Mailo profile.")} title="Settings" aria-label="Settings"><Settings2 size={19} /></button>
          <div className="rail-avatar" title={account || "Mailo account"}>{account ? initialsFor(account) : "M"}</div>
          <span className="readonly-pill">read-only</span>
        </div>
      </aside>
      {mobileNavOpen && <button className="rail-scrim" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}

      <section className="mailo-feed">
        <header className="feed-header">
          <div className="feed-heading-line">
            <div className="feed-breadcrumb"><button className="mobile-rail-toggle" onClick={() => setMobileNavOpen(true)} aria-label="Open navigation"><Menu size={18} /></button><span>Workspace</span><ChevronRight size={14} /><strong>{viewTitle[activeView]}</strong></div>
            <div className="feed-header-actions"><span className="connection-indicator"><i />{account ? "Gmail connected" : "Not connected"}</span><button className="feed-icon-button" aria-label="Help" onClick={() => notify("Mailo syncs Gmail previews and metadata in read-only mode.")}><CircleHelp size={17} /></button><button className="feed-icon-button" aria-label="Notifications" onClick={() => notify("You're all caught up.")}><Bell size={17} /></button></div>
          </div>
          <label className="command-search"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search anything..." aria-label="Search emails" /><kbd><Command size={11} /> K</kbd></label>
        </header>
        <div className="feed-scroll">
          <div className="feed-title-row"><div><div className="feed-overline">YOUR MAILBOX</div><h1>{viewTitle[activeView]} <span>{activeView === "actions" ? openTasks.length : visibleMessages.length}</span></h1><p>{account || "Connect Gmail to load your messages."}</p></div><button className="sync-button" onClick={() => void loadMessages(true)} disabled={syncing || !account}><RefreshCw size={15} className={syncing ? "spin" : ""} />{syncing ? "Syncing" : "Sync"}</button></div>
          {notice && <div className="mailo-toast" role="status">{notice}<button onClick={() => setNotice("")} aria-label="Dismiss"><X size={13} /></button></div>}
          {error && <div className="feed-alert" role="alert">{error}<button onClick={() => void loadMessages()}>Retry</button></div>}
          {activeView === "actions" ? (
            <div className="task-list">
              <div className="task-intro"><ListTodo size={17} /><span>Manual follow-ups saved for this session. Nothing is sent to Gmail.</span></div>
              {tasks.length === 0 ? <div className="empty-feed-state"><ClipboardCheck size={25} /><strong>Your action queue is clear</strong><span>Select one or more emails and use “Add to queue” to keep track of follow-ups.</span></div> : tasks.map((task) => <article className={task.done ? "local-task done" : "local-task"} key={task.id}><button onClick={() => setTasks((current) => current.map((item) => item.id === task.id ? { ...item, done: !item.done } : item))} aria-label={task.done ? "Reopen task" : "Mark task done"}>{task.done ? <CircleCheck size={17} /> : <CircleAlert size={17} />}</button><div><strong>{task.title}</strong><span>From {task.sender} · Local session only</span></div><button className="task-remove" onClick={() => setTasks((current) => current.filter((item) => item.id !== task.id))} aria-label="Remove task"><X size={15} /></button></article>)}
            </div>
          ) : activeView === "scheduled" ? (
            <div className="empty-feed-state"><CalendarClock size={25} /><strong>Scheduled mail isn't available yet</strong><span>This Gmail connection currently has read-only access.</span></div>
          ) : !account && !loading ? (
            <div className="empty-feed-state"><Mail size={25} /><strong>Connect your Gmail account</strong><span>Your inbox will appear here after you connect Google.</span><a href="/api/integrations/gmail/connect">Connect Gmail</a></div>
          ) : (
            <>
              <div className="inbox-status-line"><span><i />{loading ? "Loading messages" : unreadCount + " unread"}</span><span>{lastSyncedAt ? "Synced " + formatDate(lastSyncedAt) : "Gmail preview sync"}</span></div>
              <div className="feed-toolbar">
                <label className="select-all"><input type="checkbox" checked={visibleMessages.length > 0 && visibleMessages.every((message) => selectedRows.includes(message.id))} onChange={(event) => setSelectedRows(event.target.checked ? visibleMessages.map((message) => message.id) : [])} /><span>{selectedRows.length ? selectedRows.length + " selected" : "Select all"}</span></label>
                <div className="toolbar-right"><span className="sort-label">Newest first <ChevronDown size={13} /></span><button onClick={() => void copySelected()} disabled={!selectedRows.length} title="Copy selected summaries" aria-label="Copy selected summaries"><Copy size={16} /></button><button onClick={() => addTasks(selectedRows)} disabled={!selectedRows.length} title="Add selected to action queue" aria-label="Add selected to action queue"><Plus size={16} /></button><button onClick={() => setSelectedRows([])} disabled={!selectedRows.length} title="Clear selection" aria-label="Clear selection"><X size={16} /></button></div>
              </div>
              <div className="feed-list">
                {loading && messages.length === 0 && <div className="feed-loading">Loading your inbox…</div>}
                {!loading && visibleMessages.length === 0 && <div className="feed-empty-inline"><Search size={20} /><strong>No messages found</strong><span>Try a different search or folder.</span></div>}
                {visibleMessages.map((message) => (
                  <article key={message.id} className={selectedId === message.id ? "feed-message selected" : "feed-message"}>
                    <input className="row-checkbox" type="checkbox" checked={selectedRows.includes(message.id)} onChange={() => toggleRow(message.id)} aria-label={"Select " + message.subject} />
                    <button className="feed-message-main" onClick={() => setSelectedId(message.id)}>
                      <span className={message.unread ? "feed-sender-avatar unread" : "feed-sender-avatar"}>{message.initials}</span>
                      <span className="feed-message-copy"><span className="feed-message-meta"><strong className={message.unread ? "unread-text" : ""}>{message.sender}</strong><time>{formatDate(message.receivedAt)}</time></span><span className="feed-message-subject"><strong>{message.subject}</strong><span> — {message.snippet}</span></span><span className="feed-message-tags">{message.unread && <i className="tag-unread">Unread</i>}{message.starred && <i className="tag-starred"><Star size={10} /> Starred</i>}{message.labels.includes("SENT") && <i>Sent</i>}</span></span>
                    </button>
                    <span className="feed-row-end">{message.starred && <Star size={14} fill="currentColor" />}</span>
                  </article>
                ))}
              </div>
              <div className="feed-list-footer">Showing {visibleMessages.length} of {messages.length} synced messages <span>Gmail · read-only</span></div>
            </>
          )}
        </div>
      </section>

      <aside className="mailo-context">
        {selected ? (
          <>
            <header className="context-header"><div className="context-overline">MESSAGE CONTEXT</div><div className="context-header-actions"><span className="context-readonly">READ ONLY</span><button className="feed-icon-button" aria-label="More options" onClick={() => notify("Message actions are disabled in read-only mode.")}><MoreHorizontal size={18} /></button></div><h2>{selected.subject}</h2><div className="context-sender"><span className="context-avatar">{selected.initials}</span><span><strong>{selected.sender}</strong><small>{selected.email}</small></span></div><div className="context-meta"><span>Received</span><strong>{new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(selected.receivedAt))}</strong></div></header>
            <div className="context-body">
              <div className="context-section-label">MESSAGE PREVIEW</div><p className="message-preview-clean">{selected.snippet}</p>
              <section className="intelligence-card"><div className="intelligence-heading"><span><ShieldCheck size={14} /> PREVIEW SIGNALS</span><small>Rule-based · Not AI-generated</small></div>{selectedSignals.length ? <div className="signal-list">{selectedSignals.map((signal) => <span key={signal}>{signal}</span>)}</div> : <p>No matching action or urgency keywords were found in the available preview. The full email may contain additional context.</p>}<div className="next-step"><strong>Suggested next step</strong><p>{suggestedNextStep(selected, selectedSignals)}</p></div></section>
              <div className="context-section-label context-label-spaced">MESSAGE DETAILS</div><div className="detail-row"><span>Sender</span><strong>{selected.email || selected.sender}</strong></div><div className="detail-row"><span>Status</span><strong>{selected.unread ? "Unread" : "Read in Gmail"}</strong></div><div className="detail-row"><span>Starred</span><strong>{selected.starred ? "Yes" : "No"}</strong></div>
              <div className="preview-limitation"><ShieldCheck size={15} /><span>Only Gmail metadata and snippets are synced. Open the original in Gmail to read the full message and attachments.</span></div>
            </div>
            <footer className="context-footer"><button className="context-primary" onClick={() => addTasks([selected.id])}><Plus size={15} /> Add to queue</button><button onClick={() => void navigator.clipboard?.writeText(selected.sender + "\n" + selected.subject + "\n" + selected.snippet).then(() => notify("Message summary copied.")).catch(() => notify("Clipboard access unavailable."))}><Copy size={14} /> Copy summary</button><a href={"https://mail.google.com/mail/u/0/#all/" + encodeURIComponent(selected.id)} target="_blank" rel="noreferrer">Open in Gmail <ChevronRight size={14} /></a><div className="readonly-footer-note"><ShieldCheck size={13} /> Mailo cannot modify your Gmail account.</div></footer>
          </>
        ) : <div className="context-empty"><Mail size={24} /><strong>Select a message</strong><span>Choose an email from the feed to inspect its available details.</span></div>}
      </aside>
    </main>
  );
}
