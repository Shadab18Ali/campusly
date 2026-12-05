"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import CampusShell from "../components/CampusShell";
import Avatar, { useAvatarUrls } from "../components/Avatar";
import { useCampus } from "../components/useCampus";
import { isMissing } from "@/lib/db";
import { stamp } from "@/lib/format";

type Msg = { id: string; sender_id: string; recipient_id: string; body: string; created_at: string; read_at: string | null };
type Person = { id: string; full_name: string; username?: string | null; avatar_path?: string | null };

export default function Messages() {
  const campus = useCampus("/messages");
  const { sb, me, refreshMessages } = campus;
  const [threads, setThreads] = useState<{ other: Person; last: Msg; unread: number }[] | null>(null);
  const [friends, setFriends] = useState<Person[]>([]);
  const [off, setOff] = useState(false);
  const avatars = useAvatarUrls(sb, [...(threads || []).map((t) => t.other.avatar_path), ...friends.map((f) => f.avatar_path)]);

  useEffect(() => {
    if (!sb || !me?.verified) return;
    (async () => {
      const m = await sb.from("messages").select("id,sender_id,recipient_id,body,created_at,read_at").order("created_at", { ascending: false }).limit(300);
      if (m.error) { if (isMissing(m.error)) setOff(true); setThreads([]); return; }
      const msgs = (m.data || []) as Msg[];
      const by = new Map<string, { last: Msg; unread: number }>();
      for (const x of msgs) {
        const o = x.sender_id === me.id ? x.recipient_id : x.sender_id;
        const cur = by.get(o) || { last: x, unread: 0 };
        if (x.recipient_id === me.id && !x.read_at) cur.unread++;
        by.set(o, cur);
      }
      const ids = [...by.keys()];
      const f = await sb.from("friendships").select("requester_id,addressee_id").eq("status", "accepted");
      const fids = (f.data || []).map((r: { requester_id: string; addressee_id: string }) => (r.requester_id === me.id ? r.addressee_id : r.requester_id));
      const all = [...new Set([...ids, ...fids])];
      let people: Person[] = [];
      if (all.length) {
        let p = await sb.from("profiles").select("id,full_name,avatar_path").in("id", all);
        if (p.error) p = await sb.from("profiles").select("id,full_name").in("id", all) as typeof p;
        people = (p.data || []) as Person[];
      }
      const pm = new Map(people.map((p) => [p.id, p]));
      setThreads(ids.map((id) => ({ other: pm.get(id) || { id, full_name: "Student" }, ...by.get(id)! })));
      setFriends(fids.filter((id: string) => !by.has(id)).map((id: string) => pm.get(id)).filter(Boolean) as Person[]);
      void refreshMessages();
    })();
  }, [sb, me, refreshMessages]);

  return (
    <CampusShell active="messages" campus={campus}>
      <div className="feed-heading"><div><p className="section-kicker">CAMPUSLY / PRIVATE</p><h1>Messages</h1></div></div>
      {me && !me.verified && <p className="banner error">Verify your student status to send messages. <Link className="text-link" href="/verify">Verify →</Link></p>}
      {off && <div className="empty-state"><h2>Messages are being set up</h2><p>This feature will be available shortly.</p></div>}
      {!off && me?.verified && (threads === null ? <div className="skeleton card-sk" /> : <>
        {threads.length === 0 && <div className="empty-state"><h2>No conversations yet</h2><p>Message a friend below, or tap “Message seller” on a marketplace listing.</p></div>}
        {threads.map((t) => <Link key={t.other.id} href={"/messages/" + t.other.id} className="result-row"><Avatar name={t.other.full_name} url={t.other.avatar_path ? avatars[t.other.avatar_path] : null} /><span><b>{t.other.full_name}{t.unread > 0 && <em className="msg-badge">{t.unread}</em>}</b><small>{t.last.sender_id === me.id ? "You: " : ""}{t.last.body.slice(0, 80)} · {stamp(t.last.created_at)}</small></span></Link>)}
        {friends.length > 0 && <><div className="feed-filter"><b>Start a conversation</b><span>FRIENDS</span></div>{friends.map((f) => <Link key={f.id} href={"/messages/" + f.id} className="result-row"><Avatar name={f.full_name} url={f.avatar_path ? avatars[f.avatar_path] : null} /><span><b>{f.full_name}</b><small>Say hello</small></span></Link>)}</>}
      </>)}
    </CampusShell>
  );
}
