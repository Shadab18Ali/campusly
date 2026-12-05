"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CalendarDays, ShieldCheck, Users } from "lucide-react";
import CampusShell from "../components/CampusShell";
import EventCard from "../components/EventCard";
import { useCampus } from "../components/useCampus";
import { fetchUpcomingEvents, type CampusEvent, type Club } from "@/lib/campus";
import { useSavedEvents } from "@/lib/useSavedEvents";

export default function Explore() {
  const { sb, me, unread, error } = useCampus("/explore");
  const { ids, toggle } = useSavedEvents();
  const [events, setEvents] = useState<CampusEvent[] | null>(null);
  const [clubs, setClubs] = useState<Club[] | null>(null);
  const [failed, setFailed] = useState(false);

  async function load() {
    if (!sb) return;
    setFailed(false);
    try {
      const [ev, cl] = await Promise.all([fetchUpcomingEvents(sb, 30), sb.from("clubs").select("id,name,description").order("name").limit(50)]);
      setEvents(ev);
      if (cl.error) throw cl.error;
      setClubs((cl.data || []) as Club[]);
    } catch { setFailed(true); setEvents((e) => e ?? []); setClubs((c) => c ?? []); }
  }
  useEffect(() => { if (sb && me?.verified) void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [sb, me]);

  return (
    <CampusShell active="explore" me={me} sb={sb} unread={unread}>
      <div className="feed-heading"><div><p className="section-kicker">CAMPUSLY / DISCOVER</p><h1>Explore</h1></div></div>
      {error && <p role="alert" className="banner error">{error}</p>}
      {!me && !error ? <div aria-busy="true"><div className="skeleton card-sk" /><div className="skeleton card-sk" /></div>
      : me && !me.verified ? <section className="verify-gate"><ShieldCheck size={28} /><h2>Verify to explore your campus.</h2><p>Events and clubs are visible to verified students of your college.</p><Link className="primary-button" href="/verify">Continue to verification</Link></section>
      : <>
        {failed && <p role="alert" className="banner error">Some of this couldn’t load. <button onClick={() => void load()}>Try again</button></p>}
        <section aria-labelledby="ev-h">
          <div className="feed-filter"><b id="ev-h">Upcoming events</b><span>SAVE TO THIS DEVICE</span></div>
          {events === null ? <div aria-busy="true"><div className="skeleton card-sk short" /><div className="skeleton card-sk short" /></div>
            : events.length ? events.map((e) => <EventCard key={e.id} event={e} saved={ids.includes(e.id)} onToggle={() => toggle(e.id)} />)
            : <div className="empty-state"><CalendarDays size={26} /><h2>No upcoming events</h2><p>When your college adds events, they’ll appear here with the date and venue.</p><Link className="primary-button" href="/dashboard?compose=question">Ask what’s happening</Link></div>}
        </section>
        <section aria-labelledby="club-h" style={{ marginTop: 28 }}>
          <div className="feed-filter"><b id="club-h">Clubs</b><span>YOUR COLLEGE</span></div>
          {clubs === null ? <div aria-busy="true"><div className="skeleton card-sk short" /></div>
            : clubs.length ? <div className="club-grid">{clubs.map((c) => <article className="club-card" key={c.id}><span className="avatar" aria-hidden="true">{c.name.slice(0, 1).toUpperCase()}</span><div><h3>{c.name}</h3>{c.description && <p>{c.description}</p>}</div></article>)}</div>
            : <div className="empty-state"><Users size={26} /><h2>No clubs listed yet</h2><p>Clubs will show up here once your college adds them. Looking for one now? Ask around.</p><Link className="primary-button" href="/dashboard?compose=question">Ask about clubs</Link></div>}
        </section>
      </>}
    </CampusShell>
  );
}
