import { expect, it } from "vitest";
import { eventsForHosts, hostCalendar, hostEvents } from "./host-events";
import { stockholmDay } from "../../supabase/functions/_shared/guest-stay";

it("keeps the final day until local midnight and hides past events", () => {
  expect(eventsForHosts(stockholmDay(new Date("2027-06-19T21:59:59Z")))[0]).toMatchObject({
    id: "vatternrundan",
    from: "2027-06-19",
    to: "2027-06-20",
  });
  expect(eventsForHosts(stockholmDay(new Date("2027-06-19T22:00:00Z")))).toHaveLength(2);
  expect(eventsForHosts("2027-08-30")).toEqual([]);
});

it("exports public event dates with exclusive end, safe lines and a future reminder only", () => {
  const planned = eventsForHosts("2026-12-24");
  expect(planned.map(({ first, last, from, to }) => [first, last, from, to])).toEqual([
    ["2027-06-18", "2027-06-19", "2027-06-17", "2027-06-20"],
    ["2027-08-06", "2027-08-08", "2027-08-05", "2027-08-09"],
    ["2027-08-27", "2027-08-29", "2027-08-26", "2027-08-30"],
  ]);
  for (const event of planned) {
    const { file } = hostCalendar(event, "2026-12-24");
    expect(event.source).toMatch(
      /^https:\/\/(www\.vatternrundan\.se|www\.skk\.se|ljungsbromarknad\.se)\//,
    );
    expect(file).toContain("DTSTART;VALUE=DATE:" + event.first.replaceAll("-", ""));
    expect(file).toContain("DTEND;VALUE=DATE:" + event.to.replaceAll("-", ""));
    expect(file).toContain("TRIGGER:-P30D\r\n");
    expect(file).toContain("TRANSP:TRANSPARENT\r\n");
    expect(file).toContain("URL:" + event.source);
    expect(file).toMatch(/END:VCALENDAR\r\n$/);
    expect(file.split("\r\n").every((line) => new TextEncoder().encode(line).length <= 75)).toBe(
      true,
    );
    expect(hostCalendar(event, event.first).file).not.toContain("VALARM");
  }
  expect(hostCalendar(hostEvents[0], "2027-05-19").alarm).toBe(false);
});
