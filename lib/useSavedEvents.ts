"use client";
import { useCallback, useEffect, useState } from "react";

// Events have no account-level saves table yet, so saved events are kept on this device only.
const KEY = "campusly.savedEvents";

export function useSavedEvents() {
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => {
    try { setIds(JSON.parse(localStorage.getItem(KEY) || "[]")); } catch { setIds([]); }
  }, []);
  const toggle = useCallback((id: string) => {
    setIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage unavailable */ }
      return next;
    });
  }, []);
  return { ids, toggle };
}
