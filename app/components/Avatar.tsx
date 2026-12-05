"use client";
import { useEffect, useState } from "react";
import type { SB } from "./useCampus";

export default function Avatar({ name, url, size = 38 }: { name: string; url?: string | null; size?: number }) {
  const style = { width: size, height: size, fontSize: Math.round(size * 0.38) };
  return url
    ? <img className="avatar avatar-img" style={style} src={url} alt="" />
    : <span className="avatar" style={style} aria-hidden="true">{(name || "S").slice(0, 1).toUpperCase()}</span>;
}

// Signs profile photo paths so they can be shown. Returns a path -> URL map.
export function useAvatarUrls(sb: SB | null, paths: (string | null | undefined)[]) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const key = [...new Set(paths.filter(Boolean) as string[])].sort().join("|");
  useEffect(() => {
    if (!sb || !key) return;
    const wanted = key.split("|").filter((p) => !urls[p]);
    if (!wanted.length) return;
    let live = true;
    void Promise.all(wanted.map(async (p) => { const { data } = await sb.storage.from("campus-media").createSignedUrl(p, 3600); return [p, data?.signedUrl || ""] as const; }))
      .then((pairs) => { if (live) setUrls((u) => ({ ...u, ...Object.fromEntries(pairs.filter(([, v]) => v)) })); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sb, key]);
  return urls;
}
