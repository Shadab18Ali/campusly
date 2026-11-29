"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ArrowLeft, BadgeCheck, Flag, MessageSquare, UserPlus } from "lucide-react";

type Student = {
  id: string; full_name: string; department: string | null; course: string | null; graduation_year: number | null; bio: string | null;
  is_verified: boolean; is_private: boolean; avatar_path: string | null; cover_path: string | null; colleges?: { name: string } | null;
};
type PostRow = { id: string; content: string; image_path: string | null; created_at: string };
type Relation = { id: string; status: "pending" | "accepted"; requester_id: string } | null;

export default function StudentPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [me, setMe] = useState("");
  const [student, setStudent] = useState<Student | null>(null);
  const [relation, setRelation] = useState<Relation>(null);
  const [posts, setPosts] = useState<PostRow[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [followers, setFollowers] = useState(0);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    try {
      const sb = createClient();
      const { data: { user } } = await sb.auth.getUser();
      if (!user) { router.replace(`/login?next=/students/${id}`); return; }
      setMe(user.id);
      const { data } = await sb.from("profiles")
        .select("id,full_name,department,course,graduation_year,bio,is_verified,is_private,avatar_path,cover_path,colleges(name)").eq("id", id).maybeSingle();
      const row = data as unknown as Student | null;
      setStudent(row);
      if (!row) return;
      const [{ data: rel }, { data: postRows }, { count }] = await Promise.all([
        sb.from("friendships").select("id,status,requester_id").or(`and(requester_id.eq.${user.id},addressee_id.eq.${id}),and(requester_id.eq.${id},addressee_id.eq.${user.id})`).maybeSingle(),
        sb.from("posts").select("id,content,image_path,created_at").eq("user_id", id).is("community_id", null).order("created_at", { ascending: false }).limit(30),
        sb.from("friendships").select("id", { count: "exact", head: true }).eq("status", "accepted").or(`requester_id.eq.${id},addressee_id.eq.${id}`),
      ]);
      setRelation(rel as Relation);
      setPosts((postRows || []) as PostRow[]);
      setFollowers(count || 0);
      const profilePaths = [row.avatar_path, row.cover_path].filter(Boolean) as string[];
      const postPaths = ((postRows || []) as PostRow[]).map((p) => p.image_path).filter(Boolean) as string[];
      const next: Record<string, string> = {};
      if (profilePaths.length) { const { data: s } = await sb.storage.from("profile-media").createSignedUrls(profilePaths, 3600); (s || []).forEach((x) => { if (x.path && x.signedUrl) next[x.path] = x.signedUrl; }); }
      if (postPaths.length) { const { data: s } = await sb.storage.from("campus-media").createSignedUrls(postPaths, 3600); (s || []).forEach((x) => { if (x.path && x.signedUrl) next[x.path] = x.signedUrl; }); }
      setUrls(next);
    } catch (e) { setMessage(e instanceof Error ? e.message : "Could not load this profile."); } finally { setLoading(false); }
  }, [id, router]);

  useEffect(() => { void load(); }, [load]);

  const isMe = me === id;
  const isFriend = relation?.status === "accepted";
  const sb = () => createClient();
  async function run(action: PromiseLike<{ error: { message: string } | null }>) {
    const { error } = await action;
    if (error) setMessage(error.message); else { setMessage(""); await load(); }
  }
  async function startChat() {
    const { data, error } = await sb().rpc("start_direct_conversation", { p_other: id });
    if (error) setMessage(error.message); else router.push(`/messages/${data}`);
  }

  if (!loading && !student) return <main className="px-5 py-10"><div className="mx-auto max-w-2xl"><Link href="/dashboard" className="text-sm font-bold text-violet-600">← Campus feed</Link><p className="card mt-6 p-6 text-sm text-slate-600">This profile is not available. Only verified students can view other students.</p></div></main>;

  return (
    <main className="min-h-screen px-5 py-8">
      <div className="mx-auto max-w-2xl">
        <Link href="/dashboard" className="inline-flex items-center gap-2 text-sm font-bold text-violet-600"><ArrowLeft size={16} /> Campus feed</Link>
        {student && (
          <section className="card mt-4 overflow-hidden">
            <div className="h-32 bg-slate-200">{student.cover_path && urls[student.cover_path] && <img src={urls[student.cover_path]} alt="" className="h-full w-full object-cover" />}</div>
            <div className="p-6">
              <div className="-mt-14 flex items-end gap-4">
                <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-full border-4 border-white bg-violet-100 text-2xl font-black text-violet-600">
                  {student.avatar_path && urls[student.avatar_path] ? <img src={urls[student.avatar_path]} alt="" className="h-full w-full object-cover" /> : student.full_name.slice(0, 1).toUpperCase()}
                </div>
                <div className="pb-1"><h1 className="flex items-center gap-2 text-2xl font-black">{student.full_name}{student.is_verified && <span title="Verified student" aria-label="Verified student"><BadgeCheck className="text-blue-600" size={20} /></span>}</h1>
                  <p className="text-sm text-slate-500">{[student.colleges?.name, student.course, student.graduation_year ? `Class of ${student.graduation_year}` : null].filter(Boolean).join(" · ")}</p></div>
              </div>
              {student.bio && <p className="mt-4 text-sm">{student.bio}</p>}
              <p className="mt-3 text-xs text-slate-500"><b>{followers}</b> friends · <b>{posts.length}</b> posts visible to you{student.is_private ? " · Private account" : ""}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {isMe && <Link href="/profile" className="btn">Edit profile</Link>}
                {!isMe && !relation && <button className="btn inline-flex items-center gap-2" onClick={() => void run(sb().from("friendships").insert({ requester_id: me, addressee_id: id }))}><UserPlus size={16} /> Add friend</button>}
                {!isMe && relation?.status === "pending" && relation.requester_id === me && <button className="quiet-button" onClick={() => void run(sb().from("friendships").delete().eq("id", relation.id))}>Cancel request</button>}
                {!isMe && relation?.status === "pending" && relation.requester_id !== me && <button className="btn" onClick={() => void run(sb().from("friendships").update({ status: "accepted", responded_at: new Date().toISOString() }).eq("id", relation.id))}>Accept request</button>}
                {!isMe && isFriend && <button className="quiet-button" onClick={() => void run(sb().from("friendships").delete().eq("id", relation!.id))}>Remove friend</button>}
                {!isMe && <button className="quiet-button inline-flex items-center gap-2" onClick={() => void startChat()}><MessageSquare size={16} /> Message</button>}
                {!isMe && <button className="quiet-button" onClick={() => { if (window.confirm("Block this student? You will no longer see each other's posts.")) void run(sb().from("user_blocks").insert({ blocker_id: me, blocked_id: id })); }}>Block</button>}
                {!isMe && <Link href={`/report?type=user&id=${id}`} className="quiet-button inline-flex items-center gap-2"><Flag size={14} /> Report</Link>}
              </div>
            </div>
          </section>
        )}
        {message && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{message}</p>}
        {student && (
          <section className="mt-6 space-y-3">
            <h2 className="font-black">Posts</h2>
            {posts.map((p) => (
              <article key={p.id} className="card overflow-hidden">
                {p.image_path && urls[p.image_path] && <img src={urls[p.image_path]} alt="" className="max-h-96 w-full object-cover" />}
                {p.content && <p className="whitespace-pre-wrap break-words p-4 text-sm">{p.content}</p>}
                <Link href={`/post/${p.id}`} className="block px-4 pb-3 text-xs text-slate-400">{new Date(p.created_at).toLocaleString()}</Link>
              </article>
            ))}
            {!loading && posts.length === 0 && <p className="card p-6 text-center text-sm text-slate-500">{student.is_private && !isMe && !isFriend ? "This account is private. Become friends to see their posts." : "No posts to show yet."}</p>}
          </section>
        )}
      </div>
    </main>
  );
}
