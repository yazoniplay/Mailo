import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const allowed = new Set(["ai_processing_enabled", "email_body_storage_enabled", "product_updates_enabled"]);

export async function PATCH(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const input = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!input || Object.keys(input).length !== 1) return NextResponse.json({ error: "Update one preference at a time." }, { status: 400 });
  const [key, value] = Object.entries(input)[0];
  if (!allowed.has(key) || typeof value !== "boolean") return NextResponse.json({ error: "Invalid preference." }, { status: 400 });

  const { error } = await supabase.from("user_preferences").upsert({
    user_id: user.id,
    [key]: value,
    updated_at: new Date().toISOString(),
  }, { onConflict: "user_id" });
  if (error) return NextResponse.json({ error: "Could not save this preference." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
