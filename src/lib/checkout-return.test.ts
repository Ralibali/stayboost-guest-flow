import { afterEach, describe, expect, it, vi } from "vitest";
import {
  canStoreCheckoutReturn,
  clearCheckoutReturn,
  followPaidReturn,
  frameStorage,
  guestPaymentStatus,
  markCheckoutReturnReported,
  PAYMENT_CHECKS,
  readCheckoutReturn,
  saveCheckoutReturn,
  type CheckoutReturnStore,
  type PaidReturnState,
} from "./checkout-return";

const memory = (): CheckoutReturnStore & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
};

const booking = {
  slug: "anlaggning-c96440",
  token: "0123456789abcdef01234567",
  total: 4390,
  unitName: "Tält 1 – Sjöbrisretreatet",
  checkin: "2027-08-13",
  checkout: "2027-08-15",
  extras: 1,
};
const now = Date.UTC(2026, 11, 2, 8, 0);

afterEach(() => vi.unstubAllGlobals());

describe("checkout return", () => {
  it("keeps a booking for the trip to Stripe and back", () => {
    const store = memory();
    saveCheckoutReturn(store, booking, now);
    expect(readCheckoutReturn(store, booking.slug, now + 10 * 60_000)).toEqual({
      ...booking,
      savedAt: now,
    });
  });

  it("forgets a booking after three hours", () => {
    const store = memory();
    saveCheckoutReturn(store, booking, now);
    expect(readCheckoutReturn(store, booking.slug, now + 3 * 3_600_000 + 1)).toBeNull();
    expect(store.data.size).toBe(0);
  });

  it("shows nothing for another property and keeps its booking", () => {
    const store = memory();
    saveCheckoutReturn(store, booking, now);
    expect(readCheckoutReturn(store, "another-place", now)).toBeNull();
    expect(store.data.size).toBe(1);
  });

  it("drops a record that is broken or holds a bad token", () => {
    const store = memory();
    saveCheckoutReturn(store, { ...booking, token: "<script>" }, now);
    expect(readCheckoutReturn(store, booking.slug, now)).toBeNull();
    expect(store.data.size).toBe(0);
    store.setItem("stayboost:checkout-return", "{not json");
    expect(readCheckoutReturn(store, booking.slug, now)).toBeNull();
    expect(store.data.size).toBe(0);
  });

  it("remembers that the paid booking was counted", () => {
    const store = memory();
    saveCheckoutReturn(store, booking, now);
    const saved = readCheckoutReturn(store, booking.slug, now)!;
    markCheckoutReturnReported(store, saved);
    expect(readCheckoutReturn(store, booking.slug, now)?.reported).toBe(true);
    clearCheckoutReturn(store);
    expect(readCheckoutReturn(store, booking.slug, now)).toBeNull();
  });

  it("works without storage", () => {
    const blocked: CheckoutReturnStore = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    saveCheckoutReturn(blocked, booking, now);
    expect(readCheckoutReturn(blocked, booking.slug, now)).toBeNull();
    expect(readCheckoutReturn(null, booking.slug, now)).toBeNull();
  });

  it("only requests a site return when this tab can keep the booking", () => {
    const shared = memory();
    const firstTab = memory();
    const secondTab = memory();
    vi.stubGlobal("window", { sessionStorage: firstTab, localStorage: shared });
    expect(canStoreCheckoutReturn(frameStorage(), booking.slug)).toBe(true);
    expect(firstTab.data.size).toBe(0);
    saveCheckoutReturn(frameStorage(), booking);
    expect(canStoreCheckoutReturn(frameStorage(), booking.slug)).toBe(false);
    vi.stubGlobal("window", { sessionStorage: secondTab, localStorage: shared });
    expect(readCheckoutReturn(frameStorage(), booking.slug)).toBeNull();
    expect(canStoreCheckoutReturn(frameStorage(), booking.slug)).toBe(true);
    expect(shared.data.size).toBe(0);
    vi.stubGlobal("window", {
      get sessionStorage() {
        throw new Error("blocked");
      },
    });
    expect(canStoreCheckoutReturn(frameStorage(), booking.slug)).toBe(false);
    expect(canStoreCheckoutReturn({ ...memory(), setItem: () => {} }, booking.slug)).toBe(false);
    expect(
      canStoreCheckoutReturn(
        {
          ...memory(),
          setItem() {
            throw new Error("quota");
          },
        },
        booking.slug,
      ),
    ).toBe(false);
  });

  it.each([
    ["paid", "cancelled"],
    ["refunded", "refunded"],
    ["refund_pending", "refund_pending"],
    ["expired", "expired"],
  ])(
    "preserves the guest's status for a cancelled stay with payment=%s",
    async (payment, reason) => {
      const store = memory();
      saveCheckoutReturn(store, booking);
      vi.stubGlobal(
        "fetch",
        vi.fn(async () =>
          Response.json({
            bookingStatus: "cancelled",
            payment: { status: payment },
          }),
        ),
      );
      const onState = vi.fn();
      const onPaid = vi.fn();
      await followPaidReturn({
        store,
        slug: booking.slug,
        status: (token, signal) => guestPaymentStatus("https://x.test/guest-page", token, signal),
        signal: new AbortController().signal,
        onState,
        onPaid,
      });
      expect(onState).toHaveBeenCalledExactlyOnceWith({
        status: "gone",
        reason,
        booking: expect.objectContaining(booking),
      });
      expect(onPaid).not.toHaveBeenCalled();
    },
  );

  it("reads the payment status from the guest page", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ bookingStatus: "confirmed", payment: { status: "paid" } }),
      )
      .mockResolvedValueOnce(Response.json({ payment: { status: "paid" } }))
      .mockResolvedValueOnce(new Response("{}", { status: 404 }))
      .mockRejectedValueOnce(new Error("offline"));
    vi.stubGlobal("fetch", fetch);
    await expect(guestPaymentStatus("https://x.test/guest-page", booking.token)).resolves.toBe(
      "paid",
    );
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ token: booking.token });
    await expect(
      guestPaymentStatus("https://x.test/guest-page", booking.token),
    ).resolves.toBeNull();
    await expect(
      guestPaymentStatus("https://x.test/guest-page", booking.token),
    ).resolves.toBeNull();
    await expect(
      guestPaymentStatus("https://x.test/guest-page", booking.token),
    ).resolves.toBeNull();
  });

  it("gives up on a guest page that does not answer", async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal(
        "fetch",
        vi.fn(
          (_url: string, init: RequestInit) =>
            new Promise((_resolve, reject) =>
              init.signal!.addEventListener("abort", () => reject(new Error("aborted"))),
            ),
        ),
      );
      const answer = guestPaymentStatus("https://x.test/guest-page", booking.token);
      await vi.advanceTimersByTimeAsync(8000);
      await expect(answer).resolves.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("following a guest back from Stripe", () => {
  const follow = (store: CheckoutReturnStore | null, answers: (string | null)[]) => {
    const states: PaidReturnState["status"][] = [];
    const waits: number[] = [];
    const onPaid = vi.fn();
    const status = vi.fn(async () => answers.shift() ?? null);
    const done = followPaidReturn({
      store,
      slug: booking.slug,
      status,
      signal: new AbortController().signal,
      onState: (state) => states.push(state.status),
      onPaid,
      wait: async (ms) => void waits.push(ms),
    });
    return { done, states, waits, onPaid, status };
  };

  it("shows the booking as paid and counts it once", async () => {
    const store = memory();
    saveCheckoutReturn(store, booking);
    const first = follow(store, ["pending", "paid"]);
    await first.done;
    expect(first.states).toEqual(["processing", "paid"]);
    expect(first.waits).toEqual([2000]);
    expect(first.onPaid).toHaveBeenCalledTimes(1);
    expect(first.onPaid).toHaveBeenCalledWith(expect.objectContaining(booking));
    // A reload shows the booking again without counting it twice.
    const reload = follow(store, ["paid"]);
    await reload.done;
    expect(reload.states).toEqual(["paid"]);
    expect(reload.onPaid).not.toHaveBeenCalled();
  });

  it("stops asking after about 45 seconds and leaves the booking for a reload", async () => {
    const store = memory();
    saveCheckoutReturn(store, booking);
    const run = follow(store, []);
    await run.done;
    expect(run.status).toHaveBeenCalledTimes(PAYMENT_CHECKS);
    expect(run.waits.reduce((sum, ms) => sum + ms, 0)).toBe(44_000);
    expect(run.states.every((state) => state === "processing")).toBe(true);
    expect(run.onPaid).not.toHaveBeenCalled();
    expect(readCheckoutReturn(store, booking.slug)?.reported).toBeUndefined();
  });

  it("drops a booking that expired or was cancelled", async () => {
    const store = memory();
    saveCheckoutReturn(store, booking);
    const run = follow(store, ["expired"]);
    await run.done;
    expect(run.states).toEqual(["gone"]);
    expect(store.data.size).toBe(0);
    expect(run.onPaid).not.toHaveBeenCalled();
  });

  it("marks the return unverified when the frame has no booking", async () => {
    const run = follow(memory(), ["paid"]);
    await run.done;
    expect(run.states).toEqual(["unknown"]);
    expect(run.status).not.toHaveBeenCalled();
    const blocked = follow(null, ["paid"]);
    await blocked.done;
    expect(blocked.states).toEqual(["unknown"]);
  });

  it("stops when the frame goes away", async () => {
    const store = memory();
    saveCheckoutReturn(store, booking);
    const controller = new AbortController();
    const onState = vi.fn();
    const onPaid = vi.fn();
    const run = followPaidReturn({
      store,
      slug: booking.slug,
      status: async () => {
        controller.abort();
        return "paid";
      },
      signal: controller.signal,
      onState,
      onPaid,
    });
    await run;
    expect(onState).not.toHaveBeenCalled();
    expect(onPaid).not.toHaveBeenCalled();
  });
});
