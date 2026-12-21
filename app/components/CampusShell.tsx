"use client";
import InstallButton from "./InstallButton";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Bell, Bookmark, Compass, Home, LogOut, MessageSquare, Search, Settings2, ShieldCheck, ShoppingBag, UserPlus, Users } from "lucide-react";
import { fetchUpcomingEvents, type CampusEvent } from "@/lib/campus";
import { eventParts } from "@/lib/format";
import Avatar from "./Avatar";
import type { Campus, SB } from "./useCampus";

export type Active = "feed" | "explore" | "search" | "saved" | "marketplace" | "messages" | "friends" | "notifications" | "profile";

const links = [
  { key: "feed", label: "Campus feed", href: "/dashboard", icon: Home },
  { key: "explore", label: "Explore", href: "/explore", icon: Compass },
  { key: "search", label: "Search", href: "/search", icon: Search },
  { key: "saved", label: "Saved", href: "/saved", icon: Bookmark },
  { key: "marketplace", label: "Marketplace", href: "/marketplace", icon: ShoppingBag },
  { key: "messages", label: "Messages", href: "/messages", icon: MessageSquare },
  { key: "friends", label: "Friends", href: "/friends", icon: UserPlus },
  { key: "notifications", label: "Notifications", href: "/notifications", icon: Bell },
  { key: "profile", label: "My profile", href: "/profile", icon: Users },
] as const;
const tabs = ["feed", "explore", "saved", "profile"] as const;
const tabLabel: Record<string, string> = { feed: "Feed", explore: "Explore", saved: "Saved", profile: "Profile" };

function Noticeboard({ sb, verified }: { sb: SB | null; verified: boolean }) {
  const [events, setEvents] = useState<CampusEvent[] | null>(null);
  useEffect(() => {
    if (!sb || !verified) return;
    void fetchUpcomingEvents(sb, 3).then(setEvents);
  }, [sb, verified]);
  return (
    <aside className="noticeboard" aria-label="Noticeboard">
      <div className="notice-head"><p className="section-kicker">ON YOUR CAMPUS</p><h2>Coming up</h2></div>
      {!verified ? <section className="notice-box"><p>Verified students see their campus events here.</p></section>
        : events === null ? <section className="notice-box"><div className="skeleton" style={{ height: 14, width: "70%" }} /></section>
        : events.length === 0 ? <section className="notice-box"><h3>Nothing listed yet</h3><p>No events have been added for your college. <Link className="text-link" href="/dashboard?compose=question">Ask what’s on</Link></p></section>
        : events.map((e) => { const p = eventParts(e.starts_at); return (
          <section className="notice-box" key={e.id}><h3>{e.title}</h3><p>{p.weekday}, {p.day} {p.month} · {p.time}{e.venue ? " · " + e.venue : ""}</p></section>
        ); })}
      {verified && <Link href="/explore" className="text-link notice-more">Browse events and clubs →</Link>}
      <div className="notice-foot">A STUDENT SPACE<br />BUILT AROUND YOUR CAMPUS</div>
    </aside>
  );
}

const badge = (n: number) => (n > 0 ? <span className="nav-badge">{n > 99 ? "99+" : n}</span> : null);

export default function CampusShell({ active, campus, children }: { active: Active; campus: Campus; children: React.ReactNode }) {
  const router = useRouter();
  const { me, sb, unread, unreadMessages, isAdmin } = campus;
  const name = me?.name || "Student";
  async function logout() { if (!sb) return; await sb.auth.signOut(); router.push("/"); router.refresh(); }
  return (
    <div className="campus-shell">
      <aside className="campus-rail">
        <Link href="/" className="campus-wordmark">campusly<span>.</span></Link>
        <nav aria-label="Main" className="rail-nav">
          <div className="rail-label">YOUR SPACE</div>
          {links.map(({ key, label, href, icon: Icon }) => (
            <Link key={key} href={href} aria-current={active === key ? "page" : undefined} className={"rail-link " + (active === key ? "active" : "")}>
              <Icon size={19} />{label}{key === "notifications" && badge(unread)}{key === "messages" && badge(unreadMessages)}
            </Link>
          ))}
          <Link href="/verify" className="rail-link"><ShieldCheck size={19} />Verification</Link>
          <InstallButton className="rail-link install-link" />
          {isAdmin && <Link href="/admin/verifications" className="rail-link"><Settings2 size={19} />Admin</Link>}
        </nav>
        <div className="rail-bottom">
          <Link href="/profile" className="rail-user"><Avatar name={name} url={me?.avatarUrl} /><span><b>{name}</b><small>{me ? (me.suspended ? "Account suspended" : me.verified ? "Verified student" : "Verification pending") : " "}</small></span></Link>
          <button className="rail-link" onClick={logout}><LogOut size={18} />Log out</button>
        </div>
      </aside>
      <main className="campus-main" id="main">
        <div className="mobile-top">
          <Link href="/" className="campus-wordmark">campusly<span>.</span></Link>
          <span className="mobile-top-actions">
            <Link href="/search" aria-label="Search" className="icon-button"><Search size={21} /></Link>
            <Link href="/messages" aria-label={"Messages" + (unreadMessages ? ", " + unreadMessages + " unread" : "")} className="icon-button mobile-bell"><MessageSquare size={21} />{badge(unreadMessages)}</Link>
            <Link href="/notifications" aria-label={"Notifications" + (unread ? ", " + unread + " unread" : "")} className="icon-button mobile-bell"><Bell size={21} />{badge(unread)}</Link>
            <Link href="/friends" aria-label="Friends" className="icon-button"><UserPlus size={21} /></Link>
          </span>
        </div>
        {children}
      </main>
      <Noticeboard sb={sb} verified={Boolean(me?.verified)} />
      <nav className="mobile-nav" aria-label="Main navigation">
        {tabs.map((k) => { const l = links.find((x) => x.key === k)!; const Icon = l.icon; return (
          <Link key={k} href={l.href} aria-current={active === k ? "page" : undefined} className={active === k ? "on" : ""}><Icon size={22} /><span>{tabLabel[k]}</span></Link>
        ); })}
      </nav>
    </div>
  );
}
