# Driftflöde till anläggningens egna verktyg

`operations-feed` ersätter den manuella Sirvoy-exporten som anläggningens egna
verktyg (städschema, frukostleveranser och ankomstmeddelanden på
goglampingsweden.se) byggdes på. Flödet är skrivskyddat, server-till-server och
gäller exakt en anläggning.

## Konfiguration (Supabase Edge secrets)

| Hemlighet                       | Värde                                                                 |
| ------------------------------- | --------------------------------------------------------------------- |
| `OPERATIONS_FEED_TOKEN`         | Slumpa minst 32 tecken, t.ex. `openssl rand -hex 32`. Samma värde som mottagarens `STAYBOOST_FEED_TOKEN`. |
| `OPERATIONS_FEED_PROPERTY_SLUG` | Anläggningens slug, samma som i bokningslänken (`anlaggning-c96440`).  |

Saknas något värde svarar funktionen `503 feed_not_configured`. Byts slugen
stängs flödet i stället för att visa en annan anläggning. Deploya funktionen med
`supabase functions deploy operations-feed`; `verify_jwt=false` följer med från
`supabase/config.toml` eftersom token kontrolleras i funktionen.

## Anrop

```
GET <SUPABASE_URL>/functions/v1/operations-feed?from=YYYY-MM-DD&to=YYYY-MM-DD
Authorization: Bearer <OPERATIONS_FEED_TOKEN>
```

Utan datum gäller 30 dagar bakåt till 400 dagar framåt (högst 800 dagar).
Svaret har `Cache-Control: no-store` och inga CORS-rubriker; webbläsare ska
aldrig anropa flödet.

## Innehåll (version 1)

- `units`: id, namn och `externalRef` (Sirvoys Room ID för flyttade tält).
- `bookings`: bekräftade och avbokade vistelser som överlappar fönstret.
  - `reference`: Sirvoys bokningsnummer för flyttade vistelser (delas av alla
    tält i samma bokning), annars `SB-` och de tio första hex-tecknen i id:t.
  - `status`, `stayStatus`, datum, `nights`, `adults`, `childrenAges`, `guests`.
  - `guest`: namn, e-post, telefon och bokningsspråk.
  - `payment`: status, metod och belopp i hela kronor. `pending` betyder att
    betalningen pågår och vistelsen ännu inte ska planeras.
  - `addons`: namn, antal, prismodell, leveransplan och leveransdagar. Dagar
    flyttade av ägaren i **Arbete** följer med.
  - `internalNotes`: interna anteckningar.

Flödet innehåller aldrig gästsidans token, Stripe-id:n eller koder. En vistelse
som försvinner ur flödet ska granskas av mottagaren, inte tolkas som avbokad.
Ett databasfel ger `503` i stället för ett ofullständigt svar.
