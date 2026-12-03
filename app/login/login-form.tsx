'use client';

import { FormEvent, useState } from "react";
import {
  ArrowUpRight,
  CheckCircle2,
  LoaderCircle,
  Mail,
  ShieldCheck,
  Sparkles,
  LockKeyhole,
  Chrome,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type AuthMode = "password" | "magic";

export default function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<AuthMode>("password");
  const [isSignUp, setIsSignUp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const nextPath = () => {
    const requested = new URLSearchParams(window.location.search).get("next");
    return requested && requested.startsWith("/") && !requested.startsWith("//")
      ? requested
      : "/inbox";
  };

  const callbackUrl = () =>
    `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath())}`;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);

    try {
      const supabase = createClient();

      if (mode === "magic") {
        const { error: authError } = await supabase.auth.signInWithOtp({
          email: email.trim(),
          options: {
            emailRedirectTo: callbackUrl(),
            shouldCreateUser: true,
          },
        });
        if (authError) throw authError;
        setSent(true);
        return;
      }

      if (isSignUp) {
        const { data, error: authError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: callbackUrl() },
        });
        if (authError) throw authError;

        if (data.session) {
          window.location.assign(nextPath());
          return;
        }

        setNotice("Account created. If email confirmation is enabled in Supabase, confirm your address before signing in.");
      } else {
        const { error: authError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (authError) throw authError;
        window.location.assign("/inbox");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Authentication failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function signInWithGoogle() {
    setError("");
    setBusy(true);
    try {
      const supabase = createClient();
      const { error: authError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: callbackUrl(),
          queryParams: { access_type: "offline", prompt: "consent" },
        },
      });
      if (authError) throw authError;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Google sign-in couldn't be started.");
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
            <button className="auth-secondary-button" onClick={() => setSent(false)}>Back to sign in</button>
          </div>
        ) : (
          <>
            <h1>Your inbox,<br /><em>back in balance.</em></h1>
            <p className="auth-intro">Sign in to your Mailo workspace. Choose the method that works for you.</p>

            <button className="auth-google-button" type="button" onClick={signInWithGoogle} disabled={busy}>
              <Chrome size={17} /> Continue with Google
            </button>

            <div className="auth-divider"><span /> <small>OR USE EMAIL</small> <span /></div>

            <div className="auth-mode-switch" role="group" aria-label="Email sign-in method">
              <button type="button" className={mode === "password" ? "active" : ""} onClick={() => { setMode("password"); setError(""); setNotice(""); }}>Password</button>
              <button type="button" className={mode === "magic" ? "active" : ""} onClick={() => { setMode("magic"); setError(""); setNotice(""); }}>Magic link</button>
            </div>

            <form className="auth-form" onSubmit={submit}>
              <label htmlFor="mailo-email">Email address</label>
              <div className="auth-input-wrap"><Mail size={17} /><input id="mailo-email" type="email" autoComplete="email" required maxLength={254} placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} /></div>

              {mode === "password" && (
                <>
                  <label htmlFor="mailo-password">Password</label>
                  <div className="auth-input-wrap"><LockKeyhole size={17} /><input id="mailo-password" type="password" autoComplete={isSignUp ? "new-password" : "current-password"} required minLength={8} placeholder="At least 8 characters" value={password} onChange={(event) => setPassword(event.target.value)} /></div>
                  <button className="auth-text-button auth-signup-toggle" type="button" onClick={() => { setIsSignUp(!isSignUp); setError(""); setNotice(""); }}>
                    {isSignUp ? "Already have an account? Sign in" : "New to Mailo? Create an account"}
                  </button>
                </>
              )}

              {error && <p className="auth-error" role="alert">{error}</p>}
              {notice && <p className="auth-notice" role="status">{notice}</p>}

              <button className="auth-submit" type="submit" disabled={busy || !email.trim() || (mode === "password" && password.length < 8)}>
                {busy ? <><LoaderCircle size={16} className="auth-spinner" /> Please wait…</> : mode === "magic" ? <>Send sign-in link <ArrowUpRight size={16} /></> : <>{isSignUp ? "Create account" : "Sign in"} <ArrowUpRight size={16} /></>}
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
