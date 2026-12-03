"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  ArrowRight, ArrowUpRight, Check, ChevronDown, Command, Inbox,
  LockKeyhole, Mail, Menu, MessageSquareText, Sparkles, X, Zap
} from "lucide-react";

const previewMessages = [
  { initials: "AC", name: "Alex Chen", subject: "Re: Q4 launch plan", preview: "The revised timeline looks good. One thing before we lock it in…", time: "9:41", tag: "Needs your reply", tone: "mint", unread: true },
  { initials: "ST", name: "Studio North", subject: "Brand direction — final review", preview: "Sharing the final direction and the notes from yesterday's call.", time: "9:18", tag: "Important", tone: "violet", unread: true },
  { initials: "GH", name: "GitHub", subject: "[Mailo] Build completed successfully", preview: "Your latest deployment has finished running.", time: "8:52", tag: "Update", tone: "slate", unread: false },
  { initials: "JM", name: "Jordan Miller", subject: "Can we move Thursday's meeting?", preview: "A schedule change came up. Would Friday morning work instead?", time: "Yesterday", tag: "Needs your reply", tone: "peach", unread: false },
];

const features = [
  { icon: Inbox, number: "01", title: "One inbox. Less noise.", body: "Bring your email into a workspace that makes the important conversations easier to find and the rest easier to leave for later." },
  { icon: Sparkles, number: "02", title: "A clearer picture of your day.", body: "Mailo is being built around the work behind your email: decisions, follow-ups and the conversations that deserve your attention." },
  { icon: LockKeyhole, number: "03", title: "Your inbox stays yours.", body: "Connect with Google OAuth. The current Gmail preview is read-only: Mailo cannot send, archive or delete your messages." },
];

