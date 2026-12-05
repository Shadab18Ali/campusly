"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Search as SearchIcon } from "lucide-react";
import CampusShell from "../components/CampusShell";
import Avatar, { useAvatarUrls } from "../components/Avatar";
import { useCampus } from "../components/useCampus";
import { likeTerm, rupees } from "@/lib/db";
import { stamp } from "@/lib/format";

type Person = { id: string; full_name: string; username?: string | null; course: string | null; department: string | null; avatar_path?: string | null };
type R = { people: Person[]; posts: { id: string; content: string; created_at: string }[]; events: { id: string; title: string; starts_at: string }[]; clubs: { id: string; name: string }[]; listings: { id: string; title: string; price_inr: number | null }[] };

export default function SearchPage() {
  const campus = useCampus("/search");
  const { sb, me } = campus;
  const [q, setQ] = useState("");
  const [res, setRes] = useState<R | null>(null);
  const [busy, setBusy] = useState(false);
  const avatars = useAvatarUrls(sb, (res?.people || []).map((p) => p.avatar_path));

  useEffect(() => {
    const term = q.trim();
    if (!sb || !me?.verified || term.length < 2) { setRes(null); return; }
    setBusy(true);
    const t = setTimeout(async () => {
      const l = likeTerm(term);
      let people = await sb.from("profiles").select("id,full_name,username,course,department,avatar_path").or(`full_name.ilike.${l},username.ilike.${l}`).limit(10);
      if (people.error) people = await sb.from("profiles").select("id,full_name,course,department,avatar_path").ilike("full_name", l).limit(10) as typeof people;
      if (people.error) people = await sb.from("profiles").select("id,full_name,course,department").ilike("full_name", l).limit(10) as typeof people;
      const [posts, events, clubs, listings] = await Promise.all([
        sb.from("posts").select("id,content,created_at").ilike("content", l).order("created_at", { ascending: false }).limit(10),
        sb.from("campus_events").select("id,title,starts_at").ilike("title", l).limit(10),
        sb.from("clubs").select("id,name").ilike("name", l).limit(10),
        sb.from("listings").select("id,title,price_inr").eq("status", "active").ilike("title", l).limit(10),
      ]);
      setRes({ people: (people.data || []) as Person[], posts: posts.data || [], events: events.data || [], clubs: clubs.data || [], listings: listings.data || [] });
      setBusy(false);
    }, 300);
    return () => clearTimeout(t);
  }, [q, sb, me]);

  const empty = res && !res.people.length && !res.posts.length && !res.events.length && !res.clubs.length && !res.listings.length;
  return (
    <CampusShell active="search" campus={campus}>
      <div className="feed-heading"><div><p className="section-kicker">CAMPUSLY / FIND</p><h1>Search</h1></div></div>
      <label className="search-box"><SearchIcon size={18} aria-hidden="true" /><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people, posts, events, clubs, listings" aria-label="Search" maxLength={60} /></label>
      {me && !me.verified && <p className="banner error">Verify your student status to search your campus. <Link className="text-link" href="/verify">Verify →</Link></p>}
      {busy && <p className="saved-note">Searching…</p>}
      {q.trim().length > 0 && q.trim().length < 2 && <p className="saved-note">Type at least 2 characters.</p>}
      {empty && !busy && <div className="empty-state"><h2>No results</h2><p>Try a different word. You only see people and posts from your own college.</p></div>}
      {res && !empty && <div className="search-results">
        {res.people.length > 0 && <section><div className="feed-filter"><b>People</b></div>{res.people.map((p) => <Link key={p.id} href={"/u/" + p.id} className="result-row"><Avatar name={p.full_name} url={p.avatar_path ? avatars[p.avatar_path] : null} /><span><b>{p.full_name}{p.username && <em className="handle"> @{p.username}</em>}</b><small>{[p.course, p.department].filter(Boolean).join(" · ")}</small></span></Link>)}</section>}
        {res.posts.length > 0 && <section><div className="feed-filter"><b>Posts</b></div>{res.posts.map((p) => <Link key={p.id} href={"/p/" + p.id} className="result-row"><span><b>{p.content.slice(0, 120) || "Photo post"}</b><small>{stamp(p.created_at)}</small></span></Link>)}</section>}
        {res.events.length > 0 && <section><div className="feed-filter"><b>Events</b></div>{res.events.map((e) => <Link key={e.id} href="/explore" className="result-row"><span><b>{e.title}</b><small>{stamp(e.starts_at)}</small></span></Link>)}</section>}
        {res.clubs.length > 0 && <section><div className="feed-filter"><b>Clubs</b></div>{res.clubs.map((c) => <Link key={c.id} href="/explore" className="result-row"><span><b>{c.name}</b></span></Link>)}</section>}
        {res.listings.length > 0 && <section><div className="feed-filter"><b>Marketplace</b></div>{res.listings.map((l) => <Link key={l.id} href="/marketplace" className="result-row"><span><b>{l.title}</b><small>{rupees(l.price_inr)}</small></span></Link>)}</section>}
      </div>}
    </CampusShell>
  );
}
