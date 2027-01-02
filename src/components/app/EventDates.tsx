import { useState } from "react";
import { eventsForHosts, hostCalendar } from "@/lib/host-events";

type Props = {
  today: string;
  through?: string | null;
  onChoose: (from: string, to: string) => void;
};

const dates = new Intl.DateTimeFormat("sv-SE", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Europe/Stockholm",
});

export function EventDates({ today, through, onChoose }: Props) {
  const [selected, setSelected] = useState("");
  const events = eventsForHosts(today);
  const event = events.find((item) => item.id === selected) ?? events[0];
  if (!event) return null;

  const { alarm, file } = hostCalendar(event, today);
  const outside = through && event.to > through;
  return (
    <details className="panel-card event-dates">
      <summary className="panel-title">Evenemang i Östergötland</summary>
      <label className="form-field">
        <span className="form-label">Planera för ett evenemang</span>
        <select
          className="form-input"
          value={event.id}
          onChange={(e) => setSelected(e.target.value)}
        >
          {events.map((item) => (
            <option value={item.id} key={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <div aria-live="polite">
        <p className="event-when">
          {dates.formatRange(new Date(event.first), new Date(event.last))} · {event.place}
        </p>
        <p className="panel-desc">
          {event.tip}{" "}
          <a href={event.source} target="_blank" rel="noopener noreferrer">
            Se arrangörens sida
          </a>
        </p>
        <p className="rule-notice">
          {outside ? (
            "En del av perioden ligger utanför bokningsperioden. Du kan ändå spara evenemanget."
          ) : (
            <>
              Sök luckor från {dates.format(new Date(event.from))} till utcheckning{" "}
              {dates.format(new Date(event.to))}. Kontrollera även kalendern för nätter utan
              intilliggande bokningar.
            </>
          )}
        </p>
      </div>
      <div className="event-actions">
        <button
          type="button"
          className="btn-primary"
          disabled={Boolean(outside)}
          onClick={() => onChoose(event.from, event.to)}
        >
          Använd datumen
        </button>
        <a
          className="btn-secondary"
          href={`data:text/calendar;charset=utf-8,${encodeURIComponent(file)}`}
          download={`${event.id}-${event.first.slice(0, 4)}.ics`}
        >
          Spara i kalender (.ics)
        </a>
      </div>
      <p className="summary-note">
        Importera filen i din kalender.{" "}
        {alarm && "Filen innehåller en påminnelse 30 dagar före start. "}
        Sparade datum uppdateras inte automatiskt.
      </p>
    </details>
  );
}
