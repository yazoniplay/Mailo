import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import AccountForm from "./account-form";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Mail, ShieldCheck } from "lucide-react";

export const metadata = { title: "Your account — Mailo" };
export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=%2Faccount");

  const [{ data: profile }, { data: providers }] = await Promise.all([
    supabase.from("profiles").select("display_name,avatar_url").eq("id", user.id).maybeSingle(),
    supabase.from("email_accounts").select("id,provider_id,email_address,connection_status,last_synced_at").eq("user_id", user.id).order("created_at", { ascending: false }),
  ]);

  const gmail = providers?.find((provider) => provider.provider_id === "gmail" && provider.connection_status !== "disconnected") ?? null;

  return (
    <main className="account-page">
      <header className="account-topbar">
        <Link href="/inbox" className="account-back"><ArrowLeft size={16} /> Back to inbox</Link>
        <a className="account-brand" href="/">mailo<span>.</span></a>
        <span className="account-top-label">ACCOUNT</span>
      </header>
      <div className="account-content">
        <div className="account-heading">
          <div className="account-kicker">YOUR MAILO WORKSPACE</div>
          <h1>Your account.</h1>
          <p>Manage your Mailo identity and the email providers connected to it.</p>
        </div>

        <section className="account-panel">
          <div className="account-panel-heading"><span className="account-panel-icon"><ShieldCheck size={18} /></span><div><h2>Profile</h2><p>Your Mailo account details.</p></div></div>
          <AccountForm userId={user.id} email={user.email ?? ""} initialDisplayName={profile?.display_name ?? ""} />
        </section>

        <section className="account-panel">
          <div className="account-panel-heading"><span className="account-panel-icon"><Mail size={18} /></span><div><h2>Email providers</h2><p>These are separate from your Mailo sign-in account.</p></div></div>
          <div className="provider-row">
            <span className="provider-glyph">G</span>
            <div className="provider-copy"><strong>Google / Gmail</strong><span>{gmail?.email_address ?? "No Gmail mailbox connected"}</span></div>
            <span className={gmail?.connection_status === "connected" ? "provider-status connected" : "provider-status"}>{gmail?.connection_status === "connected" ? <><CheckCircle2 size={13} /> Connected</> : gmail?.connection_status === "reauthorization_required" ? "Reconnect required" : "Not connected"}</span>
            {gmail?.connection_status !== "connected" && <a className="provider-action" href="/api/integrations/gmail/connect">{gmail?.connection_status === "reauthorization_required" ? "Reconnect" : "Connect Gmail"}</a>}
          </div>
          <p className="account-footnote">Gmail access is currently read-only. Connecting Gmail does not create or replace your Mailo account.</p>
        </section>

        <section className="account-panel account-security-panel">
          <div><h2>Sign out</h2><p>End this Mailo session on this device.</p></div>
          <form action="/auth/signout" method="post"><button className="account-signout" type="submit">Sign out</button></form>
        </section>
        <div className="account-privacy-note"><ShieldCheck size={15} /> Your Mailo profile and connected provider records are scoped to your signed-in user.</div>
      </div>
    </main>
  );
}
