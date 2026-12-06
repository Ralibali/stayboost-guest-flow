import {
  createSaasCheckout,
  amountForPlan,
  OPTIONAL_SMS_TERMS,
  expireSaasCheckout,
  listOwnerSaasCheckouts,
  listOwnerSaasSubscriptions,
  retrieveSaasCheckout,
  retrieveSaasSubscription,
  saasCheckoutBody,
  type SaasCheckoutChoice,
  type SaasCheckoutSession,
} from "./saas-stripe.ts";

export type SaasCheckoutAttempt = {
  owner_id: string;
  attempt_id: string;
  stripe_customer_id: string;
  request_body: string;
  expires_at: string;
  stripe_session_id: string | null;
};

export type SaasCheckoutDraft = Omit<SaasCheckoutAttempt, "stripe_session_id">;

export interface SaasCheckoutStore {
  claim(
    draft: SaasCheckoutDraft,
    previous?: { attemptId: string; closedSessionId: string | null },
  ): Promise<SaasCheckoutAttempt>;
  bind(ownerId: string, attemptId: string, sessionId: string): Promise<boolean>;
  current(ownerId: string, attemptId: string): Promise<boolean>;
}

export class SaasCheckoutError extends Error {
  constructor(readonly code: "already_subscribed" | "checkout_changed" | "checkout_unavailable") {
    super(code);
  }
}

const liveStatuses = new Set(["trialing", "active", "past_due", "unpaid", "paused", "incomplete"]);
const terminalStatuses = new Set(["canceled", "incomplete_expired"]);

function id(value: string | { id?: string } | null | undefined) {
  return typeof value === "string" ? value : value?.id;
}

function owned(session: SaasCheckoutSession, choice: SaasCheckoutChoice) {
  if (
    !session?.id ||
    session.mode !== "subscription" ||
    id(session.customer) !== choice.customerId ||
    session.client_reference_id !== choice.ownerId ||
    session.metadata?.owner_id !== choice.ownerId ||
    session.metadata?.product !== "stayboost"
  )
    throw new SaasCheckoutError("checkout_unavailable");
  return session;
}

function sameChoice(attempt: SaasCheckoutAttempt, choice: SaasCheckoutChoice) {
  const body = new URLSearchParams(attempt.request_body);
  const smsTerms = choice.plan === "booking" ? OPTIONAL_SMS_TERMS : null;
  return (
    body.get("subscription_data[metadata][sms_terms]") === smsTerms &&
    body.get("metadata[plan]") === choice.plan &&
    body.get("metadata[plan_interval]") === choice.interval &&
    (body.get("metadata[trial_end]") ?? "") === (choice.trialEndUnix?.toString() ?? "") &&
    body.get("line_items[0][price_data][unit_amount]") ===
      String(amountForPlan(choice.plan, choice.interval)) &&
    body.get("line_items[0][tax_rates][0]") === choice.taxRateId &&
    body.get("success_url") === choice.successUrl &&
    body.get("cancel_url") === choice.cancelUrl
  );
}

function draft(choice: SaasCheckoutChoice): SaasCheckoutDraft {
  const attemptId = crypto.randomUUID();
  // Less than Stripe's minimum idempotency retention; frozen expiry also fences
  // a worker waking after that key has been pruned.
  const now = Math.floor(Date.now() / 1000);
  const defaultExpiry = now + 23 * 3600;
  // An unsubmitted form cannot start a subscription at a past billing anchor.
  // Limit its lifetime around trial end, allowing Stripe's 30-minute minimum.
  const expiresAt = choice.trialEndUnix
    ? Math.min(defaultExpiry, Math.max(now + 31 * 60, choice.trialEndUnix))
    : defaultExpiry;
  return {
    owner_id: choice.ownerId,
    attempt_id: attemptId,
    stripe_customer_id: choice.customerId,
    request_body: saasCheckoutBody(choice, attemptId, expiresAt),
    expires_at: new Date(expiresAt * 1000).toISOString(),
  };
}

