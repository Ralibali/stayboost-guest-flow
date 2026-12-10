# StayBoost: fakta för publika sidor

Kontrollerat mot `main` den 10 december 2026, commit
`a422b43e633f6a09543ad49ec8a0e5f5c74c4e47`. Läs den aktuella källan igen innan
en uppgift ändras. Den här filen beskriver erbjudandet i koden och är inte ett
besked om att betalningar eller externa integrationer har verifierats i drift.

## Erbjudande och pris

| Uppgift                   | Verifierat innehåll                                                                                                              | Källa                                                                                                         |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Produkt och företag       | StayBoost, en tjänst från Aurora Media AB för små boenden som glamping, stugor och B&B                                           | [Startsidan](../../src/routes/index.tsx), [villkor](../../src/routes/villkor.tsx)                             |
| Bokningssystem, nya avtal | 199 kr/månad eller 1 990 kr/år, exklusive moms                                                                                   | [`amountForPlan`](../../supabase/functions/_shared/saas-stripe.ts)                                            |
| Allt i ett, nya avtal     | 499 kr/månad eller 4 990 kr/år, exklusive moms                                                                                   | [`amountForPlan`](../../supabase/functions/_shared/saas-stripe.ts)                                            |
| Äldre abonnemang          | Behåller sitt avtalade pris och sina SMS-villkor                                                                                 | [Villkor](../../src/routes/villkor.tsx), [prisidentifiering](../../supabase/functions/_shared/saas-stripe.ts) |
| SMS                       | Frivilligt tillval för Bokningssystem: 2 kr exklusive moms per bekräftat levererat SMS efter aktivering. Ingår i Allt i ett      | [Villkor](../../src/routes/villkor.tsx), [driftsättning](../../DEPLOY.md)                                     |
| Betalavgifter             | Betalleverantörens avgifter tillkommer                                                                                           | [Prisavsnitt och FAQ](../../src/routes/index.tsx), [villkor](../../src/routes/villkor.tsx)                    |
| Provperiod                | 30 dagar för en ny anläggning. Inga kortuppgifter vid registrering. Utan valt abonnemang pausas nya bokningar efter provperioden | [Villkor](../../src/routes/villkor.tsx), [åtkomstregler](../../supabase/functions/_shared/billing-access.ts)  |
| Uppsägning                | Gäller från nästa faktureringsperiod. Redan betald period återbetalas inte                                                       | [Villkor, avsnitt 5](../../src/routes/villkor.tsx)                                                            |

Visa pris från `amountForPlan` i publika komponenter i stället för att lägga in
en separat siffra. Ett månadspris ska inte användas som om det vore en total
årskostnad. Beskriv alltid om moms och betalavgifter ingår.

## Funktioner och gränser

- Gästens bokning sker i webbläsaren, med datum, boende och tillval. Kortbetalning
  öppnar Stripe Checkout. Se [FAQ](../../src/components/landing/FAQ.tsx).
- Produktdemon använder exempeldata. En anläggning behöver ställa in och
  kontrollera sin egen bokningssida innan den öppnas. Se
  [startsidan](../../src/routes/index.tsx) och [driftsättningsguiden](../../DEPLOY.md).
- iCal för över kalenderinformation och är inte en fullständig kanalhanterare
  för Booking.com eller Airbnb. Lova inte realtidssynk. Se
  [FAQ](../../src/components/landing/FAQ.tsx) och [kanalguiden](../channex-setup.md).
- Bergs Slussar Glamping är vår egen verksamhet. Beskriv inte den som en
  oberoende kundreferens. Se [startsidan](../../src/routes/index.tsx).

## Offentliga adresser

| Besökarens nästa steg            | Adress                                 |
| -------------------------------- | -------------------------------------- |
| Pris och planernas innehåll      | https://stayboost.se/#pris             |
| Prova utan konto med exempeldata | https://stayboost.se/produkten         |
| Registrera konto                 | https://stayboost.se/app/login?mode=up |
| Abonnemangsvillkor               | https://stayboost.se/villkor           |
| Kontakt                          | info@auroramedia.se                    |

## Publicering

Den här innehållsändringen kräver endast frontendpublicering. Kör inga
databasmigrationer, betalningsanrop eller ändringar av driftflaggor för den.
Följ `DEPLOY.md` separat om betalflöden eller integrationer ska ändras.
