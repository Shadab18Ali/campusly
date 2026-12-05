"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import CampusShell from "../../components/CampusShell";
import Avatar, { useAvatarUrls } from "../../components/Avatar";
import { useCampus } from "../../components/useCampus";
import { stamp } from "@/lib/format";

type P = { id: string; user_id: string; content: string; image_path: string | null; created_at: string; profiles?: { full_name: string; avatar_path?: string | null } | null };

export default function SinglePost() {
  const { id } = useParams<{ id: string }>();
  const campus = useCampus("/p/" + id);
  const { sb, me } = campus;
  const [post, setPost] = useState<P | null>(null);
  const [img, setImg] = useState("");
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");
  const avatars = useAvatarUrls(sb, [post?.profiles?.avatar_path]);

  useEffect(() => {
    if (!sb || !me) return;
    if (!me.verified) { setState("missing"); return; }
    (async () => {
      let r = await sb.from("posts").select("id,user_id,content,image_path,created_at,profiles!posts_user_id_fkey(full_name,avatar_path)").eq("id", id).maybeSingle();
      if (r.error) r = await sb.from("posts").select("id,user_id,content,image_path,created_at,profiles!posts_user_id_fkey(full_name)").eq("id", id).maybeSingle() as typeof r;
      if (!r.data) { setState("missing"); return; }
      const p = r.data as unknown as P;
      setPost(p);
      if (p.image_path) { const s = await sb.storage.from("campus-media").createSignedUrl(p.image_path, 3600); setImg(s.data?.signedUrl || ""); }
      setState("ready");
    })();
  }, [sb, me, id]);

  return (
    <CampusShell active="feed" campus={campus}>
      <div className="feed-heading"><div><p className="section-kicker">CAMPUSLY / POST</p><h1>Post</h1></div></div>
      {state === "loading" && <div className="skeleton card-sk" />}
      {state === "missing" && <div className="empty-state"><h2>Post not available</h2><p>It may have been deleted, or it belongs to another college. Only verified students of the same college can open it.</p><Link className="primary-button" href="/dashboard">Back to the feed</Link></div>}
      {state === "ready" && post && <article className="post-card">
        <div className="post-head"><Avatar name={post.profiles?.full_name || "Student"} url={post.profiles?.avatar_path ? avatars[post.profiles.avatar_path] : null} /><div className="post-by"><Link href={"/u/" + post.user_id}><b>{post.profiles?.full_name || "Student"}</b></Link><small>{stamp(post.created_at)}</small></div></div>
        {img && <img className="post-image" src={img} alt="Photo shared with this post" />}
        {post.content && <p className="post-copy">{post.content}</p>}
        <p className="saved-note"><Link className="text-link" href="/dashboard">Open the feed to like and comment →</Link></p>
      </article>}
    </CampusShell>
  );
}
