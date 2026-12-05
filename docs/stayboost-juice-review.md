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
- **Priser och bevis:** nuvarande faktureringspriser används som gemensam källa: 449 kr/mån för bokning, 499 kr/mån för allt i ett och 2 % för merförsäljningspaketet. Moms och betalavgifter förklaras. StayBoost-statistik och Sirvoy-underlag hålls åtskilda och lagrad statistik dateras.
- **Gästbokningen:** tydliga steg, totalpris för hela vistelsen på tillval, öppnad prisuppdelning i mobil och borttagning av tillval utan förlorade kontaktuppgifter. Val och inskickning låses under pågående betalningsförfrågan.
- **Kundens profil:** logotyp, knappfärg, rubriker, dolda/frivilliga/obligatoriska fält, egna frågor, tillvalsplacering och fem språk bevaras. Inbäddningens storleks- och knappkommunikation är kvar.
- **Admin:** dagliga ankomster, avresor och incheckade gäster samlas med verkliga åtgärder. Länkar öppnar rätt bokning. Sökning håller gästuppgifter utanför URL:en. Fördröjda svar från tidigare konto eller anläggning ignoreras.
- **Fel och tomma lägen:** misslyckade hämtningar visas som fel med möjlighet att försöka igen. Frivilliga kontaktfält ger inte falska varningar. En misslyckad statusändring döljer inte resten av dagens arbete.
- **Registrering och start:** skydd mot dubbla anrop, tydliga nätverksfel, separat besked om e-postbekräftelse och en startguide med direktlänkar till nästa inställning.
- **SEO:** sidans egna metadata, korrekt SoftwareApplication-schema på startsidan, synliga FAQ-svar, artikelmetadata och en deterministisk sitemap. Admin och bokningsformulär är märkta `noindex, follow`.

## Designunderlag

| Yta | Färdig Juice-generation | Anpassning i produkten |
| --- | --- | --- |
| Säljsida | `gen_tybyLmbz020AOvBj4sWYJcjU` | Vit/stenfärgad grund, limefärgade huvudåtgärder, tydlig typografi och produktvisning. |
| Gästbokning | `gen_PayaauKlst_b5NfpsClqSPqU` | Samma lugna struktur, med kundens valda accentfärg och faktiska tillgänglighet. |
| Kundadmin | `gen_1xkumqTl2At91FOTEvUQ7Vys` | Stenfärgad sidomeny, vit arbetsyta, tydliga nyckeltal och dagens uppgifter. |

Självhostade Fraunces och Inter används fortsatt. Prototypernas påhittade omdömen, siffror, bilder och betalalternativ har inte förts över.

## Kontroller

Projektets vanliga grindar är ESLint med befintlig baslinjekontroll, TypeScript, Vitest och produktionsbygge. De automatiska testerna täcker bland annat bokningssteg, tillvalspriser, rabatt, bevarade kontaktuppgifter, upprepade submit-händelser, språk, inbäddning, registrering, adminnavigation och fördröjda dataläsningar.

Webbläsarkontrollen kördes på den kompilerade applikationen i mobil- och datorstorlek. Externa data och autentisering ersattes av lokala testdata för admin och gästbokning. Utgående boknings- och betalningsskrivningar blockerades. Kontrollen omfattade även kundanpassad färg, egna fält, mobilmenyns fokus, prisändringar och felåterhämtning.

Ett befintligt testproblem rättades: sex PGlite-databaser i `fas1.test.ts` stängs nu efter respektive test, även om en assertion fallerar. Testernas påståenden och produktionsdatabasen ändras inte.

### Verifieringsstatus före uppladdning

- Projektets ESLint-kontroll har passerat. TypeScript passerade under arbetet; den sista omkörningen efter testdatabasernas städning avslutades av körmiljön med exitkod 137. TypeScript ska därför också bekräftas på slutlig commit i CI.
- Säljsidans, bokningens och admins praktiska webbläsarkontroller har passerat utan sidfel eller horisontell överströmning i de kontrollerade mobil- och datorstorlekarna.
- De fokuserade testerna för ändrade flöden har passerat. Den samlade Vitest-körningen är ännu inte helt grön: senaste körningen gav 146 godkända testfiler, fem överhoppade tester och tre oväntat avslutade testprocesser. Separata körningar av bland annat `fas1.test.ts` och `property-guest-info.database.test.ts` passerade. Testprocesserna behöver därför verifieras i CI.
- Ett fullständigt produktionsbygge passerade under arbetet. Efter de sista mindre justeringarna byggde klient och SSR, medan den sista Nitro-paketeringen avslutades med exitkod 137. Ett färskt komplett bygge på slutlig commit återstår.
- De fem samtidighetstester som kräver separat PostgreSQL-installation är inte körda lokalt. Projektets CI sätter upp den miljön.

Ändringen ska inte betraktas som godkänd för release innan de samlade CI-kontrollerna är gröna.

## Avgränsning och publicering

Ingen databasmigration eller ändring av betalningsavtal ingår. Aktuellt kapacitetsskydd och aktuella kalenderkontroller från `main` behålls. De avgränsade rättningarna av statistik och bildvisning överlappar arbete i PR #118 och #119; ingen äldre gren har slagits in som helhet.

Försäljningslyftet behöver följas efter publicering med verklig trafik: från besök till provkonto och från påbörjad bokning till genomförd betalning. Nya CTA-placeringar använder den befintliga samtyckesstyrda mätningen. Ingen viss konverteringsökning utlovas av exempelkalkylen.

Ändringen är avsedd för granskning före merge och publicering.
