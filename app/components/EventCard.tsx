import { Bookmark, MapPin, Users } from "lucide-react";
import { eventParts } from "@/lib/format";
import type { CampusEvent } from "@/lib/campus";

type Props = {
  event: CampusEvent; saved: boolean; onSave: () => void; accountSaves?: boolean;
  rsvpEnabled?: boolean; mine?: "going" | "interested" | null; going?: number; interested?: number; onRsvp?: (s: "going" | "interested") => void;
};

export default function EventCard({ event, saved, onSave, accountSaves = true, rsvpEnabled, mine, going = 0, interested = 0, onRsvp }: Props) {
  const p = eventParts(event.starts_at);
  return (
    <article className="event-card">
      <div className="event-date" aria-hidden="true"><span>{p.month}</span><b>{p.day}</b></div>
      <div className="event-body">
        <span className="kind-tag">EVENT</span>
        <h3>{event.title}</h3>
        <p>{p.weekday} · {p.time}</p>
        {event.venue && <p className="event-venue"><MapPin size={13} aria-hidden="true" /> {event.venue}</p>}
        {event.organizer && <p className="event-venue"><Users size={13} aria-hidden="true" /> {event.organizer}</p>}
        {event.description && <p className="event-desc">{event.description}</p>}
        {rsvpEnabled && onRsvp && (
          <div className="rsvp-row">
            <button className="chip small" aria-pressed={mine === "going"} onClick={() => onRsvp("going")}>Going{going ? " · " + going : ""}</button>
            <button className="chip small" aria-pressed={mine === "interested"} onClick={() => onRsvp("interested")}>Interested{interested ? " · " + interested : ""}</button>
          </div>
        )}
      </div>
      <button className={"save-btn" + (saved ? " on" : "")} onClick={onSave} aria-pressed={saved} aria-label={(saved ? "Remove " : "Save ") + event.title + (saved ? " from saved" : " for later")} title={accountSaves ? "Save for later" : "Saved on this device"}>
        <Bookmark size={19} fill={saved ? "currentColor" : "none"} />
      </button>
    </article>
  );
}
