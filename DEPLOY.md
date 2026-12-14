# StayBoost · Go-live-guide

Driftsättning av bokningssystemet och kontroller före verkliga bokningar. Kanalbyte kräver även partneranslutning och provbokningar.
Databas, edge-funktioner och cron körs i Supabase. Frontend (TanStack Start,
SSR) körs på Lovable/valfri Node-host och har **egna** server-hemligheter (steg 8).

---

## 1. Skapa Supabase-projektet

1. [supabase.com](https://supabase.com) → **New project**
2. Region: **Stockholm (eu-north-1)** — närmast gästerna
3. Spara databaslösenordet någonstans säkert
4. Notera **Project ref** (t.ex. `abcdefghijklmnop`)

## 2. Databas i ett nytt projekt

```bash
npm i -g supabase
supabase login
supabase link --project-ref <DITT-PROJECT-REF>
supabase db push        # för ett nytt projekt med matchande migrationshistorik
```

Ett befintligt projekt kan ha migrationer registrerade med andra tidsstämplar.
Jämför namnen och det faktiskt installerade schemat innan `db push`; kör inte
äldre databasändringar igen för att tvinga historiken att matcha. Prisregler ingår
i `operator_management` i den ordinarie migrationsmappen.

## 3. Deploya edge-funktionerna

Kommandot nedan gäller första installationen. Följ övergången nedan när ett
befintligt projekt redan kan ta emot betalningar.

```bash
supabase functions deploy  # publicerar funktionerna i supabase/functions/
```

`supabase/config.toml` styr vilka funktioner som kör utan JWT (publika
webhooks, gästsida, bokningsmotor, cron). Den följer med automatiskt.

### Säker övergång till ett abonnemang per ägare

Ändringen för SaaS Checkout kräver migrationen
`20261205235509_saas_checkout_intents.sql` **före** publicering av den nya
`saas-billing`. Publicera också `saas-stripe-webhook` för skyddet mot sena
abonnemangshändelser. Den separata rättningen av gästens avbrutna kortbetalning
kräver att `booking-engine` publiceras om.

Nyteckning är pausad som standard. För att öppna kassan krävs exakt
`SAAS_CHECKOUT_PAUSED=false`, en Stripe-API-nyckel i `STRIPE_SECRET_KEY` och
abonnemangswebhookens signeringsnyckel i `SAAS_STRIPE_WEBHOOK_SECRET`.
Om flaggan eller någon av nycklarna saknas eller har fel format svarar giltiga
checkoutanrop med HTTP 503 och `checkout_paused` före Stripe-anrop och
databasändringar. Pausen gäller bara nyteckning.

1. Identifiera målprojektet från den levererade klientens Supabase-URL och
   bekräfta samma projekt i Dashboard. I den här revisionen är klientens
   reservvärde `dzicbkhtiafhsfizlxzw` och `supabase/config.toml` anger
   `zzgbsbzgncktcipngvmp`. Byggvariabeln `VITE_SUPABASE_URL` kan också
   styra klienten. Ange den verifierade referensen som `STAYBOOST_PROJECT_REF`
   och kontrollera den före varje kommando. Kontrollera godkänd Git-commit.
   Sätt sedan `SAAS_CHECKOUT_PAUSED=true` i målprojektet. Äldre workers kan fortfarande skapa
   sessioner tills de fasats ut. Existerande Stripe-länkar går fortfarande att betala.
2. Jämför målprojektets migrationshistorik med det installerade schemat genom
   att läsa katalogerna i databasen. `booking-engine`
   kräver `consume_booking_attempt` från `20261205112000_atomic_booking_attempts.sql`.
   Därefter ger `20261205235509_saas_checkout_intents.sql` tabellen
   `saas_checkout_intents` och funktionerna `claim_saas_checkout` och
   `bind_saas_checkout`. Följande läsning ska ge fyra värden i målprojektet:

   ```sql
   select
     to_regprocedure('public.consume_booking_attempt(text)') as booking_rpc,
     to_regclass('public.saas_checkout_intents') as checkout_table,
     to_regprocedure('public.claim_saas_checkout(uuid,uuid,text,text,timestamptz,uuid,text)') as claim_rpc,
     to_regprocedure('public.bind_saas_checkout(uuid,uuid,text)') as bind_rpc;
   ```

   Jämför även funktionsdefinitionerna (`pg_get_functiondef`), tabellens
   kolumner, constraints, RLS och behörigheter med migrationerna. En tom
   träff visar ett saknat objekt. En annan tidsstämpel kan avse en redan
   installerad migration. Kör endast godkända, faktiskt saknade ändringar i
   tidsordning efter schemaavstämningen. Stoppa vid delvis installerat schema
   eller okända skillnader, och kör aldrig om en redan installerad migration.
3. Publicera `saas-stripe-webhook`, `booking-engine` och `saas-billing` från
   samma godkända commit med pausen kvar. Rikta varje publicering med
   `supabase functions deploy <funktionsnamn> --project-ref "$STAYBOOST_PROJECT_REF"`.
   Anteckna de nya funktionsversionerna. Varje worker för `saas-billing`
   skriver sin effektiva pausstatus (`paused`), sitt `deployment_id` och sin
   `region` som JSON när den startar. Kontrollera i funktionens loggar att
   `paused` är `true` för rätt version i varje trafikregion. Startloggen kan
   läsas utan att agera som användare. Med en inloggad testägare kan även en
   POST med `{"action":"checkout_readiness"}` verifiera aktuell status. Förvänta
   HTTP 200, `paused: true` och samma `deploymentId` och `region` som i loggen.
   Prova själva checkoutspärrens 503-svar i testmiljön.
4. Bekräfta att utrullningen är klar och att rätt version har verifierats i de
   regioner som tar emot trafik. Vänta **minst sju minuter** från den senaste
   av dessa bekräftelser eller senaste loggade aktivitet på äldre version.
   Kontrollera versions-, start- och stopploggar under hela perioden. Vid ny
   aktivitet på äldre version, verifiera utrullningen på nytt och börja om.
   Behåll pausen om region, version eller dränering är oklar.
   [Supabase anger 400 sekunder på betald plan och 150 sekunder på gratisplan.](https://supabase.com/docs/guides/functions/limits)
5. Inventera öppna Stripe Checkout-sessioner över samtliga resultatsidor.
   Avgränsa till `mode=subscription`, StayBoosts produktmetadata och
   verifierad ägare/kund. Gästbetalningar och andra produkter hanteras separat.
   Äldre länkar stängs automatiskt först när samma ägare startar en ny kassa.
   Låt de äldre länkarna löpa ut eller stäng identifierade sessioner efter
   godkännande. Läs tillbaka status och stäm av eventuella slutförda sessioner
   mot aktuella abonnemang. Behåll pausen vid dubbletter eller oklar ägarkoppling.
6. När dräneringen är bekräftad, äldre sessioner är avstämda och
   abonnemangswebhooken är verifierad i rätt Stripe-miljö, sätt uttryckligen
   `SAAS_CHECKOUT_PAUSED=false` i målprojektet. Om flaggan tas bort återgår
   nyteckningen till paus. Bekräfta den resulterande versionen och
   `paused: false` i trafikregionerna.

En redan utfärdad gästkassa behåller sina ursprungliga returadresser i Stripe.
Om glampingens äldre inbäddning bara sparade bokningen i `localStorage` kan
den uppdaterade sidan sakna bokningsuppgifter efter returen. Gästen får då
en neutral betalningsstatus och kan kontrollera bokningen via sin gästlänk
eller kontakta anläggningen. Kontrollera detta vid frontendbytet.

Tabellen är serverägd, har RLS och kan bara ändras genom de två RPC-funktionerna
som är tillåtna för `service_role`. Den sparar ett försök per ägare med frysta
checkoutparametrar, utgångstid och Stripe-session. API-nycklar och
Authorization-headers sparas aldrig. Pris, moms och provperiodens slut ändras
inte av denna migration.

Vid första checkoutanropet kontrollerar funktionen även äldre sessioner hos
Stripe, över samtliga resultatsidor. Den stänger endast ägarens tidigare öppna
StayBoost-abonnemangssessioner innan en ny skapas. En slutförd session kontrolleras
mot abonnemangets aktuella status. Ett aktivt abonnemang spärrar nyteckning;
en tidigare kund vars abonnemang har avslutats kan teckna på nytt.

Saknad migration eller ett osäkert Stripe-/databassvar stoppar fortsatt skapande.
Ett avbrutet anrop behåller samma försök och idempotensnyckel för återhämtning.
Om Stripe ännu inte har skapat sessionen och färre än 30 minuter återstår
till försökets fasta utgång kan Stripe neka skapandet. Kontrollera befintliga
sessioner och låt försöket löpa ut före ett nytt försök. Detta kan inträffa
för en kraftigt försenad begäran nära provperiodens slut.
Radera därför inte försöksrader som en felåtgärd. Vid återställning av kod:
behåll tabellen och stoppa SaaS-checkout tills en version med samma skydd är på
plats. Återställ inte till den äldre planbundna skapandelogiken medan tidigare
betalningslänkar fortfarande kan användas.

## 4. Hemligheter för edge-funktionerna

```bash
supabase secrets set \
  CRON_SECRET="$(openssl rand -hex 24)" \
  BREVO_API_KEY="xkeysib-..." \
  BREVO_SENDER_EMAIL="info@dindoman.se" \
  BREVO_SENDER_NAME="Din Anläggning" \
  ELKS_API_USER="u..." \
  ELKS_API_PASSWORD="..." \
  ELKS_SENDER="StayBoost" \
  STRIPE_SECRET_KEY="sk_live_..." \
  STRIPE_WEBHOOK_SECRET="whsec_..." \
  SAAS_STRIPE_WEBHOOK_SECRET="whsec_..." \
  SAAS_CHECKOUT_PAUSED="true" \
  PUBLIC_APP_URL="https://stayboost.se" \
  GUEST_PAGE_BASE_URL="https://stayboost.se"
```

| Hemlighet                    | Var hittar man den?                                                                                                |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `CRON_SECRET`                | Slumpa själv. **Samma värde** ska in i Vault i steg 5.                                                             |
| `BREVO_API_KEY`              | [brevo.com](https://brevo.com) → SMTP & API → API Keys (gratis nivå räcker)                                        |
| `ELKS_*`                     | [46elks.se](https://46elks.se) → API credentials. Krävs för aktiva SMS-mallar; annars välj endast mejl i mallarna. |
| `STRIPE_SECRET_KEY`          | Stripe Dashboard → Developers → API keys                                                                           |
| `STRIPE_WEBHOOK_SECRET`      | Gästernas bokningsbetalningar — steg 6                                                                             |
| `SAAS_STRIPE_WEBHOOK_SECRET` | Signeringsnyckel för abonnemangens webhook i steg 6. Saknad nyckel ger HTTP 503 vid leverans. |
| `STRIPE_PROPERTY_ID` | Anläggningens UUID för gästbetalningar direkt på plattformens Stripe-konto. |
| `STRIPE_CONNECT_WEBHOOK_SECRET` | Signeringsnyckel för händelser från anslutna konton när Stripe Connect används. |
| `RATE_LIMIT_SALT`            | Valfri. Faller tillbaka på service-role-nyckeln.                                                                   |
| `OPERATIONS_FEED_TOKEN`      | Valfri. Driftflödet till anläggningens webbplats, se [docs/operations-feed.md](docs/operations-feed.md).           |
| `OPERATIONS_FEED_PROPERTY_SLUG` | Krävs tillsammans med `OPERATIONS_FEED_TOKEN`: anläggningens slug.                                               |

För gästmejl kan `EMAIL_PROVIDER=resend` användas tillsammans med
`RESEND_API_KEY`, `RESEND_SENDER_EMAIL` och valfritt `RESEND_SENDER_NAME`.
Utan `EMAIL_PROVIDER` används Brevo och dess befintliga `BREVO_*`-inställningar.
Nyckel och avsändare måste tillhöra den valda leverantören; ingen automatisk
växling sker. Verifiera avsändardomänen och faktisk leverans innan bokningar öppnas.

Standardmallen för incheckningsdagen använder SMS. Om SMS inte ska användas,
ändra den och andra aktiva mallar med SMS eller både mejl/SMS till **Mejl** under
**Gästresa**. Utskick byter inte kanal automatiskt. Startkontrollen markerar
saknad SMS-konfiguration när någon aktiv mall använder SMS. Konfigurationskontrollen
visar endast att nycklar finns; verifiera avsändare och faktisk leverans med provgästen.

## 5. Schemaläggning (cron)

En enda pg_cron-job (`stayboost-ops-cron`, var 5:e minut) anropar `ops-cron`,
som i sin tur kör iCal-synk (var 15:e minut), meddelandeutskick, hälsokontroller
och larm. **Registrera inga separata jobb för ical-sync/send-scheduled-messages** —
då körs de dubbelt.

1. Supabase Dashboard → **Database → Extensions**: aktivera `pg_cron` och `pg_net`
2. **SQL Editor** — skapa Vault-hemligheterna (byt till dina värden, committa aldrig):
   ```sql
   select vault.create_secret('https://<PROJECT-REF>.supabase.co', 'project_url');
   select vault.create_secret('<samma värde som CRON_SECRET>', 'stayboost_cron_secret');
   ```
3. Kör hela innehållet i `supabase/cron/register-production-jobs.sql`
4. Verifiera efter 5–10 min:
   ```sql
   select job_name, last_started_at, last_succeeded_at, last_error
     from public.ops_job_state order by job_name;
   ```

## 6. Stripe-webhooks

Kontrollera befintliga destinationer i Stripe för rätt konto och miljö före ändringar. Varje destination har en egen signeringsnyckel.

**A. Gästbetalningar**

- URL: `https://<PROJECT-REF>.supabase.co/functions/v1/stripe-webhook`
- Events: `checkout.session.completed`, `checkout.session.expired`,
  `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`,
  `refund.created`, `refund.updated`, `refund.failed`
- Signing secret → `STRIPE_WEBHOOK_SECRET`

**B. StayBoost-abonnemang (SaaS)**

- URL: `https://<PROJECT-REF>.supabase.co/functions/v1/saas-stripe-webhook`
- Events: `checkout.session.completed`, `customer.subscription.created`,
  `customer.subscription.updated`, `customer.subscription.deleted`
- Signing secret → `SAAS_STRIPE_WEBHOOK_SECRET`

**C. Gästbetalningar på anläggningens eget konto via Stripe Connect**

- Välj händelser från anslutna konton för `https://<PROJECT-REF>.supabase.co/functions/v1/stripe-connect-webhook`.
- Aktivera gästbetalningarnas händelser i A samt `account.updated` och `account.application.deauthorized`.
- Lägg destinationens signeringsnyckel i `STRIPE_CONNECT_WEBHOOK_SECRET`.

Bokningssystem för nya avtal kostar 199 kr/mån eller 1 990 kr/år exklusive
moms. Ägaren kan aktivera SMS för 2 kr exklusive moms per bekräftat levererat
meddelande. Allt i ett kostar 499 kr/mån eller 4 990 kr/år och inkluderar SMS.
Äldre avtal behåller sitt pris och sina SMS-villkor. Kontrollera båda
planerna, deras årsbelopp och moms i Stripe-testkassan före öppning.

För denna prisändring ska `20261206114709_owner_sms_billing.sql` installeras
efter schemaavstämningen och före de nya versionerna av `saas-billing`,
`saas-stripe-webhook`, `platform-admin` och `ops-cron`. Den inför
SMS-samtycke, leveranskvitton och fakturaunderlag. Bekräfta i testmiljön att
ägarens tillval är av från början och går att slå på och av, och att en
redan betald äldre kund behåller sitt avtal. Publicera den matchande
frontendversionen före återöppning av nyteckningen.

Jobbet i `ops-cron` kontrollerar leveransstatus hos 46elks och lägger
avgifterna på nästa ordinarie förnyelsefaktura för samma Stripe-abonnemang.
På ett årsavtal är det nästa årsförnyelse. Om avtalet avslutas före nästa
förnyelse kan avgifterna bli ofakturerade. Stäm av underlaget för detta
abonnemang. Ett osäkert Stripe-svar eller en avvikande momssats ska kunna
granskas utan att lägga till fakturaraden en andra gång.

## 7. Plattformsägare

Lägg till ditt eget konto som plattformsadmin (krävs för `/app` → ägarpanelen):

```sql
insert into public.platform_admins (user_id)
select id from auth.users where email = 'info@auroramedia.se';
```

## 8. Frontend

Publika build-variabler:

```
VITE_SUPABASE_URL=https://<PROJECT-REF>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key från Settings → API>
VITE_SUPABASE_PUBLISHABLE_KEY=<samma anon key>
VITE_PUBLIC_BOOKING_URL=<Cal.com-länk för "Boka 20 min med grundaren", valfri>
```

`VITE_SUPABASE_PUBLISHABLE_KEY` ska ha samma värde som `VITE_SUPABASE_ANON_KEY`.
Lovables genererade klient (`src/integrations/supabase/client.ts`) läser den
varje gång sidan anropar en serverfunktion. Saknas den stoppas anropet i
webbläsaren och siffrorna på startsidan uppdateras aldrig. Lovable Cloud sätter
den själv; på andra värdar, till exempel med `Dockerfile`, måste ni sätta den.

Server-hemligheter (SSR-funktionerna för nyhetsbrev/lead magnet och manuella
SMS körs i frontend-hosten, **inte** i Supabase — sätt dessa i Lovable/hostens
env, aldrig som `VITE_*`):

```
BREVO_API_KEY=xkeysib-...
BREVO_LIST_ID=<listan för early access>
BREVO_TEMPLATES_LIST_ID=<listan för SMS-mallar>
BREVO_TEMPLATE_ID_TRIAL=<Brevo-mall: välkomstmejl trial>
BREVO_TEMPLATE_ID_SMS_MALLAR=<Brevo-mall: PDF-länk>
PUBLIC_LEADMAGNET_PDF_URL=https://stayboost.se/mallar/stayboost-12-sms.pdf
ELKS_API_USER=...
ELKS_API_PASSWORD=...
ELKS_SENDER=StayBoost
```

Ladda upp lead magnet-PDF:en till `public/mallar/stayboost-12-sms.pdf` innan
mallformuläret på startsidan slås på — annars länkar mejlet till en 404.

Koppla domänen `stayboost.se` (sitemap, canonical och OG-bilder är hårdkodade
till den).

## 9. Första anläggningen

1. Öppna appen → skapa konto → ange anläggningsuppgifter
2. **Inställningar → Din bokningssida**: kopiera iframe-snutten till hemsidan
3. **Inställningar → Enheter**: lägg till tält/stugor med priser
4. **Bokningskanaler**: anslut och certifiera Channex enligt [kanalguiden](docs/channex-setup.md). iCal är endast kalenderutbyte och ersätter inte pris- och bokningsanslutningarna.
5. **Tillval**: badtunna, ved, frukost…
6. **Chatt**: slå på, fyll i mottagarmejl, klistra snippeten på hemsidan

## 10. Testa hela kedjan i testmiljön

Använd ett separat Supabase-testprojekt, Stripes testnycklar, testanslutet
Stripe-konto och signing secrets för motsvarande testwebhooks. Rikta
gästens bokning, meddelanden och kanaltest mot testanläggningen och egna
testmottagare. Testkort fungerar med testnycklar. [Stripe Testing](https://docs.stripe.com/testing)

- [ ] Boka via din egen bokningssida med testkort `4242 4242 4242 4242`
- [ ] Kolla att bokningen dyker upp i admin som **Betald**
- [ ] Kolla att bekräftelsemejlet kommer fram
- [ ] Öppna gästlänken — ser allt rätt ut?
- [ ] Blockera samma datum i Booking.coms kalender → vänta 15 min →
      kolla att de blivit bokade i din kalender
- [ ] Skicka ett chattmeddelande från hemsidan → kommer det till din mejl?
- [ ] Starta ett StayBoost-abonnemang från billing-vyn med testkort. Kontrollera
      **aktiv** vid betalning eller **provperiod** medan avtalad provtid återstår.
- [ ] `ops_job_state` visar `last_succeeded_at` för alla jobb

Godkänn driftsättning först när betalning, meddelanden och varje avsedd kanal har klarat verkliga provflöden. Se [övertagandet från Sirvoy](docs/sirvoy-cutover.md).

---

### Felsökning

| Symptom                                  | Trolig orsak                                                                       |
| ---------------------------------------- | ---------------------------------------------------------------------------------- |
| "Bokningssidan hittades inte"            | `slug` i länken matchar inte anläggningens slug                                    |
| Betald men står som "väntar"             | Webhook-secret fel, eller fel events valda i Stripe                                |
| Inga mejl skickas                        | `BREVO_*` saknas, eller avsändaren inte verifierad i Brevo                         |
| iCal synkar inte                         | Kolla **iCal-källor** → statusraden visar felet                                    |
| `ops_job_state` tomt / `last_error: 401` | Vault-`stayboost_cron_secret` ≠ `CRON_SECRET`, eller register-skriptet inte kört   |
| Lead magnet/early access ger fel         | Frontend-hostens `BREVO_*` (steg 8) saknas — de är inte samma som Supabase-secrets |
