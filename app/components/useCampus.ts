"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export type SB = ReturnType<typeof createClient>;
export type Me = { id: string; name: string; verified: boolean; collegeId: string | null };

// Loads the signed-in student once per page. Sends logged-out visitors to login.
export function useCampus(nextPath: string) {
  const router = useRouter();
  const [sb, setSb] = useState<SB | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    (async () => {
      let client: SB;
      try { client = createClient(); } catch { if (live) setError("Campusly isn't connected to its database yet."); return; }
      const { data: { user } } = await client.auth.getUser();
      if (!user) { router.replace("/login?next=" + encodeURIComponent(nextPath)); return; }
      const { data: p } = await client.from("profiles").select("full_name,college_id,is_verified").eq("id", user.id).maybeSingle();
      if (!live) return;
      setSb(client);
      setMe({ id: user.id, name: p?.full_name || "Student", verified: Boolean(p?.is_verified), collegeId: p?.college_id || null });
      if (p?.is_verified) {
        const { count } = await client.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
        if (live) setUnread(count || 0);
      }
    })();
    return () => { live = false; };
  }, [router, nextPath]);

  return { sb, me, unread, error };
}
