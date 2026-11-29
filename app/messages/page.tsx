"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ArrowLeft, MessageSquarePlus, Users } from "lucide-react";

type Conversation = { id: string; kind: "direct" | "group"; title: string | null; last_message_at: string };
type Person = { id: string; full_name: string };

export default function MessagesPage() {
  const router = useRouter();
  const [me, setMe] = useState("");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [members, setMembers] = useState<Record<string, string[]>>({});
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Person[]>([]);
  const [friends, setFriends] = useState<Person[]>([]);
  const [groupName, setGroupName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [showGroup, setShowGroup] = useState(false);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const sb = createClient();
      const { data: { user } } = await sb.auth.getUser();
      if (!user) { router.replace("/login?next=/messages"); return; }
      setMe(user.id);
      const [{ data: convs }, { data: counts }, { data: friendRows }] = await Promise.all([
        sb.from("conversations").select("id,kind,title,last_message_at").order("last_message_at", { ascending: false }),
        sb.rpc("conversation_unread_counts"),
        sb.from("friendships").select("requester_id,addressee_id").eq("status", "accepted"),
      ]);
      const list = (convs || []) as Conversation[];
      setConversations(list);
      setUnread(Object.fromEntries((counts || []).map((c: { conversation_id: string; unread: number }) => [c.conversation_id, c.unread])));
      const { data: memberRows } = list.length
        ? await sb.from("conversation_members").select("conversation_id,user_id").in("conversation_id", list.map((c) => c.id))
        : { data: [] };
      const byConv: Record<string, string[]> = {};
      (memberRows || []).forEach((m) => { (byConv[m.conversation_id] ||= []).push(m.user_id); });
      setMembers(byConv);
      const friendIds = (friendRows || []).map((f) => (f.requester_id === user.id ? f.addressee_id : f.requester_id));
      const ids = Array.from(new Set([...(memberRows || []).map((m) => m.user_id), ...friendIds]));
      if (ids.length) {
        const { data: people } = await sb.from("profiles").select("id,full_name").in("id", ids);
        setNames(Object.fromEntries((people || []).map((p) => [p.id, p.full_name])));
        setFriends(((people || []) as Person[]).filter((p) => friendIds.includes(p.id)));
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not load messages.");
    } finally { setLoading(false); }
  }, [router]);

  useEffect(() => { void load(); }, [load]);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (query.trim().length < 2) return;
    const sb = createClient();
    const { data } = await sb.from("profiles").select("id,full_name").ilike("full_name", `%${query.trim()}%`).neq("id", me).limit(15);
    setResults((data || []) as Person[]);
  }

  async function startDirect(id: string) {
    const sb = createClient();
    const { data, error } = await sb.rpc("start_direct_conversation", { p_other: id });
    if (error) setMessage(error.message); else router.push(`/messages/${data}`);
  }

  async function createGroup(e: React.FormEvent) {
    e.preventDefault();
    const sb = createClient();
    const { data, error } = await sb.rpc("create_group_conversation", { p_title: groupName, p_members: picked });
    if (error) setMessage(error.message); else router.push(`/messages/${data}`);
  }

  const titleOf = (c: Conversation) => c.kind === "group" ? (c.title || "Group") : (names[(members[c.id] || []).find((id) => id !== me) || ""] || "Student");

  return (
    <main className="min-h-screen px-5 py-8">
      <div className="mx-auto max-w-2xl">
        <Link href="/dashboard" className="inline-flex items-center gap-2 text-sm font-bold text-violet-600"><ArrowLeft size={16} /> Campus feed</Link>
        <h1 className="mt-4 text-3xl font-black">Messages</h1>
        {message && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{message}</p>}

        <section className="card mt-6 p-5">
          <h2 className="flex items-center gap-2 font-black"><MessageSquarePlus size={18} /> New message</h2>
          <form onSubmit={search} className="mt-3 flex gap-2">
            <input className="input flex-1" placeholder="Search students at your college or your friends" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search students" />
            <button className="btn">Search</button>
          </form>
          <ul className="mt-3 space-y-2">
            {results.map((p) => (
              <li key={p.id} className="flex items-center justify-between"><span className="font-bold">{p.full_name}</span><button className="text-xs font-bold text-violet-600" onClick={() => void startDirect(p.id)}>Message</button></li>
            ))}
          </ul>
          <button className="mt-4 inline-flex items-center gap-2 text-xs font-bold text-slate-600" onClick={() => setShowGroup(!showGroup)}><Users size={14} /> {showGroup ? "Hide group chat" : "Start a group chat"}</button>
          {showGroup && (
            <form onSubmit={createGroup} className="mt-3 space-y-3">
              <input className="input" placeholder="Group name" maxLength={80} value={groupName} onChange={(e) => setGroupName(e.target.value)} required aria-label="Group name" />
              <p className="text-xs text-slate-500">Pick friends to add:</p>
              <ul className="space-y-1">
                {friends.map((f) => (
                  <li key={f.id}><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={picked.includes(f.id)} onChange={(e) => setPicked((cur) => e.target.checked ? [...cur, f.id] : cur.filter((x) => x !== f.id))} /> {f.full_name}</label></li>
                ))}
                {friends.length === 0 && <li className="text-sm text-slate-500">Add friends first to start a group.</li>}
              </ul>
              <button className="btn" disabled={picked.length === 0 || !groupName.trim()}>Create group</button>
            </form>
          )}
        </section>

        <section className="mt-6">
          {loading ? <p className="text-sm text-slate-500">Loading…</p> : (
            <ul className="space-y-3">
              {conversations.map((c) => (
                <li key={c.id}>
                  <Link href={`/messages/${c.id}`} className="card flex items-center justify-between gap-3 p-4">
                    <span><b>{titleOf(c)}</b><small className="block text-xs text-slate-500">{c.kind === "group" ? "Group · " : ""}{new Date(c.last_message_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</small></span>
                    {(unread[c.id] || 0) > 0 && <span className="nav-badge">{unread[c.id]}</span>}
                  </Link>
                </li>
              ))}
              {conversations.length === 0 && <li className="card p-6 text-center text-sm text-slate-500">No conversations yet. Search for a student above to say hello.</li>}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
