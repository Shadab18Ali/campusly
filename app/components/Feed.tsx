"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bookmark, CalendarDays, Heart, HelpCircle, ImagePlus, MessageCircle, MoreHorizontal, Pencil, Plus, Send, Share2, ShieldCheck, X } from "lucide-react";
import CampusShell from "./CampusShell";
import EventCard from "./EventCard";
import Avatar, { useAvatarUrls } from "./Avatar";
import ReportDialog, { type ReportTarget } from "./ReportDialog";
import { useCampus } from "./useCampus";
import { useEvents } from "./useEvents";
import { fetchEvents, fetchUpcomingEvents, type CampusEvent } from "@/lib/campus";
import { stamp } from "@/lib/format";

type Kind = "moment" | "question";
type Post = { id: string; user_id: string; kind?: Kind; content: string; image_path: string | null; created_at: string; profiles?: { full_name: string; avatar_path?: string | null } | null; post_likes?: { user_id: string }[]; post_comments?: { id: string }[] };
type Comment = { id: string; post_id: string; parent_id: string | null; user_id: string; body: string; created_at: string; profiles?: { full_name: string; avatar_path?: string | null } | null };
type Story = { id: string; image_path: string; profiles?: { full_name: string } | null };
type Filter = "all" | "events" | "question" | "moment";

const BASE = "id,user_id,content,image_path,created_at,profiles!posts_user_id_fkey(full_name,avatar_path),post_likes(user_id),post_comments(id)";
const IMG_OK = ["image/jpeg", "image/png", "image/webp"];
const PAGE = 20;

