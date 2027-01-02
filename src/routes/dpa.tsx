import { createFileRoute } from "@tanstack/react-router";
import { LegalLayout } from "@/components/legal/LegalLayout";
import { legalPageUrl } from "@/lib/site-url";

const CANONICAL = legalPageUrl("/dpa");

export const Route = createFileRoute("/dpa")({
  component: DPA,
  head: () => ({
    meta: [
      { title: "Personuppgiftsbiträdesavtal (DPA) — StayBoost" },
      {
        name: "description",
        content:
          "Personuppgiftsbiträdesavtal enligt art. 28 GDPR mellan StayBoost och kund — instruktioner, säkerhet, underbiträden och tredjelandsöverföring.",
      },
      { property: "og:title", content: "Personuppgiftsbiträdesavtal — StayBoost" },
      { property: "og:url", content: CANONICAL },
      { property: "og:type", content: "article" },
    ],
    links: [{ rel: "canonical", href: CANONICAL }],
  }),
});

function DPA() {
  return (
    <LegalLayout title="Personuppgiftsbiträdesavtal (DPA)" updated="28 december 2026">
      <p>
        Avtalet gäller mellan kunden som driver anläggningen (”Personuppgiftsansvarig”) och{" "}
        <strong>Aurora Media AB</strong>, org.nr 559272-0220 (”Personuppgiftsbiträde”, ”vi”). Det
        reglerar hur vi behandlar personuppgifter för kundens räkning enligt art. 28 GDPR och är en
        del av <a href="/villkor">användarvillkoren</a>.
      </p>
      <p>
        Kunden ingår avtalet genom att godkänna det när kontot skapas. Den som godkänner intygar att
        hen får ingå avtal för anläggningen. Vi sparar tidpunkten och vilken version kunden
        godkände. Säger villkoren och det här avtalet olika saker om personuppgifter gäller det här
        avtalet.
      </p>

      <h2>1. Ändamål, art och varaktighet</h2>
      <p>
        Vi samlar in, lagrar, visar, skickar och raderar uppgifter för att kunden ska kunna ta emot
        bokningar och betalningar, kommunicera med gäster, sälja tillval och planera arbetet på
        anläggningen. Behandlingen pågår under avtalstiden och tills uppgifterna har återlämnats
        eller raderats enligt punkt 9.
      </p>

      <h2>2. Kategorier av registrerade och uppgifter</h2>
      <ul>
        <li>
          <strong>Registrerade:</strong> kundens gäster, personal och kontaktpersoner samt besökare
          som skriver i kundens chatt.
        </li>
        <li>
          <strong>Uppgifter:</strong> namn, e-post, telefonnummer, postadress, antal gäster,
          vistelsedatum, meddelanden, svar på kundens egna frågor, tillval, incheckning och
          betalningsstatus. Stripe hanterar kortuppgifterna; vi lagrar dem inte.
        </li>
        <li>
          Tjänsten är inte avsedd för känsliga personuppgifter (art. 9) eller personnummer. Kunden
          ska inte fråga efter sådana uppgifter.
        </li>
      </ul>

      <h2>3. Instruktioner</h2>
      <p>
        Vi behandlar uppgifterna bara enligt kundens dokumenterade instruktioner. Det här avtalet,
        villkoren, kundens inställningar i tjänsten och skriftliga tillägg är kundens instruktioner.
        Kräver EU-rätt eller svensk lag en annan behandling informerar vi kunden först, om lagen
        tillåter det. Vi säger till direkt om vi anser att en instruktion strider mot
        dataskyddsreglerna.
      </p>

      <h2>4. Sekretess</h2>
      <p>
        Bara den som behöver uppgifterna i sitt arbete får tillgång till dem. Alla med tillgång ska
        omfattas av sekretessavtal eller lagstadgad tystnadsplikt.
      </p>

      <h2>5. Säkerhet (art. 32)</h2>
      <p>Vi vidtar de åtgärder som art. 32 GDPR kräver. Det innebär bland annat att vi</p>
      <ul>
        <li>krypterar trafiken till och från tjänsten med TLS,</li>
        <li>styr åtkomsten i databasen så att varje kund bara når sin egen anläggning,</li>
        <li>övervakar schemalagda jobb och larmar om fel,</li>
        <li>ska kunna återställa uppgifterna inom rimlig tid efter ett tekniskt fel,</li>
        <li>testar och ser över skyddet regelbundet.</li>
      </ul>

      <h2>6. Personuppgiftsincidenter</h2>
      <p>
        Vi underrättar kunden utan onödigt dröjsmål när vi har fått vetskap om en
        personuppgiftsincident. Vi beskriver vad som har hänt, vilka uppgifter det gäller, troliga
        följder och vad vi gör. Kunden bedömer om incidenten ska anmälas till
        Integritetsskyddsmyndigheten.
      </p>

      <h2>7. Underbiträden</h2>
      <p>
        Kunden godkänner att vi anlitar underbiträdena nedan. Vi ska binda varje underbiträde till
        samma skyldigheter i fråga om dataskydd som i det här avtalet och ansvarar för deras arbete
        som för vårt eget.
      </p>
      <ul>
        <li>
          <strong>Supabase</strong> — databas, inloggning och fillagring. Databasen ligger i
          Frankfurt.
        </li>
        <li>
          <strong>Cloudflare, Inc.</strong> — drift av webbplatsen och nätverk.
        </li>
        <li>
          <strong>Resend och Brevo (Sendinblue SAS)</strong> — e-post till gäster och kunder.
        </li>
        <li>
          <strong>46elks AB</strong> — sms, när kunden använder det.
        </li>
        <li>
          <strong>Lovable och dess modelleverantörer</strong> — förslag på svar till gäster, när
          kunden använder AI-funktionen.
        </li>
      </ul>
      <p>
        Stripe behandlar betalningar enligt sitt eget avtal med den som tar emot betalningen. Vi
        meddelar kunden minst 30 dagar innan vi anlitar ett nytt underbiträde eller byter ut ett.
        Kunden kan invända. Kan vi inte lösa invändningen får kunden säga upp avtalet utan kostnad
        från den dag ändringen börjar gälla.
      </p>

      <h2>8. Överföring utanför EU/EES och stöd till kunden</h2>
      <p>
        Vi för bara över uppgifter till land utanför EU/EES när det finns stöd i kapitel V GDPR,
        till exempel ett beslut om adekvat skyddsnivå eller EU-kommissionens
        standardavtalsklausuler. Kunden kan begära besked om vilket stöd som gäller.
      </p>
      <p>
        Vi hjälper kunden att svara när registrerade använder sina rättigheter (art. 12–22) och att
        uppfylla kraven i art. 32–36. Får vi en begäran från en gäst skickar vi den vidare till
        kunden.
      </p>

      <h2>9. Radering och återlämnande</h2>
      <p>
        När avtalet upphör återlämnar eller raderar vi uppgifterna, enligt kundens val, inom 30
        dagar. Vi behåller bara det som EU-rätt eller svensk lag kräver. Kopior i säkerhetskopior
        raderas när lagringstiden för dem går ut och används inte till annat.
      </p>

      <h2>10. Granskning</h2>
      <p>
        Vi ger kunden den information som behövs för att visa att art. 28 GDPR följs. Kunden, eller
        en granskare som kunden utser, får granska behandlingen en gång per år och dessutom efter en
        incident eller när en myndighet kräver det. Kunden meddelar oss i god tid och står för sina
        egna kostnader.
      </p>

      <h2>11. Ansvar</h2>
      <p>
        Ansvarsbegränsningen i användarvillkoren gäller även mellan parterna i det här avtalet. Den
        begränsar inte registrerades rätt till ersättning enligt art. 82 GDPR.
      </p>

      <h2>12. Ändringar</h2>
      <p>
        Vi meddelar kunden väsentliga ändringar minst 30 dagar i förväg via e-post. Kunden får säga
        upp avtalet om den inte godtar ändringen.
      </p>

      <h2>13. Kontakt</h2>
      <p>
        Dataskyddsfrågor: <a href="mailto:info@auroramedia.se">info@auroramedia.se</a>
      </p>
    </LegalLayout>
  );
}
