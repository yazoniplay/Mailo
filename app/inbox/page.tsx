"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Archive, Check, ChevronDown, ChevronRight, ClipboardCheck, Command, Copy, Inbox,
  Mail, Menu, Plus, RefreshCw, Search, Send, Settings2, ShieldCheck, Star, Clock3,
  CircleCheck, CircleAlert, CircleHelp, ListTodo, X, Trash2, PanelLeftClose, PanelLeftOpen, MailOpen, Sparkles
} from "lucide-react";
import ThemeToggle from "@/components/theme-toggle";
import MailoMark from "@/components/mailo-mark";
import MarkdownContent from "@/components/markdown-content";

type View = "inbox" | "starred" | "sent" | "actions" | "priority" | "needs-reply" | "needs-action" | "archive" | "all-mail";
type GmailMessage = {
  provider_message_id: string;
  from_address: { name?: string; address?: string } | string | null;
  subject: string | null;
  snippet: string | null;
  received_at: string;
  is_read: boolean;
  is_starred: boolean;
  labels?: string[] | null;
  ai_priority?: "low" | "normal" | "high" | null;
  ai_reply_needed?: boolean | null;
  ai_action_needed?: boolean | null;
  ai_triage_summary?: string | null;
  ai_triaged_at?: string | null;
};
type Message = {
  id: string; sender: string; email: string; initials: string; subject: string;
  snippet: string; receivedAt: string; unread: boolean; starred: boolean; labels: string[];
  aiPriority: "low" | "normal" | "high" | null; aiReplyNeeded: boolean | null; aiActionNeeded: boolean | null; aiTriageSummary: string; aiTriagedAt: string | null;
};
type LocalTask = { id: string; title: string; sender: string; sourceId: string; done: boolean };
type MessageDetail = { id: string; from: string; to: string; cc: string; date: string; bodyHtml: string; bodyText: string };
type AiAnalysis = { summary: string; priority: "low" | "normal" | "high"; action_items: string[]; key_points: string[]; reply_needed: boolean };