/** Durable attempts, not a process-local lock, serialize plan and interval changes. */
export async function startSaasCheckout(
  secretKey: string,
  choice: SaasCheckoutChoice,
  store: SaasCheckoutStore,
): Promise<{ url: string; reused: boolean }> {
  const stripeScope = { secretKey, ownerId: choice.ownerId, customerId: choice.customerId };
  const noSubscription = async () => {
    const subscriptions = await listOwnerSaasSubscriptions(stripeScope);
    if (subscriptions.some((subscription) => liveStatuses.has(subscription.status))) {
      throw new SaasCheckoutError("already_subscribed");
    }
  };
  const current = async (attempt: SaasCheckoutAttempt) => {
    if (!(await store.current(choice.ownerId, attempt.attempt_id))) {
      throw new SaasCheckoutError("checkout_changed");
    }
  };
  const validateAttempt = (attempt: SaasCheckoutAttempt) => {
    const body = new URLSearchParams(attempt.request_body);
    if (
      attempt.owner_id !== choice.ownerId ||
      attempt.stripe_customer_id !== choice.customerId ||
      body.get("customer") !== choice.customerId ||
      body.get("metadata[owner_id]") !== choice.ownerId ||
      body.get("metadata[checkout_attempt]") !== attempt.attempt_id ||
      Number(body.get("expires_at")) * 1000 !== Date.parse(attempt.expires_at)
    ) {
      throw new SaasCheckoutError("checkout_unavailable");
    }
  };
  const closed = async (session: SaasCheckoutSession): Promise<SaasCheckoutSession> => {
    owned(session, choice);
    if (session.status === "open") {
      try {
        session = owned(await expireSaasCheckout(secretKey, session.id), choice);
      } catch {
        // A payment may have won the race, or another request expired it. A
        // network failure is safe only when a fresh read proves it is closed.
        session = owned(await retrieveSaasCheckout(secretKey, session.id), choice);
      }
    }
    if (session.status === "expired") return session;
    if (session.status === "complete" && id(session.subscription)) {
      const subscription = await retrieveSaasSubscription(secretKey, id(session.subscription)!);
      if (
        subscription.id !== id(session.subscription) ||
        id(subscription.customer) !== choice.customerId ||
        subscription.metadata?.owner_id !== choice.ownerId ||
        subscription.metadata?.product !== "stayboost"
      ) {
        throw new SaasCheckoutError("checkout_unavailable");
      }
      // An owner whose previous subscription ended can subscribe again. A
      // completed Checkout itself is never payable for a second subscription.
      if (terminalStatuses.has(subscription.status)) return session;
      throw new SaasCheckoutError("already_subscribed");
    }
    throw new SaasCheckoutError("checkout_unavailable");
  };
  const resolve = async (attempt: SaasCheckoutAttempt): Promise<SaasCheckoutSession | null> => {
    validateAttempt(attempt);
    await current(attempt);
    let session: SaasCheckoutSession | null = null;
    if (attempt.stripe_session_id) {
      session = owned(await retrieveSaasCheckout(secretKey, attempt.stripe_session_id), choice);
    } else {
      const sessions = await listOwnerSaasCheckouts(stripeScope);
      const matches = sessions.filter(
        (candidate) => candidate.metadata?.checkout_attempt === attempt.attempt_id,
      );
      if (matches.length > 1) throw new SaasCheckoutError("checkout_unavailable");
      session = matches[0] ?? null;
      if (!session) {
        // No session was created, and no delayed worker can create one with an
        // expiry in the past. This is the only way to replace an unbound attempt.
        if (Date.parse(attempt.expires_at) <= Date.now()) return null;
        session = owned(
          await createSaasCheckout({
            secretKey,
            attemptId: attempt.attempt_id,
            requestBody: attempt.request_body,
          }),
          choice,
        );
      }
      if (!(await store.bind(choice.ownerId, attempt.attempt_id, session.id))) {
        throw new SaasCheckoutError("checkout_changed");
      }
      // An idempotent create returns its original response, even if a later
      // request expired the session. Only this read decides whether it is open.
      session = owned(await retrieveSaasCheckout(secretKey, session.id), choice);
    }
    if (
      session.id !== (attempt.stripe_session_id ?? session.id) ||
      session.metadata?.checkout_attempt !== attempt.attempt_id
    ) {
      throw new SaasCheckoutError("checkout_unavailable");
    }
    return session;
  };

  await noSubscription();
  const proposed = draft(choice);
  let attempt = await store.claim(proposed);
  validateAttempt(attempt);

  // Adopt the safe protocol before issuing any new URL. Every older open
  // owner session is closed, including different plans and later list pages.
  const priorSessions = await listOwnerSaasCheckouts(stripeScope);
  for (const session of priorSessions) {
    if (
      session.metadata?.checkout_attempt === attempt.attempt_id ||
      !["open", "complete"].includes(session.status ?? "")
    )
      continue;
    await current(attempt);
    await closed(session);
  }
  await noSubscription();

  let session = await resolve(attempt);
  let reused = attempt.attempt_id !== proposed.attempt_id;
  if (!sameChoice(attempt, choice) || session?.status !== "open") {
    if (session) session = await closed(session);
    await current(attempt);
    await noSubscription();
    const replacement = draft(choice);
    const next = await store.claim(replacement, {
      attemptId: attempt.attempt_id,
      closedSessionId: session?.id ?? null,
    });
    if (next.attempt_id !== replacement.attempt_id) throw new SaasCheckoutError("checkout_changed");
    attempt = next;
    reused = false;
    session = await resolve(attempt);
  }
  await current(attempt);
  if (session?.status !== "open" || !session.url)
    throw new SaasCheckoutError("checkout_unavailable");
  const url = new URL(session.url);
  if (url.origin !== "https://checkout.stripe.com" || url.username || url.password) {
    throw new SaasCheckoutError("checkout_unavailable");
  }
  return { url: url.href, reused };
}