export default function Feed({ mode }: { mode: "feed" | "saved" }) {
  const router = useRouter();
  const saved = mode === "saved";
  const campus = useCampus(saved ? "/saved" : "/dashboard");
  const { sb, me, error: setupError } = campus;

  const [filter, setFilter] = useState<Filter>("all");
  const [kindOk, setKindOk] = useState(true);
  const [limit, setLimit] = useState(PAGE);
  const [posts, setPosts] = useState<Post[]>([]);
  const [comments, setComments] = useState<Comment[]>([]);
  const [stories, setStories] = useState<Story[]>([]);
  const [events, setEvents] = useState<CampusEvent[]>([]);
  const [savedEvents, setSavedEvents] = useState<CampusEvent[]>([]);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [handles, setHandles] = useState<Record<string, string>>({});
  const [media, setMedia] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState("");
  const [report, setReport] = useState<{ type: ReportTarget; id: string } | null>(null);

  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [kind, setKind] = useState<Kind>("moment");
  const [posting, setPosting] = useState(false);
  const [commentDraft, setCommentDraft] = useState<Record<string, string>>({});
  const [commentOpen, setCommentOpen] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<{ postId: string; commentId: string; name: string } | null>(null);
  const [menuOpen, setMenuOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);

  const eventIds = [...events, ...savedEvents].map((e) => e.id);
  const ev = useEvents(sb, me, eventIds);
  const avatars = useAvatarUrls(sb, [...posts.map((p) => p.profiles?.avatar_path), ...comments.map((c) => c.profiles?.avatar_path)]);

  const load = useCallback(async () => {
    if (!sb || !me) return;
    if (!me.verified) { setLoading(false); return; }
    setLoadError("");
    const { data: saves } = await sb.from("saved_posts").select("post_id").eq("user_id", me.id);
    const ids = new Set((saves || []).map((s: { post_id: string }) => s.post_id));
    setSavedIds(ids);

    let rows: Post[] = [];
    if (!saved || ids.size > 0) {
      const fetchPosts = (withKind: boolean) => {
        let q = sb.from("posts").select(withKind ? BASE + ",kind" : BASE).order("created_at", { ascending: false }).limit(limit);
        if (saved) q = q.in("id", [...ids]);
        return q;
      };
      let res = await fetchPosts(true);
      if (res.error) { res = await fetchPosts(false); setKindOk(false); } else setKindOk(true);
      if (res.error) { setLoadError("We couldn't load posts. Check your connection and try again."); setLoading(false); return; }
      rows = (res.data || []) as unknown as Post[];
    }
    setPosts(rows);

    if (rows.length) {
      const { data: c } = await sb.from("post_comments").select("id,post_id,parent_id,user_id,body,created_at,profiles(full_name,avatar_path)").in("post_id", rows.map((p) => p.id)).order("created_at", { ascending: true });
      setComments((c || []) as unknown as Comment[]);
    } else setComments([]);

    if (!saved) {
      const [upcoming, st] = await Promise.all([
        fetchUpcomingEvents(sb, 20),
        sb.from("stories").select("id,image_path,profiles(full_name)").gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(20),
      ]);
      setEvents(upcoming);
      setStories((st.data || []) as unknown as Story[]);
    }
    const paths = rows.map((p) => p.image_path).filter(Boolean) as string[];
    const signed = await Promise.all(paths.map(async (path) => { const { data } = await sb.storage.from("campus-media").createSignedUrl(path, 3600); return [path, data?.signedUrl || ""] as const; }));
    setMedia((m) => ({ ...m, ...Object.fromEntries(signed) }));
    setLoading(false);
  }, [sb, me, saved, limit]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!sb) return;
    const ids = [...new Set([...posts.map((p) => p.user_id), ...comments.map((c) => c.user_id)])].filter((i) => !handles[i]);
    if (!ids.length) return;
    void sb.from("profiles").select("id,username").in("id", ids).then((r: { data: { id: string; username: string | null }[] | null; error: unknown }) => {
      if (r.error || !r.data) return;
      setHandles((h) => ({ ...h, ...Object.fromEntries(r.data!.filter((x) => x.username).map((x) => [x.id, x.username!])) }));
    });
  }, [sb, posts, comments, handles]);

  useEffect(() => {
    if (!sb || !stories.length) return;
    void Promise.all(stories.map(async (s) => { const { data } = await sb.storage.from("campus-media").createSignedUrl(s.image_path, 3600); return [s.image_path, data?.signedUrl || ""] as const; }))
      .then((pairs) => setMedia((m) => ({ ...m, ...Object.fromEntries(pairs) })));
  }, [sb, stories]);

  // Saved view: fetch details of the events this student saved.
  useEffect(() => {
    if (!sb || !saved || !me?.verified || !ev.saved.length) { setSavedEvents([]); return; }
    void fetchEvents(sb, { ids: ev.saved, upcoming: false, limit: 100 }).then(setSavedEvents);
  }, [sb, saved, me, ev.saved]);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("saved") === "1") router.replace("/saved");
    if (q.get("compose") === "question") { setKind("question"); setTimeout(focusComposer, 400); }
  }, [router]);

  function focusComposer() {
    composerRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    composerRef.current?.focus({ preventScroll: true });
  }

  async function createPost(e: React.FormEvent) {
    e.preventDefault();
    if (!sb || !me?.verified || (!text.trim() && !photo)) return;
    setPosting(true); setNotice("");
    let image_path: string | null = null;
    if (photo) {
      if (!IMG_OK.includes(photo.type) || photo.size > 8 * 1024 * 1024) { setNotice("Choose a JPG, PNG or WebP image under 8 MB."); setPosting(false); return; }
      const path = me.id + "/" + crypto.randomUUID() + "-" + photo.name.replace(/[^a-zA-Z0-9._-]/g, "");
      const { error } = await sb.storage.from("campus-media").upload(path, photo, { contentType: photo.type, upsert: false });
      if (error) { setNotice(error.message); setPosting(false); return; }
      image_path = path;
    }
    const row: Record<string, unknown> = { user_id: me.id, content: text.trim(), image_path };
    if (kindOk) row.kind = kind;
    const { error } = await sb.from("posts").insert(row);
    if (error) { setNotice(error.message); setPosting(false); return; }
    setText(""); setPhoto(null); setPosting(false); setFilter("all");
    await load();
  }

  async function toggleLike(post: Post) {
    if (!sb || !me) return;
    const liked = (post.post_likes || []).some((x) => x.user_id === me.id);
    const r = liked ? await sb.from("post_likes").delete().eq("post_id", post.id).eq("user_id", me.id) : await sb.from("post_likes").insert({ post_id: post.id, user_id: me.id });
    if (r.error) setNotice(r.error.message); else await load();
  }
  async function toggleSave(post: Post) {
    if (!sb || !me) return;
    const was = savedIds.has(post.id);
    setSavedIds((s) => { const n = new Set(s); if (was) n.delete(post.id); else n.add(post.id); return n; });
    const r = was ? await sb.from("saved_posts").delete().eq("post_id", post.id).eq("user_id", me.id) : await sb.from("saved_posts").insert({ post_id: post.id, user_id: me.id });
    if (r.error) { setNotice(r.error.message); await load(); }
    else if (was && saved) setPosts((p) => p.filter((x) => x.id !== post.id));
  }
  async function addComment(post: Post) {
    if (!sb || !me) return;
    const body = (commentDraft[post.id] || "").trim();
    if (!body) return;
    const parent = replyTo && replyTo.postId === post.id ? replyTo.commentId : null;
    const { error } = await sb.from("post_comments").insert({ post_id: post.id, user_id: me.id, body, parent_id: parent });
    if (error) setNotice(error.message); else { setCommentDraft((v) => ({ ...v, [post.id]: "" })); setReplyTo(null); await load(); }
  }
  async function savePostEdit(post: Post) {
    if (!sb || !me || !editing) return;
    const t = editing.text.trim();
    if (!t && !post.image_path) { setNotice("A post needs text or a photo."); return; }
    const { error } = await sb.from("posts").update({ content: t, updated_at: new Date().toISOString() }).eq("id", post.id).eq("user_id", me.id);
    if (error) setNotice(error.message); else { setEditing(null); await load(); }
  }
  async function deletePost(post: Post) {
    if (!sb || !me || !confirm("Delete this post? This cannot be undone.")) return;
    const { error } = await sb.from("posts").delete().eq("id", post.id).eq("user_id", me.id);
    if (error) { setNotice(error.message); return; }
    if (post.image_path) await sb.storage.from("campus-media").remove([post.image_path]);
    setMenuOpen(null); await load();
  }
  async function deleteComment(id: string) {
    if (!sb || !me || !confirm("Delete this comment?")) return;
    const { error } = await sb.from("post_comments").delete().eq("id", id).eq("user_id", me.id);
    if (error) setNotice(error.message); else await load();
  }
  async function uploadStory(file: File) {
    if (!sb || !me?.verified) return;
    if (!IMG_OK.includes(file.type) || file.size > 8 * 1024 * 1024) { setNotice("Choose a JPG, PNG or WebP image under 8 MB."); return; }
    const path = me.id + "/story-" + crypto.randomUUID();
    const up = await sb.storage.from("campus-media").upload(path, file, { contentType: file.type });
    if (up.error) { setNotice(up.error.message); return; }
    const { error } = await sb.from("stories").insert({ user_id: me.id, image_path: path });
    if (error) setNotice(error.message); else await load();
  }
  async function share(post: Post) {
    const url = location.origin + "/p/" + post.id;
    try {
      if (navigator.share) await navigator.share({ title: "Campusly post", url });
      else { await navigator.clipboard.writeText(url); setNotice("Link copied. Only verified students can open it."); }
    } catch { /* share dismissed */ }
  }

  const meId = me?.id || "";
  const visiblePosts = posts.filter((p) => filter === "all" || filter === "events" ? true : (p.kind || "moment") === filter);
  const chips: { key: Filter; label: string }[] = [{ key: "all", label: "All" }, { key: "events", label: "Events" }, ...(kindOk ? [{ key: "question" as Filter, label: "Questions" }, { key: "moment" as Filter, label: "Campus moments" }] : [])];

  function PostCard({ post }: { post: Post }) {
    const isQ = post.kind === "question";
    const liked = (post.post_likes || []).some((x) => x.user_id === meId);
    const isSaved = savedIds.has(post.id);
    const count = post.post_comments?.length || 0;
    const thread = comments.filter((c) => c.post_id === post.id && !c.parent_id);
    const mine = post.user_id === meId;
    const av = (p?: { avatar_path?: string | null } | null) => (p?.avatar_path ? avatars[p.avatar_path] : null);
    return (
      <article key={post.id} className={"post-card" + (isQ ? " q-card" : "")}>
        <div className="post-head">
          <Avatar name={post.profiles?.full_name || "Student"} url={av(post.profiles)} />
          <div className="post-by"><Link href={"/u/" + post.user_id}><b>{post.profiles?.full_name || "Student"}</b></Link><small>{handles[post.user_id] ? "@" + handles[post.user_id] + " · " : ""}{stamp(post.created_at)}</small></div>
          {kindOk && <span className={"kind-tag " + (isQ ? "q" : "")}>{isQ ? <><HelpCircle size={12} /> QUESTION</> : "MOMENT"}</span>}
          <div className="post-menu">
            <button className="icon-button" aria-label="More post options" aria-expanded={menuOpen === post.id} onClick={() => setMenuOpen(menuOpen === post.id ? null : post.id)}><MoreHorizontal /></button>
            {menuOpen === post.id && <div className="post-menu-list">
              {mine ? <><button onClick={() => { setEditing({ id: post.id, text: post.content }); setMenuOpen(null); }}>Edit post</button><button onClick={() => void deletePost(post)}>Delete post</button></>
                : <button onClick={() => { setReport({ type: "post", id: post.id }); setMenuOpen(null); }}>Report post</button>}
            </div>}
          </div>
        </div>
        {post.image_path && media[post.image_path] && <img className="post-image" src={media[post.image_path]} alt="Photo shared with this post" />}
        {editing?.id === post.id
          ? <div className="post-edit"><textarea value={editing.text} maxLength={2200} onChange={(e) => setEditing({ id: post.id, text: e.target.value })} aria-label="Edit post" /><div><button className="primary-button" onClick={() => void savePostEdit(post)}>Save</button><button className="reply-link" onClick={() => setEditing(null)}>Cancel</button></div></div>
          : post.content && <p className={"post-copy" + (isQ ? " q-copy" : "")}>{post.content}</p>}
        <div className="post-actions">
          <button onClick={() => void toggleLike(post)} aria-label={liked ? "Unlike" : "Like"} aria-pressed={liked} className={liked ? "liked" : ""}><Heart size={19} fill={liked ? "currentColor" : "none"} /><span>{post.post_likes?.length || 0}</span></button>
          <button onClick={() => setCommentOpen(commentOpen === post.id ? null : post.id)} aria-expanded={commentOpen === post.id} aria-label={isQ ? "Answers" : "Comments"}><MessageCircle size={19} /><span>{isQ ? count + (count === 1 ? " answer" : " answers") : count}</span></button>
          <button onClick={() => void share(post)} aria-label="Share link"><Share2 size={18} /></button>
          <button className={"save-action" + (isSaved ? " on" : "")} onClick={() => void toggleSave(post)} aria-pressed={isSaved} aria-label={isSaved ? "Remove from saved" : "Save for later"}><Bookmark size={19} fill={isSaved ? "currentColor" : "none"} /><span>{isSaved ? "Saved" : "Save"}</span></button>
        </div>
        {commentOpen === post.id && <>
          <div className="comment-thread">
            {thread.length === 0 && <p className="comment-empty">{isQ ? "No answers yet. Be the first to help." : "No comments yet."}</p>}
            {thread.map((c) => <div key={c.id} className="comment-item">
              <p><Link href={"/u/" + c.user_id}><b>{c.profiles?.full_name || "Student"}</b></Link> {c.body}</p>
              <button type="button" className="reply-link" onClick={() => setReplyTo({ postId: post.id, commentId: c.id, name: c.profiles?.full_name || "Student" })}>Reply</button>
              {c.user_id === meId ? <button type="button" className="reply-link" onClick={() => void deleteComment(c.id)}>Delete</button> : <button type="button" className="reply-link" onClick={() => setReport({ type: "comment", id: c.id })}>Report</button>}
              {comments.filter((r) => r.parent_id === c.id).map((r) => <div key={r.id} className="comment-reply"><p><Link href={"/u/" + r.user_id}><b>{r.profiles?.full_name || "Student"}</b></Link> {r.body}</p>{r.user_id === meId ? <button type="button" className="reply-link" onClick={() => void deleteComment(r.id)}>Delete</button> : <button type="button" className="reply-link" onClick={() => setReport({ type: "comment", id: r.id })}>Report</button>}</div>)}
            </div>)}
          </div>
          {replyTo && replyTo.postId === post.id && <p className="reply-banner">Replying to {replyTo.name} <button type="button" onClick={() => setReplyTo(null)}>Cancel</button></p>}
          <form className="comment-form" onSubmit={(e) => { e.preventDefault(); void addComment(post); }}>
            <input value={commentDraft[post.id] || ""} onChange={(e) => setCommentDraft((v) => ({ ...v, [post.id]: e.target.value }))} placeholder={isQ ? "Write an answer…" : "Write a comment…"} aria-label={isQ ? "Write an answer" : "Write a comment"} />
            <button aria-label="Send"><Send size={17} /></button>
          </form>
        </>}
      </article>
    );
  }

  const gate = me && !me.verified;
  const eventList = (list: CampusEvent[]) => list.map((e) => { const i = ev.info(e.id); return (
    <EventCard key={e.id} event={e} saved={ev.saved.includes(e.id)} onSave={() => void ev.toggleSave(e.id)} accountSaves={ev.accountSaves} rsvpEnabled={ev.rsvpOk} mine={i.mine} going={i.going} interested={i.interested} onRsvp={(s) => void ev.setRsvp(e.id, s)} />
  ); });
  const message = notice || ev.error;

  return (
    <CampusShell active={saved ? "saved" : "feed"} campus={campus}>
      <div className="feed-heading">
        <div><p className="section-kicker">CAMPUSLY / {saved ? "YOUR LIBRARY" : "STUDENT NETWORK"}</p><h1>{saved ? "Saved" : "Campus feed"}</h1></div>
        {!saved && me?.verified && <button className="primary-button create-btn" onClick={focusComposer}><Pencil size={16} /> Create post</button>}
      </div>
      {setupError && <p role="alert" className="banner error">{setupError}</p>}
      {message && <p role="alert" className="banner error">{message} <button onClick={() => { setNotice(""); ev.clearError(); }} aria-label="Dismiss">×</button></p>}
      {!me && !setupError ? <div aria-busy="true"><div className="skeleton card-sk" /><div className="skeleton card-sk" /></div>
      : me?.suspended ? <section className="verify-gate"><ShieldCheck size={28} /><h2>Your account is suspended.</h2><p>A Campusly administrator suspended this account after reviewing a report. If you think this is a mistake, contact your college’s Campusly team.</p></section>
      : gate ? <section className="verify-gate"><ShieldCheck size={28} /><h2>One quick step before you join in.</h2><p>Verify your student status to see campus posts, events and conversations. Your document stays private and is only reviewed by a Campusly administrator.</p><Link className="primary-button" href="/verify">Continue to verification</Link></section>
      : <>
        {!saved && <>
          <section className="stories-panel" aria-label="Stories"><div className="stories-title"><h2>Stories</h2><span>DISAPPEAR AFTER 24 HOURS</span></div>
            <div className="story-track">
              <label className="story-tile add-story"><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadStory(f); e.currentTarget.value = ""; }} /><span className="story-add"><Plus /></span><b>Your story</b></label>
              {stories.map((s) => <button key={s.id} className="story-tile" aria-label={"Open story by " + (s.profiles?.full_name || "a student")} onClick={() => media[s.image_path] && window.open(media[s.image_path], "_blank", "noopener,noreferrer")}><img src={media[s.image_path] || ""} alt="" /><span className="story-shade" /><b>{s.profiles?.full_name || "Student"}</b></button>)}
            </div></section>
          <section className="composer" aria-label="Create a post">
            {kindOk && <div className="kind-switch" role="group" aria-label="Post type"><button type="button" aria-pressed={kind === "moment"} onClick={() => setKind("moment")}>Campus moment</button><button type="button" aria-pressed={kind === "question"} onClick={() => setKind("question")}>Ask a question</button></div>}
            <form onSubmit={createPost}>
              <textarea ref={composerRef} value={text} onChange={(e) => setText(e.target.value)} maxLength={2200} placeholder={kind === "question" ? "Ask your campus — a course doubt, a recommendation, anything…" : "Share a moment or a campus update…"} aria-label={kind === "question" ? "Write your question" : "Write a post"} />
              {photo && <div className="selected-photo">{photo.name}<button type="button" onClick={() => setPhoto(null)} aria-label="Remove photo"><X size={15} /></button></div>}
              <div className="composer-actions">
                <label className="quiet-action"><ImagePlus size={18} /> Photo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setPhoto(e.target.files?.[0] || null)} /></label>
                <span className="composer-count">{text.length}/2200</span>
                <button className="primary-button" disabled={posting || (!text.trim() && !photo)}>{posting ? "Posting…" : kind === "question" ? "Ask" : "Post"}</button>
              </div>
            </form>
          </section>
          <div className="chip-row" role="group" aria-label="Filter the feed">{chips.map((c) => <button key={c.key} className="chip" aria-pressed={filter === c.key} onClick={() => setFilter(c.key)}>{c.label}</button>)}</div>
        </>}

        {saved && <p className="saved-note">{ev.accountSaves ? "Everything you save here is kept in your account, so it follows you to any device." : "Posts you save are kept in your account. Events you save are kept on this device only."}</p>}

        {loadError && <div className="empty-state"><h2>Couldn’t load</h2><p>{loadError}</p><button className="primary-button" onClick={() => void load()}>Try again</button></div>}
        {loading && !loadError ? <div aria-busy="true"><div className="skeleton card-sk" /><div className="skeleton card-sk" /></div> : !loadError && <>
          {!saved && filter === "events" && (events.length ? eventList(events) : <div className="empty-state"><CalendarDays size={26} /><h2>No events listed yet</h2><p>Events your college adds will show up here. Meanwhile, ask your campus what’s on.</p><button className="primary-button" onClick={() => { setFilter("all"); setKind("question"); setTimeout(focusComposer, 50); }}>Ask what’s on</button></div>)}
          {!saved && filter === "all" && events.length > 0 && <section aria-label="Happening soon"><div className="feed-filter"><b>Happening soon</b><Link href="/explore" className="text-link">All events →</Link></div>{eventList(events.slice(0, 2))}</section>}
          {saved && <>
            <div className="feed-filter"><b>Saved events</b><span>{ev.accountSaves ? "IN YOUR ACCOUNT" : "ON THIS DEVICE"}</span></div>
            {savedEvents.length ? eventList(savedEvents) : <p className="saved-empty">No saved events. Tap the bookmark on an event in <Link className="text-link" href="/explore">Explore</Link>.</p>}
            <div className="feed-filter"><b>Saved posts</b><span>IN YOUR ACCOUNT</span></div>
          </>}
          {filter !== "events" && (visiblePosts.length === 0
            ? <div className="empty-state"><h2>{saved ? "No saved posts yet" : filter === "question" ? "No questions yet" : "The noticeboard is clear."}</h2><p>{saved ? "Tap Save on any post to keep it here." : filter === "question" ? "Ask the first one — a course doubt, a recommendation, anything." : "Be the first to share something with your campus."}</p>{!saved && <button className="primary-button" onClick={() => { if (filter === "question") setKind("question"); focusComposer(); }}>{filter === "question" ? "Ask a question" : "Create post"}</button>}{saved && <Link className="primary-button" href="/dashboard">Browse the feed</Link>}</div>
            : <>{!saved && <div className="feed-filter"><b>Latest from campus</b><span>NEWEST FIRST</span></div>}{visiblePosts.map((p) => PostCard({ post: p }))}
              {!saved && posts.length >= limit && <div style={{ textAlign: "center", margin: "8px 0 24px" }}><button className="load-more" onClick={() => setLimit((l) => l + PAGE)}>Load more posts</button></div>}</>)}
        </>}
      </>}
      {me?.verified && !saved && <button className="fab" onClick={focusComposer} aria-label="Create post"><Plus size={26} /></button>}
      {report && sb && me && <ReportDialog sb={sb} me={me} type={report.type} targetId={report.id} onClose={() => setReport(null)} onDone={(m) => { setReport(null); setNotice(m); }} />}
    </CampusShell>
  );
}
