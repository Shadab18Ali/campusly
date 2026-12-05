import { Bookmark, MapPin } from "lucide-react";
import { eventParts } from "@/lib/format";
import type { CampusEvent } from "@/lib/campus";

export default function EventCard({ event, saved, onToggle }: { event: CampusEvent; saved: boolean; onToggle: () => void }) {
  const p = eventParts(event.starts_at);
  return (
    <article className="event-card">
      <div className="event-date" aria-hidden="true"><span>{p.month}</span><b>{p.day}</b></div>
      <div className="event-body">
        <span className="kind-tag">EVENT</span>
        <h3>{event.title}</h3>
        <p>{p.weekday} · {p.time}</p>
        {event.venue && <p className="event-venue"><MapPin size={13} aria-hidden="true" /> {event.venue}</p>}
      </div>
      <button className={"save-btn" + (saved ? " on" : "")} onClick={onToggle} aria-pressed={saved} aria-label={(saved ? "Remove " : "Save ") + event.title + (saved ? " from saved" : " for later")} title="Saved events stay on this device">
        <Bookmark size={19} fill={saved ? "currentColor" : "none"} />
      </button>
    </article>
  );
}
