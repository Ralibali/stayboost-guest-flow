import { addIsoDays } from "./booking-search";

// Last day is inclusive. These are public planning dates, never an availability feed.
export const hostEvents = [
  {
    id: "vatternrundan",
    name: "Vätternrundan 315 km",
    place: "Motala",
    first: "2027-06-18",
    last: "2027-06-19",
    source: "https://www.vatternrundan.se/sv/lopp/vatternrundan-315km",
    tip: "Beskriv var cyklar kan stå över natten och när gästerna kan checka in.",
  },
  {
    id: "ungdoms-sm",
    name: "Ungdoms-SM i hundsport",
    place: "Åsmestad i Linköping",
    first: "2027-08-06",
    last: "2027-08-08",
    source: "https://www.skk.se/sveriges-hundungdom/kalender/ungdoms-sm-2027/",
    tip: "Ange vilka boenden som tar emot hund och vad gästen behöver betala i tillägg.",
  },
  {
    id: "ljungsbro-marknad",
    name: "Ljungsbro Marknad",
    place: "Ljungsbro",
    first: "2027-08-27",
    last: "2027-08-29",
    source: "https://ljungsbromarknad.se/",
    tip: "Visa utställare hur de kan parkera och om de kan komma kvällen före marknaden.",
  },
] as const;

type HostEvent = (typeof hostEvents)[number];

export function eventsForHosts(today: string) {
  return hostEvents
    .filter((event) => event.last >= today)
    .map((event) => ({
      ...event,
      from: event.first <= today ? today : addIsoDays(event.first, -1),
      to: addIsoDays(event.last, 1),
    }));
}

// The calendar entry covers the event itself. The extra nights only apply to the search.
export function hostCalendar(event: HostEvent, today: string) {
  const ymd = (day: string) => day.replaceAll("-", "");
  const alarm = addIsoDays(event.first, -30) > today;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//StayBoost//Vardkalender//SV",
    "BEGIN:VEVENT",
    `UID:${event.id}-${ymd(event.first)}@stayboost.se`,
    "DTSTAMP:20261224T000000Z",
    `DTSTART;VALUE=DATE:${ymd(event.first)}`,
    `DTEND;VALUE=DATE:${ymd(addIsoDays(event.last, 1))}`,
    `SUMMARY:${event.name}`,
    `LOCATION:${event.place}`,
    `URL:${event.source}`,
    "TRANSP:TRANSPARENT",
    ...(alarm
      ? [
          "BEGIN:VALARM",
          "TRIGGER:-P30D",
          "ACTION:DISPLAY",
          `DESCRIPTION:Kontrollera bokningsluckor inför ${event.name}`,
          "END:VALARM",
        ]
      : []),
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ];
  return { alarm, file: lines.join("\r\n") };
}
