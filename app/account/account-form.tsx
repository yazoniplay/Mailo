"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Check, LoaderCircle } from "lucide-react";

export default function AccountForm({ userId, email, initialDisplayName }: { userId: string; email: string; initialDisplayName: string }) {
  const [displayName, setDisplayName] = useState(initialDisplayName);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function save() {
    setBusy(true); setMessage(""); setError("");
    try {
      const supabase = createClient();
      const { error: saveError } = await supabase.from("profiles").upsert({
        id: userId,
        display_name: displayName.trim() || null,
        updated_at: new Date().toISOString(),
      });
      if (saveError) throw saveError;
      setMessage("Profile saved.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save your profile.");
    } finally { setBusy(false); }
  }

  return (
    <div className="account-form">
      <label htmlFor="account-email">Account email</label>
      <input id="account-email" value={email} readOnly />
      <label htmlFor="account-name">Display name</label>
      <input id="account-name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={80} placeholder="Your name" />
      <div className="account-form-footer">
        <span className="account-feedback" role="status">{error || message}</span>
        <button className="account-save" onClick={save} disabled={busy}>{busy ? <><LoaderCircle size={15} className="auth-spinner" /> Saving</> : <><Check size={15} /> Save changes</>}</button>
      </div>
    </div>
  );
}
