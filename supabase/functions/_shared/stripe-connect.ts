/**
 * Stripe Connect for places that take guest card payments into their own
 * Stripe account. The account gets the full Stripe Dashboard, pays Stripe's
 * fees itself, and Stripe carries any losses (what Stripe used to call a
 * Standard account). StayBoost only creates the charges on it.
 */
import { CONNECTED_ACCOUNT_ID, stripeRequestHeaders } from "./stripe.ts";

export type ConnectAccountState = {
  stripeAccountId: string;
  chargesEnabled: boolean;
  detailsSubmitted: boolean;
  payoutsEnabled: boolean;
};

type StripeAccount = {
  id?: string;
  charges_enabled?: boolean;
  details_submitted?: boolean;
  payouts_enabled?: boolean;
};

async function stripeCall<T>(params: {
  secretKey: string;
  path: string;
  body?: URLSearchParams;
  idempotencyKey?: string;
}): Promise<T> {
  const headers: Record<string, string> = stripeRequestHeaders(params.secretKey);
  if (params.body) headers["Content-Type"] = "application/x-www-form-urlencoded";
  if (params.idempotencyKey) headers["Idempotency-Key"] = params.idempotencyKey;
  const response = await fetch(`https://api.stripe.com${params.path}`, {
    method: params.body ? "POST" : "GET",
    headers,
    body: params.body?.toString(),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error?.message ?? `Stripe svarade ${response.status}`);
  return data as T;
}

export function accountState(account: StripeAccount): ConnectAccountState {
  if (!account.id || !CONNECTED_ACCOUNT_ID.test(account.id))
    throw new Error("Stripe-svar saknade konto");
  return {
    stripeAccountId: account.id,
    chargesEnabled: account.charges_enabled === true,
    detailsSubmitted: account.details_submitted === true,
    payoutsEnabled: account.payouts_enabled === true,
  };
}

/** The form body for a new connected account; prefilled so onboarding asks less. */
export function connectedAccountBody(params: {
  propertyId: string;
  ownerId: string;
  email?: string | null;
  businessName?: string | null;
}) {
  const body = new URLSearchParams();
  body.set("controller[stripe_dashboard][type]", "full");
  body.set("controller[fees][payer]", "account");
  body.set("controller[losses][payments]", "stripe");
  body.set("controller[requirement_collection]", "stripe");
  if (params.email) body.set("email", params.email);
  if (params.businessName) body.set("business_profile[name]", params.businessName);
  body.set("metadata[product]", "stayboost");
  body.set("metadata[property_id]", params.propertyId);
  body.set("metadata[owner_id]", params.ownerId);
  return body;
}

/**
 * Creates the place's account. The Idempotency-Key is per place, so a retry
 * after a lost response gets the same account rather than a second one.
 */
export async function createConnectedAccount(params: {
  secretKey: string;
  propertyId: string;
  ownerId: string;
  email?: string | null;
  businessName?: string | null;
}): Promise<ConnectAccountState> {
  return accountState(
    await stripeCall<StripeAccount>({
      secretKey: params.secretKey,
      path: "/v1/accounts",
      body: connectedAccountBody(params),
      idempotencyKey: `stayboost-connect-account-${params.propertyId}`,
    }),
  );
}

/** The account as it is now; webhooks can arrive out of order. */
export async function retrieveConnectedAccount(
  secretKey: string,
  accountId: string,
): Promise<ConnectAccountState> {
  if (!CONNECTED_ACCOUNT_ID.test(accountId)) throw new Error("invalid_stripe_account");
  return accountState(
    await stripeCall<StripeAccount>({ secretKey, path: `/v1/accounts/${accountId}` }),
  );
}

/** A one-time link to Stripe's own onboarding. Never send it outside the app. */
export async function createOnboardingLink(params: {
  secretKey: string;
  accountId: string;
  refreshUrl: string;
  returnUrl: string;
}): Promise<string> {
  if (!CONNECTED_ACCOUNT_ID.test(params.accountId)) throw new Error("invalid_stripe_account");
  const body = new URLSearchParams();
  body.set("account", params.accountId);
  body.set("type", "account_onboarding");
  body.set("refresh_url", params.refreshUrl);
  body.set("return_url", params.returnUrl);
  // Ask for everything at once, so payouts do not stop later for more details.
  body.set("collection_options[fields]", "eventually_due");
  const link = await stripeCall<{ url?: string }>({
    secretKey: params.secretKey,
    path: "/v1/account_links",
    body,
  });
  let url: URL;
  try {
    url = new URL(link.url ?? "");
  } catch {
    throw new Error("Stripe-svar saknade länk");
  }
  if (url.protocol !== "https:" || !url.hostname.endsWith(".stripe.com"))
    throw new Error("Stripe-svar saknade länk");
  return url.href;
}

const CLIENT_ID = /^ca_[A-Za-z0-9]+$/;

/** StayBoost's Connect client id, needed to link an existing account; null when not set. */
export function connectClientId(value: string | undefined): string | null {
  const id = (value ?? "").trim();
  return CLIENT_ID.test(id) ? id : null;
}

/** 32 random bytes as hex, for one-time states and tokens. */
export function randomToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Stripe's page where the owner signs in and approves StayBoost on a Stripe
 * account they already have (Stripe Connect OAuth). The prefilled details are
 * only used if they have to create an account after all.
 */
export function oauthAuthorizeUrl(params: {
  clientId: string;
  state: string;
  redirectUri: string;
  email?: string | null;
  businessName?: string | null;
}): string {
  const url = new URL("https://connect.stripe.com/oauth/authorize");
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", params.clientId);
  url.searchParams.set("scope", "read_write");
  url.searchParams.set("state", params.state);
  url.searchParams.set("redirect_uri", params.redirectUri);
  if (params.email) url.searchParams.set("stripe_user[email]", params.email);
  if (params.businessName) url.searchParams.set("stripe_user[business_name]", params.businessName);
  url.searchParams.set("stripe_user[country]", "SE");
  url.searchParams.set("stripe_user[currency]", "sek");
  return url.href;
}

/**
 * Turns Stripe's one-time code into the linked account's id. Stripe revokes
 * the link when a code is used twice, so call this exactly once per code.
 */
export async function exchangeOAuthCode(
  secretKey: string,
  code: string,
): Promise<{ stripeAccountId: string; livemode: boolean }> {
  if (!/^ac_[A-Za-z0-9]+$/.test(code)) throw new Error("invalid_oauth_code");
  const response = await fetch("https://connect.stripe.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      client_secret: secretKey,
    }).toString(),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(data?.error_description ?? data?.error ?? `Stripe svarade ${response.status}`);
  if (
    typeof data?.stripe_user_id !== "string" ||
    !CONNECTED_ACCOUNT_ID.test(data.stripe_user_id) ||
    typeof data.livemode !== "boolean" ||
    data.scope !== "read_write"
  )
    throw new Error("Stripe-svar saknade konto");
  return { stripeAccountId: data.stripe_user_id, livemode: data.livemode };
}
