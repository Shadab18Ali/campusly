"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ArrowLeft, GraduationCap, MessageCircle, ShieldCheck } from "lucide-react";
import Avatar, { useAvatarUrls } from "../../components/Avatar";
import ReportDialog from "../../components/ReportDialog";
import type { Me } from "../../components/useCampus";

type P = { id: string; full_name: string; department: string | null; course: string | null; graduation_year: number | null; bio: string | null; is_verified: boolean; avatar_path?: string | null; username?: string | null; colleges?: { name: string } | null };
type Post = { id: string; content: string; created_at: string };

export default function PublicProfile() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [profile, setProfile] = useState<P | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [isMe, setIsMe] = useState(false);
  const [meUser, setMeUser] = useState<Me | null>(null);
  const [report, setReport] = useState(false);
  const [note, setNote] = useState("");
  const [sbc, setSbc] = useState<ReturnType<typeof createClient> | null>(null);
  useEffect(() => { setSbc(createClient()); }, []);
  const avatars = useAvatarUrls(sbc, [profile?.avatar_path]);
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const sb = createClient();
        const { data: { user } } = await sb.auth.getUser();
        if (!user) { router.replace("/login?next=/u/" + id); return; }
        let { data } = await sb.from("profiles").select("id,full_name,department,course,graduation_year,bio,is_verified,avatar_path,colleges(name)").eq("id", id).maybeSingle();
        if (!data) { const r = await sb.from("profiles").select("id,full_name,department,course,graduation_year,bio,is_verified,colleges(name)").eq("id", id).maybeSingle(); data = r.data as typeof data; }
        if (!live) return;
        if (!data) { setState("missing"); return; }
        const un = await sb.from("profiles").select("username").eq("id", id).maybeSingle();
        setProfile({ ...(data as unknown as P), username: un.error ? null : un.data?.username });
        setIsMe(user.id === id);
        setMeUser({ id: user.id, name: "", verified: true, suspended: false, collegeId: null, avatarPath: null, avatarUrl: null });
        const { data: rows } = await sb.from("posts").select("id,content,created_at").eq("user_id", id).order("created_at", { ascending: false }).limit(20);
        if (live) setPosts((rows || []) as Post[]);
        setState("ready");
      } catch { if (live) setState("missing"); }
    })();
    return () => { live = false; };
  }, [id, router]);

  return (
    <main className="min-h-screen px-5 py-10">
      <div className="mx-auto max-w-2xl">
        <Link href="/dashboard" className="inline-flex items-center gap-2 text-sm font-bold text-violet-600"><ArrowLeft size={16} /> Campus feed</Link>
        {state === "loading" && <p className="mt-8 text-sm text-slate-500">Loading profile…</p>}
        {state === "missing" && <section className="card mt-6 p-7"><h1 className="text-2xl font-black">Profile not available</h1><p className="mt-2 text-sm text-slate-500">This student may not exist, or you may not have access to their profile.</p></section>}
        {state === "ready" && profile && (
          <>
            <section className="card mt-6 p-7 sm:p-9">
              <div className="flex items-center gap-4">
                <Avatar name={profile.full_name} url={profile.avatar_path ? avatars[profile.avatar_path] : null} size={56} />
                <div>
                  <h1 className="text-2xl font-black">{profile.full_name}</h1>
                  {profile.username && <p className="text-sm font-bold text-slate-500">@{profile.username}</p>}
                  <p className="mt-1 flex items-center gap-1 text-xs font-bold text-slate-500">{profile.is_verified && <><ShieldCheck size={14} /> Verified student</>}</p>
                </div>
              </div>
              {profile.colleges?.name && <p className="mt-4 flex items-center gap-2 text-sm"><GraduationCap size={16} />{profile.colleges.name}</p>}
              <p className="mt-2 text-sm text-slate-600">{[profile.course, profile.department, profile.graduation_year && "Class of " + profile.graduation_year].filter(Boolean).join(" · ")}</p>
              {profile.bio && <p className="mt-4 text-sm leading-6">{profile.bio}</p>}
              {isMe && <Link href="/profile" className="btn mt-5 inline-block">Edit profile</Link>}
              {!isMe && <div className="mt-5 flex flex-wrap gap-3"><Link href={"/messages/" + id} className="btn inline-flex items-center gap-2"><MessageCircle size={16} /> Message</Link><button className="btn" onClick={() => setReport(true)}>Report</button></div>}
              {note && <p role="status" className="mt-3 text-sm text-emerald-700">{note}</p>}
            </section>
            <h2 className="mt-8 text-sm font-black uppercase tracking-wide">Posts</h2>
            {posts.length === 0 ? <p className="mt-3 text-sm text-slate-500">No posts you can see yet.</p> : posts.map(p => (
              <article key={p.id} className="card mt-3 p-5"><p className="text-sm leading-6">{p.content || "Photo post"}</p><small className="text-xs text-slate-400">{new Date(p.created_at).toLocaleDateString()}</small></article>
            ))}
          </>
        )}
      </div>
      {report && meUser && sbc && <ReportDialog sb={sbc} me={meUser} type="profile" targetId={id} onClose={() => setReport(false)} onDone={(m) => { setReport(false); setNote(m); }} />}
    </main>
  );
}
