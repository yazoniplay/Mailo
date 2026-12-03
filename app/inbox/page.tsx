"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Archive, ArrowDown, ArrowUpRight, Bell, Check, ChevronDown, ChevronRight,
  CircleHelp, Clock3, Command, Inbox, Mail, Menu, MoreHorizontal, Plus,
  Search, Send, Settings2, ShieldCheck, Sparkles, Star, Tag,
  WandSparkles, X
} from "lucide-react";

type Filter = "All mail" | "Important" | "Needs reply" | "Updates";
type Message = {
  id: number | string;
  sender: string;
  initials: string;
  email: string;
  subject: string;
  preview: string;
  body: string;
  time: string;
  category: Exclude<Filter, "All mail">;
  unread: boolean;
  starred: boolean;
  completed: boolean;
  color: string;
  account: string;
};

const initialMessages: Message[] = [
  {
    id: 1, sender: "Olivia Chen", initials: "OC", email: "olivia@northstar.studio",
    subject: "Re: Q1 partnership proposal",
    preview: "I reviewed the proposal and have two questions before we move forward.",
    body: "Thanks for sending this over. I reviewed the proposal and have two questions before we move forward. Could you clarify the launch timeline and the support included in the first phase? Once I have those details, I can share this with the rest of the team.",
    time: "10:42 AM", category: "Important", unread: true, starred: true, completed: false,
    color: "lavender", account: "Work"
  },
  {
    id: 2, sender: "Daniel from Finance", initials: "DF", email: "daniel@company.co",
    subject: "Invoice #2048 is ready for review",
    preview: "The updated invoice is attached. Could you confirm the billing details by Thursday?",
    body: "The updated invoice is attached. Could you confirm the billing details by Thursday? Please check the billing address and let me know if anything needs to be changed before we process it.",
    time: "9:18 AM", category: "Needs reply", unread: true, starred: false, completed: false,
    color: "sand", account: "Work"
  },
  {
    id: 3, sender: "Maya Patel", initials: "MP", email: "maya@designcollective.com",
    subject: "Design handoff — final assets",
    preview: "Everything is now in the shared folder. I've included the final exports and handoff note.",
    body: "Everything is now in the shared folder. I've included the final exports and a short handoff note with the latest changes. Let me know if the team needs anything else from me.",
    time: "Yesterday", category: "Updates", unread: false, starred: false, completed: false,
    color: "sage", account: "Personal"
  },
  {
    id: 4, sender: "Notion", initials: "N", email: "team@notion.so",
    subject: "Your weekly workspace digest",
    preview: "Here's what changed across your workspace this week.",
    body: "Here's what changed across your workspace this week, including pages and projects you follow. Your team has added updates to three projects and mentioned you in one discussion.",
    time: "Yesterday", category: "Updates", unread: false, starred: false, completed: false,
    color: "stone", account: "Work"
  },
  {
    id: 5, sender: "Ethan Brooks", initials: "EB", email: "ethan@fieldnotes.io",
    subject: "Can we move tomorrow's call?",
    preview: "Something came up on my end. Would Friday at the same time work for you?",
    body: "Something came up on my end. Would Friday at the same time work for you instead? I can also make Thursday afternoon work if that's easier.",
    time: "Tue", category: "Needs reply", unread: false, starred: false, completed: false,
    color: "rose", account: "Personal"
  },
  {
    id: 6, sender: "Linear", initials: "L", email: "updates@linear.app",
    subject: "Your November product roundup",
    preview: "A few improvements landed this month. Here's a quick look at what's new.",
    body: "A few improvements landed this month. Here's a quick look at what's new in Linear, including updates to project views, issue triage and team workflows.",
    time: "Tue", category: "Updates", unread: false, starred: false, completed: false,
    color: "blue", account: "Work"
  }
];

const filters: Filter[] = ["All mail", "Important", "Needs reply", "Updates"];

