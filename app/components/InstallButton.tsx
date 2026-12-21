"use client";
import { useState } from "react";
import { Download, X } from "lucide-react";
import { useInstall } from "./useInstall";

// A permanent "Install app" button. Uses the browser's install prompt when available,
// otherwise shows short steps for iPhone and other browsers. Hidden once the app is installed.
export default function InstallButton({ className = "rail-link", label = "Install app" }: { className?: string; label?: string }) {
  const { installed, ios, canPrompt, install } = useInstall();
  const [help, setHelp] = useState(false);
  if (installed) return null;
  async function click() { if ((await install()) === "manual") setHelp(true); }
  return (
    <>
      <button type="button" className={className} onClick={() => void click()}><Download size={19} aria-hidden="true" />{label}</button>
      {help && !canPrompt && (
        <div className="modal-back" role="dialog" aria-modal="true" aria-label="Install Campusly" onClick={() => setHelp(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Install Campusly</h2>
            {ios
              ? <ol className="steps-list"><li>Open this page in <b>Safari</b>.</li><li>Tap the <b>Share</b> button.</li><li>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</li></ol>
              : <ol className="steps-list"><li>Open the browser menu (⋮ or ⋯).</li><li>Choose <b>Install app</b> or <b>Add to Home screen</b>.</li><li>Confirm. Campusly appears on your home screen.</li></ol>}
            <p className="saved-note">If you don’t see the option, open the site in Chrome (Android) or Safari (iPhone).</p>
            <div className="modal-actions"><button className="primary-button" onClick={() => setHelp(false)}><X size={16} /> Close</button></div>
          </div>
        </div>
      )}
    </>
  );
}