function secureEmailHtml(html: string) {
  const policy = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' data: https:; style-src 'unsafe-inline'; font-src data: https:; object-src 'none'; frame-src 'none'; connect-src 'none'; form-action 'none'; base-uri 'none'"><style>html,body{max-width:100%;overflow-x:auto}body{margin:0;padding:18px;box-sizing:border-box;font:14px/1.65 Arial,sans-serif;color:#28243b}img{max-width:100%!important;height:auto!important}table{max-width:100%!important}pre{white-space:pre-wrap;overflow-wrap:anywhere}</style>`;
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (head) => head + policy);
  return `<!doctype html><html><head>${policy}<meta name="viewport" content="width=device-width,initial-scale=1"></head><body>${html}</body></html>`;
}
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
  if (message.aiTriagedAt) {
    const aiSignals: string[] = [];
    if (message.aiPriority === "high") aiSignals.push("Possibly urgent");
    if (message.aiReplyNeeded) aiSignals.push("Response may be needed");
    if (message.aiActionNeeded) aiSignals.push("Action needed");
    if (message.starred) aiSignals.push("Starred");
    return aiSignals;
  }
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
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [account, setAccount] = useState("");
  const [accountId, setAccountId] = useState("");
  const [canWrite, setCanWrite] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState("");
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState("");
  const [composeCc, setComposeCc] = useState("");
  const [composeBcc, setComposeBcc] = useState("");
  const [composeSubject, setComposeSubject] = useState("");
  const [composeBody, setComposeBody] = useState("");
  const [sending, setSending] = useState(false);
  const [sendWarning, setSendWarning] = useState("");
  const sendIdempotencyRef = useRef<{ fingerprint: string; key: string } | null>(null);
  const [selectedRows, setSelectedRows] = useState<string[]>([]);
  const [tasks, setTasks] = useState<LocalTask[]>([]);
  const [tasksHydrated, setTasksHydrated] = useState(false);
  const [messageDetail, setMessageDetail] = useState<MessageDetail | null>(null);
  const [messageDetailLoading, setMessageDetailLoading] = useState(false);
  const [showSnippets, setShowSnippets] = useState(true);
  const [compactDensity, setCompactDensity] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState<AiAnalysis | null>(null);
  const [aiBusy, setAiBusy] = useState<"analyze" | "draft_reply" | null>(null);
  const [aiError, setAiError] = useState("");
  const [aiWorkspaceBusy, setAiWorkspaceBusy] = useState<"briefing" | "summarize" | null>(null);
  const [aiWorkspaceResult, setAiWorkspaceResult] = useState<Record<string, unknown> | null>(null);
  const [aiRewriteBusy, setAiRewriteBusy] = useState(false);
  const [aiExtraBusy, setAiExtraBusy] = useState<"translate" | "security_check" | "extract_tasks" | "thread_intelligence" | null>(null);
  const [aiExtraResult, setAiExtraResult] = useState<Record<string, unknown> | null>(null);
  const [translateLanguage, setTranslateLanguage] = useState("Swedish");
  const [previousVisitAt, setPreviousVisitAt] = useState<string | null>(null);
  const [visitReady, setVisitReady] = useState(false);
  const [catchUpBusy, setCatchUpBusy] = useState(false);
  const [catchUpResult, setCatchUpResult] = useState<Record<string, unknown> | null>(null);
  const [catchUpError, setCatchUpError] = useState("");
  const [askInput, setAskInput] = useState("");
  const [askScope, setAskScope] = useState<"selected" | "inbox">("inbox");
  const [askBusy, setAskBusy] = useState(false);
  const [askError, setAskError] = useState("");
  const [askMessages, setAskMessages] = useState<{ role: "user" | "assistant"; content: string }[]>([]);
  const [askSearchResults, setAskSearchResults] = useState<{ id: string; from: string; subject: string; date: string; snippet: string; reference: number }[]>([]);
  const [askSearchQuery, setAskSearchQuery] = useState("");

  const loadMessages = useCallback(async (runSync = false) => {
    setError("");
    if (runSync) setSyncing(true); else setLoading(true);
    try {
      if (runSync) {
        const syncResponse = await fetch("/api/integrations/gmail/sync", { method: "POST" });
        if (!syncResponse.ok) {
          const syncError = await syncResponse.json().catch(() => ({})) as { error?: string };
          throw new Error(syncError.error ?? "Gmail sync failed. Try again in a moment.");
        }
      }
      const response = await fetch("/api/integrations/gmail/messages", { cache: "no-store" });
      if (response.status === 401) throw new Error("Your Mailo session has expired. Sign in again.");
      if (!response.ok) throw new Error("Mailo could not load your inbox.");
      const data = await response.json() as { connected?: boolean; account?: string; accountId?: string; canWrite?: boolean; aiProcessingEnabled?: boolean; connectionStatus?: string; lastSyncedAt?: string; messages?: GmailMessage[] };
      setAccountId(data.accountId ?? "");
      setCanWrite(Boolean(data.canWrite));
      setConnectionStatus(data.connectionStatus ?? "");
      if (!data.connected) {
        setMessages([]); setAccount(""); setLastSyncedAt(data.lastSyncedAt ?? null); return [];
      }
      const next = (data.messages ?? []).map((item) => {
        const sender = senderDetails(item.from_address);
        return {
          id: item.provider_message_id, sender: cleanPreview(sender.name), email: sender.email,
          initials: initialsFor(sender.name), subject: cleanPreview(item.subject) || "(no subject)",
          snippet: cleanPreview(item.snippet), receivedAt: item.received_at,
          unread: !item.is_read, starred: item.is_starred, labels: item.labels ?? [],
          aiPriority: item.ai_priority ?? null, aiReplyNeeded: item.ai_reply_needed ?? null,
          aiActionNeeded: item.ai_action_needed ?? null, aiTriageSummary: item.ai_triage_summary ?? "",
          aiTriagedAt: item.ai_triaged_at ?? null
        };
      });
      setMessages(next); setAccount(data.account ?? "Your mailbox");
      setLastSyncedAt(data.lastSyncedAt ?? null);
      const pendingTriage = (data.aiProcessingEnabled ? next : []).filter((message) => !message.aiTriagedAt && message.labels.includes("INBOX") && !message.labels.includes("SENT"));
      if (pendingTriage.length) {
        void (async () => {
          for (let offset = 0; offset < pendingTriage.length; offset += 10) {
            const batch = pendingTriage.slice(offset, offset + 10);
            try {
              const triageResponse = await fetch("/api/ai/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accountId: data.accountId, messageIds: batch.map((message) => message.id), action: "triage" }) });
              if (triageResponse.status === 403 || triageResponse.status === 503) return;
              if (!triageResponse.ok) continue;
              const triageResult = await triageResponse.json() as { triaged?: { id: string; priority: "low" | "normal" | "high"; reply_needed: boolean; action_needed: boolean; summary: string; triaged_at: string }[] };
              if (Array.isArray(triageResult.triaged)) {
                const byId = new Map(triageResult.triaged.map((item) => [item.id, item]));
                setMessages((current) => current.map((message) => {
                  const item = byId.get(message.id);
                  return item ? { ...message, aiPriority: item.priority, aiReplyNeeded: item.reply_needed, aiActionNeeded: item.action_needed, aiTriageSummary: item.summary, aiTriagedAt: item.triaged_at } : message;
                }));
              }
            } catch { /* retry on next open or sync */ }
          }
        })();
      }
      setSelectedId((current) => current && next.some((item) => item.id === current) ? current : next[0]?.id ?? null);
      setSelectedRows([]);
      return next;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong while loading your inbox.");
      return [];
    } finally { setLoading(false); setSyncing(false); }
  }, []);

  useEffect(() => {
    try {
      const stored = localStorage.getItem("mailo.last-visit-at");
      if (stored && !Number.isNaN(Date.parse(stored))) setPreviousVisitAt(stored);
      localStorage.setItem("mailo.last-visit-at", new Date().toISOString());
    } catch { /* catch-up remains available for recent mail */ }
    setVisitReady(true);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const connected = params.get("gmail") === "connected";
    void loadMessages(connected);
    if (params.has("gmail")) window.history.replaceState({}, "", window.location.pathname);
  }, [loadMessages]);

  useEffect(() => {
    if (!accountId) return;
    const interval = window.setInterval(() => { void loadMessages(true); }, 30 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [accountId, loadMessages]);

  const unreadCount = messages.filter((message) => message.unread).length;
  const newUnreadMessages = messages.filter((message) => message.unread && message.labels.includes("INBOX") && (!previousVisitAt || new Date(message.receivedAt).getTime() > Date.parse(previousVisitAt)));
  const starredCount = messages.filter((message) => message.starred).length;
  const viewTitle: Record<View, string> = { inbox: "Inbox", starred: "Starred", sent: "Sent", actions: "Action queue", priority: "Priority", "needs-reply": "Needs reply", "needs-action": "Needs action", archive: "Archive", "all-mail": "All mail" };
  const visibleMessages = useMemo(() => {
    const term = query.trim().toLowerCase();
    return messages.filter((message) => {
      const inView = activeView === "inbox" ? message.labels.includes("INBOX")
        : activeView === "starred" ? message.starred
        : activeView === "sent" ? message.labels.includes("SENT")
        : activeView === "priority" ? getSignals(message).some((signal) => ["Deployment failure", "Security / verification", "Account alert", "Possibly urgent", "Deadline mentioned"].includes(signal))
         : activeView === "needs-reply" ? getSignals(message).includes("Response may be needed")
        : activeView === "needs-action" ? getSignals(message).includes("Action needed")
        : activeView === "archive" ? !message.labels.some((label) => ["INBOX", "SENT", "TRASH", "SPAM", "DRAFT"].includes(label))
        : activeView === "all-mail" ? !message.labels.some((label) => ["TRASH", "SPAM", "DRAFT"].includes(label)) : false;
      const matches = !term || [message.sender, message.email, message.subject, message.snippet].some((value) => value.toLowerCase().includes(term));
      return inView && matches;
    });
  }, [activeView, messages, query]);
  const selected = messages.find((message) => message.id === selectedId) ?? null;
  const selectedSignals = selected ? getSignals(selected) : [];
  const openTasks = tasks.filter((task) => !task.done);
  useEffect(() => {
    setAiAnalysis(null);
    setAiError("");
    setAskMessages([]);
    setAskError("");
    if (!selectedId) { setMessageDetail(null); return; }
    let current = true;
    setMessageDetail(null);
    setMessageDetailLoading(true);
    fetch("/api/integrations/gmail/messages/" + encodeURIComponent(selectedId), { cache: "no-store" })
      .then(async (response) => { const result = await response.json() as MessageDetail & { error?: string }; if (!response.ok) throw new Error(result.error || "Could not load the full message."); return result; })
      .then((result) => { if (current) setMessageDetail(result); })
      .catch(() => { if (current) setMessageDetail(null); })
      .finally(() => { if (current) setMessageDetailLoading(false); });
    return () => { current = false; };
  }, [selectedId]);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("mailo.inbox.preferences") || "{}") as { showSnippets?: boolean; compactDensity?: boolean };
      if (typeof saved.showSnippets === "boolean") setShowSnippets(saved.showSnippets);
      if (typeof saved.compactDensity === "boolean") setCompactDensity(saved.compactDensity);
    } catch { /* use defaults */ }
  }, []);


  useEffect(() => {
    try {
      const savedTasks = JSON.parse(localStorage.getItem("mailo.action-queue") || "[]") as LocalTask[];
      if (Array.isArray(savedTasks)) setTasks(savedTasks);
    } catch { /* use an empty queue */ }
    setTasksHydrated(true);
  }, []);

  useEffect(() => {
    if (tasksHydrated) localStorage.setItem("mailo.action-queue", JSON.stringify(tasks));
  }, [tasks, tasksHydrated]);

  useEffect(() => {
    function handleShortcuts(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target?.isContentEditable;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault(); searchInputRef.current?.focus(); searchInputRef.current?.select();
      } else if (!typing && !event.metaKey && !event.ctrlKey && event.key.toLowerCase() === "c" && !composeOpen) {
        event.preventDefault(); setComposeOpen(true);
      } else if (event.key === "Escape" && composeOpen) setComposeOpen(false);
    }
    window.addEventListener("keydown", handleShortcuts);
    return () => window.removeEventListener("keydown", handleShortcuts);
  }, [composeOpen]);

  function notify(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 2600);
  }
  function setView(view: View) {
    setActiveView(view); setMobileNavOpen(false); setSelectedRows([]);
    const first = messages.find((message) => {
      if (view === "inbox") return message.labels.includes("INBOX");
      if (view === "starred") return message.starred;
      if (view === "sent") return message.labels.includes("SENT");
      if (view === "priority") return getSignals(message).some((signal) => ["Deployment failure", "Security / verification", "Account alert", "Possibly urgent", "Deadline mentioned"].includes(signal));
      if (view === "needs-reply") return getSignals(message).includes("Response may be needed");
      if (view === "needs-action") return getSignals(message).includes("Action needed");
      if (view === "archive") return !message.labels.some((label) => ["INBOX", "SENT", "TRASH", "SPAM", "DRAFT"].includes(label));
      if (view === "all-mail") return !message.labels.some((label) => ["TRASH", "SPAM", "DRAFT"].includes(label));
      return false;
    });
    setSelectedId(first?.id ?? null);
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

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accountId || !canWrite) { notify("Reconnect Gmail with full permissions before sending."); return; }
    setSending(true);
    setSendWarning("");
    try {
      const payload = { accountId, to: composeTo, cc: composeCc, bcc: composeBcc, subject: composeSubject, body: composeBody };
      const fingerprint = JSON.stringify(payload);
      const existing = sendIdempotencyRef.current;
      let storedKey: string | null = null;
      try { storedKey = sessionStorage.getItem("mailo:send-idempotency-key"); } catch {}
      const idempotencyKey = existing?.fingerprint === fingerprint
        ? existing.key
        : storedKey ?? crypto.randomUUID();
      sendIdempotencyRef.current = { fingerprint, key: idempotencyKey };
      try { sessionStorage.setItem("mailo:send-idempotency-key", idempotencyKey); } catch {}
      const response = await fetch("/api/integrations/gmail/send", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...payload, idempotencyKey }),
      });
      const result = await response.json() as { error?: string; code?: string; replayed?: boolean };
      if (!response.ok) {
        if (result.code === "SEND_PENDING" || result.code === "SEND_UNCONFIRMED") {
          setSendWarning(result.code === "SEND_UNCONFIRMED"
            ? "Mailo could not confirm whether this message was sent after checking Gmail. Check your Sent folder before trying again. Mailo will not resend it automatically."
            : "Mailo has not confirmed whether Gmail accepted this message yet. Do not send it again while Mailo checks. Check your Sent folder for the message.");
          notify(result.code === "SEND_UNCONFIRMED"
            ? "Delivery could not be confirmed. Check Sent before retrying."
            : "Send status is pending. Check Sent; do not retry yet.");
          return;
        }
        if (result.code === "IDEMPOTENCY_KEY_REUSED") {
          sendIdempotencyRef.current = null;
          try { sessionStorage.removeItem("mailo:send-idempotency-key"); } catch {}
        }
        throw new Error(result.error ?? "Message could not be sent.");
      }
      notify(result.replayed ? "Email was already sent successfully." : "Email sent successfully.");
      sendIdempotencyRef.current = null;
      try { sessionStorage.removeItem("mailo:send-idempotency-key"); } catch {}
      setComposeOpen(false);
      setComposeTo(""); setComposeCc(""); setComposeBcc(""); setComposeSubject(""); setComposeBody("");
      await loadMessages(true);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Message could not be sent.");
    } finally { setSending(false); }
  }

  async function performAction(action: "archive" | "trash" | "mark-read" | "mark-unread" | "star" | "unstar", ids: string[]) {
    if (!accountId || !canWrite || !ids.length) { notify("Reconnect Gmail with full permissions to manage messages."); return; }
    try {
      const response = await fetch("/api/integrations/gmail/actions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ accountId, messageIds: ids, action }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Gmail could not complete this action.");
      notify(action === "mark-read" ? "Marked as read." : action === "mark-unread" ? "Marked as unread." : action === "unstar" ? "Removed star." : action === "star" ? "Starred." : action === "trash" ? "Moved to trash." : "Archived.");
      await loadMessages(false);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Gmail action failed.");
    }
  }

  function openReply() {
    if (!selected) return;
    setComposeTo(selected.email);
    setComposeSubject(selected.subject.toLowerCase().startsWith("re:") ? selected.subject : "Re: " + selected.subject);
    setComposeBody("\n\n--- Original message ---\n" + (messageDetail?.bodyText || selected.snippet));
    setComposeOpen(true);
  }

  function addAiActionItems() {
    if (!selected || !aiAnalysis?.action_items.length) return;
    const additions = aiAnalysis.action_items
      .map((title, index) => ({ id: `ai-${selected.id}-${index}`, title, sender: selected.sender, sourceId: `${selected.id}:ai:${index}`, done: false }))
      .filter((task) => !tasks.some((existing) => existing.sourceId === task.sourceId));
    if (!additions.length) { notify("These AI action items are already in your queue."); return; }
    setTasks((current) => [...current, ...additions]);
    notify(`${additions.length} AI action item${additions.length === 1 ? "" : "s"} added to your queue.`);
  }

  async function runWorkspaceAi(action: "inbox_briefing" | "summarize") {
    if (!accountId) return;
    const ids = action === "inbox_briefing"
      ? visibleMessages.slice(0, 10).map((message) => message.id)
      : (selectedRows.length ? selectedRows : selected ? [selected.id] : visibleMessages.slice(0, 8).map((message) => message.id)).slice(0, 10);
    if (!ids.length) { setAiError("There are no messages available to analyze."); return; }
    setAiWorkspaceBusy(action === "inbox_briefing" ? "briefing" : "summarize");
    setAiError(""); setAiWorkspaceResult(null);
    try {
      const response = await fetch("/api/ai/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accountId, messageIds: ids, action }) });
      const result = await response.json() as Record<string, unknown> & { error?: string };
      if (!response.ok) throw new Error(result.error || "Mailo AI could not process your inbox.");
      setAiWorkspaceResult(result);
    } catch (error) { setAiError(error instanceof Error ? error.message : "Mailo AI could not process your inbox."); }
    finally { setAiWorkspaceBusy(null); }
  }

  async function runExtraAi(action: "translate" | "security_check" | "extract_tasks" | "thread_intelligence") {
    if (!selected || !accountId || aiExtraBusy) return;
    setAiExtraBusy(action);
    setAiExtraResult(null);
    setAiError("");
    try {
      const response = await fetch("/api/ai/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          accountId,
          messageId: selected.id,
          action,
          ...(action === "translate" ? { language: translateLanguage } : {})
        })
      });
      const result = await response.json() as Record<string, unknown> & { error?: string };
      if (!response.ok) throw new Error(result.error || "Mailo AI could not process this email.");
      setAiExtraResult({ ...result, action });
    } catch (error) {
      setAiError(error instanceof Error ? error.message : "Mailo AI could not process this email.");
    } finally {
      setAiExtraBusy(null);
    }
  }

  function addExtractedTasks() {
    if (!selected || !Array.isArray(aiExtraResult?.tasks)) return;
    const additions = (aiExtraResult.tasks as { title?: string; due_date?: string }[])
      .filter((item) => typeof item.title === "string" && item.title.trim())
      .map((item, index) => ({
        id: `ai-extracted-${selected.id}-${index}`,
        title: item.due_date ? `${item.title} · Due: ${item.due_date}` : item.title!,
        sender: selected.sender,
        sourceId: `${selected.id}:extracted:${index}`,
        done: false
      }))
      .filter((task) => !tasks.some((existing) => existing.sourceId === task.sourceId));
    if (!additions.length) { notify("These extracted tasks are already in your action queue."); return; }
    setTasks((current) => [...current, ...additions]);
    notify(`${additions.length} task${additions.length === 1 ? "" : "s"} added to your action queue.`);
  }

  async function runCatchUp() {
    if (!accountId || catchUpBusy) return;
    setCatchUpBusy(true); setCatchUpError(""); setCatchUpResult(null);
    try {
      const refreshed = await loadMessages(true);
      const cutoff = previousVisitAt ? Date.parse(previousVisitAt) : Number.NaN;
      const updates = refreshed
        .filter((message) => message.unread && message.labels.includes("INBOX") && (!Number.isFinite(cutoff) || new Date(message.receivedAt).getTime() > cutoff))
        .sort((a, b) => new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime())
        .slice(0, 10);
      if (!updates.length) {
        setCatchUpResult({ headline: "You’re all caught up", summary: previousVisitAt ? "No new messages have arrived since your last visit." : "There are no recent messages to summarize yet.", important_updates: [], replies_to_consider: [], tasks_to_do: [] });
        return;
      }
      const response = await fetch("/api/ai/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accountId, messageIds: updates.map((message) => message.id), action: "catch_up" }) });
      const result = await response.json() as Record<string, unknown> & { error?: string };
      if (!response.ok) throw new Error(result.error || "Mailo could not prepare your catch-up briefing.");
      setCatchUpResult(result);
    } catch (error) {
      setCatchUpError(error instanceof Error ? error.message : "Mailo could not prepare your catch-up briefing.");
    } finally { setCatchUpBusy(false); }
  }

  async function polishComposeDraft() {
    if (!composeBody.trim()) { notify("Write a draft first."); return; }
    setAiRewriteBusy(true);
    try {
      const response = await fetch("/api/ai/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "rewrite", text: composeBody, instruction: "Improve clarity, flow and professionalism while preserving the original meaning and tone." }) });
      const result = await response.json() as { rewritten?: string; error?: string };
      if (!response.ok) throw new Error(result.error || "Mailo AI could not improve this draft.");
      if (result.rewritten) { setComposeBody(result.rewritten); notify("Draft improved. Review it before sending."); }
    } catch (error) { notify(error instanceof Error ? error.message : "Mailo AI could not improve this draft."); }
    finally { setAiRewriteBusy(false); }
  }

  async function askMailo() {
    const question = askInput.trim();
    if (!question || !accountId || askBusy) return;
    if (askScope === "selected" && !selected) { setAskError("Open an email first, or switch the context to Inbox."); return; }
    const ids = askScope === "selected" && selected ? [selected.id] : visibleMessages.slice(0, 10).map((message) => message.id);
    if (askScope === "selected" && !ids.length) return;
    setAskBusy(true);
    setAskError("");
    if (askScope === "inbox") { setAskSearchResults([]); setAskSearchQuery(""); }
    setAskMessages((current) => [...current, { role: "user", content: question }]);
    setAskInput("");
    try {
      const response = await fetch("/api/ai/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(askScope === "inbox"
          ? { accountId, action: "search", question, history: askMessages.slice(-6) }
          : { accountId, messageIds: ids, action: "ask", question, scope: askScope, history: askMessages.slice(-8) })
      });
      const result = await response.json() as {
        answer?: string; error?: string; gmail_query?: string;
        matches?: { id: string; from: string; subject: string; date: string; snippet: string; reference: number }[];
      };
      if (!response.ok) throw new Error(result.error || "Mailo could not answer that question.");
      if (typeof result.answer !== "string" || !result.answer.trim()) throw new Error("Mailo returned an empty answer. Try rephrasing the question.");
      setAskMessages((current) => [...current, { role: "assistant", content: result.answer! }]);
      if (askScope === "inbox") {
        setAskSearchResults(result.matches ?? []);
        setAskSearchQuery(result.gmail_query ?? "");
      }
    } catch (error) {
      setAskError(error instanceof Error ? error.message : "Mailo could not answer that question.");
    } finally { setAskBusy(false); }
  }

  async function runAi(action: "analyze" | "draft_reply") {
    if (!selected || !accountId) return;
    setAiBusy(action);
    setAiError("");
    try {
      const response = await fetch("/api/ai/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ accountId, messageId: selected.id, action }),
      });
      const result = await response.json() as AiAnalysis & { draft?: string; error?: string };
      if (!response.ok) throw new Error(result.error || "Mailo AI could not process this email.");
      if (action === "draft_reply") {
        setComposeTo(selected.email);
        setComposeSubject(selected.subject.toLowerCase().startsWith("re:") ? selected.subject : "Re: " + selected.subject);
        setComposeBody(result.draft || "");
        setComposeOpen(true);
        notify("AI reply draft is ready. Review it before sending.");
      } else {
        setAiAnalysis(result);
      }
    } catch (error) {
      setAiError(error instanceof Error ? error.message : "Mailo AI could not process this email.");
    } finally { setAiBusy(null); }
  }

  return (
    <main className={["mailo-command", sidebarCollapsed ? "sidebar-collapsed" : "", compactDensity ? "density-compact" : ""].filter(Boolean).join(" ")}>
      <aside className={["mailo-rail", sidebarCollapsed ? "is-collapsed" : "", mobileNavOpen ? "rail-open" : ""].filter(Boolean).join(" ")}>
        <div className="rail-brand-row">
          <a href="/inbox" className="mailo-brand" aria-label="Mailo inbox"><MailoMark size={34} /><span>mailo<span>.</span></span></a>
          <button className="rail-collapse" onClick={() => setSidebarCollapsed((value) => !value)} aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"} title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}>
            <PanelLeftOpen className="rail-expand-icon" size={17} /><PanelLeftClose className="rail-collapse-icon" size={17} />
          </button>
        </div>
        <button className="rail-compose" onClick={() => setComposeOpen(true)} aria-label="Compose new email"><Plus size={18} /><span>Compose</span></button>
        <div className="rail-group"><span className="rail-caption">MAIL</span>
          <button className={activeView === "inbox" ? "rail-link active" : "rail-link"} onClick={() => setView("inbox")} title="Inbox" aria-label="Inbox"><Inbox size={19} /><span className="rail-link-label">Inbox</span>{unreadCount > 0 && <i>{unreadCount}</i>}</button>
          <button className={activeView === "starred" ? "rail-link active" : "rail-link"} onClick={() => setView("starred")} title={"Starred (" + starredCount + ")"} aria-label="Starred"><Star size={19} /><span className="rail-link-label">Starred</span></button>
          <button className={activeView === "sent" ? "rail-link active" : "rail-link"} onClick={() => setView("sent")} title="Sent" aria-label="Sent"><Send size={19} /><span className="rail-link-label">Sent</span></button>
        </div>
        <div className="rail-group rail-secondary"><span className="rail-caption">WORKSPACE</span>
          <button className={activeView === "priority" ? "rail-link active" : "rail-link"} onClick={() => setView("priority")} title="Priority" aria-label="Priority"><ShieldCheck size={19} /><span className="rail-link-label">Priority</span></button>
          <button className={activeView === "needs-reply" ? "rail-link active" : "rail-link"} onClick={() => setView("needs-reply")} title="Needs reply" aria-label="Needs reply"><MailOpen size={19} /><span className="rail-link-label">Needs reply</span></button>
          <button className={activeView === "needs-action" ? "rail-link active" : "rail-link"} onClick={() => setView("needs-action")} title="Needs action" aria-label="Needs action"><ListTodo size={19} /><span className="rail-link-label">Needs action</span></button>
          <button className={activeView === "all-mail" ? "rail-link active" : "rail-link"} onClick={() => setView("all-mail")} title="All mail" aria-label="All mail"><Mail size={19} /><span className="rail-link-label">All mail</span></button>
          <button className={activeView === "archive" ? "rail-link active" : "rail-link"} onClick={() => setView("archive")} title="Archive" aria-label="Archive"><Archive size={19} /><span className="rail-link-label">Archive</span></button>
        </div>
        <div className="rail-divider" />
        <div className="rail-group"><span className="rail-caption">FOCUS</span>
          <button className={activeView === "actions" ? "rail-link active" : "rail-link"} onClick={() => setView("actions")} title={"Action queue (" + openTasks.length + ")"} aria-label="Action queue"><ClipboardCheck size={19} /><span className="rail-link-label">Action queue</span>{openTasks.length > 0 && <i>{openTasks.length}</i>}</button>
        </div>
        <div className="rail-spacer" />
        <div className="rail-group rail-bottom">
          <a className="rail-link" href="/account" title="Account settings" aria-label="Account settings"><Settings2 size={19} /><span className="rail-link-label">Settings</span></a>
          <ThemeToggle compact />
          <a className="rail-avatar" href="/account" title="Your Mailo account" aria-label="Your Mailo account">M</a>
          <span className={canWrite ? "readonly-pill access-full" : "readonly-pill access-limited"}>{canWrite ? "FULL ACCESS" : "RECONNECT"}</span>
        </div>
      </aside>
      {mobileNavOpen && <button className="rail-scrim" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}

      <section className="mailo-feed">
        <header className="feed-header">
          <div className="feed-heading-line">
            <div className="feed-breadcrumb"><button className="mobile-rail-toggle" onClick={() => setMobileNavOpen(true)} aria-label="Open navigation"><Menu size={18} /></button><span>Workspace</span><ChevronRight size={14} /><strong>{viewTitle[activeView]}</strong></div>
            <div className="feed-header-actions"><ThemeToggle compact /><a className="feed-icon-button" href="/#how-it-works" aria-label="Mailo help"><CircleHelp size={17} /></a></div>
          </div>
          <label className="command-search"><Search size={17} /><input ref={searchInputRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search anything..." aria-label="Search emails" /><kbd><Command size={11} /> K</kbd></label>
        </header>
        <div className="feed-scroll">
          <div className="feed-title-row"><div><div className="feed-overline">YOUR MAILBOX</div><h1>{viewTitle[activeView]} <span>{activeView === "actions" ? openTasks.length : visibleMessages.length}</span></h1><p>{account || "Connect Gmail to load your messages."}</p></div><button className="sync-button" onClick={() => void loadMessages(true)} disabled={syncing || !account}><RefreshCw size={15} className={syncing ? "spin" : ""} />{syncing ? "Syncing" : "Sync"}</button></div>
          {notice && <div className="mailo-toast" role="status">{notice}<button onClick={() => setNotice("")} aria-label="Dismiss"><X size={13} /></button></div>}
          {error && <div className="feed-alert" role="alert">{error}<button onClick={() => void loadMessages()}>Retry</button></div>}
          {!canWrite && account && <div className="permission-banner"><ShieldCheck size={16} /><span>Reconnect Gmail to enable sending, archiving, starring and other mailbox actions.</span><a href="/api/integrations/gmail/connect">Enable full access <ChevronRight size={14} /></a></div>}
          {connectionStatus === "reauthorization_required" && <div className="permission-banner"><ShieldCheck size={16} /><span>Your Gmail session needs to be reconnected.</span><a href="/api/integrations/gmail/connect">Reconnect <ChevronRight size={14} /></a></div>}
          {activeView === "actions" ? (
            <div className="task-list">
              <div className="task-intro"><ListTodo size={17} /><span>Manual follow-ups saved for this session. Nothing is sent to Gmail.</span></div>
              {tasks.length === 0 ? <div className="empty-feed-state"><ClipboardCheck size={25} /><strong>Your action queue is clear</strong><span>Select one or more emails and use “Add to queue” to keep track of follow-ups.</span></div> : tasks.map((task) => <article className={task.done ? "local-task done" : "local-task"} key={task.id}><button onClick={() => setTasks((current) => current.map((item) => item.id === task.id ? { ...item, done: !item.done } : item))} aria-label={task.done ? "Reopen task" : "Mark task done"}>{task.done ? <CircleCheck size={17} /> : <CircleAlert size={17} />}</button><div><strong>{task.title}</strong><span>From {task.sender} · Local session only</span></div><button className="task-remove" onClick={() => setTasks((current) => current.filter((item) => item.id !== task.id))} aria-label="Remove task"><X size={15} /></button></article>)}
            </div>
          ) : !account && !loading ? (
            <div className="empty-feed-state"><Mail size={25} /><strong>Connect your Gmail account</strong><span>Your inbox will appear here after you connect Google.</span><a href="/api/integrations/gmail/connect">Connect Gmail</a></div>
          ) : (
            <>
              
              {activeView === "inbox" && (<section className="mailo-ask" aria-label="Ask Mailo">
                  <div className="mailo-ask-heading"><div><strong><Sparkles size={14} /> {askScope === "inbox" ? "AI Mailbox Search" : "Ask Mailo"}</strong><small>{askScope === "inbox" ? "Search your entire Gmail account using natural language." : "Ask anything about this email."}</small></div>
                    <div className="mailo-ask-scope" role="group" aria-label="Question context">
                      <button type="button" className={askScope === "selected" ? "active" : ""} onClick={() => setAskScope("selected")}>This email</button>
                      <button type="button" className={askScope === "inbox" ? "active" : ""} onClick={() => setAskScope("inbox")}>Inbox</button>
                    </div>
                  </div>
                  {askMessages.length > 0 && <div className="mailo-ask-thread" aria-live="polite">{askMessages.map((message, index) => <article className={"mailo-ask-message " + message.role} key={index}><span>{message.role === "user" ? "YOU" : "MAILO"}</span><MarkdownContent content={message.content} /></article>)}</div>}
                  {askScope === "inbox" && askSearchResults.length > 0 && <div className="mailo-search-results">
                    <div className="mailo-search-results-head"><strong>Matching emails</strong><span>{askSearchResults.length} shown · Gmail query: <code>{askSearchQuery}</code></span></div>
                    {askSearchResults.map((item) => <article className="mailo-search-result" key={item.id}>
                      <div><strong>[{item.reference}] {item.subject || "(no subject)"}</strong><span>{item.from}{item.date ? " · " + item.date : ""}</span><p>{item.snippet}</p></div>
                      <a href={`https://mail.google.com/mail/u/0/#all/${encodeURIComponent(item.id)}`} target="_blank" rel="noreferrer" aria-label={`Open ${item.subject} in Gmail`}><MailOpen size={14}/></a>
                    </article>)}
                  </div>}
                  {askError && <p className="mailo-ai-error" role="alert">{askError}</p>}
                  <form className="mailo-ask-form" onSubmit={(event) => { event.preventDefault(); void askMailo(); }}>
                    <input value={askInput} onChange={(event) => setAskInput(event.target.value)} placeholder={askScope === "selected" ? "Ask about this email…" : "Try: Find the invoice from last month…"} aria-label="Ask Mailo a question" maxLength={700} />
                    <button type="submit" disabled={!askInput.trim() || askBusy || !accountId || (askScope === "selected" && !selected) || (askScope === "inbox" && !messages.length)} aria-label="Send question">{askBusy ? <RefreshCw size={15} className="spin" /> : <Send size={15} />}</button>
                  </form>
                  <small className="mailo-ask-footnote">{askScope === "selected" ? "Context: selected email" : "Searches your Gmail mailbox, including archived mail · Shows up to 10 matching emails"} · AI processing must be enabled in Privacy</small>
                </section> )}
              {activeView === "inbox" && visitReady && newUnreadMessages.length > 0 && <section className="welcome-back-card" aria-label="Welcome back briefing">
                <div className="welcome-back-copy"><span className="welcome-back-eyebrow"><Sparkles size={13} /> MAILO AI BRIEFING</span><h2>Welcome back.</h2><p>{previousVisitAt ? "Here are the unread messages that arrived since your last visit." : "Here are your unread messages."}</p><div className="welcome-back-stats"><span><strong>{newUnreadMessages.length}</strong> new unread</span><i /> <span><strong>{unreadCount}</strong> unread</span></div></div>
                <button className="welcome-back-action" onClick={() => void runCatchUp()} disabled={catchUpBusy || !accountId || loading}>{catchUpBusy ? <RefreshCw size={15} className="spin" /> : <Sparkles size={15} />}{catchUpBusy ? "Catching you up…" : "Catch me up"}</button>
                {(catchUpError || catchUpResult) && <div className="welcome-back-result">{catchUpError ? <p className="welcome-back-error" role="alert">{catchUpError}</p> : <><div className="welcome-back-result-head"><strong>{String(catchUpResult?.headline || "Your inbox briefing")}</strong><button onClick={() => setCatchUpResult(null)} aria-label="Dismiss briefing"><X size={14} /></button></div>{typeof catchUpResult?.summary === "string" && <MarkdownContent content={catchUpResult.summary} className="welcome-back-markdown" />}{(["important_updates", "replies_to_consider", "tasks_to_do"] as const).map((key) => { const items = catchUpResult?.[key]; return Array.isArray(items) && items.length ? <div className="welcome-back-group" key={key}><strong>{key === "important_updates" ? "What happened" : key === "replies_to_consider" ? "Replies to consider" : "Suggested next steps"}</strong><ul>{items.map((item, index) => <li key={index}><MarkdownContent content={String(item)} /></li>)}</ul></div> : null; })}</>}</div>}
              </section>}
              <div className="inbox-status-line"><span><i />{loading ? "Loading messages" : unreadCount + " unread"}</span><span>{lastSyncedAt ? "Synced " + formatDate(lastSyncedAt) + " · auto-sync every 30 min" : "Auto-sync every 30 minutes"}</span></div>
              <div className="feed-toolbar">
                <label className="select-all"><input type="checkbox" checked={visibleMessages.length > 0 && visibleMessages.every((message) => selectedRows.includes(message.id))} onChange={(event) => setSelectedRows(event.target.checked ? visibleMessages.map((message) => message.id) : [])} /><span>{selectedRows.length ? selectedRows.length + " selected" : "Select all"}</span></label>
                <div className="toolbar-right"><span className="sort-label">Newest first <ChevronDown size={13} /></span><button onClick={() => void copySelected()} disabled={!selectedRows.length} title="Copy selected summaries" aria-label="Copy selected summaries"><Copy size={16} /></button><button onClick={() => addTasks(selectedRows)} disabled={!selectedRows.length} title="Add selected to action queue" aria-label="Add selected to action queue"><Plus size={16} /></button><button onClick={() => void performAction("archive", selectedRows)} disabled={!selectedRows.length || !canWrite} title="Archive selected" aria-label="Archive selected"><Archive size={16} /></button><button onClick={() => void performAction("mark-read", selectedRows)} disabled={!selectedRows.length || !canWrite} title="Mark selected as read" aria-label="Mark selected as read"><MailOpen size={16} /></button><button onClick={() => void performAction("trash", selectedRows)} disabled={!selectedRows.length || !canWrite} title="Move selected to trash" aria-label="Move selected to trash"><Trash2 size={16} /></button><button onClick={() => setSelectedRows([])} disabled={!selectedRows.length} title="Clear selection" aria-label="Clear selection"><X size={16} /></button></div>
              </div>
              <div className="feed-list">
                {loading && messages.length === 0 && <div className="feed-loading">Loading your inbox…</div>}
                {!loading && visibleMessages.length === 0 && <div className="feed-empty-inline"><Search size={20} /><strong>No messages found</strong><span>Try a different search or folder.</span></div>}
                {visibleMessages.map((message) => (
                  <article key={message.id} className={selectedId === message.id ? "feed-message selected" : "feed-message"}>
                    <input className="row-checkbox" type="checkbox" checked={selectedRows.includes(message.id)} onChange={() => toggleRow(message.id)} aria-label={"Select " + message.subject} />
                    <button className="feed-message-main" onClick={() => setSelectedId(message.id)}>
                      <span className={message.unread ? "feed-sender-avatar unread" : "feed-sender-avatar"}>{message.initials}</span>
                      <span className="feed-message-copy"><span className="feed-message-meta"><strong className={message.unread ? "unread-text" : ""}>{message.sender}</strong><time>{formatDate(message.receivedAt)}</time></span><span className="feed-message-subject"><strong>{message.subject}</strong>{showSnippets && <span> — {message.snippet}</span>}</span><span className="feed-message-tags">{message.unread && <i className="tag-unread">Unread</i>}{message.starred && <i className="tag-starred"><Star size={10} /> Starred</i>}{message.labels.includes("SENT") && <i>Sent</i>}{message.aiTriagedAt && message.aiPriority === "high" && <i className="tag-ai-priority">Priority</i>}{message.aiTriagedAt && message.aiReplyNeeded && <i className="tag-ai-reply">Reply</i>}{message.aiTriagedAt && message.aiActionNeeded && <i className="tag-ai-action">Action</i>}</span></span>
                    </button>
                    <span className="feed-row-end">{message.starred && <Star size={14} fill="currentColor" />}</span>
                  </article>
                ))}
              </div>
              <div className="feed-list-footer">Showing {visibleMessages.length} of {messages.length} messages</div>
            </>
          )}
        </div>
      </section>

      <aside className="mailo-context">
        {selected ? (
          <>
            <header className="context-header"><div className="context-overline">MESSAGE CONTEXT</div><h2>{selected.subject}</h2><div className="context-sender"><span className="context-avatar">{selected.initials}</span><span><strong>{selected.sender}</strong><small>{selected.email}</small></span></div><div className="context-meta"><span>Received</span><strong>{new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(selected.receivedAt))}</strong></div></header>
            <div className="context-body">
              <section className="mailo-ai-workspace" aria-label="Mailo AI workspace">
                <div className="mailo-ai-topline"><div className="mailo-ai-brand"><span className="mailo-ai-mark"><Sparkles size={16} /></span><div><strong>Mailo AI</strong><small>Your inbox, understood.</small></div></div><span className="mailo-ai-optin">PRIVATE · OPT-IN</span></div>
                <div className="mailo-ai-tools">
                  <button onClick={() => void runWorkspaceAi("inbox_briefing")} disabled={Boolean(aiWorkspaceBusy) || !accountId || !visibleMessages.length}>{aiWorkspaceBusy === "briefing" ? <RefreshCw size={15} className="spin" /> : <Sparkles size={15} />}<span><strong>Inbox briefing</strong><small>What needs attention?</small></span></button>
                  <button onClick={() => void runWorkspaceAi("summarize")} disabled={Boolean(aiWorkspaceBusy) || !accountId || !visibleMessages.length}>{aiWorkspaceBusy === "summarize" ? <RefreshCw size={15} className="spin" /> : <ClipboardCheck size={15} />}<span><strong>{selectedRows.length ? "Summarize selection" : "Summarize emails"}</strong><small>{selectedRows.length ? selectedRows.length + " selected" : "Key points across emails"}</small></span></button>
                  <button onClick={() => selected && void runAi("analyze")} disabled={Boolean(aiBusy) || !selected || !accountId}>{aiBusy === "analyze" ? <RefreshCw size={15} className="spin" /> : <ShieldCheck size={15} />}<span><strong>Analyze email</strong><small>Priority and reply needs</small></span></button>
                  <button onClick={() => selected && void runAi("draft_reply")} disabled={Boolean(aiBusy) || !selected || !accountId || !canWrite}>{aiBusy === "draft_reply" ? <RefreshCw size={15} className="spin" /> : <Mail size={15} />}<span><strong>Draft a reply</strong><small>Review before sending</small></span></button>
                </div>
                <details className="mailo-ai-more">
                  <summary>More AI tools <span>Security · Tasks · Threads · Translate</span></summary>
                  <div className="mailo-ai-tools mailo-ai-tools-secondary">
                    <button onClick={() => void runExtraAi("security_check")} disabled={Boolean(aiExtraBusy) || !selected || !accountId}>{aiExtraBusy === "security_check" ? <RefreshCw size={15} className="spin" /> : <ShieldCheck size={15} />}<span><strong>Security check</strong><small>Inspect suspicious signals</small></span></button>
                    <button onClick={() => void runExtraAi("extract_tasks")} disabled={Boolean(aiExtraBusy) || !selected || !accountId}>{aiExtraBusy === "extract_tasks" ? <RefreshCw size={15} className="spin" /> : <ListTodo size={15} />}<span><strong>Extract tasks</strong><small>Find concrete follow-ups</small></span></button>
                    <button onClick={() => void runExtraAi("thread_intelligence")} disabled={Boolean(aiExtraBusy) || !selected || !accountId}>{aiExtraBusy === "thread_intelligence" ? <RefreshCw size={15} className="spin" /> : <MailOpen size={15} />}<span><strong>Understand thread</strong><small>Decisions and open questions</small></span></button>
                    <div className="mailo-ai-translate-control"><input aria-label="Translation language" value={translateLanguage} onChange={(event) => setTranslateLanguage(event.target.value)} maxLength={60} /><button onClick={() => void runExtraAi("translate")} disabled={Boolean(aiExtraBusy) || !selected || !accountId || !translateLanguage.trim()}>{aiExtraBusy === "translate" ? <RefreshCw size={15} className="spin" /> : <Sparkles size={15} />}<span><strong>Translate email</strong><small>Translate into this language</small></span></button></div>
                  </div>
                </details>
                {aiError && <p className="mailo-ai-error" role="alert">{aiError}</p>}


                {aiWorkspaceResult && <div className="mailo-ai-result"><div className="mailo-ai-result-head"><strong>{String(aiWorkspaceResult.headline || "Mailo AI results")}</strong><button onClick={() => setAiWorkspaceResult(null)} aria-label="Dismiss AI results"><X size={14} /></button></div>
                  {typeof aiWorkspaceResult.summary === "string" && <MarkdownContent content={aiWorkspaceResult.summary} />}
                  {(["priority_items", "reply_items", "action_items", "key_points"] as const).map((key) => { const values = aiWorkspaceResult[key]; return Array.isArray(values) && values.length ? <div className="mailo-ai-result-group" key={key}><strong>{key === "priority_items" ? "Priority" : key === "reply_items" ? "Replies to consider" : key === "action_items" ? "Action items" : "Key points"}</strong><ul>{values.map((value, index) => <li key={index}><MarkdownContent content={String(value)} /></li>)}</ul></div> : null; })}
                  {Array.isArray(aiWorkspaceResult.message_summaries) && <div className="mailo-ai-summaries">{(aiWorkspaceResult.message_summaries as {subject?: string;summary?: string;priority?: string}[]).map((item,index)=><article key={index}><span data-priority={item.priority || "normal"}>{item.priority || "normal"}</span><strong>{item.subject}</strong><MarkdownContent content={item.summary || ""} /></article>)}</div>}
                </div>}
                {aiExtraResult && <div className="mailo-ai-result">
                  <div className="mailo-ai-result-head"><strong>{aiExtraResult.action === "security_check" ? "Email security assessment" : aiExtraResult.action === "translate" ? `Translation · ${String(aiExtraResult.language || translateLanguage)}` : aiExtraResult.action === "thread_intelligence" ? "Conversation intelligence" : "Extracted action items"}</strong><button onClick={() => setAiExtraResult(null)} aria-label="Dismiss AI result"><X size={14} /></button></div>
                  {aiExtraResult.action === "security_check" && <>
                    <span className="mailo-ai-risk" data-risk={String(aiExtraResult.risk || "unknown")}>{String(aiExtraResult.risk || "Uncertain").toUpperCase()} RISK · {String(aiExtraResult.confidence || "low")} confidence</span>
                    <MarkdownContent content={String(aiExtraResult.summary || "")} />
                    {Array.isArray(aiExtraResult.indicators) && aiExtraResult.indicators.length > 0 && <div className="mailo-ai-result-group"><strong>Observed indicators</strong><ul>{aiExtraResult.indicators.map((item, index) => <li key={index}><MarkdownContent content={String(item)} /></li>)}</ul></div>}
                    <div className="mailo-ai-result-group"><strong>Safer next step</strong><p>{String(aiExtraResult.recommended_action || "")}</p></div>
                    <small>AI assessment only. Mailo cannot verify sender identity, inspect destinations or confirm whether a message is malicious.</small>
                  </>}
                  {aiExtraResult.action === "translate" && <><MarkdownContent content={String(aiExtraResult.translation || "")} />{typeof aiExtraResult.notes === "string" && aiExtraResult.notes && <small>{aiExtraResult.notes}</small>}</>}
                  {aiExtraResult.action === "thread_intelligence" && <>
                    <MarkdownContent content={String(aiExtraResult.summary || "")} />
                    {typeof aiExtraResult.current_status === "string" && aiExtraResult.current_status && <div className="mailo-ai-result-group"><strong>Current status</strong><p>{aiExtraResult.current_status}</p></div>}
                    {(["timeline", "decisions", "open_questions", "follow_ups"] as const).map((key) => {
                      const values = aiExtraResult[key];
                      return Array.isArray(values) && values.length ? <div className="mailo-ai-result-group" key={key}><strong>{key === "timeline" ? "Conversation timeline" : key === "decisions" ? "Decisions" : key === "open_questions" ? "Open questions" : "Follow-ups"}</strong><ul>{values.map((value, index) => <li key={index}><MarkdownContent content={String(value)} /></li>)}</ul></div> : null;
                    })}
                    <small>Based on the latest 12 messages in this Gmail conversation. Verify important dates and commitments in the original thread.</small>
                  </>}
                  {aiExtraResult.action === "extract_tasks" && <>
                    {Array.isArray(aiExtraResult.tasks) && aiExtraResult.tasks.length > 0 ? <><div className="mailo-ai-result-group"><ul>{(aiExtraResult.tasks as {title?: string; detail?: string; due_date?: string}[]).map((item,index)=><li key={index}><strong>{item.title}</strong>{item.detail && <p>{item.detail}</p>}{item.due_date && <small>Due: {item.due_date}</small>}</li>)}</ul></div><button className="mailo-ai-add" onClick={addExtractedTasks}><Plus size={13}/> Add tasks to action queue</button></> : <p>No concrete follow-up tasks were found in this email.</p>}
                  </>}
                </div>}
                {aiAnalysis && <div className="mailo-ai-result"><div className="mailo-ai-result-head"><strong>Selected email analysis · {aiAnalysis.priority} priority</strong><button onClick={() => setAiAnalysis(null)} aria-label="Dismiss analysis"><X size={14} /></button></div><MarkdownContent content={aiAnalysis.summary} />
                  {aiAnalysis.key_points.length > 0 && <div className="mailo-ai-result-group"><strong>Key points</strong><ul>{aiAnalysis.key_points.map((item,index)=><li key={index}><MarkdownContent content={item} /></li>)}</ul></div>}
                  {aiAnalysis.action_items.length > 0 && <div className="mailo-ai-result-group"><strong>Action items</strong><ul>{aiAnalysis.action_items.map((item,index)=><li key={index}><MarkdownContent content={item} /></li>)}</ul><button className="mailo-ai-add" onClick={addAiActionItems}><Plus size={13}/> Add to action queue</button></div>}<small>{aiAnalysis.reply_needed ? "A reply may be needed." : "No reply is clearly required."}</small>
                </div>}
                {!aiWorkspaceResult && !aiAnalysis && <p className="mailo-ai-hint">Summarize recent emails, surface important follow-ups and prepare drafts. Mailo AI never sends messages automatically.</p>}
              </section>

              <div className="reader-toolbar"><span className="context-section-label">FULL MESSAGE</span><button onClick={() => setSelectedId(selected.id)} title="Reload message"><RefreshCw size={13} /></button></div>
              {messageDetail && <div className="reader-meta"><span><b>To</b> {messageDetail.to || "Not provided"}</span>{messageDetail.cc && <span><b>Cc</b> {messageDetail.cc}</span>}<span>{messageDetail.date || new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(selected.receivedAt))}</span></div>}
              {messageDetailLoading ? <div className="reader-loading"><RefreshCw size={17} className="spin" /> Loading full message…</div> : messageDetail ? <div className="full-message-reader">{messageDetail.bodyHtml ? <iframe title={"Full email: " + selected.subject} sandbox="" referrerPolicy="no-referrer" srcDoc={secureEmailHtml(messageDetail.bodyHtml)} /> : <pre>{messageDetail.bodyText || "This message has no readable text body."}</pre>}</div> : <div className="reader-error"><Mail size={17} /><span>Full message could not be loaded. Check your Gmail connection and try again.</span><button onClick={() => setSelectedId(selected.id)}>Retry</button></div>}
              <div className="next-step"><strong>Preview signals · Rules-based</strong><p>{selectedSignals.length ? selectedSignals.join(" · ") : suggestedNextStep(selected, selectedSignals)}</p></div>
              <div className="context-section-label context-label-spaced">MESSAGE DETAILS</div><div className="detail-row"><span>Sender</span><strong>{selected.email || selected.sender}</strong></div><div className="detail-row"><span>Status</span><strong>{selected.unread ? "Unread" : "Read in Gmail"}</strong></div><div className="detail-row"><span>Starred</span><strong>{selected.starred ? "Yes" : "No"}</strong></div>
              <div className="preview-limitation"><ShieldCheck size={15} /><span>Message content is fetched securely from Gmail when opened and is not stored in Mailo.</span></div>
            </div>
            <footer className="context-footer"><button className="context-primary" onClick={openReply} disabled={!canWrite}><Mail size={14} /> Reply</button><button onClick={() => void performAction("archive", [selected.id])} disabled={!canWrite}><Archive size={14} /> Archive</button><button onClick={() => void performAction(selected.starred ? "unstar" : "star", [selected.id])} disabled={!canWrite}><Star size={14} /> {selected.starred ? "Unstar" : "Star"}</button><button onClick={() => void performAction(selected.unread ? "mark-read" : "mark-unread", [selected.id])} disabled={!canWrite}><MailOpen size={14} /> Mark {selected.unread ? "read" : "unread"}</button><button onClick={() => void performAction("trash", [selected.id])} disabled={!canWrite}><Trash2 size={14} /> Trash</button><button onClick={() => void navigator.clipboard?.writeText(selected.sender + "\n" + selected.subject + "\n" + selected.snippet).then(() => notify("Message summary copied.")).catch(() => notify("Clipboard access unavailable."))}><Copy size={14} /> Copy</button><a href={"https://mail.google.com/mail/u/0/#all/" + encodeURIComponent(selected.id)} target="_blank" rel="noreferrer">Open in Gmail <ChevronRight size={14} /></a></footer>
          </>
        ) : <div className="context-empty"><Mail size={24} /><strong>Select a message</strong><span>Choose an email from the feed to inspect its available details.</span></div>}
      </aside>
      {composeOpen && <div className="compose-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setComposeOpen(false); }}>
        <form className="compose-window" onSubmit={(event) => void sendMessage(event)}>
          <header className="compose-header"><div><Mail size={17} /><strong>New message</strong></div><button type="button" onClick={() => setComposeOpen(false)} aria-label="Close composer"><X size={17} /></button></header>
          {sendWarning && <div className="compose-unconfirmed-note" role="alert" aria-live="assertive"><CircleAlert size={16} /><span>{sendWarning}</span><a href="https://mail.google.com/mail/u/0/#sent" target="_blank" rel="noreferrer">Open Sent folder</a></div>}
          {!canWrite && <div className="compose-permission-note">Reconnect Gmail with full permissions before you can send.</div>}
          <label className="compose-field"><span>To</span><input autoFocus value={composeTo} onChange={(event) => setComposeTo(event.target.value)} placeholder="name@example.com" required /></label>
          <label className="compose-field"><span>Cc</span><input value={composeCc} onChange={(event) => setComposeCc(event.target.value)} placeholder="Optional" /></label>
          <label className="compose-field"><span>Bcc</span><input value={composeBcc} onChange={(event) => setComposeBcc(event.target.value)} placeholder="Optional" /></label>
          <label className="compose-field"><span>Subject</span><input value={composeSubject} onChange={(event) => setComposeSubject(event.target.value)} placeholder="Subject" /></label>
          <textarea className="compose-body" value={composeBody} onChange={(event) => setComposeBody(event.target.value)} placeholder="Write your message…" />
          <footer className="compose-footer"><button type="button" className="compose-ai-polish" onClick={() => void polishComposeDraft()} disabled={aiRewriteBusy || !composeBody.trim()}>{aiRewriteBusy ? <RefreshCw size={14} className="spin" /> : <Sparkles size={14} />}{aiRewriteBusy ? "Improving…" : "Improve with AI"}</button><button className="compose-send" type="submit" disabled={sending || !canWrite || !accountId}>{sending ? <RefreshCw size={15} className="spin" /> : <Send size={15} />}{sending ? "Sending…" : "Send message"}</button></footer>
        </form>
      </div>}
    </main>
  );
}
