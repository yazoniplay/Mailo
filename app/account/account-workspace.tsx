"use client";

import { useEffect, useState } from "react";
import {
  ArrowLeft, ArrowUpRight, Check, CheckCircle2, ChevronRight, CircleHelp,
  Fingerprint, Laptop, LoaderCircle, LockKeyhole, Mail, Moon, Palette, RefreshCw,
  PlugZap, Plus, ShieldCheck, Sun, Trash2, UserRound, X, SlidersHorizontal
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import ThemeToggle from "@/components/theme-toggle";
import MailoMark from "@/components/mailo-mark";
import { useTheme } from "@/components/theme-provider";

type Provider = {
  id: string;
  provider_id: string;
  email_address: string;
  display_name: string | null;
  connection_status: string;
  last_synced_at: string | null;
  granted_scopes: string[];
};
type Preferences = {
  ai_processing_enabled: boolean;
  email_body_storage_enabled: boolean;
  product_updates_enabled: boolean;
};
type Section = "profile" | "appearance" | "providers" | "privacy" | "security" | "inbox";
const fullAccessScope = "https://www.googleapis.com/auth/gmail.modify";

export default function AccountWorkspace({
  userId, email, initialName, initialProviders, initialPreferences,
}: {
  userId: string; email: string; initialName: string;
  initialProviders: Provider[]; initialPreferences: Preferences;
}) {
  const [section, setSection] = useState<Section>("profile");
  const [name, setName] = useState(initialName);
  const [providers, setProviders] = useState(initialProviders);
  const [preferences, setPreferences] = useState(initialPreferences);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");
  const [profileError, setProfileError] = useState("");
  const [busyProvider, setBusyProvider] = useState<string | null>(null);
  const [providerMessage, setProviderMessage] = useState("");
  const [busyPreference, setBusyPreference] = useState<keyof Preferences | null>(null);\n  const [showSnippets, setShowSnippets] = useState(true);\n  const [compactDensity, setCompactDensity] = useState(false);
  const { theme, setTheme } = useTheme();\n\n  useEffect(() => {\n    try { const saved = JSON.parse(localStorage.getItem("mailo.inbox.preferences") || "{}") as { showSnippets?: boolean; compactDensity?: boolean };\n      if (typeof saved.showSnippets === "boolean") setShowSnippets(saved.showSnippets);\n      if (typeof saved.compactDensity === "boolean") setCompactDensity(saved.compactDensity);\n    } catch { /* use defaults */ }\n  }, []);\n\n  function saveInboxPreference(key: "showSnippets" | "compactDensity", value: boolean) {\n    if (key === "showSnippets") setShowSnippets(value); else setCompactDensity(value);\n    try { const current = JSON.parse(localStorage.getItem("mailo.inbox.preferences") || "{}"); localStorage.setItem("mailo.inbox.preferences", JSON.stringify({ ...current, [key]: value })); } catch { /* browser storage may be unavailable */ }\n  }

  const nav: { id: Section; label: string; icon: typeof UserRound; detail: string }[] = [
    { id: "profile", label: "Profile", icon: UserRound, detail: "Your identity and personal details" },
    { id: "appearance", label: "Appearance", icon: Palette, detail: "Theme and interface preferences" },\n    { id: "inbox", label: "Inbox", icon: SlidersHorizontal, detail: "Reading and mailbox display preferences" },
    { id: "providers", label: "Connected accounts", icon: PlugZap, detail: "Mailboxes and provider access" },
    { id: "privacy", label: "Privacy", icon: LockKeyhole, detail: "Data processing and storage controls" },
    { id: "security", label: "Security", icon: Fingerprint, detail: "Sessions and account access" },
  ];

  async function saveProfile() {
    setSavingProfile(true); setProfileMessage(""); setProfileError("");
    try {
      const supabase = createClient();
      const { error } = await supabase.from("profiles").upsert({
        id: userId, display_name: name.trim() || null, updated_at: new Date().toISOString(),
      }, { onConflict: "id" });
      if (error) throw error;
      setProfileMessage("Your profile has been saved.");
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : "Could not save your profile.");
    } finally { setSavingProfile(false); }
  }

  async function disconnectProvider(provider: Provider) {
    if (!window.confirm(`Disconnect ${provider.email_address} from Mailo? Its synced messages will be removed from this Mailo workspace.`)) return;
    setBusyProvider(provider.id); setProviderMessage("");
    try {
      const response = await fetch("/api/integrations/gmail/disconnect", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ accountId: provider.id }),
      });
      const result = await response.json() as { error?: string; revoked?: boolean };
      if (!response.ok) throw new Error(result.error ?? "Could not disconnect this account.");
      setProviders((current) => current.filter((item) => item.id !== provider.id));
      setProviderMessage(result.revoked === false
        ? "Mailbox removed from Mailo. Google may still show Mailo in its connected-app list."
        : "Mailbox disconnected and provider access revoked.");
    } catch (error) {
      setProviderMessage(error instanceof Error ? error.message : "Could not disconnect this account.");
    } finally { setBusyProvider(null); }
  }

  async function updatePreference(key: keyof Preferences, value: boolean) {
    const previous = preferences[key];
    setPreferences((current) => ({ ...current, [key]: value }));
    setBusyPreference(key);
    try {
      const response = await fetch("/api/account/preferences", {
        method: "PATCH", headers: { "content-type": "application/json" },
        body: JSON.stringify({ [key]: value }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not save preference.");
    } catch (error) {
      setPreferences((current) => ({ ...current, [key]: previous }));
      setProviderMessage(error instanceof Error ? error.message : "Could not save preference.");
    } finally { setBusyPreference(null); }
  }

  const connectedCount = providers.filter((provider) => provider.connection_status !== "disconnected").length;
  const title = nav.find((item) => item.id === section)?.label ?? "Profile";

  return (
    <main className="settings-shell">
      <header className="settings-topbar">
        <a href="/inbox" className="settings-back"><ArrowLeft size={16} /><span>Back to inbox</span></a>
        <a href="/inbox" className="settings-brand">
          <MailoMark size={32} />
          <span>mailo<span className="brand-dot">.</span></span>
        </a>
        <div className="settings-top-actions"><span className="settings-account-label">ACCOUNT SETTINGS</span><ThemeToggle compact /></div>
      </header>

      <div className="settings-layout">
        <aside className="settings-sidebar">
          <div className="settings-sidebar-heading"><span>WORKSPACE</span><strong>Settings</strong></div>
          <nav aria-label="Account settings">
            {nav.map((item) => {
              const Icon = item.icon;
              return <button key={item.id} className={section === item.id ? "settings-nav-item active" : "settings-nav-item"} onClick={() => setSection(item.id)}>
                <Icon size={17} /><span>{item.label}</span>{item.id === "providers" && <i>{connectedCount}</i>}
              </button>;
            })}
          </nav>
          <div className="settings-sidebar-bottom"><ShieldCheck size={16} /><span>Your account settings and connected mailboxes are managed here.</span></div>
        </aside>

        <section className="settings-main">
          <div className="settings-page-heading">
            <div><div className="settings-eyebrow">MAILO WORKSPACE <ChevronRight size={12} /> SETTINGS</div><h1>{title}</h1>
              <p>{nav.find((item) => item.id === section)?.detail}</p></div>
            <div className="settings-avatar">{(name || email || "M").trim().slice(0, 1).toUpperCase()}</div>
          </div>

          {section === "profile" && <>
            <section className="settings-card">
              <div className="settings-card-heading"><div className="settings-card-icon"><UserRound size={18} /></div><div><h2>Personal information</h2><p>These details identify you inside Mailo.</p></div></div>
              <div className="settings-form-grid">
                <label>Email address<span className="settings-input-wrap"><Mail size={15} /><input value={email} readOnly /></span><small>Your sign-in email cannot be changed here.</small></label>
                <label>Display name<span className="settings-input-wrap"><UserRound size={15} /><input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} placeholder="Your name" /></span><small>This name appears in your Mailo workspace.</small></label>
              </div>
              <div className="settings-card-footer"><span className={profileError ? "settings-feedback error" : "settings-feedback"}>{profileError || profileMessage}</span><button className="settings-primary-button" onClick={() => void saveProfile()} disabled={savingProfile}>{savingProfile ? <LoaderCircle className="auth-spinner" size={15} /> : <Check size={15} />} Save changes</button></div>
            </section>
            <section className="settings-card settings-summary-card"><div className="settings-summary-icon"><ShieldCheck size={19} /></div><div><strong>Mailo identity is separate from your mailboxes</strong><p>You can keep your Mailo account even when you disconnect every email provider.</p></div></section>
          </>}

          {section === "appearance" && <>
            <section className="settings-card">
              <div className="settings-card-heading"><div className="settings-card-icon"><Palette size={18} /></div><div><h2>Interface theme</h2><p>Choose the appearance used across Mailo on this device.</p></div></div>
              <div className="theme-choice-grid">
                <button className={theme === "light" ? "theme-choice selected" : "theme-choice"} onClick={() => setTheme("light")}><span className="theme-preview light-preview"><i /><i /><i /></span><span><Sun size={15} /> Light</span>{theme === "light" && <CheckCircle2 size={16} />}</button>
                <button className={theme === "dark" ? "theme-choice selected" : "theme-choice"} onClick={() => setTheme("dark")}><span className="theme-preview dark-preview"><i /><i /><i /></span><span><Moon size={15} /> Dark</span>{theme === "dark" && <CheckCircle2 size={16} />}</button>
              </div>
              <p className="settings-note"><Laptop size={15} /> Your choice is saved in this browser. Account-wide theme sync can be added later.</p>
            </section>
            <section className="settings-card settings-summary-card"><div className="settings-summary-icon"><Palette size={19} /></div><div><strong>Designed for focus</strong><p>Mailo uses translucent surfaces sparingly so text remains readable in both themes.</p></div></section>
          </>}

          {section === "inbox" && <>
            <section className="settings-card">
              <div className="settings-card-heading"><div className="settings-card-icon"><SlidersHorizontal size={18} /></div><div><h2>Inbox display</h2><p>Control how much information appears in your mailbox.</p></div></div>
              <div className="settings-preference-row"><div><strong>Show message previews</strong><p>Display the first lines of each email in the message list.</p></div><button className={showSnippets ? "settings-switch on" : "settings-switch"} onClick={() => saveInboxPreference("showSnippets", !showSnippets)} aria-pressed={showSnippets}><i /></button></div>
              <div className="settings-preference-row"><div><strong>Compact message density</strong><p>Reduce row spacing to fit more conversations on screen.</p></div><button className={compactDensity ? "settings-switch on" : "settings-switch"} onClick={() => saveInboxPreference("compactDensity", !compactDensity)} aria-pressed={compactDensity}><i /></button></div>
              <p className="settings-note"><Laptop size={15} /> These display preferences are saved in this browser and apply to your inbox immediately.</p>
            </section>
          </>}
          
          {section === "providers" && <>
            <section className="settings-card">
              <div className="settings-card-heading"><div className="settings-card-icon"><PlugZap size={18} /></div><div><h2>Your connected mailboxes</h2><p>Manage each provider connection independently.</p></div><a className="settings-connect-button" href="/api/integrations/gmail/connect"><Plus size={15} /> Add Gmail</a></div>
              {providers.length ? <div className="provider-list">{providers.map((provider) => {
                const isGmail = provider.provider_id === "gmail";
                const fullAccess = provider.granted_scopes.includes(fullAccessScope);
                const connected = provider.connection_status === "connected";
                return <article className="provider-card" key={provider.id}>
                  <div className="provider-brand-mark">{isGmail ? "G" : provider.provider_id.slice(0, 1).toUpperCase()}</div>
                  <div className="provider-card-main"><div className="provider-card-title"><strong>{provider.email_address}</strong><span className={connected && fullAccess ? "provider-chip connected" : "provider-chip attention"}>{connected && fullAccess ? "Full access" : provider.connection_status === "reauthorization_required" || !fullAccess ? "Reconnect required" : provider.connection_status}</span></div>
                    <p>{provider.display_name || (isGmail ? "Google / Gmail" : provider.provider_id)} · {provider.last_synced_at ? `Last synced ${new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(provider.last_synced_at))}` : "Not synced yet"}</p>
                    <small>{fullAccess ? "Read, send, archive, star and manage messages" : "Currently connected with limited permissions. Reconnect to enable sending and mailbox actions."}</small>
                  </div>
                  <div className="provider-card-actions">{isGmail && !fullAccess && <a href="/api/integrations/gmail/connect">Reconnect <ArrowUpRight size={13} /></a>}<button onClick={() => void disconnectProvider(provider)} disabled={busyProvider === provider.id}>{busyProvider === provider.id ? <LoaderCircle size={14} className="auth-spinner" /> : <Trash2 size={14} />} Disconnect</button></div>
                </article>;
              })}</div> : <div className="provider-empty"><Mail size={22} /><strong>No mailboxes connected</strong><p>Connect Gmail to bring your mailbox into Mailo.</p><a href="/api/integrations/gmail/connect">Connect Gmail <ArrowUpRight size={14} /></a></div>}
              <p className="settings-note"><RefreshCw size={15} /> Connected Gmail mailboxes sync automatically every 30 minutes. Last-sync time is shown on each mailbox.</p>
              <p className="settings-feedback">{providerMessage}</p>
            </section>
            <section className="settings-card settings-summary-card"><div className="settings-summary-icon"><CircleHelp size={19} /></div><div><strong>More providers are not enabled yet</strong><p>Outlook, Yahoo, iCloud and other providers will appear here when their secure authentication flows are implemented. Mailo never asks for your mailbox password.</p></div></section>
          </>}

          {section === "privacy" && <>
            <section className="settings-card">
              <div className="settings-card-heading"><div className="settings-card-icon"><LockKeyhole size={18} /></div><div><h2>Data and privacy controls</h2><p>Choose what Mailo is allowed to process and retain.</p></div></div>
              <div className="settings-preference-row"><div><strong>AI processing</strong><p>Allow Mailo's AI features to process message content when those features are enabled.</p></div><button className={preferences.ai_processing_enabled ? "settings-switch on" : "settings-switch"} onClick={() => void updatePreference("ai_processing_enabled", !preferences.ai_processing_enabled)} disabled={busyPreference === "ai_processing_enabled"} aria-pressed={preferences.ai_processing_enabled}><i /></button></div>
              <div className="settings-preference-row"><div><strong>Store email bodies</strong><p>Allow full message bodies to be stored by Mailo. Off by default; message previews can still be synced.</p></div><button className={preferences.email_body_storage_enabled ? "settings-switch on" : "settings-switch"} onClick={() => void updatePreference("email_body_storage_enabled", !preferences.email_body_storage_enabled)} disabled={busyPreference === "email_body_storage_enabled"} aria-pressed={preferences.email_body_storage_enabled}><i /></button></div>
              <div className="settings-preference-row"><div><strong>Product updates</strong><p>Allow occasional Mailo product and feature announcements.</p></div><button className={preferences.product_updates_enabled ? "settings-switch on" : "settings-switch"} onClick={() => void updatePreference("product_updates_enabled", !preferences.product_updates_enabled)} disabled={busyPreference === "product_updates_enabled"} aria-pressed={preferences.product_updates_enabled}><i /></button></div>
              <p className="settings-note"><ShieldCheck size={15} /> Your privacy choices are saved to your Mailo account.</p>
              {providerMessage && <p className="settings-feedback">{providerMessage}</p>}
            </section>
          </>}

          {section === "security" && <>
            <section className="settings-card">
              <div className="settings-card-heading"><div className="settings-card-icon"><Fingerprint size={18} /></div><div><h2>Account security</h2><p>Manage your current Mailo session.</p></div></div>
              <div className="security-detail"><div><span>Signed in as</span><strong>{email}</strong></div><span className="provider-chip connected">Authenticated</span></div>
              <div className="security-detail"><div><span>Sign-in status</span><strong>Your account is active</strong></div><span className="provider-chip connected">Secure</span></div>
              <div className="settings-card-footer"><span className="settings-note"><LockKeyhole size={14} /> Never share your sign-in or verification codes.</span><form action="/auth/signout" method="post"><button className="settings-danger-button" type="submit"><X size={15} /> Sign out</button></form></div>
            </section>
            <section className="settings-card settings-summary-card"><div className="settings-summary-icon"><ShieldCheck size={19} /></div><div><strong>Your connected accounts stay private</strong><p>You can disconnect a mailbox at any time from this page.</p></div></section>
          </>}

          <footer className="settings-footer"><span>Mailo Account Center</span><span>Private by design <ShieldCheck size={13} /></span></footer>
        </section>
      </div>
    </main>
  );
}
