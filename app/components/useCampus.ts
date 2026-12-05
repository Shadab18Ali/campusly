"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { isMissing } from "@/lib/db";

export type SB = ReturnType<typeof createClient>;
export type Me = { id: string; name: string; verified: boolean; suspended: boolean; collegeId: string | null; avatarPath: string | null; avatarUrl: string | null };
export type Campus = ReturnType<typeof useCampus>;

// Loads the signed-in student once per page. Sends logged-out visitors to login.
export function useCampus(nextPath: string) {
  const router = useRouter();
  const [sb, setSb] = useState<SB | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [unread, setUnread] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [isAdmin, setIsAdmin] = useState(false);
  const [error, setError] = useState("");

  const refreshMessages = useCallback(async (client?: SB) => {
    const c = client || sb;
    if (!c) return;
    const { count, error } = await c.from("messages").select("id", { count: "exact", head: true }).is("read_at", null);
    if (!error) setUnreadMessages(count || 0);
  }, [sb]);

  useEffect(() => {
    let live = true;
    (async () => {
      let client: SB;
      try { client = createClient(); } catch { if (live) setError("Campusly isn't connected to its database yet."); return; }
      const { data: { user } } = await client.auth.getUser();
      if (!user) { router.replace("/login?next=" + encodeURIComponent(nextPath)); return; }
      // Newer columns come from migrations 0016/0017; fall back if they have not run yet.
      let p: any = null;
      const full = await client.from("profiles").select("full_name,college_id,is_verified,avatar_path,suspended_at").eq("id", user.id).maybeSingle();
      if (full.error && isMissing(full.error)) p = (await client.from("profiles").select("full_name,college_id,is_verified").eq("id", user.id).maybeSingle()).data;
      else p = full.data;
      let avatarUrl: string | null = null;
      if (p?.avatar_path) { const { data } = await client.storage.from("campus-media").createSignedUrl(p.avatar_path, 3600); avatarUrl = data?.signedUrl || null; }
      if (!live) return;
      setSb(client);
      setMe({ id: user.id, name: p?.full_name || "Student", verified: Boolean(p?.is_verified), suspended: Boolean(p?.suspended_at), collegeId: p?.college_id || null, avatarPath: p?.avatar_path || null, avatarUrl });
      if (p?.is_verified) {
        const { count } = await client.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
        if (live) setUnread(count || 0);
        void refreshMessages(client);
      }
      fetch("/api/admin/whoami").then((r) => r.ok ? r.json() : { admin: false }).then((j) => { if (live) setIsAdmin(Boolean(j.admin)); }).catch(() => {});
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router, nextPath]);

  return { sb, me, unread, unreadMessages, isAdmin, error, refreshMessages };
}
