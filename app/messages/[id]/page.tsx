"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ArrowLeft, ImagePlus, Send } from "lucide-react";

type Message = { id: string; sender_id: string; body: string | null; image_path: string | null; created_at: string };
type Member = { user_id: string; last_read_at: string };

export default function ChatPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [sb] = useState(() => { try { return createClient(); } catch { return null; } });
  const [me, setMe] = useState("");
  const [title, setTitle] = useState("Conversation");
  const [names, setNames] = useState<Record<string, string>>({});
  const [members, setMembers] = useState<Member[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [images, setImages] = useState<Record<string, string>>({});
  const [online, setOnline] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  const sign = useCallback(async (rows: Message[]) => {
    if (!sb) return;
    const paths = rows.map((m) => m.image_path).filter(Boolean) as string[];
    if (!paths.length) return;
    const { data } = await sb.storage.from("chat-media").createSignedUrls(paths, 3600);
    setImages((cur) => ({ ...cur, ...Object.fromEntries((data || []).filter((d) => d.path && d.signedUrl).map((d) => [d.path as string, d.signedUrl as string])) }));
  }, [sb]);

  const markRead = useCallback(async () => { if (sb) await sb.rpc("mark_conversation_read", { p_conversation: id }); }, [sb, id]);

  useEffect(() => {
    if (!sb) return;
    let active = true;
    let userId = "";
    (async () => {
      const { data: { user } } = await sb.auth.getUser();
      if (!user) { router.replace(`/login?next=/messages/${id}`); return; }
      userId = user.id; setMe(user.id);
      const [{ data: conv }, { data: mem }, { data: msgs }] = await Promise.all([
        sb.from("conversations").select("kind,title").eq("id", id).maybeSingle(),
        sb.from("conversation_members").select("user_id,last_read_at").eq("conversation_id", id),
        sb.from("messages").select("id,sender_id,body,image_path,created_at").eq("conversation_id", id).order("created_at", { ascending: true }).limit(200),
      ]);
      if (!active) return;
      if (!conv) { setError("This conversation was not found, or you are not a member."); return; }
      setMembers((mem || []) as Member[]);
      setMessages((msgs || []) as Message[]);
      void sign((msgs || []) as Message[]);
      const ids = (mem || []).map((m) => m.user_id);
      const { data: people } = await sb.from("profiles").select("id,full_name").in("id", ids);
      const map = Object.fromEntries((people || []).map((p) => [p.id, p.full_name]));
      setNames(map);
      setTitle(conv.kind === "group" ? (conv.title || "Group") : (map[ids.find((x) => x !== user.id) || ""] || "Student"));
      void markRead();
    })().catch((e) => setError(e instanceof Error ? e.message : "Could not load the conversation."));

    // Live delivery and read receipts (needs Supabase Realtime; the page still works without it).
    const channel = sb.channel(`chat-${id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${id}` }, (payload) => {
        const row = payload.new as Message;
        setMessages((cur) => (cur.some((m) => m.id === row.id) ? cur : [...cur, row]));
        void sign([row]);
        if (row.sender_id !== userId) void markRead();
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "conversation_members", filter: `conversation_id=eq.${id}` }, (payload) => {
        const row = payload.new as Member;
        setMembers((cur) => cur.map((m) => (m.user_id === row.user_id ? { ...m, last_read_at: row.last_read_at } : m)));
      })
      .subscribe();

    const presence = sb.channel(`presence-${id}`, { config: { presence: { key: "viewer" } } });
    presence.on("presence", { event: "sync" }, () => {
      const state = presence.presenceState() as Record<string, { user_id?: string }[]>;
      setOnline(Object.values(state).flat().map((p) => p.user_id || "").filter(Boolean));
    }).subscribe(async (status) => { if (status === "SUBSCRIBED" && userId) await presence.track({ user_id: userId }); });

    return () => { active = false; void sb.removeChannel(channel); void sb.removeChannel(presence); };
  }, [sb, id, router, sign, markRead]);

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: "smooth" }); }, [messages.length]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!sb || !text.trim()) return;
    setSending(true); setError("");
    const { error: err } = await sb.from("messages").insert({ conversation_id: id, sender_id: me, body: text.trim() });
    if (err) setError(err.message); else setText("");
    setSending(false);
  }

  async function sendImage(file: File) {
    if (!sb) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) { setError("Choose a JPG, PNG or WebP image under 5 MB."); return; }
    setSending(true); setError("");
    const path = `${id}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "")}`;
    const up = await sb.storage.from("chat-media").upload(path, file, { contentType: file.type });
    if (up.error) { setError(up.error.message); setSending(false); return; }
    const { error: err } = await sb.from("messages").insert({ conversation_id: id, sender_id: me, image_path: path });
    if (err) setError(err.message);
    setSending(false);
  }

  const others = members.filter((m) => m.user_id !== me);
  const lastMine = [...messages].reverse().find((m) => m.sender_id === me);
  const seen = lastMine && others.length > 0 && others.every((m) => new Date(m.last_read_at) >= new Date(lastMine.created_at));
  const othersOnline = others.some((m) => online.includes(m.user_id));

  return (
    <main className="min-h-screen px-4 py-6">
      <div className="mx-auto flex max-w-2xl flex-col" style={{ minHeight: "calc(100vh - 3rem)" }}>
        <Link href="/messages" className="inline-flex items-center gap-2 text-sm font-bold text-violet-600"><ArrowLeft size={16} /> Messages</Link>
        <h1 className="mt-3 flex items-center gap-2 text-2xl font-black">{title}{others.length > 0 && <span className={"text-xs font-bold " + (othersOnline ? "text-emerald-600" : "text-slate-400")}>{othersOnline ? "● Online" : "○ Offline"}</span>}</h1>
        {error && <p role="alert" className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        <div className="card mt-4 flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
          {messages.map((m) => {
            const mine = m.sender_id === me;
            return (
              <div key={m.id} className={"flex " + (mine ? "justify-end" : "justify-start")}>
                <div className={"max-w-[80%] rounded-2xl px-3 py-2 text-sm " + (mine ? "bg-violet-600 text-white" : "bg-slate-100")}>
                  {!mine && members.length > 2 && <b className="block text-xs">{names[m.sender_id] || "Student"}</b>}
                  {m.image_path && images[m.image_path] && <img src={images[m.image_path]} alt="Shared in chat" className="mb-1 max-h-64 rounded-lg" />}
                  {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
                  <small className={"mt-1 block text-[10px] " + (mine ? "text-violet-200" : "text-slate-400")}>{new Date(m.created_at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</small>
                </div>
              </div>
            );
          })}
          {messages.length === 0 && !error && <p className="text-center text-sm text-slate-500">No messages yet. Say hello!</p>}
          {seen && <p className="text-right text-[11px] text-slate-400">Seen</p>}
          <div ref={bottom} />
        </div>
        <form onSubmit={send} className="mt-3 flex items-center gap-2">
          <label className="cursor-pointer rounded-xl border p-3" aria-label="Attach an image"><ImagePlus size={18} /><input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void sendImage(f); e.currentTarget.value = ""; }} /></label>
          <input className="input flex-1" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} placeholder="Write a message…" aria-label="Message" />
          <button className="btn" disabled={sending || !text.trim()} aria-label="Send"><Send size={16} /></button>
        </form>
      </div>
    </main>
  );
}
