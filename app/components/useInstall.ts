"use client";
import { useEffect, useState } from "react";

type Prompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let saved: Prompt | null = null;
const listeners = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); saved = e as Prompt; listeners.forEach((l) => l()); });
  window.addEventListener("appinstalled", () => { saved = null; listeners.forEach((l) => l()); });
}

// Shared install state: a native prompt when the browser offers one, otherwise manual instructions.
export function useInstall() {
  const [, tick] = useState(0);
  const [installed, setInstalled] = useState(false);
  const [ios, setIos] = useState(false);
  useEffect(() => {
    const l = () => tick((n) => n + 1);
    listeners.add(l);
    setInstalled(matchMedia("(display-mode: standalone)").matches || Boolean((navigator as unknown as { standalone?: boolean }).standalone));
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent));
    return () => { listeners.delete(l); };
  }, []);
  async function install(): Promise<"accepted" | "dismissed" | "manual"> {
    if (!saved) return "manual";
    await saved.prompt();
    const r = await saved.userChoice;
    saved = null; tick((n) => n + 1);
    return r.outcome === "accepted" ? "accepted" : "dismissed";
  }
  return { installed, ios, canPrompt: Boolean(saved), install };
}
