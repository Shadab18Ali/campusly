import { NextRequest, NextResponse } from "next/server";
import { requireAdmin, UUID } from "@/lib/admin-guard";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const MODERATION = [
  "suspend_user", "unsuspend_user", "revoke_verification", "remove_post", "remove_comment",
  "remove_listing", "restore_listing", "delete_community", "resolve_report", "dismiss_report",
];

// One endpoint for every admin action. Authorisation happens here on the server; the database
// function applies the change and writes the audit record in the same step.
export async function POST(request: NextRequest) {
  const guard = await requireAdmin(request, { write: true });
  if ("response" in guard) return guard.response;
  const { user } = guard;

  const body = await request.json().catch(() => null);
  const action = typeof body?.action === "string" ? body.action : "";
  const targetId = typeof body?.targetId === "string" ? body.targetId : "";
  const note = typeof body?.note === "string" ? body.note.trim().slice(0, 500) : "";

  try {
    const admin = createAdminClient();
    const common = { p_admin: user.id, p_admin_email: user.email ?? null };

    if (MODERATION.includes(action)) {
      if (!UUID.test(targetId)) return NextResponse.json({ error: "Invalid target." }, { status: 400 });
      const { error } = await admin.rpc("admin_moderate", { ...common, p_action: action, p_target: targetId, p_note: note || null });
      if (error) throw error;
      return NextResponse.json({ success: true });
    }

    if (action === "save_college") {
      const name = typeof body?.name === "string" ? body.name.trim().slice(0, 150) : "";
      const city = typeof body?.city === "string" ? body.city.trim().slice(0, 80) : "";
      const state = typeof body?.state === "string" ? body.state.trim().slice(0, 80) : "";
      if (!name) return NextResponse.json({ error: "Enter a college name." }, { status: 400 });
      if (targetId && !UUID.test(targetId)) return NextResponse.json({ error: "Invalid target." }, { status: 400 });
      const { error } = await admin.rpc("admin_save_college", { ...common, p_id: targetId || null, p_name: name, p_city: city || null, p_state: state || null });
      if (error) throw error;
      return NextResponse.json({ success: true });
    }

    if (action === "delete_college") {
      if (!UUID.test(targetId)) return NextResponse.json({ error: "Invalid target." }, { status: 400 });
      const { error } = await admin.rpc("admin_delete_college", { ...common, p_id: targetId });
      if (error) throw error;
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (error) {
    console.error("Admin action failed:", action, error instanceof Error ? error.message : error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "The action could not be completed." }, { status: 400 });
  }
}
