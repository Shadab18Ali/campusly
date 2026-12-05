import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/supabase/admin-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSameOrigin } from "@/lib/http";

export const dynamic = "force-dynamic";
const TABLE: Record<string, string> = { post: "posts", comment: "post_comments", listing: "listings" };

export async function GET() {
  const { user, isAdmin } = await getAdminSession();
  if (!user) return NextResponse.json({ error: "Please log in." }, { status: 401 });
  if (!isAdmin) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  try {
    const a = createAdminClient();
    const { data, error } = await a.from("reports").select("id,reporter_id,target_type,target_id,reason,details,created_at").eq("status", "open").order("created_at", { ascending: true }).limit(100);
    if (error) throw error;
    const items = await Promise.all((data || []).map(async (r: any) => {
      let preview = "", owner: string | null = null, hidden = false;
      if (r.target_type === "profile") {
        const { data: p } = await a.from("profiles").select("full_name,bio,suspended_at").eq("id", r.target_id).maybeSingle();
        preview = p ? `${p.full_name}${p.bio ? " — " + p.bio : ""}` : "(profile deleted)"; owner = r.target_id; hidden = !!p?.suspended_at;
      } else {
        const col = r.target_type === "post" ? "content" : r.target_type === "comment" ? "body" : "title";
        const ownerCol = r.target_type === "listing" ? "seller_id" : "user_id";
        const { data: t } = await a.from(TABLE[r.target_type]).select(`${col},${ownerCol},hidden_at`).eq("id", r.target_id).maybeSingle();
        const row = t as any;
        preview = row ? String(row[col] || "(photo only)") : "(already deleted)"; owner = row?.[ownerCol] ?? null; hidden = !!row?.hidden_at;
      }
      return { ...r, preview: preview.slice(0, 400), owner_id: owner, already_hidden: hidden };
    }));
    return NextResponse.json({ items }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) { console.error("Admin reports list failed:", e); return NextResponse.json({ error: "Could not load reports. Has migration 0017 been run?" }, { status: 500 }); }
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Cross-site request blocked." }, { status: 403 });
  const { user, isAdmin } = await getAdminSession();
  if (!user) return NextResponse.json({ error: "Please log in." }, { status: 401 });
  if (!isAdmin) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  const p = await request.json().catch(() => null);
  const decision = p?.decision;
  if (!p?.id || !["dismiss", "hide", "suspend"].includes(decision)) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  try {
    const a = createAdminClient();
    const { data: r, error } = await a.from("reports").select("id,target_type,target_id").eq("id", p.id).maybeSingle();
    if (error) throw error;
    if (!r) return NextResponse.json({ error: "Report not found." }, { status: 404 });
    const now = new Date().toISOString();
    if (decision === "hide" && r.target_type !== "profile") {
      const u = await a.from(TABLE[r.target_type]).update({ hidden_at: now }).eq("id", r.target_id);
      if (u.error) throw u.error;
    }
    if (decision === "suspend") {
      let ownerId: string | null = r.target_type === "profile" ? r.target_id : null;
      if (!ownerId) {
        const ownerCol = r.target_type === "listing" ? "seller_id" : "user_id";
        const { data: t } = await a.from(TABLE[r.target_type]).select(ownerCol).eq("id", r.target_id).maybeSingle();
        ownerId = (t as any)?.[ownerCol] ?? null;
      }
      if (!ownerId) return NextResponse.json({ error: "The content owner could not be found." }, { status: 404 });
      if (ownerId === user.id) return NextResponse.json({ error: "You cannot suspend your own account." }, { status: 403 });
      const { data: prof } = await a.from("profiles").select("role").eq("id", ownerId).maybeSingle();
      if (prof?.role === "admin") return NextResponse.json({ error: "Administrators cannot be suspended here." }, { status: 403 });
      const u = await a.from("profiles").update({ is_verified: false, suspended_at: now, suspension_reason: String(p.note || "Reported content").slice(0, 300) }).eq("id", ownerId);
      if (u.error) throw u.error;
      if (r.target_type !== "profile") await a.from(TABLE[r.target_type]).update({ hidden_at: now }).eq("id", r.target_id);
    }
    await a.from("reports").update({ status: decision === "dismiss" ? "dismissed" : "actioned", handled_at: now, handled_by: user.email || "" }).eq("id", r.id);
    await a.from("admin_actions").insert({ admin_email: user.email || "", action: "report_" + decision, target_type: r.target_type, target_id: r.target_id, note: String(p.note || "").slice(0, 300) || null });
    return NextResponse.json({ success: true });
  } catch (e) { console.error("Admin report action failed:", e); return NextResponse.json({ error: e instanceof Error ? e.message : "Could not save." }, { status: 400 }); }
}
