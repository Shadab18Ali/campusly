"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ArrowLeft, Search } from "lucide-react";

type Person = { id: string; full_name: string; course: string | null };
type College = { id: string; name: string };
type Popular = { id: string; content: string; user_id: string; profiles?: { full_name: string } | null; post_likes?: { user_id: string }[] };

export default function ExplorePage() {
  const router = useRouter();
  const [term, setTerm] = useState("");
  const [people, setPeople] = useState<Person[]>([]);
  const [colleges, setColleges] = useState<College[]>([]);
  const [suggested, setSuggested] = useState<Person[]>([]);
  const [popular, setPopular] = useState<Popular[]>([]);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState("");

  const loadDefaults = useCallback(async () => {
    try {
      const sb = createClient();
      const { data: { user } } = await sb.auth.getUser();
      if (!user) { router.replace("/login?next=/explore"); return; }
      const { data: mine } = await sb.from("profiles").select("college_id").eq("id", user.id).maybeSingle();
      const [{ data: friendRows }, { data: posts }] = await Promise.all([
        sb.from("friendships").select("requester_id,addressee_id"),
        sb.from("posts").select("id,content,user_id,profiles!posts_user_id_fkey(full_name),post_likes(user_id)").is("community_id", null).order("created_at", { ascending: false }).limit(100),
      ]);
      const known = new Set<string>([user.id]);
      (friendRows || []).forEach((f) => { known.add(f.requester_id); known.add(f.addressee_id); });
      if (mine?.college_id) {
        const { data } = await sb.from("profiles").select("id,full_name,course").eq("college_id", mine.college_id).limit(40);
        setSuggested(((data || []) as Person[]).filter((p) => !known.has(p.id)).slice(0, 8));
      }
      const ranked = ((posts || []) as unknown as Popular[]).filter((p) => (p.post_likes?.length || 0) > 0).sort((a, b) => (b.post_likes?.length || 0) - (a.post_likes?.length || 0)).slice(0, 8);
      setPopular(ranked);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load Explore."); }
  }, [router]);

  useEffect(() => { void loadDefaults(); }, [loadDefaults]);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    const q = term.trim().replace(/[%_]/g, "");
    if (q.length < 2) return;
    const sb = createClient();
    const [{ data: p }, { data: c }] = await Promise.all([
      sb.from("profiles").select("id,full_name,course").ilike("full_name", `%${q}%`).limit(20),
      sb.from("colleges").select("id,name").ilike("name", `%${q}%`).limit(10),
    ]);
    setPeople((p || []) as Person[]); setColleges((c || []) as College[]); setSearched(true);
  }

  return (
    <main className="min-h-screen px-5 py-8">
      <div className="mx-auto max-w-2xl">
        <Link href="/dashboard" className="inline-flex items-center gap-2 text-sm font-bold text-violet-600"><ArrowLeft size={16} /> Campus feed</Link>
        <h1 className="mt-4 text-3xl font-black">Explore</h1>
        <form onSubmit={search} className="mt-5 flex gap-2"><input className="input flex-1" placeholder="Search students and colleges" value={term} onChange={(e) => setTerm(e.target.value)} aria-label="Search" /><button className="btn inline-flex items-center gap-2"><Search size={16} /> Search</button></form>
        {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        {searched && (
          <section className="mt-6">
            <h2 className="font-black">Students</h2>
            <ul className="mt-2 space-y-2">{people.map((p) => <li key={p.id}><Link href={`/students/${p.id}`} className="card block p-3 text-sm"><b>{p.full_name}</b>{p.course && <small className="block text-xs text-slate-500">{p.course}</small>}</Link></li>)}{people.length === 0 && <li className="text-sm text-slate-500">No students found. Only verified students appear in search.</li>}</ul>
            <h2 className="mt-5 font-black">Colleges</h2>
            <ul className="mt-2 space-y-2">{colleges.map((c) => <li key={c.id} className="card p-3 text-sm font-bold">{c.name}</li>)}{colleges.length === 0 && <li className="text-sm text-slate-500">No colleges found.</li>}</ul>
          </section>
        )}
        <section className="mt-8">
          <h2 className="font-black">Suggested students</h2>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">{suggested.map((p) => <li key={p.id}><Link href={`/students/${p.id}`} className="card block p-3 text-sm"><b>{p.full_name}</b>{p.course && <small className="block text-xs text-slate-500">{p.course}</small>}</Link></li>)}{suggested.length === 0 && <li className="text-sm text-slate-500">No suggestions right now.</li>}</ul>
        </section>
        <section className="mt-8">
          <h2 className="font-black">Popular posts</h2>
          <ul className="mt-2 space-y-2">{popular.map((p) => <li key={p.id}><Link href={`/post/${p.id}`} className="card block p-3 text-sm"><b>{p.profiles?.full_name || "Student"}</b> <span className="text-xs text-slate-400">· {p.post_likes?.length} likes</span><p className="mt-1 line-clamp-2 text-slate-600">{p.content || "Photo post"}</p></Link></li>)}{popular.length === 0 && <li className="text-sm text-slate-500">Posts with likes will show up here.</li>}</ul>
        </section>
        <p className="mt-8 text-sm"><Link href="/communities" className="font-bold text-violet-600">Browse communities</Link> · <Link href="/events" className="font-bold text-violet-600">See events</Link> · <Link href="/marketplace" className="font-bold text-violet-600">Open the marketplace</Link></p>
      </div>
    </main>
  );
}
