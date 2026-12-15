/**
 * A booking that left the goglampingsweden.se frame for Stripe. The frame keeps
 * it in its own storage, so when Stripe sends the guest back to the site the
 * frame can show the booking and check that it is paid. The guest token stays
 * in the frame: the address Stripe returns to carries no booking data.
 */
export interface CheckoutReturn {
  slug: string;
  token: string;
  total: number;
  unitName: string;
  checkin: string;
  checkout: string;
  extras: number;
  savedAt: number;
  /** Set once the parent page has counted the paid booking. */
  reported?: boolean;
}

export type CheckoutReturnStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const KEY = "stayboost:checkout-return";
// Stripe holds a tent for 31 minutes; a guest who paid is back long before this.
const MAX_AGE_MS = 3 * 60 * 60 * 1000;
const TOKEN = /^[0-9a-f]{24}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Keep simultaneous bookings in separate tabs from replacing each other's return. */
export function frameStorage(): CheckoutReturnStore | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** Stripe can return to the guest link directly when the embed cannot keep a new booking. */
export function canStoreCheckoutReturn(store: CheckoutReturnStore | null, slug: string): boolean {
  if (!store || readCheckoutReturn(store, slug)) return false;
  const probe = KEY + ":probe";
  try {
    store.setItem(probe, "1");
    const available = store.getItem(probe) === "1";
    store.removeItem(probe);
    return available;
  } catch {
    return false;
  }
}

export function saveCheckoutReturn(
  store: CheckoutReturnStore | null,
  record: Omit<CheckoutReturn, "savedAt" | "reported">,
  now = Date.now(),
): void {
  write(store, { ...record, savedAt: now });
}

/** The saved booking for this property, if it is recent and whole. */
export function readCheckoutReturn(
  store: CheckoutReturnStore | null,
  slug: string,
  now = Date.now(),
): CheckoutReturn | null {
  let raw: string | null = null;
  try {
    raw = store?.getItem(KEY) ?? null;
  } catch {
    return null;
  }
  if (!raw) return null;
  let value: Partial<CheckoutReturn> | null = null;
  try {
    value = JSON.parse(raw) as Partial<CheckoutReturn>;
  } catch {
    value = null;
  }
  const age = typeof value?.savedAt === "number" ? now - value.savedAt : -1;
  const whole =
    value !== null &&
    typeof value.slug === "string" &&
    typeof value.token === "string" &&
    TOKEN.test(value.token) &&
    typeof value.total === "number" &&
    Number.isFinite(value.total) &&
    typeof value.unitName === "string" &&
    DAY.test(value.checkin ?? "") &&
    DAY.test(value.checkout ?? "") &&
    Number.isInteger(value.extras);
  if (!whole || age < 0 || age > MAX_AGE_MS) {
    clearCheckoutReturn(store);
    return null;
  }
  return value!.slug === slug ? (value as CheckoutReturn) : null;
}

export function markCheckoutReturnReported(
  store: CheckoutReturnStore | null,
  record: CheckoutReturn,
): void {
  write(store, { ...record, reported: true });
}

export function clearCheckoutReturn(store: CheckoutReturnStore | null): void {
  try {
    store?.removeItem(KEY);
  } catch {
    // Nothing to clear where storage is blocked.
  }
}

/** The payment status on the guest page, or null when the page cannot tell. */
export async function guestPaymentStatus(
  endpoint: string,
  token: string,
  signal?: AbortSignal,
  leftCheckout = false,
): Promise<string | null> {
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
      signal,
    });
    if (!response.ok) return null;
    const result = (await response.json()) as {
      bookingStatus?: unknown;
      payment?: { status?: unknown; canResume?: boolean; expiresAt?: string | null } | null;
    } | null;
    const payment = result?.payment?.status;
    if (payment === "refunded" || payment === "refund_pending" || payment === "expired")
      return payment;
    // A cancelled non-refundable stay can still have a paid charge.
    if (result?.bookingStatus === "cancelled") return "cancelled";
    if (result?.bookingStatus !== "confirmed") return null;
    if (leftCheckout && payment === "pending") {
      if (result.payment?.canResume === true) return "unpaid";
      if (result.payment?.expiresAt && Date.parse(result.payment.expiresAt) <= Date.now())
        return "expired";
      return null;
    }
    return typeof payment === "string" ? payment : null;
  } catch {
    return null;
  }
}

export type ClosedPaymentStatus = "cancelled" | "expired" | "refunded" | "refund_pending";

/** What the frame shows while it follows a guest back from Stripe. */
export type PaidReturnState =
  /** No saved booking: another browser, or storage the browser blocks. */
  | { status: "unknown" }
  | { status: "processing" | "paid" | "unpaid"; booking: CheckoutReturn }
  /** Expired, cancelled or refunded: nothing to confirm. */
  | { status: "gone"; reason: ClosedPaymentStatus; booking: CheckoutReturn };

// The guest page is asked this many times, over about 45 seconds, before the
// guest is left with the text that the payment is being processed.
export const PAYMENT_CHECKS = 8;

/**
 * Follows the saved booking until the guest page has the payment. `onState`
 * gets every answer; `onPaid` runs once per saved booking, including reloads.
 * Stops when `signal` aborts.
 */
export async function followPaidReturn({
  store,
  slug,
  status,
  signal,
  onState,
  onPaid,
  leftCheckout = false,
  wait = pause,
}: {
  store: CheckoutReturnStore | null;
  slug: string;
  status: (token: string, signal: AbortSignal) => Promise<string | null>;
  signal: AbortSignal;
  onState: (state: PaidReturnState) => void;
  onPaid: (booking: CheckoutReturn) => void;
  leftCheckout?: boolean;
  wait?: (ms: number, signal: AbortSignal) => Promise<void>;
}): Promise<void> {
  const saved = readCheckoutReturn(store, slug);
  if (!saved) return onState({ status: "unknown" });
  for (let check = 1; check <= PAYMENT_CHECKS; check++) {
    const answer = await status(saved.token, signal);
    if (signal.aborted) return;
    if (answer === "paid") {
      onState({ status: "paid", booking: saved });
      // Read again in case this return has already been counted.
      const latest = readCheckoutReturn(store, slug);
      if (latest?.token === saved.token && !latest.reported) {
        markCheckoutReturnReported(store, latest);
        onPaid(saved);
      }
      return;
    }
    if (
      answer === "cancelled" ||
      answer === "expired" ||
      answer === "refunded" ||
      answer === "refund_pending"
    ) {
      clearCheckoutReturn(store);
      return onState({ status: "gone", reason: answer, booking: saved });
    }
    // Leaving Checkout neither cancels the reservation nor confirms a charge.
    if (leftCheckout && answer === "unpaid") return onState({ status: "unpaid", booking: saved });
    if (leftCheckout || (answer !== "pending" && answer !== null))
      return onState({ status: "unknown" });
    onState({ status: "processing", booking: saved });
    if (check < PAYMENT_CHECKS) await wait(check < 3 ? 2000 : 8000, signal);
    if (signal.aborted) return;
  }
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

function write(store: CheckoutReturnStore | null, record: CheckoutReturn) {
  try {
    store?.setItem(KEY, JSON.stringify(record));
  } catch {
    // The return page shows how to check the payment if the browser loses the record.
  }
}
