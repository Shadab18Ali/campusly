"use client";
import { useCallback, useEffect, useState } from "react";
import { isMissing } from "@/lib/db";
import type { Me, SB } from "./useCampus";

// Saved events and RSVPs. Saves go to the account (migration 0016); until that migration has run they
// fall back to this device so nothing breaks.
const KEY = "campusly.savedEvents";
const readDevice = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; } };
const writeDevice = (ids: string[]) => { try { localStorage.setItem(KEY, JSON.stringify(ids)); } catch { /* storage unavailable */ } };

type Rsvp = { event_id: string; user_id: string; status: "going" | "interested" };

export function useEvents(sb: SB | null, me: Me | null, eventIds: string[]) {
  const [accountSaves, setAccountSaves] = useState(true);
  const [saved, setSaved] = useState<string[]>([]);
  const [rsvpOk, setRsvpOk] = useState(true);
  const [rsvps, setRsvps] = useState<Rsvp[]>([]);
  const [error, setError] = useState("");
  const ready = Boolean(sb && me?.verified);

  useEffect(() => {
    if (!sb || !me?.verified) return;
    let live = true;
    (async () => {
      const { data, error } = await sb.from("saved_events").select("event_id").eq("user_id", me.id);
      if (!live) return;
      if (error) { if (isMissing(error)) { setAccountSaves(false); setSaved(readDevice()); } return; }
      setAccountSaves(true);
      const ids = (data || []).map((r: { event_id: string }) => r.event_id);
      const local = readDevice().filter((i) => !ids.includes(i));
      if (local.length) {
        const r = await sb.from("saved_events").insert(local.map((event_id) => ({ user_id: me.id, event_id })));
        if (!r.error) { ids.push(...local); writeDevice([]); }
      }
      if (live) setSaved(ids);
    })();
    return () => { live = false; };
  }, [sb, me]);

  const key = eventIds.join(",");
  useEffect(() => {
    if (!sb || !me?.verified || !key) return;
    let live = true;
    void sb.from("event_rsvps").select("event_id,user_id,status").in("event_id", key.split(",")).then(({ data, error }) => {
      if (!live) return;
      if (error) { if (isMissing(error)) setRsvpOk(false); return; }
      setRsvpOk(true); setRsvps((data || []) as Rsvp[]);
    });
    return () => { live = false; };
  }, [sb, me, key]);

  const toggleSave = useCallback(async (eventId: string) => {
    if (!sb || !me) return;
    const was = saved.includes(eventId);
    const next = was ? saved.filter((i) => i !== eventId) : [...saved, eventId];
    setSaved(next);
    if (!accountSaves) { writeDevice(next); return; }
    const r = was ? await sb.from("saved_events").delete().eq("event_id", eventId).eq("user_id", me.id) : await sb.from("saved_events").insert({ event_id: eventId, user_id: me.id });
    if (r.error) { setSaved(saved); setError(r.error.message); }
  }, [sb, me, saved, accountSaves]);

  const setRsvp = useCallback(async (eventId: string, status: "going" | "interested") => {
    if (!sb || !me) return;
    const mine = rsvps.find((r) => r.event_id === eventId && r.user_id === me.id);
    const before = rsvps;
    if (mine?.status === status) {
      setRsvps(rsvps.filter((r) => r !== mine));
      const r = await sb.from("event_rsvps").delete().eq("event_id", eventId).eq("user_id", me.id);
      if (r.error) { setRsvps(before); setError(r.error.message); }
    } else if (mine) {
      setRsvps(rsvps.map((r) => (r === mine ? { ...r, status } : r)));
      const r = await sb.from("event_rsvps").update({ status }).eq("event_id", eventId).eq("user_id", me.id);
      if (r.error) { setRsvps(before); setError(r.error.message); }
    } else {
      setRsvps([...rsvps, { event_id: eventId, user_id: me.id, status }]);
      const r = await sb.from("event_rsvps").insert({ event_id: eventId, user_id: me.id, status });
      if (r.error) { setRsvps(before); setError(r.error.message); }
    }
  }, [sb, me, rsvps]);

  const info = useCallback((eventId: string) => {
    const list = rsvps.filter((r) => r.event_id === eventId);
    return { going: list.filter((r) => r.status === "going").length, interested: list.filter((r) => r.status === "interested").length, mine: list.find((r) => r.user_id === me?.id)?.status ?? null };
  }, [rsvps, me]);

  return { ready, saved, toggleSave, accountSaves, rsvpOk, setRsvp, info, error, clearError: () => setError("") };
}
