import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import AccountWorkspace from "./account-workspace";

export const metadata = { title: "Account settings — Mailo" };
export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=%2Faccount");

  const [{ data: profile }, { data: providers }, { data: preferences }] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle(),
    supabase.from("email_accounts").select("id,provider_id,email_address,display_name,connection_status,last_synced_at,granted_scopes")
      .eq("user_id", user.id).order("created_at", { ascending: false }),
    supabase.from("user_preferences").select("ai_processing_enabled,email_body_storage_enabled,product_updates_enabled")
      .eq("user_id", user.id).maybeSingle(),
  ]);

  return <AccountWorkspace
    userId={user.id}
    email={user.email ?? ""}
    initialName={profile?.display_name ?? ""}
    initialProviders={providers ?? []}
    initialPreferences={{
      ai_processing_enabled: preferences?.ai_processing_enabled ?? false,
      email_body_storage_enabled: preferences?.email_body_storage_enabled ?? false,
      product_updates_enabled: preferences?.product_updates_enabled ?? false,
    }}
  />;
}
