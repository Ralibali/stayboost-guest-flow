import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import server from "../server";
import { readSharedStay } from "./booking-gaps";
import type { EngineData, EngineUnit } from "./booking-offer";
import { createStayPlanner, stayOffers } from "./stay-planner";
import { SUPABASE_URL } from "./supabase-config";

const slug = "anlaggning-c96440";
const url =
  "https://stayboost.se/api/stays?slug=" +
  slug +
  "&checkin=2027-07-16&checkout=2027-07-18&adults=2";
const run = (input = url, init?: RequestInit) =>
  server.fetch(new Request(input, init), undefined, undefined);

const unit: EngineUnit = {
  id: "tent",
  name: "Testtält",
  maxGuests: 4,
  amenities: [],
  bedDescription: null,
  imageUrl: null,
  description: null,
  sizeSqm: null,
  minStay: 1,
  basePrice: 500,
  adultPrices: [600, 1000, 1300, 1600],
  partyPricingEnabled: true,
  weekendPct: 20,
  cleaningFee: 200,
  monthlyMult: [],
  booked: [],
  rateRules: [
    {
      id: "summer",
      name: "Private rule label",
      unit_id: null,
      active: true,
      priority: 1,
      kind: "price_override",
      date_from: "2027-07-16",
      date_to: "2027-07-16",
      fixed_price: null,
      pct_delta: null,
      min_stay: null,
      adult_prices: [700, 1500, 1800, 2000],
    },
  ],
};
const data: EngineData = {
  property: {
    slug,
    name: "Test",
    bookingEnabled: true,
    maxStay: 30,
    availableThrough: "2027-10-01",
    checkinTime: "15:00",
    checkoutTime: "11:00",
    contactEmail: "private@example.test",
    swishNumber: "private",
    stripeAvailable: true,
  },
  units: [unit],
  addons: [],
};
const upstream = vi.fn<typeof fetch>();
const serve = (body: unknown, status = 200) =>
  upstream.mockResolvedValueOnce(Response.json(body, { status }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-06-30T22:30:00Z")); // July 1 in Stockholm
  vi.stubGlobal("fetch", upstream.mockReset());
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("GET /api/stays through the server entry", () => {
  it("publishes a GET-only OpenAPI example that matches the real request and result", async () => {
    const spec = JSON.parse(
      readFileSync(new URL("../../public/stays.openapi.json", import.meta.url), "utf8"),
    );
    const path = "/api/stays";
    const route = spec.paths[path];
    expect(Object.keys(route)).toEqual(["get"]);
    const example = new URL(path, spec.servers[0].url);
    for (const parameter of route.get.parameters)
      example.searchParams.set(parameter.name, parameter.example);
    expect(example.href).toEqual(url);
    serve(data);
    const response = await run(example.href);
    expect(response.headers.get("Link")).toContain("</stays.openapi.json>");
    const body = await response.json();
    const schema = route.get.responses["200"].content["application/json"].schema;
    expect(Object.keys(body).sort()).toEqual([...schema.required].sort());
    expect(Object.keys(body.exact[0]).sort()).toEqual(
      [...spec.components.schemas.Stay.required].sort(),
    );
  });

  it("uses a fresh, anonymous GET and prices two adults exactly as the booking page does", async () => {
    const offer = { ...data, units: [{ ...unit, id: "large", cleaningFee: 400 }, unit] };
    serve(offer);
    const response = await run(url, {
      headers: { cookie: "private=secret", authorization: "Bearer discarded" },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(upstream).toHaveBeenCalledTimes(1);
    const [target, init] = upstream.mock.calls[0];
    expect(target).toBe(SUPABASE_URL + "/functions/v1/booking-engine?slug=" + slug);
    expect(init).toEqual({ cache: "no-store", signal: expect.any(AbortSignal) });
    const result = await response.json();
    const bookingUrl =
      "https://stayboost.se/boka/" +
      slug +
      "?stay=1&unit=tent&checkin=2027-07-16&checkout=2027-07-18&adults=2";
    const first = {
      unitId: "tent",
      name: "Testtält",
      checkin: "2027-07-16",
      checkout: "2027-07-18",
      nights: 2,
      total: 2900,
      bookingUrl,
    };
    expect(result).toEqual({
      currency: "SEK",
      adults: 2,
      checkedAt: "2027-06-30T22:30:00.000Z",
      exact: [
        first,
        {
          ...first,
          unitId: "large",
          total: 3100,
          bookingUrl: bookingUrl.replace("unit=tent", "unit=large"),
        },
      ],
      nearby: [],
    });
    const parsed = readSharedStay(new URL(result.exact[0].bookingUrl).search, offer, "2027-07-01")!;
    expect(parsed.party).toEqual({ adults: 2, childrenAges: [] });
    const planner = createStayPlanner(offer.units, {
      today: "2027-07-01",
      through: "2027-10-01",
      maxNights: 30,
    });
    const selected = stayOffers(planner, parsed.party, parsed.checkin, parsed.checkout).find(
      (stay) => stay.unit.id === parsed.unitId,
    );
    expect(selected).toMatchObject({ available: true, quote: { total: first.total } });
  });

  it("rechecks sold dates and offers three nearest available stays of equal duration", async () => {
    serve(data);
    expect((await (await run()).json()).exact).toHaveLength(1);
    serve({
      ...data,
      units: [
        { ...unit, booked: [{ from: "2027-07-16", to: "2027-07-18" }] },
        { ...unit, id: "single", maxGuests: 1 },
      ],
    });
    const result = await (await run()).json();
    expect(upstream).toHaveBeenCalledTimes(2);
    expect(result.exact).toEqual([]);
    expect(result.nearby.map((s: { checkin: string }) => s.checkin)).toEqual([
      "2027-07-18",
      "2027-07-14",
      "2027-07-19",
    ]);
    for (const stay of result.nearby) {
      expect(stay).toMatchObject({ nights: 2, unitId: "tent", total: 2200 });
      expect(readSharedStay(new URL(stay.bookingUrl).search, data, "2027-07-01")).toEqual({
        unitId: "tent",
        checkin: stay.checkin,
        checkout: stay.checkout,
        party: { adults: 2, childrenAges: [] },
      });
    }
  });

  it("never promises a stay during a closed season", async () => {
    serve({
      ...data,
      units: [
        {
          ...unit,
          rateRules: [
            {
              ...unit.rateRules[0],
              kind: "closed",
              date_from: "2027-07-01",
              date_to: "2027-09-10",
            },
          ],
        },
      ],
    });
    expect(await (await run()).json()).toMatchObject({ exact: [], nearby: [] });
  });

  it.each(["POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"])(
    "does no upstream work for %s",
    async (method) => {
      const response = await run(url, { method });
      expect(response.status).toBe(method === "OPTIONS" ? 204 : 405);
      expect(response.headers.get("Access-Control-Allow-Methods")).toBe("GET, OPTIONS");
      expect(upstream).not.toHaveBeenCalled();
    },
  );

  it.each([
    url.split("?")[0],
    url + "&slug=duplicate",
    url + "&children=1",
    url + "&addon=dog",
    url.replace("adults=2", "adults=21"),
    url.replace("adults=2", "adults=0"),
    url.replace("adults=2", "adults=2.0"),
    url.replace(slug, "other%2Fplace"),
    url.replace("07-16", "02-30"),
    url.replace("07-18", "07-16"),
  ])("rejects malformed or ambiguous input before fetching %s", async (input) => {
    expect((await run(input)).status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("uses Stockholm dates and respects max stay and the offer's final checkout", async () => {
    expect((await run(url.replace("07-16", "06-30"))).status).toBe(422);
    expect((await run(url.replace("07-18", "08-18"))).status).toBe(422);
    expect(upstream).not.toHaveBeenCalled();
    for (const patch of [{ maxStay: 1 }, { availableThrough: "2027-07-17" }]) {
      serve({ ...data, property: { ...data.property, ...patch } });
      expect((await run()).status).toBe(422);
    }
  });

  it("distinguishes paused, absent and unreliable offers without leaking contact details or stale data", async () => {
    serve({
      ...data,
      property: { ...data.property, bookingEnabled: false, availableThrough: undefined },
    });
    expect((await run()).status).toBe(409);
    serve({ error: "not_found" }, 404);
    expect((await run()).status).toBe(404);
    serve({ error: "channel_sync_required", property: data.property }, 503);
    serve({ ...data, property: { ...data.property, slug: "other" } });
    serve({ ...data, property: { ...data.property, availableThrough: "2027-02-31" } });
    serve({ ...data, units: [{ ...unit, booked: [{ from: "2027-07-18", to: "2027-07-14" }] }] });
    serve({ ...data, units: [{ ...unit, rateRules: undefined }] });
    upstream.mockRejectedValueOnce(new Error("network"));
    for (let i = 0; i < 6; i++) {
      const response = await run();
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ error: "offer_unavailable" });
    }
  });
});
