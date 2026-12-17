# Stripe guest payments

Guest bookings use Stripe-hosted Checkout for one-time, full-price SEK payments. The server calculates the amount and keeps inventory reserved for 31 minutes. The success URL never marks a booking paid; signed Stripe events do that. SaaS subscription billing and guest payments currently share `STRIPE_SECRET_KEY`. Each event destination has its own signing secret. Changing the shared key can affect every flow.

## Server configuration

Store these in Supabase Edge Function secrets, never in client code:

- `STRIPE_SECRET_KEY`: a restricted `rk_live_...` or sandbox `rk_test_...` key. The legacy `sk_...` format remains supported. Required operations are Checkout Session create/retrieve/expire and Refund create/retrieve. Validate restricted permissions for inline `price_data` in a sandbox.
- `STRIPE_WEBHOOK_SECRET`: the signing secret for this guest-payment endpoint and environment.
- `STRIPE_PROPERTY_ID`: the exact UUID of the property whose merchant account receives these payments. Missing or mismatched scope disables guest Stripe. Another property must have its own account routing before it can use Stripe.
- `PUBLIC_APP_URL`: the trusted public application origin, normally `https://stayboost.se`. Checkout does not derive return URLs from the caller's Origin header.
- `STRIPE_PAYMENT_METHOD_CONFIGURATION_ID` (optional): a validated `pmc_...` identifier for this integration's own payment methods. Without it Stripe uses the merchant's default configuration.

Use immediate payment methods for launch. Configure them in Stripe, preferably through a dedicated Payment Method Configuration so the merchant's other integrations are unaffected. The code uses dynamic payment methods and disables adaptive currency conversion to preserve the server's quoted SEK amount. It does not add Stripe Tax or change existing included-VAT prices.

Configuration presence is not proof that the key, permissions, webhook delivery or payment methods work. The owner-only readiness response exposes booleans for the requested property, never credentials.

## Webhook for the platform’s own property

Register `/functions/v1/stripe-webhook` on the project's Supabase origin with `verify_jwt=false`. The handler verifies the raw-body signature, accepts rotating `v1` signatures, and rejects mismatched live/test or Connect-account events. Configure these events:

- `checkout.session.completed`
- `checkout.session.async_payment_succeeded`
- `checkout.session.async_payment_failed`
- `checkout.session.expired`
- `refund.created`
- `refund.updated`
- `refund.failed`

A completed but unpaid session remains pending. Asynchronous failure or expiration releases the reservation. A verified paid event must match the stored session, booking reference, payment reference, currency and exact amount. A payment that succeeds after the hold expires, or after cancellation wins, becomes `refund_pending` without reopening dates. The signed event time distinguishes actual late payment from webhook transport delay. Late funds require the owner's refund action; this webhook does not send money or guest messages automatically.

Refunds use a stable idempotency key. Pending/failed provider refunds remain actionable; only a succeeded refund is marked refunded. Retried or out-of-order notifications cannot overwrite a newer payment state. Property scope is checked before owner refund or Checkout-expiration requests and remains in every payment-store read/write predicate.

## Connecting another property

The owner signs in to StayBoost and goes to [Inställningar → Betalning](https://stayboost.se/app/installningar#betalning). **Koppla Stripe** starts Stripe-hosted onboarding for an account associated with that property. This flow creates a connected account on the first attempt. Resuming requests a fresh link for the same account. Only the authenticated property owner can request the link. Do not send onboarding links, bank details or API keys through support.

### Platform setup

1. Configure Stripe Connect and hosted onboarding for the platform. The connected business uses a full Stripe Dashboard, pays Stripe fees and receives direct charges. Stripe handles requirement collection and payment loss liability under the configured controller model.
2. Check the restricted key’s access separately for platform and connected-account requests. The platform creates and retrieves connected accounts and creates account links. On behalf of the connected business it creates, retrieves and expires Checkout Sessions and creates and retrieves refunds. No bank payout API calls are needed for this integration.
3. Configure an event destination for **connected accounts** at `/functions/v1/stripe-connect-webhook` on the Supabase project origin. Subscribe to the seven Checkout and refund events above plus `account.updated` and `account.application.deauthorized`. Store this destination’s signing secret in the matching environment as `STRIPE_CONNECT_WEBHOOK_SECRET`. Preserve the existing guest and subscription secrets and `STRIPE_PROPERTY_ID`.
4. Check the two deployed functions. `stripe-connect` requires a signed-in owner. `stripe-connect-webhook` verifies Stripe’s signature on the raw request, checks the mode, and matches the event account to the booking. Never point a sandbox key at the shared production configuration. Connect status and payout capability are not live settlement evidence.

### Verify with a separate sandbox property

- Open the payment settings. The button indicates the server recognizes the key and webhook secret format. Exercise both initial setup and link renewal in the sandbox to check permissions.
- Complete Stripe’s hosted steps. Check account status after returning. Only `charges_enabled` allows card payments. Verify `payouts_enabled` separately before announcing that bank payouts work.
- Check that a guest Checkout belongs to the property’s connected account. Verify a signed test payment, expiration, and refund. An event from another account must leave the booking unchanged.
- Verify that the existing property still uses its configured account when no Connect mapping exists, and that another unconnected owner cannot use it. Once a Connect mapping exists, a disablement, lookup failure or mode mismatch must never redirect new payments to the legacy merchant. Leave card payments pending until the mapping is repaired. Do not change existing property mappings.
- Complete the [isolated provider acceptance checklist](stripe-connect-verification-2026-12-17.md), including two test hosts and simulated payout outcomes.

See [Stripe-hosted onboarding](https://docs.stripe.com/connect/standard-accounts), [direct charges](https://docs.stripe.com/connect/direct-charges) and [Connect webhooks](https://docs.stripe.com/connect/webhooks).

## Release verification

Deploy the changed guest functions (`booking-engine`, `booking-import`, `payment-action`, `stripe-webhook`, `stripe-refund`) with their shared dependencies and existing JWT settings. No additional database migration is required for these code changes, but `20261201230000_stripe_connect.sql` must already be applied before deployment. The reusable signature verifier is also imported by `saas-stripe-webhook`; its signature-rotation improvement does not alter subscription configuration or billing operations.

Before enabling public sales, verify a dedicated sandbox Checkout, authenticated payment/refund handling, and signed webhook delivery against the deployed release. Keep live customer payments separate from synthetic local handler tests. No live payment is created by the automated test suite.

References: [Checkout fulfillment](https://docs.stripe.com/checkout/fulfillment?payment-ui=stripe-hosted), [webhook signatures and retries](https://docs.stripe.com/webhooks), [restricted API keys](https://docs.stripe.com/keys/restricted-api-keys), [Supabase function configuration](https://supabase.com/docs/guides/functions/function-configuration).
