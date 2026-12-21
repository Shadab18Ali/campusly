"use client";
import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";

type Prompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
const DISMISS = "campusly.installDismissed";

export default function PwaSetup() {
  const [deferred, setDeferred] = useState<Prompt | null>(null);
  const [ios, setIos] = useState(false);
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("/sw.js").catch(() => {});
    const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone;
    let dismissed = false;
    try { dismissed = Boolean(localStorage.getItem(DISMISS)); } catch { /* storage unavailable */ }
    if (standalone || dismissed) return;
    const onPrompt = (e: Event) => { e.preventDefault(); setDeferred(e as Prompt); setHidden(false); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    if (isIos) { setIos(true); setHidden(false); }
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  function close() { setHidden(true); try { localStorage.setItem(DISMISS, "1"); } catch { /* ignore */ } }
  async function install() { if (!deferred) return; await deferred.prompt(); await deferred.userChoice; setDeferred(null); close(); }

  if (hidden || (!deferred && !ios)) return null;
  return (
    <div className="install-bar" role="region" aria-label="Install Campusly">
      <Download size={20} aria-hidden="true" />
      <p>{deferred ? <><b>Get the Campusly app.</b> Opens full screen from your home screen.</> : <><b>Install Campusly.</b> Tap Share, then “Add to Home Screen”.</>}</p>
      {deferred && <button className="primary-button" onClick={() => void install()}>Install</button>}
      <button className="icon-button" onClick={close} aria-label="Dismiss"><X size={18} /></button>
    </div>
  );
}
