'use client';

import { FormEvent, useState } from "react";
import { ArrowUpRight, CheckCircle2, LoaderCircle, Mail, ShieldCheck, Sparkles } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export default function LoginForm() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);

    try {
      const supabase = createClient();
      const { error: authError } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback?next=%2Finbox`,
          shouldCreateUser: true,
        },
      });

      if (authError) throw authError;
      setSent(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "We couldn't send your sign-in link. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-orbit auth-orbit-one" />
      <div className="auth-orbit auth-orbit-two" />
      <a className="auth-brand" href="/"><span className="auth-brand-mark"><Mail size={18} /></span>mailo<span>.</span></a>
      <section className="auth-card">
        <div className="auth-card-kicker"><Sparkles size={13} /> A BETTER WAY TO EMAIL</div>
        {sent ? (
          <div className="auth-success">
            <span className="auth-success-icon"><CheckCircle2 size={25} /></span>
            <h1>Check your inbox.</h1>
            <p>We sent a secure sign-in link to <strong>{email}</strong>. Open it on this device to continue to Mailo.</p>
            <button className="auth-secondary-button" onClick={() => setSent(false)}>Use a different email</button>
          </div>
        ) : (
          <>
            <h1>Your inbox,<br /><em>back in balance.</em></h1>
            <p className="auth-intro">Sign in or create your Mailo workspace with a secure email link. No password to remember.</p>
            <form className="auth-form" onSubmit={submit}>
              <label htmlFor="mailo-email">Email address</label>
              <div className="auth-input-wrap"><Mail size={17} /><input id="mailo-email" type="email" autoComplete="email" required maxLength={254} placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} /></div>
              {error && <p className="auth-error" role="alert">{error}</p>}
              <button className="auth-submit" type="submit" disabled={busy || !email.trim()}>
                {busy ? <><LoaderCircle size={16} className="auth-spinner" /> Sending link…</> : <>Continue with email <ArrowUpRight size={16} /></>}
              </button>
            </form>
            <div className="auth-divider"><span /> <small>PRIVATE BY DESIGN</small> <span /></div>
            <div className="auth-trust"><ShieldCheck size={16} /><span>Your mailbox stays yours. Mailo never asks for your email password.</span></div>
          </>
        )}
      </section>
      <footer className="auth-footer"><span>MAILO · YOUR INBOX, INTELLIGENTLY MANAGED</span><span>Secure sign-in</span></footer>
    </main>
  );
}
