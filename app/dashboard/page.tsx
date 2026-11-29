"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  Bell, Bookmark, CalendarDays, Compass, Heart, Home, ImagePlus, LogOut, MessageCircle, MessageSquare,
  MoreHorizontal, Plus, Search, Send, ShieldCheck, ShoppingBag, UserPlus, Users, UsersRound, X,
} from "lucide-react";

type Sb = ReturnType<typeof createClient>;
type Post = {
  id: string; user_id: string; content: string; image_path: string | null; created_at: string; updated_at: string;
  profiles?: { full_name: string; college_id: string | null } | null;
  post_likes?: { user_id: string }[]; post_comments?: { id: string }[];
};
type Comment = {
  id: string; post_id: string; parent_id: string | null; user_id: string; body: string; created_at: string;
  profiles?: { full_name: string } | null;
};
type Story = {
  id: string; user_id: string; image_path: string; media_type: "image" | "video"; caption: string | null; created_at: string;
  profiles?: { full_name: string } | null; story_reactions?: { user_id: string; emoji: string }[];
};

const PAGE = 20;
const EMOJIS = ["❤️", "😂", "🔥", "👏", "😮"];
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const VIDEO_TYPES = ["video/mp4", "video/webm"];
// Names the exact foreign key: posts and profiles are also linked through likes and saves.
const POST_SELECT = "id,user_id,content,image_path,created_at,updated_at,profiles!posts_user_id_fkey(full_name,college_id),post_likes(user_id),post_comments(id)";
const STORY_SELECT = "id,user_id,image_path,media_type,caption,created_at,profiles!stories_user_id_fkey(full_name),story_reactions(user_id,emoji)";

const NAV = [
  { label: "Campus feed", href: "/dashboard", icon: Home },
  { label: "Explore", href: "/explore", icon: Compass },
  { label: "Saved", href: "/dashboard?saved=1", icon: Bookmark },
  { label: "Friends", href: "/friends", icon: UserPlus },
  { label: "Messages", href: "/messages", icon: MessageSquare },
  { label: "Communities", href: "/communities", icon: UsersRound },
  { label: "Events", href: "/events", icon: CalendarDays },
  { label: "Marketplace", href: "/marketplace", icon: ShoppingBag },
  { label: "Notifications", href: "/notifications", icon: Bell },
  { label: "My profile", href: "/profile", icon: Users },
];

const stamp = (date: string) => {
  const d = Date.now() - new Date(date).getTime();
  if (d < 60000) return "just now";
  if (d < 3600000) return Math.floor(d / 60000) + "m";
  if (d < 86400000) return Math.floor(d / 3600000) + "h";
  return Math.floor(d / 86400000) + "d";
};

async function fetchPosts(sb: Sb, onlyIds: string[] | null, before: string | null): Promise<Post[]> {
  if (onlyIds && onlyIds.length === 0) return [];
  // Community posts live on their community page, not in the campus feed.
  let query = sb.from("posts").select(POST_SELECT).is("community_id", null).order("created_at", { ascending: false }).limit(PAGE);
  if (onlyIds) query = query.in("id", onlyIds);
  if (before) query = query.lt("created_at", before);
  const { data, error } = await query;
  if (error) throw error;
  return (data || []) as unknown as Post[];
}

async function fetchComments(sb: Sb, postIds: string[]): Promise<Comment[]> {
  if (postIds.length === 0) return [];
  const { data } = await sb.from("post_comments")
    .select("id,post_id,parent_id,user_id,body,created_at,profiles(full_name)")
    .in("post_id", postIds).order("created_at", { ascending: true });
  return (data || []) as unknown as Comment[];
}

async function signPaths(sb: Sb, paths: (string | null | undefined)[]): Promise<Record<string, string>> {
  const unique = Array.from(new Set(paths.filter(Boolean) as string[]));
  if (unique.length === 0) return {};
  const { data } = await sb.storage.from("campus-media").createSignedUrls(unique, 3600);
  const result: Record<string, string> = {};
  (data || []).forEach((item) => { if (item.path && item.signedUrl) result[item.path] = item.signedUrl; });
  return result;
}

