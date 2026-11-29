"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ArrowLeft, Plus } from "lucide-react";

type Community = { id: string; kind: "college" | "department" | "course" | "club"; name: string; description: string | null; community_members: { count: number }[] };
const LABELS: Record<string, string> = { college: "College-wide", department: "Departments", course: "Courses", club: "Clubs" };

export default function CommunitiesPage() {
  const router = useRouter();
  const [communities, setCommunities] = useState<Community[]>([]);
  const [mine, setMine] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [kind, setKind] = useState("club");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  const load = useCallback(async () => {
    try {
      const sb = createClient();
      const { data: { user } } = await sb.auth.getUser();
      if (!user) { router.replace("/login?next=/communities"); return; }
      const [{ data: rows, error }, { data: memberships }] = await Promise.all([
        sb.from("communities").select("id,kind,name,description,community_members(count)").order("name"),
        sb.from("community_members").select("community_id").eq("user_id", user.id),
      ]);
      if (error) throw error;
      setCommunities((rows || []) as unknown as Community[]);
      setMine(new Set((memberships || []).map((m) => m.community_id as string)));
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not load communities.");
    } finally { setLoading(false); }
  }, [router]);

  useEffect(() => { void load(); }, [load]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const sb = createClient();
    const { data, error } = await sb.rpc("create_community", { p_kind: kind, p_name: name, p_description: description || null });
    if (error) setMessage(error.message); else router.push(`/communities/${data}`);
  }
  async function toggle(c: Community) {
    const sb = createClient();
    const { error } = await sb.rpc(mine.has(c.id) ? "leave_community" : "join_community", { p_community: c.id });
    if (error) setMessage(error.message); else await load();
  }

  return (
    <main className="min-h-screen px-5 py-8">
      <div className="mx-auto max-w-2xl">
        <Link href="/dashboard" className="inline-flex items-center gap-2 text-sm font-bold text-violet-600"><ArrowLeft size={16} /> Campus feed</Link>
        <div className="mt-4 flex items-center justify-between"><h1 className="text-3xl font-black">Communities</h1><button className="btn inline-flex items-center gap-1" onClick={() => setShowForm(!showForm)}><Plus size={16} /> Create</button></div>
        <p className="mt-2 text-sm text-slate-500">Departments, courses and clubs at your college.</p>
        {message && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{message}</p>}
        {showForm && (
          <form onSubmit={create} className="card mt-5 space-y-3 p-5">
            <label className="block text-sm font-bold">Type<select className="input mt-2" value={kind} onChange={(e) => setKind(e.target.value)}><option value="club">Club</option><option value="department">Department group</option><option value="course">Course group</option></select></label>
            <label className="block text-sm font-bold">Name<input className="input mt-2" required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></label>
            <label className="block text-sm font-bold">Description <span className="font-normal text-slate-400">(optional)</span><textarea className="input mt-2" maxLength={500} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
            <button className="btn">Create community</button>
          </form>
        )}
        {loading ? <p className="mt-8 text-sm text-slate-500">Loading…</p> : (
          Object.keys(LABELS).map((k) => {
            const list = communities.filter((c) => c.kind === k);
            if (list.length === 0) return null;
            return (
              <section key={k} className="mt-8">
                <h2 className="text-sm font-black uppercase tracking-wide text-slate-500">{LABELS[k]}</h2>
                <ul className="mt-3 space-y-3">
                  {list.map((c) => (
                    <li key={c.id} className="card flex items-center justify-between gap-3 p-4">
                      <Link href={`/communities/${c.id}`} className="min-w-0"><b>{c.name}</b><small className="block text-xs text-slate-500">{c.community_members?.[0]?.count ?? 0} members{c.description ? ` · ${c.description}` : ""}</small></Link>
                      <button className={"text-xs font-bold " + (mine.has(c.id) ? "text-slate-600" : "text-violet-600")} onClick={() => void toggle(c)}>{mine.has(c.id) ? "Leave" : "Join"}</button>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })
        )}
        {!loading && communities.length === 0 && <p className="card mt-8 p-6 text-center text-sm text-slate-500">No communities at your college yet. Create the first one.</p>}
      </div>
    </main>
  );
}
