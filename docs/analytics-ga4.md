# Google Analytics 4

Current provider: Google Analytics 4. This replaces the previous Plausible integration.

- Measurement ID: `G-7VM7W21VH9`.
- Production hosts: stayboost.se, www.stayboost.se.
- Consent storage key: `stayboost_ga4_consent_v1`.
- No GA4 library or events before analytics consent. Refused events are not buffered or replayed.
- SPA pageviews are sent exactly once by `ga4Runtime.ts`. Enhanced measurement is disabled in the GA4 web stream.
- Existing business-event helpers keep their public names for compatibility; the transport converts event names to lower_snake_case (for example `Form Submitted` → `form_submitted`).
- Private routes, query strings, fragments, personal identifiers and unsafe event properties are filtered. Download tracking sends the file extension only.
- Google Signals and advertising personalization are disabled for GA4. Existing Ads conversion code, where present, has its own marketing consent.
- A persistent Cookieinställningar button allows visitors to change or withdraw their choice.
- Old Plausible setup documents are historical; do not reinstall that tracker or re-enable automatic GA4 pageviews on top of this transport.

## Owner acquisition funnel

The observed self-service sequence is:

`cta_clicked` (`cta=prova_gratis`) → `owner_signup_succeeded` → `property_onboarding_succeeded` → `subscription_checkout_opened`.

The three owner milestones use `src/lib/owner-funnel.ts` and the existing consent-gated transport:

| Event                           | Success condition                                                                                                                                                    | Allowed event-specific fields                                                          |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `owner_signup_succeeded`        | Auth returns a user after a successful sign-up. Obfuscated existing-user responses with no identities are excluded. Email confirmation may still be pending.         | None                                                                                   |
| `property_onboarding_succeeded` | `complete_owner_onboarding` succeeds and returns the property. Failed or empty responses do not count.                                                               | None                                                                                   |
| `subscription_checkout_opened`  | The billing endpoint returns a validated URL on `checkout.stripe.com`, immediately before navigation. Opening the existing customer's billing portal does not count. | `plan`: `booking` or `all`; `interval`: `month` or `year`. Unknown values are omitted. |

All three events use `/internal` as their sanitized page location and title. Private pageviews under `/app`, `/g` and `/admin` remain excluded. Do not send names, email addresses, phone numbers, user IDs, property IDs, tokens, checkout URLs or form contents. The helpers select their allowed fields explicitly instead of forwarding account, property or billing responses.

Checkout navigation continues immediately without analytics consent. With consent, the existing transport waits for its event callback or a maximum of 750 ms before continuing. Analytics availability cannot require the owner to accept statistics to reach Stripe.

## Revenue measurement

Use the sequence above to locate observed drop-off between the landing CTA, account creation, property setup and Checkout. A Checkout opening is an intent milestone; a saved card or a subscription still in its trial is not a first payment. No owner milestone emits `purchase`, a monetary `value` or a payment-success claim.

Determine the first actually paid subscription from verified billing/Stripe payment records, separately from these browser events. Keep first payments distinct from renewals, and use billing records for business totals and revenue. This instrumentation does not add a server-to-GA4 payment event or a customer/campaign attribution schema.

GA4 only observes visitors who consent on an allowed production host. Declined, withdrawn or blocked analytics is not buffered for later replay. Different browsers, devices and repeated Checkout openings also affect the observed sequence. These event counts describe the consented funnel, not the total number of accounts, paying customers or payments.

Reference: [Google SPA measurement](https://developers.google.com/analytics/devguides/collection/ga4/single-page-applications), [Google cookie reference](https://support.google.com/analytics/answer/11397207).

Validation: production build plus existing event-helper tests and common runtime tests where a browser test environment is available. The common runtime tests cover consent, single SPA pageviews, URL/parameter redaction, withdrawal and callback fallback. Owner-funnel, signup, onboarding and billing tests cover successful milestones, rejected/unsafe responses, private-data filtering and bounded Checkout navigation. Live delivery is verified separately after publication.
