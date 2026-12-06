# StayBoost: säljsida, bokning och kundadmin

Ändringen gör vägen från första besök till färdig bokning tydligare och förenklar kundens dagliga arbete. Tre separata, färdigställda Juice-förslag har omsatts i den befintliga applikationen.

## Förhandsbilder

Bilderna visar den kompilerade applikationen. Bokning och admin använder uttryckligen märkt lokal exempeldata; inga riktiga gäster, bokningar eller betalningar ingår.

### Säljsidan

![Säljsidans första vy](previews/stayboost-sales.png)

### Gästens bokning

![Bokningens prisöversikt och kontaktuppgifter med exempeldata](previews/stayboost-booking.png)

### Kundens admin

![Översikt med lokal exempeldata](previews/stayboost-admin.png)

## Viktiga beteenden att granska

- **Säljsidan:** bokningssystemet och kostnadsfri provperiod kommer först. Bokningsexempel, produktvyer, abonnemang och genomgång har tydliga nästa steg. Kalkylatorn visar en egen kalkyl utifrån angivna antaganden, inklusive abonnemangskostnad.
- **Priser och bevis:** nuvarande faktureringspriser används som gemensam källa: 199 kr/mån för bokning och 499 kr/mån för allt i ett vid nyteckning. I Bokningssystem är sms ett frivilligt tillval för 2 kr per levererat sms exklusive moms. Det separata merförsäljningserbjudandet på 2 % leder till en genomgång för avtal och aktivering, eftersom det saknar en egen automatiserad abonnemangskassa. Moms och betalavgifter förklaras. StayBoost-statistik och Sirvoy-underlag hålls åtskilda och lagrad statistik dateras.
- **Gästbokningen:** tydliga steg, totalpris för hela vistelsen på tillval, öppnad prisuppdelning i mobil och borttagning av tillval utan förlorade kontaktuppgifter. Val och inskickning låses under pågående betalningsförfrågan.
- **Tillbaka från betalning:** avbruten Stripe-betalning återgår till samma befintliga bokning med dess token och språk. Detta gäller även glamping. Gästen kan fortsätta utan att försöka boka om sina redan reserverade datum.
- **Kundens profil:** logotyp, knappfärg, rubriker, dolda/frivilliga/obligatoriska fält, egna frågor, tillvalsplacering och fem språk bevaras. Inbäddningens storleks- och knappkommunikation är kvar.
- **Admin:** dagliga ankomster, avresor och incheckade gäster samlas med verkliga åtgärder. Länkar öppnar rätt bokning. Sökning håller gästuppgifter utanför URL:en. Fördröjda svar från tidigare konto eller anläggning ignoreras.
- **Fel och tomma lägen:** misslyckade hämtningar visas som fel med möjlighet att försöka igen. Frivilliga kontaktfält ger inte falska varningar. En misslyckad statusändring döljer inte resten av dagens arbete.
- **Registrering och start:** skydd mot dubbla anrop, tydliga nätverksfel, separat besked om e-postbekräftelse och en startguide med direktlänkar till nästa inställning.
- **Abonnemangsbetalning:** ett beständigt serverlagrat betalningsförsök per ägare samordnar upprepade klick och samtidiga planval. Tidigare öppna kassor måste bekräftas stängda innan en ersättare skapas. Fryst begäran och sista giltighetstid skyddar även vid sena svar från Stripe.
- **Abonnemangsstatus:** sena webhooks hämtar aktuellt Stripe-läge och uppdaterar med versionskontroll. Nätfel kan försöka igen och sparas inte som avstängd fakturering. Cache och pågående hämtningar följer aktuell ägare. Returparametern `billing=success` räcker inte för att visa ett aktivt abonnemang.
- **SEO:** sidans egna metadata, korrekt SoftwareApplication-schema på startsidan, synliga FAQ-svar, artikelmetadata och en deterministisk sitemap. Admin och bokningsformulär är märkta `noindex, follow`.

## Designunderlag

