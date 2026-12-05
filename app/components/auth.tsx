"use client";
import Link from "next/link";
import { useState } from "react";

export function AuthShell({ back, title, intro, children, footer, wide }: { back: { href: string; label: string }; title: string; intro?: string; children: React.ReactNode; footer?: React.ReactNode; wide?: boolean }) {
  return (
    <main className="auth-page" id="main">
      <div className="auth-card" style={wide ? { maxWidth: 560 } : undefined}>
        <Link href={back.href} className="auth-back">← {back.label}</Link>
        <Link href="/" className="campus-wordmark" style={{ display: "block", marginBottom: 22 }}>campusly<span>.</span></Link>
        <h1>{title}</h1>
        {intro && <p className="auth-intro">{intro}</p>}
        {children}
        {footer && <p className="auth-alt">{footer}</p>}
      </div>
    </main>
  );
}

type FieldProps = {
  id: string; label: string; value: string; onChange: (v: string) => void; onBlur?: () => void;
  type?: string; error?: string; hint?: string; optional?: boolean; autoComplete?: string; placeholder?: string; required?: boolean; inputMode?: "text" | "email" | "numeric";
};

export function Field({ id, label, value, onChange, onBlur, type = "text", error, hint, optional, autoComplete, placeholder, inputMode }: FieldProps) {
  const [show, setShow] = useState(false);
  const isPw = type === "password";
  const describedBy = [error ? id + "-err" : "", hint ? id + "-hint" : ""].filter(Boolean).join(" ") || undefined;
  const input = (
    <input id={id} name={id} className="input" type={isPw && show ? "text" : type} value={value} onChange={(e) => onChange(e.target.value)} onBlur={onBlur}
      aria-invalid={error ? true : undefined} aria-describedby={describedBy} autoComplete={autoComplete} placeholder={placeholder} inputMode={inputMode} autoCapitalize={type === "email" || isPw ? "none" : undefined} spellCheck={type === "email" || isPw ? false : undefined} />
  );
  return (
    <div className="field">
      <label htmlFor={id}>{label}{optional && <span className="opt"> (optional)</span>}</label>
      {isPw ? <div className="pw-wrap">{input}<button type="button" className="pw-toggle" onClick={() => setShow((s) => !s)} aria-pressed={show} aria-label={show ? "Hide password" : "Show password"}>{show ? "Hide" : "Show"}</button></div> : input}
      {error ? <p className="field-error" id={id + "-err"} role="alert">{error}</p> : hint ? <p className="field-hint" id={id + "-hint"}>{hint}</p> : null}
    </div>
  );
}

export function SubmitButton({ busy, children, busyLabel }: { busy: boolean; children: React.ReactNode; busyLabel: string }) {
  return <button className="btn" disabled={busy} aria-busy={busy}>{busy && <span className="spinner" aria-hidden="true" />}{busy ? busyLabel : children}</button>;
}

export const emailError = (v: string) => (!v.trim() ? "Enter your email address." : !/^\S+@\S+\.\S+$/.test(v.trim()) ? "That doesn’t look like an email address." : "");
export const passwordError = (v: string) => (v.length < 8 ? "Use at least 8 characters." : "");

export function focusFirstInvalid() {
  requestAnimationFrame(() => (document.querySelector("[aria-invalid=true]") as HTMLElement | null)?.focus());
}
