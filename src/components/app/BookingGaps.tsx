import { useEffect, useMemo, useState } from "react";
import { fetchBookingOffer, type EngineData } from "@/lib/booking-offer";
import { bookingGapLink, findBookingGaps, type BookingGap } from "@/lib/booking-gaps";
import { addIsoDays } from "@/lib/booking-search";
import { formatKr } from "@/lib/booking-theme";
import { copyToClipboard } from "@/lib/clipboard";
import { SUPABASE_URL } from "@/lib/supabase-config";
import { stockholmDay } from "../../../supabase/functions/_shared/guest-stay";
import { EventDates } from "./EventDates";
import "./booking-gaps.css";

const stayKey = (stay: BookingGap) =>
  `${stay.unitId}:${stay.checkin}:${stay.checkout}:${stay.adults}`;
const date = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("sv-SE", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

/** Public inventory only; no guest details or private booking IDs enter a shared link. */
export function BookingGaps({ slug }: { slug: string }) {
  const today = stockholmDay();
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(addIsoDays(today, 30));
  const [adults, setAdults] = useState(2);
  const [offer, setOffer] = useState<{ slug: string; data: EngineData; at: Date } | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const [selected, setSelected] = useState("");
  const [message, setMessage] = useState("");
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare(typeof navigator.share === "function"), []);
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") setVersion((v) => v + 1);
    };
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    setOffer(null);
    setSelected("");
    setMessage("");
    void fetchBookingOffer(SUPABASE_URL, slug, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setOffer({ slug, data, at: new Date() });
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [slug, version]);
  const data = offer?.slug === slug ? offer.data : null;
  const gaps = useMemo(
    () => (data ? findBookingGaps(data, { from, to, adults, today }) : []),
    [data, from, to, adults, today],
  );
  const chosen = gaps.find((gap) => stayKey(gap) === selected);
  const url = chosen ? bookingGapLink(slug, chosen) : "";
  const shareText =
    chosen && data
      ? `${data.property.name}: ${chosen.name}, ${date(chosen.checkin)}–${date(chosen.checkout)} (${chosen.nights} nätter), ${chosen.adults} vuxna. Beräknat pris ${formatKr(chosen.total, "sv-SE")} inklusive städning, före tillval. Aktuellt pris och tillgänglighet visas vid bokning.\n${url}`
      : "";
  const reset = () => {
    setSelected("");
    setMessage("");
  };
  const copy = async (value: string) =>
    setMessage((await copyToClipboard(value)) ? "Kopierat." : "Kopiera texten manuellt i fältet.");
  const share = async () => {
    setMessage("");
    try {
      await navigator.share({ title: data?.property.name, text: shareText });
    } catch (failure) {
      if (!(failure instanceof Error && failure.name === "AbortError"))
        setMessage("Det gick inte att dela. Kopiera länken i stället.");
    }
  };
  const invalidAdults = !Number.isInteger(adults) || adults < 1 || adults > 99;
  const invalidDates =
    !from ||
    !to ||
    addIsoDays(from, 0) !== from ||
    addIsoDays(to, 0) !== to ||
    from < today ||
    to <= from ||
    to > addIsoDays(from, 366) ||
    Boolean(data?.property.availableThrough && to > data.property.availableThrough);
  const invalid = invalidAdults || invalidDates;
  return (
    <section className="sb-booking-gaps" aria-labelledby="booking-gaps-heading">
      <div className="page-head">
        <div>
          <h2 className="page-title" id="booking-gaps-heading">
            Lediga bokningsluckor
          </h2>
          <p className="page-sub">
            Hitta en vistelse mellan två bokningar och dela länken till gästen.
          </p>
        </div>
      </div>
      <div className="workspace">
        <div>
          <EventDates
            today={today}
            through={data?.property.availableThrough}
            onChoose={(start, end) => {
              setFrom(start);
              setTo(end);
              reset();
            }}
          />
          <div className="panel-card">
            <div className="panel-head">
              <h3 className="panel-title">Välj period och antal vuxna</h3>
            </div>
            <div className="filter-grid">
              <label className="form-field">
                <span className="form-label">Från datum</span>
                <input
                  className="form-input"
                  type="date"
                  min={today}
                  max={data?.property.availableThrough}
                  value={from}
                  onChange={(e) => {
                    setFrom(e.target.value);
                    reset();
                  }}
                />
              </label>
              <label className="form-field">
                <span className="form-label">Senaste utcheckning</span>
                <input
                  className="form-input"
                  type="date"
                  min={addIsoDays(from, 1)}
                  max={data?.property.availableThrough}
                  value={to}
                  onChange={(e) => {
                    setTo(e.target.value);
                    reset();
                  }}
                />
              </label>
              <label className="form-field">
                <span className="form-label">Antal vuxna</span>
                <input
                  className="form-input"
                  type="number"
                  min="1"
                  max="99"
                  value={adults || ""}
                  onChange={(e) => {
                    setAdults(Number(e.target.value));
                    reset();
                  }}
                />
              </label>
            </div>
            <p className="rule-notice">
              Priset gäller det valda antalet vuxna. Gästen kan ändra sällskap och lägga till barn
              på bokningssidan.
            </p>
            <button
              type="button"
              className="btn-secondary btn-sm"
              disabled={loading}
              onClick={() => setVersion((v) => v + 1)}
            >
              Uppdatera tillgänglighet
            </button>
          </div>
          <div className="panel-card" aria-live="polite" aria-busy={loading}>
            <div className="panel-head">
              <h3 className="panel-title">Bokningsbara vistelser</h3>
              {data && !invalid && <span className="badge badge-green">{gaps.length} förslag</span>}
            </div>
            {loading ? (
              <p role="status">Hämtar aktuella priser och datum…</p>
            ) : error ? (
              <p role="alert">
                Tillgängligheten kunde inte kontrolleras. Uppdatera för att försöka igen.
              </p>
            ) : !data?.property.bookingEnabled ? (
              <p>Bokningen är pausad. Öppna den i inställningarna för att dela bokningsluckor.</p>
            ) : !data.property.availableThrough ? (
              <p>Bokningsperioden saknas. Uppdatera tillgängligheten.</p>
            ) : invalidAdults ? (
              <p role="alert">Ange ett helt antal vuxna mellan 1 och 99.</p>
            ) : invalidDates ? (
              <p role="alert">
                Välj datum från idag till {date(data.property.availableThrough)}, med utcheckning
                efter ankomst.
              </p>
            ) : gaps.length === 0 ? (
              <div className="empty-state-box">
                <p className="empty-state-title">Inga bokningsbara luckor i urvalet</p>
                <p className="empty-state-text">
                  Prova en annan period eller ett annat antal vuxna. Förslagen kräver en bokning på
                  båda sidor om luckan.
                </p>
              </div>
            ) : (
              <>
                <p className="panel-desc">
                  Ett förslag per lucka: längsta vistelsen som reglerna tillåter inom din period,
                  med tidigaste möjliga ankomst.
                </p>
                <div className="gap-list">
                  {gaps.map((gap) => (
                    <button
                      key={stayKey(gap)}
                      type="button"
                      className={`gap-card${chosen === gap ? " is-selected" : ""}`}
                      aria-pressed={chosen === gap}
                      onClick={() => {
                        setSelected(stayKey(gap));
                        setMessage("");
                      }}
                    >
                      <span className="gap-main">
                        <span className="gap-unit">{gap.name}</span>
                        <span className="gap-dates">
                          {date(gap.checkin)}–{date(gap.checkout)}
                        </span>
                        <span className="gap-meta">
                          {gap.nights} nätter · {gap.adults} vuxna
                        </span>
                      </span>
                      <span className="gap-right">
                        <span className="gap-price">{formatKr(gap.total, "sv-SE")}</span>
                        <span className="gap-price-sub">inkl. städning, före tillval</span>
                      </span>
                    </button>
                  ))}
                </div>
              </>
            )}
            {offer && data && (
              <p className="rule-notice">
                Kontrollerat{" "}
                {offer.at.toLocaleTimeString("sv-SE", {
                  hour: "2-digit",
                  minute: "2-digit",
                  timeZone: "Europe/Stockholm",
                })}
                . En länk reserverar inga datum. Gästen får ett nytt pris och en ny
                tillgänglighetskontroll.
              </p>
            )}
          </div>
        </div>
        <aside className="summary-card" aria-label="Förhandsgranska och dela">
          <h3 className="summary-title">Förhandsgranska &amp; dela</h3>
          {!chosen ? (
            <div className="empty-state-box">
              <p className="empty-state-title">Ingen vistelse vald</p>
              <p className="empty-state-text">Välj en vistelse för att se länk och delningstext.</p>
            </div>
          ) : (
            <>
              <p className="summary-note">
                {chosen.name} · {chosen.nights} nätter
              </p>
              <label className="form-field">
                <span className="form-label">Bokningslänk</span>
                <textarea
                  className="form-textarea"
                  readOnly
                  rows={3}
                  value={url}
                  onFocus={(e) => e.target.select()}
                />
              </label>
              <label className="form-field">
                <span className="form-label">Text att dela</span>
                <textarea
                  className="form-textarea"
                  readOnly
                  rows={7}
                  value={shareText}
                  onFocus={(e) => e.target.select()}
                />
              </label>
              <a
                className="btn-secondary btn-sm"
                href={url}
                target="_blank"
                rel="noopener noreferrer"
              >
                Öppna bokningslänken
              </a>
              <div className="share-actions">
                <button type="button" className="btn-primary" onClick={() => void copy(shareText)}>
                  Kopiera text
                </button>
                <button type="button" className="btn-secondary" onClick={() => void copy(url)}>
                  Kopiera länk
                </button>
                {canShare && (
                  <button type="button" className="btn-secondary" onClick={() => void share()}>
                    Dela…
                  </button>
                )}
              </div>
              {message && (
                <p role="status" className="rule-notice">
                  {message}
                </p>
              )}
            </>
          )}
        </aside>
      </div>
    </section>
  );
}
