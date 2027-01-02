# Öppna StayBoost för andra anläggningar

Bocka av listan innan du marknadsför brett. Prova aldrig mot Bergs Slussar Glamping.

## 1. Avtal

- [ ] Du kan stå för allt i `/dpa`: sekretess, återställning och avtal med Supabase, Cloudflare, Resend, Brevo, 46elks och Lovable.
- [ ] En jurist har läst `/dpa` och `/villkor`.
- [ ] Ett nytt provkonto har `terms_version` och `dpa_version` i användarens metadata i Supabase.

Höj `TERMS_VERSION` i `src/routes/app/login.tsx` när du ändrar villkoren eller biträdesavtalet i sak.

## 2. Kortbetalning på kundens eget Stripe-konto

Utan `STRIPE_CONNECT_WEBHOOK_SECRET` stänger servern av anslutningen. Kunden kan då inte ta emot kort, men inga betalningar går fel.

1. Slå på Connect i Stripe och fyll i plattformens profil.
2. Publicera funktionerna från samma version: `stripe-connect`, `stripe-connect-webhook`, `stripe-webhook`, `stripe-refund`, `payment-action`, `booking-engine` och `guest-page`.
3. Skapa webhooken enligt [DEPLOY.md, steg 6 C](../DEPLOY.md). Välj händelser från **anslutna konton**.
4. Spara signeringsnyckeln som `STRIPE_CONNECT_WEBHOOK_SECRET` i Supabase.
5. Gör proven i [verifieringslistan](stripe-connect-verification-2026-12-17.md) i en Stripe-sandbox med ett eget Supabase-projekt.

- [ ] Två provanläggningar har tagit emot var sin betalning på rätt konto.
- [ ] Nekat kort, avbrutet köp, avbokning och återbetalning ger rätt status.
- [ ] Samma händelse två gånger ändrar inget andra gången.

## 3. Abonnemang

- [ ] Ett provkonto kan välja plan, betala, byta kort och säga upp.
- [ ] Bokningssidan pausar när provtiden är slut och öppnar igen efter betalning.

## 4. Återställning

- [ ] Supabase visar en säkerhetskopia från det senaste dygnet under **Database → Backups**.
- [ ] Du har återställt en kopia till ett **nytt** projekt, aldrig över det skarpa.
- [ ] Antalet rader i `properties`, `units`, `bookings` och `booking_addons` stämmer med kopians tidpunkt.
- [ ] Provprojektet har inga nycklar för mejl, sms eller Stripe, och inga schemalagda jobb kör.
- [ ] Bilder i Storage har en egen kopia. Databaskopian innehåller inte filerna.
- [ ] Datum, tidsåtgång och resultat står nedan. Radera sedan provprojektet.

| Datum | Kopia från | Tid | Resultat |
| ----- | ---------- | --- | -------- |

## 5. Kalendersynk

- [ ] En stängd natt i StayBoost syns i Booking.com och Airbnb.
- [ ] En stängd natt i Booking.com och Airbnb syns i StayBoost.
- [ ] Natten blir ledig igen på alla ställen när du öppnar den.

## 6. Första kunderna

- [ ] Två till tre anläggningar har egna konton och riktiga, betalda bokningar.
- [ ] Deras gäster har fått bekräftelsen via mejl.