export default function Home() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  useEffect(() => {
    const supabase = createClient();
    void supabase.auth.getUser().then(({ data }) => setAuthenticated(Boolean(data.user)));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => setAuthenticated(Boolean(session?.user)));
    return () => subscription.unsubscribe();
  }, []);
  const authHref = authenticated ? "/account" : "/login";
  const authLabel = authenticated ? "My account" : "Get early access";
  return (
    <main className="site-shell">
      <div className="site-topline"><span><span className="live-dot" /> EARLY ACCESS PREVIEW</span><span>Built for a quieter relationship with email <ArrowUpRight size={13} /></span></div>
      <header className="site-header">
        <a className="site-brand" href="/" aria-label="Mailo home"><span className="site-brand-mark"><Mail size={18} strokeWidth={2.2} /></span><span>mailo<span>.</span></span></a>
        <button className="site-menu-toggle" aria-label="Toggle navigation" onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X size={20} /> : <Menu size={20} />}</button>
        <nav className={menuOpen ? "site-nav site-nav-open" : "site-nav"}>
          <a href="#product" onClick={() => setMenuOpen(false)}>Product</a>
          <a href="#how-it-works" onClick={() => setMenuOpen(false)}>How it works</a>
          <a href="/inbox" onClick={() => setMenuOpen(false)}>Inbox preview</a>
          <a href="#privacy" onClick={() => setMenuOpen(false)}>Privacy</a>
          <a className="site-nav-login" href={authHref}>{authenticated ? "My account" : "Sign in"}</a>
          <a className="site-nav-cta" href={authHref}>{authLabel} <ArrowUpRight size={15} /></a>
        </nav>
      </header>

      <section className="hero-section">
        <div className="hero-copy">
          <div className="hero-kicker"><span className="kicker-line" /> EMAIL, WITH INTENTION</div>
          <h1>Your inbox is full.<br /><span>Your attention isn't.</span></h1>
          <p className="hero-description">Mailo is a calmer workspace for email — designed to help you see what matters, keep track of what needs a reply, and spend less time sorting through noise.</p>
          <div className="hero-actions">
            <a className="button-primary" href={authHref}>{authLabel} <ArrowRight size={17} /></a>
            <a className="button-text" href="/inbox">Open inbox preview <ArrowUpRight size={15} /></a>
          </div>
          <div className="hero-assurance"><span><LockKeyhole size={14} /> Read-only Gmail preview</span><i /> <span>No fake customer claims. Just the product.</span></div>
        </div>

        <div className="hero-visual" aria-label="Preview of the Mailo inbox interface">
          <div className="visual-orbit orbit-one" /><div className="visual-orbit orbit-two" />
          <div className="product-window">
            <div className="window-top">
              <div className="window-brand"><span className="window-brand-icon"><Mail size={12} /></span> mailo<span>.</span></div>
              <div className="window-controls"><i /><i /><i /></div>
            </div>
            <div className="window-body">
              <aside className="window-sidebar">
                <div className="window-compose"><span>＋</span> Compose</div>
                <div className="window-side-label">WORKSPACE</div>
                <div className="window-side-item active"><Inbox size={13} /> Inbox <b>4</b></div>
                <div className="window-side-item"><Sparkles size={13} /> Priority</div>
                <div className="window-side-item"><MessageSquareText size={13} /> Needs reply</div>
                <div className="window-side-label window-side-label-lower">YOUR SPACE</div>
                <div className="window-side-item">☆ Saved</div>
                <div className="window-side-item">⌁ Archive</div>
                <div className="window-sidebar-bottom"><LockKeyhole size={12} /> Private by design</div>
              </aside>
              <div className="window-inbox">
                <div className="window-heading"><div><small>EARLY ACCESS · SAMPLE INBOX</small><strong>Your inbox, in focus.</strong></div><div className="window-search"><Command size={10} /> K</div></div>
                <div className="window-tabs"><b>All mail <span>4</span></b><span>Priority</span><span>Needs reply</span></div>
                {previewMessages.map((message) => (
                  <div className="window-message" key={message.subject}>
                    <div className={"window-avatar " + message.tone}>{message.initials}</div>
                    <div className="window-message-copy"><div className="window-message-meta"><strong className={message.unread ? "is-unread" : ""}>{message.name}</strong><time>{message.time}</time></div><b className={message.unread ? "is-unread" : ""}>{message.subject}</b><p>{message.preview}</p><span className={"window-tag " + message.tone}>{message.tag}</span></div>
                  </div>
                ))}
                <div className="window-bottom-note"><span className="live-dot" /> Preview interface · sample messages</div>
              </div>
            </div>
          </div>
          <div className="floating-note note-top"><span className="note-icon"><Zap size={14} /></span><span><b>Less sorting.</b><small>More time for real work.</small></span></div>
          <div className="floating-note note-bottom"><span className="note-check"><Check size={14} /></span><span><b>You stay in control.</b><small>Read-only Gmail preview</small></span></div>
        </div>
      </section>

      <section className="proof-strip" aria-label="Mailo principles">
        <span>MADE FOR PEOPLE WHO</span><b>Have too many tabs open.</b><i /><b>Forget which email needs a reply.</b><i /><b>Want their focus back.</b>
      </section>

      <section className="section-product" id="product">
        <div className="section-intro">
          <div className="section-kicker"><span /> THE MAILO APPROACH</div>
          <h2>Email shouldn't feel<br /><em>like another job.</em></h2>
          <p>Most inboxes show you everything at once. Mailo is being built to make the next useful action clearer — without taking control away from you.</p>
        </div>
        <div className="feature-list">
          {features.map((feature) => {
            const Icon = feature.icon;
            return <article className="feature-row" key={feature.number}><span className="feature-number">{feature.number}</span><span className="feature-icon"><Icon size={20} strokeWidth={1.7} /></span><div><h3>{feature.title}</h3><p>{feature.body}</p></div><ArrowUpRight className="feature-arrow" size={18} /></article>;
          })}
        </div>
      </section>

      <section className="workflow-section" id="how-it-works">
        <div className="workflow-heading"><div className="section-kicker"><span /> A SIMPLE START</div><h2>Get your inbox<br /><em>back in perspective.</em></h2><p>Start with a secure connection. Explore the workspace. Decide what deserves your attention.</p></div>
        <div className="workflow-steps">
          <article><span>01</span><div className="workflow-icon"><LockKeyhole size={19} /></div><h3>Connect securely</h3><p>Sign in with Google OAuth. No email password is collected by Mailo.</p></article>
          <div className="workflow-connector" />
          <article><span>02</span><div className="workflow-icon"><Inbox size={19} /></div><h3>See your inbox clearly</h3><p>Review recent messages in one focused workspace. Gmail preview is read-only.</p></article>
          <div className="workflow-connector" />
          <article><span>03</span><div className="workflow-icon"><Sparkles size={19} /></div><h3>Shape what comes next</h3><p>Help us build the email workflow you actually want to use.</p></article>
        </div>
      </section>

      <section className="privacy-section" id="privacy">
        <div className="privacy-mark"><LockKeyhole size={22} /></div>
        <div><div className="section-kicker">CONTROL IS NOT OPTIONAL</div><h2>Your email is personal.<br /><em>Your control should be absolute.</em></h2><p>The current Gmail integration is read-only. Mailo does not send, archive or delete messages. Provider tokens are encrypted before storage, and account data is protected with user-level access controls.</p></div>
        <a href={authHref} className="privacy-link-cta">{authenticated ? "Manage account" : "Explore early access"} <ArrowUpRight size={16} /></a>
      </section>

      <section className="final-cta">
        <div className="final-cta-orb" />
        <div className="section-kicker"><span /> A BETTER INBOX STARTS HERE</div>
        <h2>Make room for<br /><em>what matters.</em></h2>
        <p>Take a first look at Mailo and help shape what it becomes.</p>
        <a className="button-light" href={authHref}>{authLabel} <ArrowRight size={17} /></a>
        <small>No payment details. No commitment.</small>
      </section>

      <footer className="site-footer">
        <a className="site-brand" href="/"><span className="site-brand-mark"><Mail size={17} /></span><span>mailo<span>.</span></span></a>
        <span>Thoughtful email software, still taking shape.</span>
        <div><a href={authHref}>{authenticated ? "My account" : "Sign in"}</a><a href="#privacy">Privacy</a><span>© 2026 Mailo</span></div>
      </footer>
    </main>
  );
}
