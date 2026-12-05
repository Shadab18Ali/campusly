"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { ArrowLeft, Send } from "lucide-react";
import CampusShell from "../../components/CampusShell";
import { useCampus } from "../../components/useCampus";
import { stamp } from "@/lib/format";

type Msg = { id: string; sender_id: string; recipient_id: string; body: string; created_at: string; read_at: string | null };

export default function Thread() {
  const { id } = useParams<{ id: string }>();
  const listing = useSearchParams().get("listing");
  const campus = useCampus("/messages/" + id);
  const { sb, me, refreshMessages } = campus;
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [name, setName] = useState("Student");
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [sending, setSending] = useState(false);
  const [first, setFirst] = useState(true);
  const endRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    if (!sb || !me?.verified) return;
    const r = await sb.from("messages").select("id,sender_id,recipient_id,body,created_at,read_at")
      .or(`and(sender_id.eq.${me.id},recipient_id.eq.${id}),and(sender_id.eq.${id},recipient_id.eq.${me.id})`).order("created_at", { ascending: true }).limit(200);
    if (r.error) { setErr("Messages couldn’t load."); return; }
    const rows = (r.data || []) as Msg[];
    setMsgs(rows);
    const unread = rows.filter((m) => m.recipient_id === me.id && !m.read_at).map((m) => m.id);
    if (unread.length) { await sb.from("messages").update({ read_at: new Date().toISOString() }).in("id", unread); void refreshMessages(); }
  }, [sb, me, id, refreshMessages]);

  useEffect(() => {
    if (!sb || !me?.verified) return;
    void load();
    sb.from("profiles").select("full_name").eq("id", id).maybeSingle().then((r: { data: { full_name: string } | null }) => r.data && setName(r.data.full_name));
    const t = setInterval(() => { if (!document.hidden) void load(); }, 5000);
    return () => clearInterval(t);
  }, [sb, me, id, load]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [msgs.length]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!sb || !me || !body) return;
    setSending(true); setErr("");
    const row: Record<string, unknown> = { sender_id: me.id, recipient_id: id, body };
    if (listing && first && msgs.length === 0) row.listing_id = listing;
    const { error } = await sb.from("messages").insert(row);
    setSending(false);
    if (error) { setErr(/row-level security|policy/i.test(error.message) ? "You can only message friends, or sellers about a listing." : error.message); return; }
    setText(""); setFirst(false); await load();
  }

  return (
    <CampusShell active="messages" campus={campus}>
      <div className="feed-heading"><div><Link href="/messages" className="text-link"><ArrowLeft size={14} /> All messages</Link><h1>{name}</h1></div></div>
      {err && <p role="alert" className="banner error">{err}</p>}
      <div className="thread" aria-live="polite">
        {msgs.length === 0 && <p className="saved-note">No messages yet. Say hello 👋</p>}
        {msgs.map((m) => <div key={m.id} className={"bubble " + (m.sender_id === me?.id ? "mine" : "")}><p>{m.body}</p><small>{stamp(m.created_at)}</small></div>)}
        <div ref={endRef} />
      </div>
      <form className="comment-form thread-form" onSubmit={send}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} placeholder="Write a message…" aria-label="Message" />
        <button disabled={sending || !text.trim()} aria-label="Send"><Send size={17} /></button>
      </form>
    </CampusShell>
  );
}
