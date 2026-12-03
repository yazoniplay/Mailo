import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { syncGmailAccount } from "@/lib/email/gmail-sync";
import { GoogleReauthorizationRequired } from "@/lib/email/google-token";

export async function POST(_request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const admin = createAdminClient();
  const { data: account, error } = await admin.from("email_accounts")
    .select("id").eq("user_id", user.id).eq("provider_id", "gmail")
    .eq("connection_status", "connected").order("created_at", { ascending: false })
    .limit(1).maybeSingle();
  if (error || !account) return NextResponse.json({ error: "No connected Gmail account." }, { status: 404 });

  try {
    const result = await syncGmailAccount(admin, user.id, account.id);
    return NextResponse.json({ ok: true, ...result });
  } catch (caught) {
    await admin.from("email_sync_state").upsert({
      account_id: account.id, user_id: user.id, sync_status: "error",
      last_attempt_at: new Date().toISOString(),
      last_error_code: caught instanceof GoogleReauthorizationRequired ? "REAUTH_REQUIRED" : "GMAIL_SYNC_FAILED",
    }, { onConflict: "account_id" });
    return NextResponse.json({
      error: caught instanceof Error ? caught.message : "Gmail sync failed. Reconnect the account if the problem continues.",
    }, { status: caught instanceof GoogleReauthorizationRequired ? 409 : 502 });
  }
}