export default function Home() {
  const [messages, setMessages] = useState(initialMessages);
  const [activeFilter, setActiveFilter] = useState<Filter>("All mail");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<number | string>(1);
  const [liveAccount, setLiveAccount] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    async function loadMailbox() {
      const gmailStatus = new URLSearchParams(window.location.search).get("gmail");
      const connectedNow = gmailStatus === "connected";
      if (gmailStatus === "not-configured") showNotice("Gmail OAuth credentials still need to be configured on the deployment.");
      if (gmailStatus === "oauth-error") showNotice("Google could not connect this mailbox. Check OAuth setup and try again.");
      try {
        if (connectedNow) { setSyncing(true); await fetch("/api/integrations/gmail/sync", { method: "POST" }); }
        const response = await fetch("/api/integrations/gmail/messages", { cache: "no-store" });
        if (!response.ok) return;
        const data = await response.json() as { connected?: boolean; account?: string; messages?: Array<{ provider_message_id: string; from_address: { name?: string; address?: string }; subject: string; snippet: string; received_at: string; is_read: boolean; is_starred: boolean }> };
        if (!active) return;
        if (data.connected) {
          const live = (data.messages ?? []).map((item, index) => {
            const sender = item.from_address?.name || item.from_address?.address || "Unknown sender";
            const email = item.from_address?.address || "";
            return {
              id: "gmail:" + item.provider_message_id, sender,
              initials: sender.split(/\s+/).slice(0, 2).map((part) => part[0] ?? "").join("").toUpperCase(),
              email, subject: item.subject || "(no subject)", preview: item.snippet || "", body: item.snippet || "Open this message in Gmail to read its full content.",
              time: new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.received_at)),
              category: item.is_starred ? "Important" as const : "Updates" as const,
              unread: !item.is_read, starred: item.is_starred, completed: false,
              color: ["sage", "lavender", "sand", "blue", "rose"][index % 5], account: "Gmail",
            };
          });
          setMessages(live);
          if (live[0]) setSelectedId(live[0].id);
          setLiveAccount(data.account ?? "Gmail connected");
        }
        if (connectedNow) window.history.replaceState({}, "", window.location.pathname);
      } catch { if (active) showNotice("Could not refresh the connected Gmail inbox."); }
      finally { if (active) setSyncing(false); }
    }
    void loadMailbox();
    return () => { active = false; };
  }, []);
  const visibleMessages = useMemo(() => messages.filter((message) => {
    if (message.completed) return false;
    const matchesFilter = activeFilter === "All mail" || message.category === activeFilter;
    const term = query.trim().toLowerCase();
    const matchesQuery = !term || [message.sender, message.email, message.subject, message.preview].some((value) => value.toLowerCase().includes(term));
    return matchesFilter && matchesQuery;
  }), [activeFilter, messages, query]);

  const selected = messages.find((message) => message.id === selectedId) ?? messages[0];
  const importantCount = messages.filter((message) => message.category === "Important" && !message.completed).length;
  const replyCount = messages.filter((message) => message.category === "Needs reply" && !message.completed).length;
  const unreadCount = messages.filter((message) => message.unread && !message.completed).length;
  const dateLabel = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" }).format(new Date());

  function updateMessage(id: number | string, patch: Partial<Message>) {
    setMessages((current) => current.map((message) => message.id === id ? { ...message, ...patch } : message));
  }

  function showNotice(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 2600);
  }

  return (
    <main className="mailo-shell">
      <aside className={`sidebar ${mobileNavOpen ? "sidebar-open" : ""}`}>
        <a className="brand" href="/" aria-label="Mailo home">
          <span className="brand-mark"><Mail size={18} strokeWidth={2.2} /></span>
          <span>mailo<span className="brand-period">.</span></span>
        </a>

        <button className="compose-button" onClick={() => setComposeOpen(true)}>
          <Plus size={17} /> Compose <span className="compose-shortcut">C</span>
        </button>

        <div className="side-label">Workspace</div>
        <nav className="side-nav" aria-label="Mailbox navigation">
          <button className={activeFilter === "All mail" ? "side-link active" : "side-link"} onClick={() => { setActiveFilter("All mail"); setMobileNavOpen(false); }}>
            <Inbox size={17} /><span>Inbox</span><span className="side-count">{unreadCount}</span>
          </button>
          <button className={activeFilter === "Important" ? "side-link active" : "side-link"} onClick={() => { setActiveFilter("Important"); setMobileNavOpen(false); }}>
            <Star size={17} /><span>Important</span><span className="side-count">{importantCount}</span>
          </button>
          <button className={activeFilter === "Needs reply" ? "side-link active" : "side-link"} onClick={() => { setActiveFilter("Needs reply"); setMobileNavOpen(false); }}>
            <Send size={17} /><span>Needs reply</span><span className="side-count">{replyCount}</span>
          </button>
          <button className={activeFilter === "Updates" ? "side-link active" : "side-link"} onClick={() => { setActiveFilter("Updates"); setMobileNavOpen(false); }}>
            <Tag size={17} /><span>Updates</span>
          </button>
        </nav>

        <div className="side-divider" />
        <div className="side-label">Your space</div>
        <button className="side-link" onClick={() => showNotice("Saved messages will appear here once an inbox is connected.")}><Star size={17} /><span>Saved</span></button>
        <button className="side-link" onClick={() => showNotice("Your archive is ready when you connect an inbox.")}><Archive size={17} /><span>Archive</span></button>

        <div className="sidebar-bottom">
          <div className="privacy-card">
            <div className="privacy-heading"><ShieldCheck size={15} /> Private by design</div>
            <p>Your inbox belongs to you. You stay in control of every action.</p>
            <span className="privacy-link">How Mailo protects you <ArrowUpRight size={12} /></span>
          </div>
          <button className="side-link" onClick={() => setConnectOpen(true)}><Settings2 size={17} /><span>Settings</span></button>
          <a className="profile-row" href="/login">
            <div className="profile-avatar">Y</div>
            <div className="profile-copy"><strong>Sign in to Mailo</strong><span>Secure email link</span></div>
            <MoreHorizontal size={17} className="profile-more" />
          </a>
        </div>
      </aside>

      {mobileNavOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}

      <section className="main-panel">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-button mobile-menu" aria-label="Open menu" onClick={() => setMobileNavOpen(true)}><Menu size={19} /></button>
            <div className="breadcrumb"><span>Workspace</span><ChevronRight size={13} /><strong>Inbox</strong></div>
          </div>
          <div className="topbar-actions">
            <div className="search-box">
              <Search size={16} />
              <input aria-label="Search emails" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search anything..." />
              <kbd><Command size={10} /> K</kbd>
            </div>
            <button className="icon-button" aria-label="Help" onClick={() => showNotice("Mailo help centre is coming soon.")}><CircleHelp size={18} /></button>
            <button className="icon-button notification-button" aria-label="Notifications" onClick={() => showNotice("You're all caught up on notifications.")}><Bell size={18} /><i /></button>
            <div className="top-avatar">Y</div>
          </div>
        </header>

        <div className="dashboard-scroll">
          <div className="dashboard-content">
            <section className="welcome-row">
              <div>
                <div className="eyebrow"><span className="eyebrow-dot" /> YOUR DAILY OVERVIEW</div>
                <h1>A clearer inbox.<br /><em>A calmer mind.</em></h1>
                <p className="welcome-copy">Good afternoon. Here's what needs your attention today.</p>
              </div>
              <div className="date-pill"><Clock3 size={14} /> {dateLabel} <ChevronDown size={13} /></div>
            </section>

            <section className="stats-grid" aria-label="Inbox overview">
              <article className="stat-card stat-card-primary">
                <div className="stat-top"><span>Unread messages</span><span className="stat-icon"><Mail size={16} /></span></div>
                <div className="stat-value">{String(unreadCount).padStart(2, "0")}<span className="stat-trend">in your inbox</span></div>
                <div className="stat-foot"><span className="mini-bars"><i /><i /><i /><i /><i /><i /><i /></span><span>Keep your focus clear</span></div>
              </article>
              <article className="stat-card">
                <div className="stat-top"><span>Important</span><span className="stat-icon warm"><Star size={16} /></span></div>
                <div className="stat-value">{String(importantCount).padStart(2, "0")}<span className="stat-trend">need attention</span></div>
                <div className="stat-foot"><span className="stat-note"><span className="tiny-dot amber" /> Priority items</span></div>
              </article>
              <article className="stat-card">
                <div className="stat-top"><span>Awaiting your reply</span><span className="stat-icon blue"><Send size={16} /></span></div>
                <div className="stat-value">{String(replyCount).padStart(2, "0")}<span className="stat-trend">conversations</span></div>
                <div className="stat-foot"><span className="stat-note"><span className="tiny-dot blue-dot" /> Follow-ups</span></div>
              </article>
              <article className="stat-card stat-ai">
                <div className="stat-top"><span>Mailo intelligence</span><span className="stat-icon mint"><Sparkles size={16} /></span></div>
                <div className="stat-value">Ready<span className="stat-trend">when you connect</span></div>
                <div className="stat-foot"><span className="stat-note"><span className="tiny-dot green" /> AI features in development</span></div>
              </article>
            </section>

            <section className="content-grid">
              <div className="inbox-column">
                <div className="section-heading">
                  <div><div className="section-kicker">YOUR MAIL</div><h2>Focus inbox <span className="heading-count">{visibleMessages.length}</span></h2></div>
                  <button className="subtle-button" onClick={() => showNotice("Your inbox is showing the latest sample messages.")}>Newest first <ArrowDown size={13} /></button>
                </div>

                <div className="filter-row">
                  {filters.map((filter) => (
                    <button key={filter} className={activeFilter === filter ? "filter-chip selected" : "filter-chip"} onClick={() => setActiveFilter(filter)}>{filter}</button>
                  ))}
                  <button className="filter-settings" aria-label="Filter settings" onClick={() => showNotice("Advanced filters will be available after account connection.")}><Settings2 size={15} /></button>
                </div>

                <div className="message-list">
                  {visibleMessages.map((message) => (
                    <article key={message.id} className={selectedId === message.id ? "message-row selected" : "message-row"}>
                      <button className="message-main" onClick={() => { setSelectedId(message.id); updateMessage(message.id, { unread: false }); }}>
                        <span className={`sender-avatar ${message.color}`}>{message.initials}</span>
                        <span className="message-copy">
                          <span className="message-meta"><strong className={message.unread ? "unread" : ""}>{message.sender}</strong><time>{message.time}</time></span>
                          <span className={message.unread ? "message-subject unread" : "message-subject"}>{message.subject}</span>
                          <span className="message-preview">{message.preview}</span>
                          <span className="message-tags"><span className={`tag-pill tag-${message.category.toLowerCase().replace(" ", "-")}`}>{message.category}</span>{message.account === "Work" && <span className="account-tag">Work</span>}</span>
                        </span>
                      </button>
                      <button className={message.starred ? "star-action starred" : "star-action"} aria-label={message.starred ? "Remove star" : "Star message"} onClick={() => updateMessage(message.id, { starred: !message.starred })}><Star size={15} /></button>
                    </article>
                  ))}
                  {visibleMessages.length === 0 && <div className="empty-state"><Search size={22} /><strong>No messages found</strong><span>Try another search or filter.</span></div>}
                </div>
                <div className="list-footer"><span>Showing {visibleMessages.length} {liveAccount ? "Gmail messages" : "sample conversations"}</span><button onClick={() => showNotice("Connect an email account to load your full inbox.")}>View all mail <ArrowUpRight size={13} /></button></div>
              </div>

              <aside className="right-column">
                <section className="brief-card">
                  <div className="brief-top"><span className="brief-icon"><WandSparkles size={16} /></span><span className="brief-label">THE MAILO BRIEF</span><span className="brief-status">PREVIEW</span></div>
                  <h3>Your day, in perspective.</h3>
                  <p>One place for the things that matter, without the noise.</p>
                  <div className="brief-divider" />
                  <div className="brief-item"><span className="brief-number">01</span><span><strong>{importantCount} priority item</strong><small>Keep important conversations visible.</small></span></div>
                  <div className="brief-item"><span className="brief-number">02</span><span><strong>{replyCount} replies to consider</strong><small>Pick up the conversations waiting on you.</small></span></div>
                  <div className="brief-note"><Sparkles size={13} /> AI-generated brief activates after connecting an inbox.</div>
                </section>

                <section className="preview-card">
                  <div className="card-heading"><div><span className="section-kicker">QUICK VIEW</span><h3>Selected message</h3></div><button className="icon-button small-icon" aria-label="More message options" onClick={() => showNotice("More message actions will be available with a connected inbox.")}><MoreHorizontal size={17} /></button></div>
                  {selected && (
                    <>
                      <div className="preview-subject">{selected.subject}</div>
                      <div className="preview-sender"><span className={`sender-avatar small ${selected.color}`}>{selected.initials}</span><span><strong>{selected.sender}</strong><small>{selected.email}</small></span></div>
                      <p className="preview-body">{selected.body}</p>
                      <div className="preview-actions">
                        <button className="reply-button" onClick={() => showNotice("Reply drafting will be enabled when an email provider is connected.")}><ArrowUpRight size={14} /> Reply</button>
                        <button className="square-action" aria-label="Archive message" onClick={() => { updateMessage(selected.id, { completed: true }); showNotice("Moved out of your focus inbox."); }}><Archive size={15} /></button>
                        <button className="square-action" aria-label="Mark as done" onClick={() => { updateMessage(selected.id, { completed: true }); showNotice("Marked as done."); }}><Check size={15} /></button>
                      </div>
                    </>
                  )}
                </section>

                <section className="accounts-card">
                  <div className="card-heading"><div><span className="section-kicker">CONNECTED ACCOUNTS</span><h3>Your inboxes</h3></div><span className="account-count">{liveAccount ? "1 connected" : "0 connected"}</span></div>
                  <div className="account-empty"><span className="account-empty-icon"><Mail size={17} /></span><span><strong>{liveAccount || "Your email, together."}</strong><small>{liveAccount ? "Gmail is connected to this workspace." : "Connect an account to bring everything into Mailo."}</small></span></div>
                  {liveAccount ? <button className="connect-button" disabled={syncing} onClick={async () => { setSyncing(true); await fetch("/api/integrations/gmail/sync", { method: "POST" }); window.location.reload(); }}>{syncing ? "Syncing…" : "Sync Gmail inbox"}</button> : <button className="connect-button" onClick={() => setConnectOpen(true)}><Plus size={15} /> Connect an account</button>}
                  <div className="provider-list"><span>Gmail</span><span>Outlook</span><span>Yahoo</span><span>More</span></div>
                </section>
              </aside>
            </section>

            <footer className="dashboard-footer"><span>MAILO <i>·</i> YOUR INBOX, INTELLIGENTLY MANAGED</span><span><ShieldCheck size={12} /> Your data stays yours</span></footer>
          </div>
        </div>
      </section>

      {notice && <div className="toast"><Check size={15} />{notice}</div>}

      {(composeOpen || connectOpen) && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setComposeOpen(false); setConnectOpen(false); } }}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title">
            <button className="modal-close" aria-label="Close dialog" onClick={() => { setComposeOpen(false); setConnectOpen(false); }}><X size={18} /></button>
            {composeOpen ? (
              <>
                <span className="modal-icon"><Send size={18} /></span><div className="section-kicker">NEW MESSAGE</div><h2 id="modal-title">Compose with clarity.</h2>
                <p>Sending is disabled in this preview. Connect an email provider before composing real messages.</p>
                <label className="modal-label">To<input disabled placeholder="name@example.com" /></label>
                <label className="modal-label">Subject<input disabled placeholder="What's this about?" /></label>
                <label className="modal-label">Message<textarea disabled placeholder="Write your message..." rows={4} /></label>
                <button className="modal-primary" onClick={() => { setComposeOpen(false); setConnectOpen(true); }}>Connect an account <ArrowUpRight size={14} /></button>
              </>
            ) : (
              <>
                <span className="modal-icon"><Mail size={18} /></span><div className="section-kicker">BRING IT ALL TOGETHER</div><h2 id="modal-title">Connect your inbox.</h2>
                <p>Gmail connects through Google OAuth. The deployment needs its Google credentials configured before the secure connection can begin.</p>
                <div className="provider-options"><a className="provider-option" href="/api/integrations/gmail/connect"><span className="provider-g">G</span><span><strong>Google / Gmail</strong><small>Connect securely with Google OAuth</small></span><ArrowUpRight size={16} /></a><div><span className="provider-o">O</span><span><strong>Microsoft Outlook</strong><small>Microsoft Graph — coming next</small></span><ChevronRight size={16} /></div><div><span className="provider-y">Y</span><span><strong>Yahoo and other providers</strong><small>Provider-specific support planned</small></span><ChevronRight size={16} /></div></div>
                <button className="modal-secondary" onClick={() => setConnectOpen(false)}>Got it</button>
              </>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