| Yta         | Färdig Juice-generation        | Anpassning i produkten                                                                |
| ----------- | ------------------------------ | ------------------------------------------------------------------------------------- |
| Säljsida    | `gen_tybyLmbz020AOvBj4sWYJcjU` | Vit/stenfärgad grund, limefärgade huvudåtgärder, tydlig typografi och produktvisning. |
| Gästbokning | `gen_PayaauKlst_b5NfpsClqSPqU` | Samma lugna struktur, med kundens valda accentfärg och faktiska tillgänglighet.       |
| Kundadmin   | `gen_1xkumqTl2At91FOTEvUQ7Vys` | Stenfärgad sidomeny, vit arbetsyta, tydliga nyckeltal och dagens uppgifter.           |

Självhostade Fraunces och Inter används fortsatt. Prototypernas påhittade omdömen, siffror, bilder och betalalternativ har inte förts över.

## Kontroller

Projektets vanliga grindar är ESLint med befintlig baslinjekontroll, TypeScript, Vitest och produktionsbygge. De automatiska testerna täcker bland annat bokningssteg, tillvalspriser, rabatt, bevarade kontaktuppgifter, upprepade submit-händelser, språk, inbäddning, registrering, adminnavigation och fördröjda dataläsningar.

Webbläsarkontrollen kördes på den kompilerade applikationen i mobil- och datorstorlek. Externa data och autentisering ersattes av lokala testdata för admin och gästbokning. Utgående boknings- och betalningsskrivningar blockerades. Kontrollen omfattade även kundanpassad färg, egna fält, mobilmenyns fokus, prisändringar och felåterhämtning.

Ett befintligt testproblem rättades: sex PGlite-databaser i `fas1.test.ts` stängs nu efter respektive test, även om en assertion fallerar. Testernas påståenden och produktionsdatabasen ändras inte.

### Verifieringsstatus

- Den första publicerade versionen i [PR #123](https://github.com/Ralibali/stayboost-guest-flow/pull/123), commit `40211df`, har passerat [hela Verify-körningen](https://github.com/Ralibali/stayboost-guest-flow/actions/runs/47584011584): ESLint, TypeScript, Deno-kontroller, 1 634 tester i 150 testfiler och produktionsbygge. De fem befintliga samtidighetstesterna kördes mot separat PostgreSQL i CI.
- Säljsidans, bokningens och admins praktiska webbläsarkontroller har passerat utan sidfel eller horisontell överströmning i de kontrollerade mobil- och datorstorlekarna.
- Därefter tillkom betalningsåterhämtning, säkrare abonnemangsstatus, samordning av abonnemangskassor och mätning av ägarens registreringsflöde. Dessa har separata regressionstester. PR:ns kontroller för den senaste committen är den aktuella samlade verifieringen; den tidigare gröna körningen ersätter inte kontroll av senare ändringar.
- Den nya databaslogiken testas både med SQL-regressioner och separata PostgreSQL-anslutningar i CI. Stripe-scenarier använder kontrollerade testsvar. Inga verkliga debiteringar eller gästbokningar görs av testerna.

Release förutsätter gröna kontroller på PR:ns slutliga commit och granskning av driftsättningen nedan. En grön bygg- och testkörning bevisar inte att betalningar har genomförts i produktion.

## Avgränsning och publicering

Ändringen innehåller en ny databasmigration för serverlagrade abonnemangskassor samt uppdateringar av `saas-billing`, `saas-stripe-webhook` och `booking-engine`. Migrationen måste finnas före den nya `saas-billing`-funktionen. Exakt ordning och kontroller finns i [DEPLOY.md](../DEPLOY.md). Befintliga Stripe-sessioner behåller de returadresser de skapades med.

Priser, betalningsavtal och den befintliga bokningsdatans kapacitetsskydd ändras inte. Aktuella kalenderkontroller från `main` behålls. De avgränsade rättningarna av statistik och bildvisning överlappar arbete i PR #118 och #119; ingen äldre gren har slagits in som helhet.

Försäljningslyftet behöver följas efter publicering med verklig trafik. Nya CTA-placeringar använder den befintliga samtyckesstyrda mätningen. Ägarflödet mäter lyckad registrering, skapad anläggning och öppnad abonnemangskassa utan personuppgifter. Definitioner och begränsningar finns i [analytics-ga4.md](analytics-ga4.md).

En öppnad kassa, en sparad betalmetod eller en provperiod räknas inte som intäkt. Första genomförda betalning och förnyelser följs separat i verifierade Stripe-/faktureringsuppgifter. Ingen viss konverteringsökning utlovas av exempelkalkylen.

Ändringen är avsedd för granskning före merge och publicering.
