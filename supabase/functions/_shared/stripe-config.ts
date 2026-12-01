/**
 * Where guest card payments go. A place that has connected its own Stripe
 * account (Stripe Connect) is paid straight into it, with StayBoost's key and
 * the account in the Stripe-Account header. Otherwise one guest-payment
 * merchant, explicitly scoped to a single property, uses StayBoost's own
 * account. Not SaaS billing.
 */
type Env = (name: string) => string | undefined;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SECRET_KEY = /^(?:sk|rk)_(?:live|test)_\S+$/;
const CONNECTED_ACCOUNT_ID = /^acct_[A-Za-z0-9]+$/;

export function normalizeStripeSecret(value: string | undefined): string {
  return value?.trim() ?? "";
}

function stripeEnvironment(env: Env) {
  // Normalize copy/paste padding once, before both validation and actual use.
  return {
    propertyId: env("STRIPE_PROPERTY_ID")?.trim() ?? "",
    secretKey: normalizeStripeSecret(env("STRIPE_SECRET_KEY")),
    webhookSecret: normalizeStripeSecret(env("STRIPE_WEBHOOK_SECRET")),
    paymentMethodConfiguration: env("STRIPE_PAYMENT_METHOD_CONFIGURATION_ID")?.trim() || undefined,
  };
}

function readiness(propertyId: string, config: ReturnType<typeof stripeEnvironment>) {
  const scoped = UUID.test(config.propertyId) && config.propertyId === propertyId;
  const methodConfiguration = config.paymentMethodConfiguration;
  const validMethodConfiguration =
    !methodConfiguration || /^pmc_[a-zA-Z0-9]+$/.test(methodConfiguration);
  return {
    stripeConfigured: scoped && validMethodConfiguration && SECRET_KEY.test(config.secretKey),
    stripeWebhookConfigured: scoped && /^whsec_\S+$/.test(config.webhookSecret),
  };
}

export function stripeReadiness(propertyId: string, env: Env) {
  return readiness(propertyId, stripeEnvironment(env));
}

/**
 * StayBoost's key as a Stripe Connect platform. Connect is only on when the
 * webhook for connected accounts is set up too, so that every payment made on
 * a place's own account also reaches the booking.
 */
export function stripeConnectConfig(env: Env) {
  const secretKey = normalizeStripeSecret(env("STRIPE_SECRET_KEY"));
  const webhookSecret = normalizeStripeSecret(env("STRIPE_CONNECT_WEBHOOK_SECRET"));
  if (!SECRET_KEY.test(secretKey) || !/^whsec_\S+$/.test(webhookSecret)) return null;
  return { secretKey, webhookSecret, livemode: /^(?:sk|rk)_live_/.test(secretKey) };
}

/**
 * The Stripe setup for a place's guest payments. Pass the connected account a
 * booking was paid on, or the one a place has connected, to act on it.
 */
export function stripeConfigForProperty(
  propertyId: string,
  env: Env,
  stripeAccount?: string | null,
) {
  if (stripeAccount) {
    const connect = stripeConnectConfig(env);
    if (!connect || !CONNECTED_ACCOUNT_ID.test(stripeAccount)) return null;
    return {
      propertyId,
      ...connect,
      paymentMethodConfiguration: undefined as string | undefined,
      stripeAccount: stripeAccount as string | null,
    };
  }
  const config = stripeEnvironment(env);
  const ready = readiness(propertyId, config);
  if (!ready.stripeConfigured || !ready.stripeWebhookConfigured) return null;
  return {
    ...config,
    livemode: /^(?:sk|rk)_live_/.test(config.secretKey),
    stripeAccount: null as string | null,
  };
}
