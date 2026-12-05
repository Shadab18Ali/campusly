"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CalendarDays, ShieldCheck, Users } from "lucide-react";
import CampusShell from "../components/CampusShell";
import EventCard from "../components/EventCard";
import { useCampus } from "../components/useCampus";
import { useEvents } from "../components/useEvents";
import { fetchUpcomingEvents, type CampusEvent, type Club } from "@/lib/campus";
import { isMissing } from "@/lib/db";

export default function Explore() {
  const campus = useCampus("/explore");
  const { sb, me, error } = campus;
  const [events, setEvents] = useState<CampusEvent[] | null>(null);
  const [clubs, setClubs] = useState<Club[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [joined, setJoined] = useState<Set<string>>(new Set());
  const [clubsOk, setClubsOk] = useState(true);
  const [failed, setFailed] = useState(false);
  const [note, setNote] = useState("");
  const ev = useEvents(sb, me, (events || []).map((e) => e.id));

  const load = useCallback(async () => {
    if (!sb || !me) return;
    setFailed(false);
    try {
      const [list, cl] = await Promise.all([fetchUpcomingEvents(sb, 30), sb.from("clubs").select("id,name,description").order("name").limit(50)]);
      setEvents(list);
      if (cl.error) throw cl.error;
      setClubs((cl.data || []) as Club[]);
      const m = await sb.from("club_members").select("club_id,user_id");
      if (m.error) { if (isMissing(m.error)) setClubsOk(false); }
      else {
        setClubsOk(true);
        const c: Record<string, number> = {};
        const mine = new Set<string>();
        (m.data || []).forEach((r: { club_id: string; user_id: string }) => { c[r.club_id] = (c[r.club_id] || 0) + 1; if (r.user_id === me.id) mine.add(r.club_id); });
        setCounts(c); setJoined(mine);
      }
    } catch { setFailed(true); setEvents((e) => e ?? []); setClubs((c) => c ?? []); }
  }, [sb, me]);
  useEffect(() => { if (sb && me?.verified) void load(); }, [sb, me, load]);

  async function toggleClub(id: string) {
    if (!sb || !me) return;
    const was = joined.has(id);
    const r = was ? await sb.from("club_members").delete().eq("club_id", id).eq("user_id", me.id) : await sb.from("club_members").insert({ club_id: id, user_id: me.id });
    if (r.error) setNote(r.error.message); else await load();
  }

  return (
    <CampusShell active="explore" campus={campus}>
      <div className="feed-heading"><div><p className="section-kicker">CAMPUSLY / DISCOVER</p><h1>Explore</h1></div></div>
      {error && <p role="alert" className="banner error">{error}</p>}
      {(note || ev.error) && <p role="alert" className="banner error">{note || ev.error} <button onClick={() => { setNote(""); ev.clearError(); }} aria-label="Dismiss">×</button></p>}
      {!me && !error ? <div aria-busy="true"><div className="skeleton card-sk" /><div className="skeleton card-sk" /></div>
      : me && !me.verified ? <section className="verify-gate"><ShieldCheck size={28} /><h2>Verify to explore your campus.</h2><p>Events and clubs are visible to verified students of your college.</p><Link className="primary-button" href="/verify">Continue to verification</Link></section>
      : <>
        {failed && <p role="alert" className="banner error">Some of this couldn’t load. <button onClick={() => void load()}>Try again</button></p>}
        <p className="saved-note"><Link className="text-link" href="/marketplace">Campus marketplace →</Link> · <Link className="text-link" href="/search">Search people, posts and more →</Link></p>
        <section aria-labelledby="ev-h">
          <div className="feed-filter"><b id="ev-h">Upcoming events</b><span>{ev.accountSaves ? "SAVED TO YOUR ACCOUNT" : "SAVED ON THIS DEVICE"}</span></div>
          {events === null ? <div aria-busy="true"><div className="skeleton card-sk short" /><div className="skeleton card-sk short" /></div>
            : events.length ? events.map((e) => { const i = ev.info(e.id); return <EventCard key={e.id} event={e} saved={ev.saved.includes(e.id)} onSave={() => void ev.toggleSave(e.id)} accountSaves={ev.accountSaves} rsvpEnabled={ev.rsvpOk} mine={i.mine} going={i.going} interested={i.interested} onRsvp={(s) => void ev.setRsvp(e.id, s)} />; })
            : <div className="empty-state"><CalendarDays size={26} /><h2>No upcoming events</h2><p>When your college adds events, they’ll appear here with the date and venue.</p><Link className="primary-button" href="/dashboard?compose=question">Ask what’s happening</Link></div>}
        </section>
        <section aria-labelledby="club-h" style={{ marginTop: 28 }}>
          <div className="feed-filter"><b id="club-h">Clubs</b><span>YOUR COLLEGE</span></div>
          {clubs === null ? <div aria-busy="true"><div className="skeleton card-sk short" /></div>
            : clubs.length ? <div className="club-grid">{clubs.map((c) => <article className="club-card" key={c.id}><span className="avatar" aria-hidden="true">{c.name.slice(0, 1).toUpperCase()}</span><div><h3>{c.name}</h3>{c.description && <p>{c.description}</p>}
              {clubsOk && <p><button className="chip small" aria-pressed={joined.has(c.id)} onClick={() => void toggleClub(c.id)}>{joined.has(c.id) ? "Joined ✓" : "Join"}</button> <small>{counts[c.id] || 0} member{(counts[c.id] || 0) === 1 ? "" : "s"}</small></p>}</div></article>)}</div>
            : <div className="empty-state"><Users size={26} /><h2>No clubs listed yet</h2><p>Clubs will show up here once your college adds them. Looking for one now? Ask around.</p><Link className="primary-button" href="/dashboard?compose=question">Ask about clubs</Link></div>}
        </section>
      </>}
    </CampusShell>
  );
}
