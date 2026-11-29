"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ArrowLeft, Megaphone } from "lucide-react";

type Role = "admin" | "moderator" | "member";
type Member = { user_id: string; role: Role };
type CommunityPost = { id: string; user_id: string; content: string; is_announcement: boolean; created_at: string; profiles?: { full_name: string } | null };

export default function CommunityPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [me, setMe] = useState("");
  const [community, setCommunity] = useState<{ name: string; description: string | null; kind: string } | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [text, setText] = useState("");
  const [announce, setAnnounce] = useState(false);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const sb = createClient();
      const { data: { user } } = await sb.auth.getUser();
      if (!user) { router.replace(`/login?next=/communities/${id}`); return; }
      setMe(user.id);
      const [{ data: c }, { data: mem }, { data: rows }] = await Promise.all([
        sb.from("communities").select("name,description,kind").eq("id", id).maybeSingle(),
        sb.from("community_members").select("user_id,role").eq("community_id", id),
        sb.from("posts").select("id,user_id,content,is_announcement,created_at,profiles!posts_user_id_fkey(full_name)")
          .eq("community_id", id).order("created_at", { ascending: false }).limit(50),
      ]);
      setCommunity(c);
      setMembers((mem || []) as Member[]);
      setPosts((rows || []) as unknown as CommunityPost[]);
      const ids = (mem || []).map((m) => m.user_id);
      if (ids.length) {
        const { data: people } = await sb.from("profiles").select("id,full_name").in("id", ids);
        setNames(Object.fromEntries((people || []).map((p) => [p.id, p.full_name])));
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not load this community.");
    } finally { setLoading(false); }
  }, [id, router]);

  useEffect(() => { void load(); }, [load]);

  const myRole = members.find((m) => m.user_id === me)?.role;
  const isStaff = myRole === "admin" || myRole === "moderator";

  async function run(action: PromiseLike<{ error: { message: string } | null }>) {
    const { error } = await action;
    if (error) setMessage(error.message); else { setMessage(""); await load(); }
  }
  const sb = () => createClient();

  async function post(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    await run(sb().from("posts").insert({ user_id: me, content: text.trim(), community_id: id, is_announcement: announce && isStaff }));
    setText(""); setAnnounce(false);
  }

  if (!loading && !community) return <main className="px-5 py-10"><div className="mx-auto max-w-2xl"><Link href="/communities" className="text-sm font-bold text-violet-600">← Communities</Link><p className="card mt-6 p-6 text-sm text-slate-600">This community was not found, or it is at another college.</p></div></main>;

  return (
    <main className="min-h-screen px-5 py-8">
      <div className="mx-auto max-w-2xl">
        <Link href="/communities" className="inline-flex items-center gap-2 text-sm font-bold text-violet-600"><ArrowLeft size={16} /> Communities</Link>
        {community && (
          <>
            <h1 className="mt-4 text-3xl font-black">{community.name}</h1>
            <p className="mt-1 text-xs font-bold uppercase text-slate-400">{community.kind}{myRole ? ` · you are ${myRole === "member" ? "a member" : "an " + myRole}` : ""}</p>
            {community.description && <p className="mt-2 text-sm text-slate-600">{community.description}</p>}
            <div className="mt-4">{myRole
              ? <button className="quiet-button" onClick={() => void run(sb().rpc("leave_community", { p_community: id }))}>Leave</button>
              : <button className="btn" onClick={() => void run(sb().rpc("join_community", { p_community: id }))}>Join community</button>}</div>
          </>
        )}
        {message && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{message}</p>}

        {myRole && (
          <form onSubmit={post} className="card mt-6 space-y-3 p-4">
            <textarea className="input" rows={3} maxLength={2200} value={text} onChange={(e) => setText(e.target.value)} placeholder="Share something with the community…" aria-label="Write a community post" />
            <div className="flex items-center justify-between">
              {isStaff ? <label className="flex items-center gap-2 text-xs font-bold"><input type="checkbox" checked={announce} onChange={(e) => setAnnounce(e.target.checked)} /> Announcement (notifies members)</label> : <span />}
              <button className="btn" disabled={!text.trim()}>Post</button>
            </div>
          </form>
        )}

        <section className="mt-6 space-y-3">
          {posts.map((p) => (
            <article key={p.id} className={"card p-4 " + (p.is_announcement ? "border-violet-300" : "")}>
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm"><b>{p.profiles?.full_name || "Student"}</b> {p.is_announcement && <span className="ml-1 inline-flex items-center gap-1 text-xs font-bold text-violet-600"><Megaphone size={12} /> Announcement</span>}</p>
                {(p.user_id === me || isStaff) && <button className="text-xs font-bold text-rose-600" onClick={() => { if (window.confirm("Delete this post?")) void run(sb().from("posts").delete().eq("id", p.id)); }}>Delete</button>}
              </div>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm">{p.content}</p>
              <small className="mt-2 block text-xs text-slate-400">{new Date(p.created_at).toLocaleString()}</small>
            </article>
          ))}
          {!loading && posts.length === 0 && myRole && <p className="card p-6 text-center text-sm text-slate-500">No posts yet. Start the conversation.</p>}
          {!loading && posts.length === 0 && !myRole && <p className="card p-6 text-center text-sm text-slate-500">Join to see and share posts.</p>}
        </section>

        <section className="mt-8">
          <h2 className="font-black">Members ({members.length})</h2>
          <ul className="mt-3 space-y-2">
            {members.map((m) => (
              <li key={m.user_id} className="card flex items-center justify-between gap-3 p-3 text-sm">
                <span><b>{names[m.user_id] || "Student"}</b> <small className="text-slate-400">{m.role}</small></span>
                <span className="flex items-center gap-3">
                  {myRole === "admin" && m.user_id !== me && (
                    <select aria-label={`Role for ${names[m.user_id] || "member"}`} className="rounded border p-1 text-xs" value={m.role} onChange={(e) => void run(sb().rpc("set_member_role", { p_community: id, p_user: m.user_id, p_role: e.target.value }))}>
                      <option value="member">member</option><option value="moderator">moderator</option><option value="admin">admin</option>
                    </select>
                  )}
                  {isStaff && m.user_id !== me && m.role !== "admin" && !(myRole === "moderator" && m.role === "moderator") && (
                    <button className="text-xs font-bold text-rose-600" onClick={() => { if (window.confirm("Remove this member?")) void run(sb().rpc("remove_community_member", { p_community: id, p_user: m.user_id })); }}>Remove</button>
                  )}
                  <Link href={`/students/${m.user_id}`} className="text-xs font-bold text-violet-600">Profile</Link>
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
