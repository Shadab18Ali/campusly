"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ArrowLeft } from "lucide-react";

type PostView = { id: string; user_id: string; content: string; image_path: string | null; created_at: string; profiles?: { full_name: string } | null; post_likes?: { user_id: string }[]; post_comments?: { id: string }[] };

export default function SinglePostPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [post, setPost] = useState<PostView | null>(null);
  const [image, setImage] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const sb = createClient();
        const { data: { user } } = await sb.auth.getUser();
        if (!user) { router.replace(`/login?next=/post/${id}`); return; }
        const { data } = await sb.from("posts")
          .select("id,user_id,content,image_path,created_at,profiles!posts_user_id_fkey(full_name),post_likes(user_id),post_comments(id)").eq("id", id).maybeSingle();
        const row = data as unknown as PostView | null;
        setPost(row);
        if (row?.image_path) { const { data: s } = await sb.storage.from("campus-media").createSignedUrl(row.image_path, 3600); setImage(s?.signedUrl || ""); }
      } finally { setLoading(false); }
    })();
  }, [id, router]);

  return (
    <main className="min-h-screen px-5 py-8">
      <div className="mx-auto max-w-xl">
        <Link href="/dashboard" className="inline-flex items-center gap-2 text-sm font-bold text-violet-600"><ArrowLeft size={16} /> Campus feed</Link>
        {loading ? <p className="mt-6 text-sm text-slate-500">Loading…</p> : !post ? (
          <p className="card mt-6 p-6 text-sm text-slate-600">This post is not available. It may have been deleted, or you may not have access to it.</p>
        ) : (
          <article className="card mt-4 overflow-hidden">
            {image && <img src={image} alt="" className="max-h-[32rem] w-full object-cover" />}
            <div className="p-5">
              <p className="text-sm"><Link href={`/students/${post.user_id}`} className="font-bold">{post.profiles?.full_name || "Student"}</Link> <span className="text-slate-400">· {new Date(post.created_at).toLocaleString()}</span></p>
              {post.content && <p className="mt-3 whitespace-pre-wrap break-words text-sm">{post.content}</p>}
              <p className="mt-4 text-xs text-slate-500">{post.post_likes?.length || 0} likes · {post.post_comments?.length || 0} comments · <Link href="/dashboard" className="font-bold text-violet-600">Open the feed to react</Link> · <Link href={`/report?type=post&id=${post.id}`} className="underline">Report</Link></p>
            </div>
          </article>
        )}
      </div>
    </main>
  );
}
