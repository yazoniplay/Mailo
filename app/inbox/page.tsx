"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Archive, Bell, CalendarClock, Check, ChevronDown, ChevronRight, CircleHelp,
  ClipboardCheck, Command, Inbox, Layers3, Mail, Menu, MoreHorizontal, Plus,
  RefreshCw, Search, Send, Settings2, ShieldCheck, Star, Tag, Clock3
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

function senderDetails(from: GmailMessage["from_address"]) {
  if (typeof from === "string") return { name: from, email: "" };
  return { name: from?.name || from?.address || "Unknown sender", email: from?.address || "" };
}
function initialsFor(name: string) {
  return name.split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "?";
}
function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toDateString() === new Date().toDateString()
    ? new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" }).format(date)
    : new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(date);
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
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [selectedRows, setSelectedRows] = useState<string[]>([]);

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
          id: item.provider_message_id, sender: sender.name, email: sender.email,
          initials: initialsFor(sender.name), subject: item.subject || "(no subject)",
          snippet: item.snippet || "No preview available for this message.",
          receivedAt: item.received_at, unread: !item.is_read, starred: item.is_starred,
          labels: item.labels ?? []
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

  function unavailable(name: string) {
    window.dispatchEvent(new CustomEvent("mailo:notice", { detail: name + " is not available in read-only mode yet." }));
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

  return (
    <main className="mailo-command">
      <aside className={mobileNavOpen ? "mailo-rail rail-open" : "mailo-rail"}>
        <a href="/inbox" className="mailo-monogram" aria-label="Mailo inbox">M</a>
        <button className="rail-compose" aria-label="Compose unavailable in read-only mode" title="Compose is unavailable in read-only mode" disabled><Plus size={19} /></button>
        <div className="rail-group"><span className="rail-caption">MAIL</span>
          <button className={activeView === "inbox" ? "rail-link active" : "rail-link"} onClick={() => setView("inbox")} title="Inbox" aria-label="Inbox"><Inbox size={19} />{unreadCount > 0 && <i>{unreadCount}</i>}</button>
          <button className={activeView === "starred" ? "rail-link active" : "rail-link"} onClick={() => setView("starred")} title={"Starred (" + starredCount + ")"} aria-label="Starred"><Star size={19} /></button>
          <button className={activeView === "sent" ? "rail-link active" : "rail-link"} onClick={() => setView("sent")} title="Sent" aria-label="Sent"><Send size={19} /></button>
          <button className="rail-link disabled" onClick={() => unavailable("Scheduled mail")} title="Scheduled" aria-label="Scheduled"><CalendarClock size={19} /></button>
        </div>
        <div className="rail-divider" />
        <div className="rail-group"><span className="rail-caption">FOCUS</span>
          <button className={activeView === "actions" ? "rail-link active" : "rail-link"} onClick={() => setView("actions")} title="Action queue" aria-label="Action queue"><ClipboardCheck size={19} /></button>
          <button className="rail-link disabled" onClick={() => unavailable("Smart folders")} title="Smart folders" aria-label="Smart folders"><Layers3 size={19} /></button>
        </div>
        <div className="rail-spacer" />
        <div className="rail-group rail-bottom">
          <button className="rail-link disabled" onClick={() => unavailable("Labels")} title="Labels" aria-label="Labels"><Tag size={19} /></button>
          <button className="rail-link disabled" onClick={() => unavailable("Settings")} title="Settings" aria-label="Settings"><Settings2 size={19} /></button>
          <div className="rail-avatar" title={account || "Mailo account"}>{account ? initialsFor(account) : "M"}</div>
          <span className="readonly-pill">read-only</span>
        </div>
      </aside>
      {mobileNavOpen && <button className="rail-scrim" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}

      <section className="mailo-feed">
        <header className="feed-header">
          <div className="feed-heading-line">
            <div className="feed-breadcrumb"><button className="mobile-rail-toggle" onClick={() => setMobileNavOpen(true)} aria-label="Open navigation"><Menu size={18} /></button><span>Workspace</span><ChevronRight size={14} /><strong>{viewTitle[activeView]}</strong></div>
            <div className="feed-header-actions"><span className="connection-indicator"><i />{account ? "Gmail connected" : "Not connected"}</span><button className="feed-icon-button" aria-label="Help" onClick={() => unavailable("Help centre")}><CircleHelp size={17} /></button><button className="feed-icon-button" aria-label="Notifications" onClick={() => unavailable("Notifications")}><Bell size={17} /></button></div>
          </div>
          <label className="command-search"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search anything..." aria-label="Search emails" /><kbd><Command size={11} /> K</kbd></label>
        </header>
        <div className="feed-scroll">
          <div className="feed-title-row"><div><div className="feed-overline">YOUR MAILBOX</div><h1>{viewTitle[activeView]} <span>{visibleMessages.length}</span></h1><p>{account || "Connect Gmail to load your messages."}</p></div><button className="sync-button" onClick={() => void loadMessages(true)} disabled={syncing || !account}><RefreshCw size={15} className={syncing ? "spin" : ""} />{syncing ? "Syncing" : "Sync"}</button></div>
          {error && <div className="feed-alert" role="alert">{error}<button onClick={() => void loadMessages()}>Retry</button></div>}
          {activeView === "actions" ? (
            <div className="empty-feed-state"><ClipboardCheck size={25} /><strong>No action items yet</strong><span>Mailo hasn't extracted tasks from your emails. AI action extraction is not enabled yet.</span></div>
          ) : activeView === "scheduled" ? (
            <div className="empty-feed-state"><CalendarClock size={25} /><strong>Scheduled mail isn't available yet</strong><span>This Gmail connection currently has read-only access.</span></div>
          ) : !account && !loading ? (
            <div className="empty-feed-state"><Mail size={25} /><strong>Connect your Gmail account</strong><span>Your inbox will appear here after you connect Google.</span><a href="/api/integrations/gmail/connect">Connect Gmail</a></div>
          ) : (
            <>
              <section className="brief-strip"><div className="brief-strip-mark"><Clock3 size={16} /></div><div><strong>Inbox status</strong><span>{loading ? "Loading your latest messages…" : unreadCount + " unread across " + messages.length + " recently synced messages."}</span></div><span className="brief-strip-note">{lastSyncedAt ? "Synced " + formatDate(lastSyncedAt) : "Live mailbox data"}</span></section>
              <div className="feed-toolbar">
                <label className="select-all"><input type="checkbox" checked={visibleMessages.length > 0 && selectedRows.length === visibleMessages.length} onChange={(event) => setSelectedRows(event.target.checked ? visibleMessages.map((message) => message.id) : [])} /><span>Select all</span></label>
                <div className="toolbar-right"><span className="sort-label">Newest first <ChevronDown size={13} /></span><button title="Archive unavailable in read-only mode" disabled><Archive size={16} /></button><button title="Snooze unavailable in read-only mode" disabled><Clock3 size={16} /></button><button title="Move unavailable in read-only mode" disabled><Layers3 size={16} /></button><button title="Mark as read unavailable in read-only mode" disabled><Mail size={16} /></button><button title="Create task unavailable" disabled><Plus size={16} /></button></div>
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
            <header className="context-header"><div className="context-overline">MESSAGE DETAILS</div><div className="context-header-actions"><span className="context-readonly">READ ONLY</span><button className="feed-icon-button" aria-label="More options" onClick={() => unavailable("Message actions")}><MoreHorizontal size={18} /></button></div><h2>{selected.subject}</h2><div className="context-sender"><span className="context-avatar">{selected.initials}</span><span><strong>{selected.sender}</strong><small>{selected.email}</small></span></div><div className="context-meta"><span>Received</span><strong>{new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(selected.receivedAt))}</strong></div></header>
            <div className="context-body"><div className="context-section-label">MESSAGE PREVIEW</div><p>{selected.snippet}</p><div className="preview-limitation"><ShieldCheck size={15} /><span>Mailo currently syncs message previews only. Full message reading and attachments are not available in this integration yet.</span></div><div className="context-section-label context-label-spaced">MESSAGE DETAILS</div><div className="detail-row"><span>Sender</span><strong>{selected.email || selected.sender}</strong></div><div className="detail-row"><span>Status</span><strong>{selected.unread ? "Unread" : "Read in Gmail"}</strong></div><div className="detail-row"><span>Starred</span><strong>{selected.starred ? "Yes" : "No"}</strong></div><div className="detail-row"><span>Attachments</span><strong>Not synced</strong></div></div>
            <footer className="context-footer"><button className="context-primary" disabled title="Reply is not available in read-only mode"><Check size={15} /> Reply</button><button disabled title="Forward is not available in read-only mode">Forward</button><button disabled title="Task extraction is not available yet"><Plus size={15} /> Add task</button><div className="readonly-footer-note"><ShieldCheck size={13} /> Mailo cannot modify your Gmail account.</div></footer>
          </>
        ) : <div className="context-empty"><Mail size={24} /><strong>Select a message</strong><span>Choose an email from the feed to inspect its available details.</span></div>}
      </aside>
    </main>
  );
}