export default function Dashboard() {
  const router = useRouter();
  const [sb, setSb] = useState<Sb | null>(null);
  const [userId, setUserId] = useState("");
  const [name, setName] = useState("Student");
  const [verified, setVerified] = useState(false);
  const [suspended, setSuspended] = useState(false);
  const [posts, setPosts] = useState<Post[]>([]);
  const [stories, setStories] = useState<Story[]>([]);
  const [media, setMedia] = useState<Record<string, string>>({});
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [allComments, setAllComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [notice, setNotice] = useState("");
  const [unread, setUnread] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [savedOnly, setSavedOnly] = useState(false);
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [posting, setPosting] = useState(false);
  const [comments, setComments] = useState<Record<string, string>>({});
  const [commentOpen, setCommentOpen] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<{ postId: string; commentId: string; name: string } | null>(null);
  const [menuOpen, setMenuOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [viewIndex, setViewIndex] = useState<number | null>(null);

  useEffect(() => { try { setSb(createClient()); } catch { setLoading(false); } }, []);
  useEffect(() => { setSavedOnly(new URLSearchParams(window.location.search).get("saved") === "1"); }, []);

  const load = useCallback(async () => {
    if (!sb) { setLoading(false); return; }
    try {
      const { data: { user }, error } = await sb.auth.getUser();
      if (error || !user) { router.replace("/login"); return; }
      setUserId(user.id);
      const { data: profile } = await sb.from("profiles").select("full_name,is_verified").eq("id", user.id).maybeSingle();
      setName(profile?.full_name || "Student");
      setVerified(Boolean(profile?.is_verified));
      if (!profile?.is_verified) { setLoading(false); return; }
      const { data: isSuspended } = await sb.rpc("am_i_suspended");
      if (isSuspended) { setSuspended(true); setLoading(false); return; }

      const [{ count }, savedRes, storyRes] = await Promise.all([
        sb.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
        sb.from("saved_posts").select("post_id").eq("user_id", user.id),
        sb.from("stories").select(STORY_SELECT).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(30),
      ]);
      setUnread(count || 0);
      const { data: messageCount } = await sb.rpc("unread_message_count");
      setUnreadMessages(Number(messageCount) || 0);
      const saved = new Set((savedRes.data || []).map((x) => x.post_id as string));
      setSavedIds(saved);
      const storyRows = (storyRes.data || []) as unknown as Story[];
      setStories(storyRows);

      const rows = await fetchPosts(sb, savedOnly ? Array.from(saved) : null, null);
      setPosts(rows);
      setHasMore(rows.length === PAGE);
      setAllComments(await fetchComments(sb, rows.map((p) => p.id)));
      setMedia(await signPaths(sb, [...rows.map((p) => p.image_path), ...storyRows.map((s) => s.image_path)]));
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not load the feed.");
    } finally {
      setLoading(false);
    }
  }, [router, sb, savedOnly]);

  useEffect(() => { void load(); }, [load]);

  async function loadMore() {
    if (!sb || posts.length === 0) return;
    setLoadingMore(true);
    try {
      const rows = await fetchPosts(sb, savedOnly ? Array.from(savedIds) : null, posts[posts.length - 1].created_at);
      setPosts((current) => [...current, ...rows]);
      setHasMore(rows.length === PAGE);
      const more = await fetchComments(sb, rows.map((p) => p.id));
      setAllComments((current) => [...current, ...more]);
      const urls = await signPaths(sb, rows.map((p) => p.image_path));
      setMedia((current) => ({ ...current, ...urls }));
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not load more posts.");
    } finally { setLoadingMore(false); }
  }

  async function createPost(e: React.FormEvent) {
    e.preventDefault();
    if (!sb || !verified || (!text.trim() && !photo)) return;
    setPosting(true); setNotice("");
    try {
      let imagePath: string | null = null;
      if (photo) {
        if (!IMAGE_TYPES.includes(photo.type) || photo.size > 8 * 1024 * 1024) throw new Error("Choose a JPG, PNG or WebP image under 8 MB.");
        const path = userId + "/" + crypto.randomUUID() + "-" + photo.name.replace(/[^a-zA-Z0-9._-]/g, "");
        const { error } = await sb.storage.from("campus-media").upload(path, photo, { contentType: photo.type, upsert: false });
        if (error) throw error;
        imagePath = path;
      }
      const { error } = await sb.from("posts").insert({ user_id: userId, content: text.trim(), image_path: imagePath });
      if (error) throw error;
      setText(""); setPhoto(null);
      await load();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not post.");
    } finally { setPosting(false); }
  }

  async function run(action: PromiseLike<{ error: { message: string } | null }>, reload = true) {
    const { error } = await action;
    if (error) setNotice(error.message); else if (reload) await load();
  }

  const toggleLike = (post: Post) => {
    if (!sb) return;
    const liked = (post.post_likes || []).some((x) => x.user_id === userId);
    return run(liked
      ? sb.from("post_likes").delete().eq("post_id", post.id).eq("user_id", userId)
      : sb.from("post_likes").insert({ post_id: post.id, user_id: userId }));
  };
  const toggleSave = (post: Post) => {
    if (!sb) return;
    return run(savedIds.has(post.id)
      ? sb.from("saved_posts").delete().eq("post_id", post.id).eq("user_id", userId)
      : sb.from("saved_posts").insert({ post_id: post.id, user_id: userId }));
  };
  const addComment = (post: Post) => {
    if (!sb) return;
    const body = (comments[post.id] || "").trim();
    if (!body) return;
    const parent = replyTo && replyTo.postId === post.id ? replyTo.commentId : null;
    setComments((v) => ({ ...v, [post.id]: "" })); setReplyTo(null);
    return run(sb.from("post_comments").insert({ post_id: post.id, user_id: userId, body, parent_id: parent }));
  };
  const saveEdit = () => {
    if (!sb || !editing || !editing.text.trim()) return;
    const { id, text: content } = editing;
    setEditing(null);
    return run(sb.from("posts").update({ content: content.trim() }).eq("id", id));
  };
  async function deletePost(post: Post) {
    if (!sb || !window.confirm("Delete this post? This cannot be undone.")) return;
    setMenuOpen(null);
    await run(sb.from("posts").delete().eq("id", post.id), false);
    if (post.image_path) await sb.storage.from("campus-media").remove([post.image_path]);
    await load();
  }
  async function sharePost(post: Post) {
    const url = `${location.origin}/post/${post.id}`;
    setMenuOpen(null);
    if (navigator.share) { try { await navigator.share({ title: "Campusly post", url }); return; } catch { /* cancelled */ } }
    try { await navigator.clipboard.writeText(url); setNotice("Link copied."); } catch { setNotice(url); }
  }

  async function uploadStory(file: File) {
    if (!sb || !verified) return;
    const isVideo = VIDEO_TYPES.includes(file.type);
    if (!isVideo && !IMAGE_TYPES.includes(file.type)) { setNotice("Choose a JPG, PNG, WebP image or an MP4/WebM video."); return; }
    if (file.size > (isVideo ? 25 : 8) * 1024 * 1024) { setNotice(isVideo ? "Videos must be under 25 MB." : "Images must be under 8 MB."); return; }
    const path = userId + "/story-" + crypto.randomUUID();
    const { error: uploadError } = await sb.storage.from("campus-media").upload(path, file, { contentType: file.type });
    if (uploadError) { setNotice(uploadError.message); return; }
    await run(sb.from("stories").insert({ user_id: userId, image_path: path, media_type: isVideo ? "video" : "image" }));
  }
  async function react(story: Story, emoji: string) {
    if (!sb) return;
    const mine = (story.story_reactions || []).find((r) => r.user_id === userId);
    if (mine) await run(sb.from("story_reactions").delete().eq("story_id", story.id).eq("user_id", userId), false);
    if (!mine || mine.emoji !== emoji) await run(sb.from("story_reactions").insert({ story_id: story.id, user_id: userId, emoji }), false);
    await load();
  }
  async function deleteStory(story: Story) {
    if (!sb || !window.confirm("Delete this story?")) return;
    setViewIndex(null);
    await run(sb.from("stories").delete().eq("id", story.id), false);
    await sb.storage.from("campus-media").remove([story.image_path]);
    await load();
  }
  async function logout() { if (!sb) return; await sb.auth.signOut(); router.push("/"); router.refresh(); }

  const viewing = viewIndex !== null ? stories[viewIndex] : null;

  return (
    <div className="campus-shell">
      <aside className="campus-rail">
        <Link href="/" className="campus-wordmark">campusly<span>.</span></Link>
        <div className="rail-label">YOUR SPACE</div>
        {NAV.map(({ label, href, icon: Icon }, i) => (
          <Link key={label} href={href} onClick={() => setSavedOnly(label === "Saved")} className={"rail-link " + (i === 0 && !savedOnly ? "active" : "")}>
            <Icon size={19} />{label}{label === "Notifications" && unread > 0 && <span className="nav-badge">{unread}</span>}{label === "Messages" && unreadMessages > 0 && <span className="nav-badge">{unreadMessages}</span>}
          </Link>
        ))}
        <Link href="/verify" className="rail-link"><ShieldCheck size={19} />Verification</Link>
        <div className="rail-bottom">
          <Link href="/profile" className="rail-user"><span className="avatar">{name.slice(0, 1).toUpperCase()}</span><span><b>{name}</b><small>{verified ? "Verified student" : "Verification pending"}</small></span></Link>
          <button className="rail-link" onClick={logout}><LogOut size={18} />Log out</button>
        </div>
      </aside>

      <main className="campus-main">
        <div className="mobile-top">
          <Link href="/" className="campus-wordmark">campusly<span>.</span></Link>
          <Link href="/profile" aria-label="My profile" className="avatar">{name.slice(0, 1).toUpperCase()}</Link>
        </div>
        <div className="feed-heading">
          <div><p className="section-kicker">CAMPUSLY / {savedOnly ? "YOUR LIBRARY" : "STUDENT NETWORK"}</p><h1>{savedOnly ? "Saved posts" : "Campus feed"}</h1></div>
          <Link href="/explore" className="icon-button" aria-label="Search campus"><Search size={20} /></Link>
        </div>
        {notice && <p role="status" className="notice-bar">{notice} <button type="button" onClick={() => setNotice("")} aria-label="Dismiss">×</button></p>}

        {suspended ? (
          <section className="verify-gate">
            <ShieldCheck size={28} /><h2>Your account is suspended.</h2>
            <p>An administrator has paused your access to Campusly. If you think this is a mistake, contact your campus administrator.</p>
          </section>
        ) : !verified ? (
          <section className="verify-gate">
            <ShieldCheck size={28} /><h2>One quick step before you join in.</h2>
            <p>Verify your student status to see campus posts, stories and conversations. Your document stays private.</p>
            <Link className="primary-button" href="/verify">Continue to verification</Link>
          </section>
        ) : (
          <>
            <section className="stories-panel">
              <div className="stories-title"><h2>Stories</h2><span>DISAPPEAR AFTER 24 HOURS</span></div>
              <div className="story-track">
                <label className="story-tile add-story">
                  <input type="file" accept={[...IMAGE_TYPES, ...VIDEO_TYPES].join(",")} onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadStory(f); e.currentTarget.value = ""; }} />
                  <span className="story-add"><Plus /></span><b>Your story</b>
                </label>
                {stories.map((story, i) => (
                  <button key={story.id} className="story-tile" onClick={() => setViewIndex(i)} aria-label={`Open story by ${story.profiles?.full_name || "a student"}`}>
                    {story.media_type === "video"
                      ? <video src={media[story.image_path]} muted playsInline preload="metadata" />
                      : <img src={media[story.image_path] || ""} alt="Student story" />}
                    <span className="story-shade" /><b>{story.profiles?.full_name || "Student"}</b>
                  </button>
                ))}
              </div>
            </section>

            <section className="composer">
              <div className="composer-top"><span className="avatar">{name.slice(0, 1).toUpperCase()}</span><span>Something happening on campus?</span></div>
              <form onSubmit={createPost}>
                <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={2200} placeholder="Share a moment, question or campus update…" aria-label="Write a post" />
                {photo && <div className="selected-photo">{photo.name}<button type="button" onClick={() => setPhoto(null)} aria-label="Remove photo"><X size={15} /></button></div>}
                <div className="composer-actions">
                  <label className="quiet-action"><ImagePlus size={18} /> Photo<input type="file" accept={IMAGE_TYPES.join(",")} onChange={(e) => setPhoto(e.target.files?.[0] || null)} /></label>
                  <span className="composer-count">{text.length}/2200</span>
                  <button className="primary-button" disabled={posting || (!text.trim() && !photo)}>{posting ? "Posting…" : "Post"}</button>
                </div>
              </form>
            </section>

            <div className="feed-filter"><b>{savedOnly ? "Your saved posts" : "Latest from campus"}</b><span>NEWEST FIRST</span></div>
            {loading ? <p className="empty-state">Loading campus feed…</p>
              : posts.length === 0 ? (
                <div className="empty-state"><h2>{savedOnly ? "Nothing saved yet" : "The noticeboard is clear."}</h2><p>{savedOnly ? "Save posts to find them here later." : "Be the first to share something with your campus."}</p></div>
              ) : posts.map((post) => {
                const liked = (post.post_likes || []).some((x) => x.user_id === userId);
                const saved = savedIds.has(post.id);
                const mine = post.user_id === userId;
                const edited = new Date(post.updated_at).getTime() - new Date(post.created_at).getTime() > 2000;
                return (
                  <article className="post-card" key={post.id}>
                    <div className="post-head">
                      <Link href={`/students/${post.user_id}`} className="avatar">{(post.profiles?.full_name || "S").slice(0, 1).toUpperCase()}</Link>
                      <div className="post-by"><Link href={`/students/${post.user_id}`}><b>{post.profiles?.full_name || "Student"}</b></Link><small>{stamp(post.created_at)} ago{edited ? " · edited" : ""}</small></div>
                      <div className="post-menu-wrap">
                        <button className="icon-button" aria-label="More post options" aria-expanded={menuOpen === post.id} onClick={() => setMenuOpen(menuOpen === post.id ? null : post.id)}><MoreHorizontal /></button>
                        {menuOpen === post.id && (
                          <div className="post-menu" role="menu">
                            <button role="menuitem" onClick={() => void sharePost(post)}>Copy link</button>
                            {mine && <button role="menuitem" onClick={() => { setEditing({ id: post.id, text: post.content }); setMenuOpen(null); }}>Edit</button>}
                            {mine && <button role="menuitem" className="danger" onClick={() => void deletePost(post)}>Delete</button>}
                            {!mine && <Link role="menuitem" href={`/report?type=post&id=${post.id}`}>Report</Link>}
                          </div>
                        )}
                      </div>
                    </div>
                    {post.image_path && media[post.image_path] && <img className="post-image" src={media[post.image_path]} alt="Campus post" />}
                    {editing?.id === post.id ? (
                      <div className="post-edit">
                        <textarea value={editing.text} maxLength={2200} onChange={(e) => setEditing({ id: post.id, text: e.target.value })} aria-label="Edit post" />
                        <div><button className="primary-button" onClick={() => void saveEdit()}>Save</button> <button className="quiet-button" onClick={() => setEditing(null)}>Cancel</button></div>
                      </div>
                    ) : post.content && <p className="post-copy">{post.content}</p>}
                    <div className="post-actions">
                      <button onClick={() => void toggleLike(post)} aria-label={liked ? "Unlike post" : "Like post"} aria-pressed={liked} className={liked ? "liked" : ""}><Heart size={19} fill={liked ? "currentColor" : "none"} /><span>{post.post_likes?.length || 0}</span></button>
                      <button onClick={() => setCommentOpen(commentOpen === post.id ? null : post.id)} aria-expanded={commentOpen === post.id} aria-label="Comments"><MessageCircle size={19} /><span>{post.post_comments?.length || 0}</span></button>
                      <button onClick={() => void sharePost(post)} aria-label="Share post"><Send size={18} /></button>
                      <button className="save-action" onClick={() => void toggleSave(post)} aria-label={saved ? "Unsave post" : "Save post"} aria-pressed={saved}><Bookmark size={19} fill={saved ? "currentColor" : "none"} /></button>
                    </div>
                    {commentOpen === post.id && (
                      <>
                        <div className="comment-thread">
                          {allComments.filter((c) => c.post_id === post.id && !c.parent_id).map((c) => (
                            <div key={c.id} className="comment-item">
                              <p><b>{c.profiles?.full_name || "Student"}</b> {c.body}</p>
                              <button type="button" className="reply-link" onClick={() => setReplyTo({ postId: post.id, commentId: c.id, name: c.profiles?.full_name || "Student" })}>Reply</button>
                              {allComments.filter((r) => r.parent_id === c.id).map((r) => (
                                <div key={r.id} className="comment-reply"><p><b>{r.profiles?.full_name || "Student"}</b> {r.body}</p></div>
                              ))}
                            </div>
                          ))}
                        </div>
                        {replyTo && replyTo.postId === post.id && <p className="reply-banner">Replying to {replyTo.name} <button type="button" onClick={() => setReplyTo(null)}>Cancel</button></p>}
                        <form className="comment-form" onSubmit={(e) => { e.preventDefault(); void addComment(post); }}>
                          <input value={comments[post.id] || ""} onChange={(e) => setComments((v) => ({ ...v, [post.id]: e.target.value }))} maxLength={500} placeholder="Write a comment…" aria-label="Write a comment" />
                          <button aria-label="Send comment"><Send size={17} /></button>
                        </form>
                      </>
                    )}
                  </article>
                );
              })}
            {hasMore && !loading && <div className="load-more"><button className="quiet-button" onClick={() => void loadMore()} disabled={loadingMore}>{loadingMore ? "Loading…" : "Load more"}</button></div>}
          </>
        )}
      </main>

      <aside className="noticeboard">
        <div className="notice-head"><p className="section-kicker">ON YOUR CAMPUS</p><h2>Coming up</h2></div>
        <section className="notice-box"><h3>Campus events</h3><p><Link href="/events">See upcoming events</Link></p></section>
        <section className="notice-box"><h3>Communities</h3><p><Link href="/communities">Find your clubs and groups</Link></p></section>
        <div className="notice-foot">A STUDENT SPACE<br />BUILT AROUND YOUR CAMPUS</div>
      </aside>

      <nav className="mobile-nav" aria-label="Main navigation">
        <Link href="/dashboard" onClick={() => setSavedOnly(false)}><Home /></Link>
        <Link href="/explore"><Compass /></Link>
        <Link href="/messages"><MessageSquare /></Link>
        <Link href="/notifications"><Bell /></Link>
        <Link href="/profile"><Users /></Link>
      </nav>

      {viewing && (
        <div className="story-viewer" role="dialog" aria-modal="true" aria-label="Story viewer" onClick={() => setViewIndex(null)}>
          <div className="story-card" onClick={(e) => e.stopPropagation()}>
            <div className="story-top"><b>{viewing.profiles?.full_name || "Student"}</b><small>{stamp(viewing.created_at)} ago</small><button onClick={() => setViewIndex(null)} aria-label="Close story"><X size={20} /></button></div>
            {viewing.media_type === "video"
              ? <video key={viewing.id} src={media[viewing.image_path]} controls autoPlay playsInline />
              : <img src={media[viewing.image_path]} alt="Story" />}
            <div className="story-reactions">
              {EMOJIS.map((emoji) => {
                const count = (viewing.story_reactions || []).filter((r) => r.emoji === emoji).length;
                const mine = (viewing.story_reactions || []).some((r) => r.user_id === userId && r.emoji === emoji);
                return <button key={emoji} className={mine ? "mine" : ""} onClick={() => void react(viewing, emoji)} aria-label={`React ${emoji}`} aria-pressed={mine}>{emoji}{count > 0 && <small>{count}</small>}</button>;
              })}
            </div>
            <div className="story-nav">
              <button disabled={viewIndex === 0} onClick={() => setViewIndex((i) => (i === null ? i : Math.max(0, i - 1)))}>Previous</button>
              {viewing.user_id === userId && <button className="danger" onClick={() => void deleteStory(viewing)}>Delete</button>}
              <button disabled={viewIndex === stories.length - 1} onClick={() => setViewIndex((i) => (i === null ? i : Math.min(stories.length - 1, i + 1)))}>Next</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
