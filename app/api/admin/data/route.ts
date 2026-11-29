import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-guard";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Row = Record<string, unknown>;

// Read-only data for the admin console. Every section is gated by requireAdmin.
export async function GET(request: NextRequest) {
  const guard = await requireAdmin(request);
  if ("response" in guard) return guard.response;

  const section = request.nextUrl.searchParams.get("section") || "overview";
  const q = (request.nextUrl.searchParams.get("q") || "").trim().replace(/[%_,()]/g, "").slice(0, 60);
  const admin = createAdminClient();
  const headers = { "Cache-Control": "no-store" };

  try {
    if (section === "overview") {
      const count = async (table: string, filter?: (query: any) => any) => {
        const query = admin.from(table).select("id", { count: "exact", head: true });
        const { count: n, error } = await (filter ? filter(query) : query);
        if (error) throw error;
        return n ?? 0;
      };
      const [students, verified, suspended, pending, openReports, posts, listings, communities, events] = await Promise.all([
        count("profiles"), count("profiles", (x) => x.eq("is_verified", true)), count("profiles", (x) => x.not("suspended_at", "is", null)),
        count("student_verifications", (x) => x.eq("status", "pending")), count("reports", (x) => x.eq("status", "open")),
        count("posts"), count("listings", (x) => x.eq("status", "active")), count("communities"), count("campus_events"),
      ]);
      return NextResponse.json({ overview: { students, verified, suspended, pending, openReports, posts, listings, communities, events } }, { headers });
    }

    if (section === "users") {
      let query = admin.from("profiles")
        .select("id,full_name,role,is_verified,suspended_at,suspended_reason,created_at,colleges(name)").order("created_at", { ascending: false }).limit(100);
      if (q) query = query.ilike("full_name", `%${q}%`);
      const { data, error } = await query;
      if (error) throw error;
      const emails = new Map<string, string>();
      const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
      list?.users.forEach((u) => { if (u.email) emails.set(u.id, u.email); });
      const users = ((data || []) as unknown as Row[]).map((u) => ({ ...u, email: emails.get(u.id as string) || null }));
      return NextResponse.json({ users }, { headers });
    }

    if (section === "reports") {
      const status = request.nextUrl.searchParams.get("status") === "all" ? null : "open";
      let query = admin.from("reports").select("id,target_type,target_id,reason,status,created_at,resolution_note,profiles!reports_reporter_id_fkey(full_name)")
        .order("created_at", { ascending: false }).limit(100);
      if (status) query = query.eq("status", status);
      const { data, error } = await query;
      if (error) throw error;
      const reports = (data || []) as unknown as Row[];
      const ids = (type: string) => reports.filter((r) => r.target_type === type).map((r) => r.target_id as string);
      const [posts, comments, listings, users, communities] = await Promise.all([
        ids("post").length ? admin.from("posts").select("id,content").in("id", ids("post")) : { data: [] },
        ids("comment").length ? admin.from("post_comments").select("id,body").in("id", ids("comment")) : { data: [] },
        ids("listing").length ? admin.from("listings").select("id,title").in("id", ids("listing")) : { data: [] },
        ids("user").length ? admin.from("profiles").select("id,full_name").in("id", ids("user")) : { data: [] },
        ids("community").length ? admin.from("communities").select("id,name").in("id", ids("community")) : { data: [] },
      ]);
      const snippet = new Map<string, string>();
      (posts.data || []).forEach((r: Row) => snippet.set(r.id as string, String(r.content || "(photo post)").slice(0, 140)));
      (comments.data || []).forEach((r: Row) => snippet.set(r.id as string, String(r.body).slice(0, 140)));
      (listings.data || []).forEach((r: Row) => snippet.set(r.id as string, String(r.title)));
      (users.data || []).forEach((r: Row) => snippet.set(r.id as string, String(r.full_name)));
      (communities.data || []).forEach((r: Row) => snippet.set(r.id as string, String(r.name)));
      return NextResponse.json({ reports: reports.map((r) => ({ ...r, snippet: snippet.get(r.target_id as string) || "(already removed)" })) }, { headers });
    }

    if (section === "posts") {
      const { data, error } = await admin.from("posts").select("id,content,community_id,created_at,profiles!posts_user_id_fkey(full_name)").order("created_at", { ascending: false }).limit(60);
      if (error) throw error;
      return NextResponse.json({ posts: data }, { headers });
    }

    if (section === "listings") {
      const { data, error } = await admin.from("listings").select("id,title,price,status,created_at,profiles!listings_seller_id_fkey(full_name)").order("created_at", { ascending: false }).limit(60);
      if (error) throw error;
      return NextResponse.json({ listings: data }, { headers });
    }

    if (section === "communities") {
      const { data, error } = await admin.from("communities").select("id,name,kind,created_at,colleges(name),community_members(count)").order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return NextResponse.json({ communities: data }, { headers });
    }

    if (section === "colleges") {
      const [{ data: colleges, error }, { data: members }] = await Promise.all([
        admin.from("colleges").select("id,name,city,state").order("name"),
        admin.from("profiles").select("college_id").not("college_id", "is", null).limit(20000),
      ]);
      if (error) throw error;
      const counts = new Map<string, number>();
      (members || []).forEach((m) => counts.set(m.college_id as string, (counts.get(m.college_id as string) || 0) + 1));
      return NextResponse.json({ colleges: (colleges || []).map((c) => ({ ...c, students: counts.get(c.id) || 0 })) }, { headers });
    }

    if (section === "audit") {
      const [{ data: actions, error }, { data: reviews }] = await Promise.all([
        admin.from("admin_audit_log").select("id,admin_email,action,target_type,target_id,note,created_at").order("created_at", { ascending: false }).limit(100),
        admin.from("student_verification_audit").select("id,previous_status,new_status,reason,created_at,student_id,reviewer_id").order("created_at", { ascending: false }).limit(50),
      ]);
      if (error) throw error;
      return NextResponse.json({ actions, reviews }, { headers });
    }

    return NextResponse.json({ error: "Unknown section." }, { status: 400 });
  } catch (error) {
    console.error("Admin data failed:", section, error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Could not load this section." }, { status: 500 });
  }
}
