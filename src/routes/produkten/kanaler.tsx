import { createFileRoute, Link } from "@tanstack/react-router";
import { breadcrumbScript, pageTitle } from "@/lib/seo";
import { canonicalUrl } from "@/lib/site-url";

const TITLE = "iCal för boenden: synka kalender och testa direktbokning";
const DESCRIPTION =
  "Läs vad iCal för över, varför bokningskalendrar kan visa olika och hur du testar direktbokning för ett rum utan att sälja samma nätter på två ställen.";

export const Route = createFileRoute("/produkten/kanaler")({
  head: () => ({
    meta: [
      { title: pageTitle(TITLE) },
      {
        name: "description",
        content: DESCRIPTION,
      },
      // Demon under /produkten är noindex. Den här sidan är en guide och ska synas i Google.
      { name: "robots", content: "index,follow" },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:url", content: canonicalUrl("/produkten/kanaler") },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESCRIPTION },
    ],
    links: [{ rel: "canonical", href: canonicalUrl("/produkten/kanaler") }],
    scripts: [breadcrumbScript({ name: TITLE, path: "/produkten/kanaler" })],
  }),
  component: ChannelsGuide,
});

function ChannelsGuide() {
  return (
    <article className="mx-auto max-w-3xl">
      <div className="card-surface px-5 py-7 sm:px-8 sm:py-10">
        <p className="eyebrow">Praktisk guide för boendeägare</p>
        <h1 className="mt-2 text-3xl sm:text-4xl">
          iCal för boenden: synka kalender och testa direktbokning
        </h1>
        <p className="mt-5 text-lg leading-relaxed text-[color:var(--ink)]/85">
          {
            "En iCal-koppling kan visa i en kalender vilka nätter som är upptagna i en annan. Den reserverar däremot inte samma natt samtidigt i två bokningssystem. När en gäst bokar på ett ställe kan en annan fortfarande hinna se natten som ledig på ett annat. Vill du börja ta emot direktbokningar på din egen webbplats utan att byta allt på en gång? Börja med "
          }
          <strong>{"ett rum och ett tydligt datumblock som bara går att boka via en väg"}</strong>
          {". Kontrollera stängningen från gästens sida innan du öppnar bokningen."}
        </p>
        <p className="mt-4 leading-relaxed text-[color:var(--ink)]/85">
          {
            "Det gäller särskilt om du bara har ett exemplar av varje stuga, rum eller tält. Två reservationer på samma datum går då inte att lösa genom att tilldela ett annat likadant rum. Här får du en arbetsgång som går att testa även om du behåller ditt gamla bokningssystem, låter gruppbokningar komma på mejl och bara provar egna webbköp under en begränsad period. Checklistan är till för den som sköter boendets tillgänglighet. Den förutsätter varken att ett särskilt kanalavtal finns eller att du köper en ny kanalhanterare för att göra testet."
          }
        </p>
        <h2 className="mt-8 scroll-mt-36 text-2xl">Vad är det som faktiskt förs över med iCal?</h2>
        <p className="mt-4 leading-relaxed text-[color:var(--ink)]/85">
          {
            "iCalendar, ofta förkortat iCal, är ett standardformat för kalenderinformation. Bokningsplattformar kan använda det för att dela perioder som är bokade eller blockerade. Programmet som skickar informationen publicerar en kalenderadress. Programmet som läser informationen hämtar den och tolkar datumen. Det är två skilda steg. Att du har sparat en adress innebär därför inte att målkalendern redan har hämtat den eller att alla typer av spärrar visas som du tror. "
          }
          <a
            className="font-semibold underline underline-offset-4"
            href={"https://www.rfc-editor.org/rfc/rfc5545"}
          >
            {"Standarden för iCalendar"}
          </a>
          {
            " beskriver formatet; respektive plattform avgör vilken information den för in och hur ofta."
          }
        </p>
        <p className="mt-4 leading-relaxed text-[color:var(--ink)]/85">
          {"En enkel kontrollfråga är: "}
          <strong>{"Vilket beslut kan jag fatta utifrån detta?"}</strong>
          {
            " En markerad natt kan hjälpa dig att se att stugan ska lämnas ifred. Den säger inte nödvändigtvis vad gästen betalade, om ett tillval ingick eller om receptionen behöver skicka en ändrad bekräftelse. Hämta bokningsdetaljerna där reservationen faktiskt ligger. "
          }
          <a
            className="font-semibold underline underline-offset-4"
            href={
              "https://help.sirvoy.com/setting-up-new-channels/connecting-to-ical-channels-vrbo-flipkey-etc"
            }
          >
            {"Sirvoys iCal-dokumentation"}
          </a>
          {
            " beskriver till exempel att priser inte förs ut via deras iCal-koppling och att importerad information om den enskilda bokningen är begränsad. Det betyder inte att alla leverantörer beter sig identiskt."
          }
        </p>
        <p className="mt-4 leading-relaxed text-[color:var(--ink)]/85">
          {
            "Det är också skillnad mellan export och import. Om system A läser kalendern från B kan A, beroende på inställningarna, visa när B har spärrat nätter. B har för den skull inte fått någon information från A. Om du kopplar båda riktningarna får du två hämtningar, inte en gemensam reservation. Varje riktning behöver kontrolleras för just den enhet och spärrtyp som ska användas. Prova aldrig en ny adress första gången på det sista lediga rummet inför en populär helg."
          }
        </p>
        <h2 className="mt-8 scroll-mt-36 text-2xl">Hur länge kan två kanaler visa olika?</h2>
        <p className="mt-4 leading-relaxed text-[color:var(--ink)]/85">
          {
            "Fördröjningen beror på vem som hämtar kalendern. Du kan ändra en spärr i ditt eget system och ändå behöva vänta innan en extern tjänst har läst ändringen. "
          }
          <a
            className="font-semibold underline underline-offset-4"
            href={"https://www.airbnb.com/help/article/99"}
          >
            {"Airbnb beskriver sin uppdatering av importerade kalendrar"}
          </a>
          {
            " som automatisk var tredje timme och har även en manuell uppdatering som kan begränsas. Siffran gäller deras läsning från anslutna kalendrar, inte hur ofta en annan plattform hämtar Airbnbs kalender och inte hur länge ett visst rum kan stå öppet totalt. Dokumentationen skiljer också på bokade nätter och vissa manuella eller regelstyrda spärrar."
          }
        </p>
        <p className="mt-4 leading-relaxed text-[color:var(--ink)]/85">
          {
            "Det är därför ett lyckat manuellt test inte räcker som svar på frågan om två gäster kan boka samtidigt. En uppdatering visar vad som stod i kalendern när den lästes. Den säger inget om vad som hände precis efteråt. En kanalhanterare med andra typer av anslutningar kan föra över mer än datum, men fråga i så fall leverantören vad som stöds för din konkreta kanal, vilka uppdateringar som kan fördröjas och vad personalen gör om anslutningen faller bort. Välj inte upplägg utifrån ordet ”synk” ensamt."
          }
        </p>
        <h2 className="mt-8 scroll-mt-36 text-2xl">Exempel: en stuga, två pilotnätter</h2>
        <p className="mt-4 leading-relaxed text-[color:var(--ink)]/85">
          {
            "Tänk dig ett fiktivt boende med Stuga A och Stuga B. Ägaren vill prova att sälja Stuga A på den egna webbplatsen under två nätter, 10 och 11 februari, med utcheckning den 12 februari. Stuga B och alla andra datum ska säljas som tidigare. Stuga A har inga befintliga bokningar eller pågående offerter för de två valda nätterna. Det har ägaren kontrollerat både i sitt ordinarie system och med kollegan som sköter mejlen."
          }
        </p>
        <p className="mt-4 leading-relaxed text-[color:var(--ink)]/85">
          {
            "Ägaren stänger de två nätterna för Stuga A i varje annan försäljningsväg där de faktiskt finns. Om en extern kanal säljer flera stugor under samma rumstyp, kontrollerar ägaren att den inte längre kan tilldela Stuga A på pilotdatumen. Att fortsätta sälja Stuga B är helt i sin ordning; det viktiga är vad som går att tilldela från varje håll. Samtidigt lämnar ägaren ett besked till hela teamet: en telefonkund kan inte få Stuga A på dessa datum genom den vanliga manuella vägen. Förfrågningar om andra rum tas om hand som förut."
          }
        </p>
        <p className="mt-4 leading-relaxed text-[color:var(--ink)]/85">
          {"En kollega provar sedan sökning i externa gästvyer. Hen testar även en vistelse som "}
          <strong>{"börjar innan pilotblocket och går in i det"}</strong>
          {", och en som "}
          <strong>{"börjar på sista pilotnatten och fortsätter efter blocket"}</strong>
          {
            ". Det hjälper teamet att skilja mellan en verklig nattspärr och en regel som bara hindrar ankomst på vissa dagar. Just den skillnaden är viktig i exempelvis "
          }
          <a
            className="font-semibold underline underline-offset-4"
            href={
              "https://help.sirvoy.com/setting-up-new-channels/connecting-to-ical-channels-vrbo-flipkey-etc"
            }
          >
            {"Sirvoys dokumentation för kalenderrestriktioner"}
          </a>
          {
            ". En sökning som ger noll träffar kan också bero på till exempel minsta vistelselängd. Kontrollera därför att spärren syns i rätt inställning och prova flera rimliga vistelser, inte bara ett datumpar."
          }
        </p>
        <h2 className="mt-8 scroll-mt-36 text-2xl">Fem steg från kalenderöversikt till öppning</h2>
        <p className="mt-4 leading-relaxed text-[color:var(--ink)]/85">
          <strong>{"1. Rita upp var rummet kan säljas."}</strong>
          {
            " Skriv ett namn per fysisk enhet och lista egen webbplats, externa kanaler, partner och manuella bokningar. Notera var bokningen först blir bindande och vem som kan stänga enheten där. Om en väg kan ta emot betalning eller bekräfta en vistelse behöver den ingå, även om den sällan används. Lägg till vem som tar över om den som brukar sköta kalendern är ledig."
          }
        </p>
        <p className="mt-4 leading-relaxed text-[color:var(--ink)]/85">
          <strong>{"2. Välj ett block som går att isolera."}</strong>
          {
            " Ta en enhet och ett litet antal framtida nätter med rimlig tid att kontrollera allt. Stryk datum om det finns en befintlig reservation, en väntande betalning eller ett löfte som inte är utrett. Om partnern bara kan stänga en hel rumstyp och det är för brett för ditt boende, välj annat block eller fortsätt med en demonstration utan riktiga bokningar."
          }
        </p>
        <p className="mt-4 leading-relaxed text-[color:var(--ink)]/85">
          <strong>{"3. Stäng de andra vägarna först."}</strong>
          {
            " Använd de ordinarie inställningarna för respektive kanal och kontrollera att rätt enhet har spärrats. Utgå inte från att en iCal-spärr är bekräftad bara för att du har lagt in den. När kanalen visar senaste uppdatering, anteckna den tiden separat från klockslaget då du såg att nattspärren gällde i gästvyn. Den manuella vägen behöver också ett uttalat stopp: en kollega som svarar i telefon ska veta vad som kan erbjudas."
          }
        </p>
        <p className="mt-4 leading-relaxed text-[color:var(--ink)]/85">
          <strong>{"4. Prova gästens väg innan du öppnar."}</strong>
          {
            " Kontrollera ett spärrat datum, ett ledigt datum och båda gränserna runt blocket. Läs boendenamn, antal nätter, pris och villkor på mobil. Använd en avsedd testmiljö eller en godkänd testväg för betalning, kvitto och bekräftelse; skapa inte en riktig reservation i någon annans namn. "
          }
          <a className="font-semibold underline underline-offset-4" href={"/produkten/boka"}>
            {"StayBoosts bokningsdemo"}
          </a>
          {
            " visar gästens steg med exempeldata. Den bevisar inte att din anläggnings kalender, betalningskonto eller gästmeddelanden är rätt inställda."
          }
        </p>
        <p className="mt-4 leading-relaxed text-[color:var(--ink)]/85">
          <strong>{"5. Öppna först när en ansvarig kan stänga igen."}</strong>
          {
            " Sätt en tid för den första avstämningen och bestäm vem som får stoppa piloten utan att invänta ett möte. Kontrollera att personalen hittar nya reservationer och skiljer bekräftad bokning från enbart påbörjad betalning. Förläng inte perioden förrän arbetsgången för ändring, avbokning och frågor från gästen är tydlig. Ett litet test ger dig möjlighet att upptäcka de praktiska problemen innan samma rutin sprids till hela anläggningen."
          }
        </p>
        <h2 className="mt-8 scroll-mt-36 text-2xl">
          Kopiera den här kontrollistan inför första bokningen
        </h2>
        <dl className="mt-4 divide-y divide-[color:var(--line)] rounded-xl border border-[color:var(--line)]">
          <div className="grid gap-1 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:gap-4">
            <dt className="font-semibold">{"Enhet och exakta nätter"}</dt>
            <dd>{"Exempel: Stuga A, natt 10 och 11 februari; avresa 12 februari"}</dd>
          </div>
          <div className="grid gap-1 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:gap-4">
            <dt className="font-semibold">{"Ställen som kan sälja enheten"}</dt>
            <dd>{"Kanaler, partner, egen webb och manuella vägar"}</dd>
          </div>
          <div className="grid gap-1 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:gap-4">
            <dt className="font-semibold">{"Redan gjorda åtaganden"}</dt>
            <dd>{"Kontrollerat av, när och i vilken källa"}</dd>
          </div>
          <div className="grid gap-1 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:gap-4">
            <dt className="font-semibold">{"Annan försäljning stängd"}</dt>
            <dd>{"Inställning och kontroll i gästvy per kanal; tid och initialer"}</dd>
          </div>
          <div className="grid gap-1 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:gap-4">
            <dt className="font-semibold">{"Gränsdagar bedömda"}</dt>
            <dd>{"Före, inom och efter blocket; notera eventuell rumstypsmappning"}</dd>
          </div>
          <div className="grid gap-1 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:gap-4">
            <dt className="font-semibold">{"Bokning, betalning och bekräftelse"}</dt>
            <dd>{"Vad som faktiskt har testats; vem som får beskedet"}</dd>
          </div>
          <div className="grid gap-1 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:gap-4">
            <dt className="font-semibold">{"Ansvar och stopp"}</dt>
            <dd>{"Namn på ansvarig och ersättare, plats för stoppknapp och tid för avstämning"}</dd>
          </div>
        </dl>
        <p className="mt-4 leading-relaxed text-[color:var(--ink)]/85">
          {
            "Spara checklistan där personalen redan arbetar. Kopiera inte in privata kalenderlänkar, gästnamn eller betalningsuppgifter i ett allmänt dokument. Om två personer går igenom samma lista, markera vem som står för slutkontrollen så att ett tomt fält inte uppfattas som ett godkännande. Be den som ska hantera en kvällsbokning beskriva vad hen skulle göra om rummet är öppet på två ställen. Om svaret är ”vänta tills kalendern hinner ikapp” är stoppvägen inte färdig."
          }
        </p>
        <h2 className="mt-8 scroll-mt-36 text-2xl">
          Om en spärr försvinner, pausa ny försäljning först
        </h2>
        <p className="mt-4 leading-relaxed text-[color:var(--ink)]/85">
          {
            "Stoppa nya bokningar för den berörda enheten och perioden i den nya vägen. Kontrollera därefter faktiskt bokningsläge i de system där reservationerna finns. Behandla varken en iCal-markering eller ett tomt kalenderfält som bevis för att en redan bekräftad gäst saknar bokning. Behåll de gjorda reservationerna medan en ansvarig utreder vad som har hänt. Öppna det gamla flödet igen först när du kan skydda de gäster som redan bokat den nya vägen, och kommunicera samma besked till alla som kan ta emot en bokning."
          }
        </p>
        <p className="mt-4 leading-relaxed text-[color:var(--ink)]/85">
          {
            "Anteckna vilket datum och vilken enhet det gällde, vilka kanaler som visade olika och om avvikelsen upptäcktes före eller efter en bokning. Håll åtgärdsloggen fri från uppgifter som inte behövs. Använd det som hände för att ändra rutinen: kanske behöver ni kontrollera rumstyper mer noggrant, begränsa vilka datum som provas eller välja en etablerad lösning för gemensam kapacitet i stället för att ha enheten öppen överallt."
          }
        </p>
        <h2 className="mt-8 scroll-mt-36 text-2xl">
          Behålla bokningssystemet eller flytta fler datum?
        </h2>
        <p className="mt-4 leading-relaxed text-[color:var(--ink)]/85">
          {
            "Behåll den nuvarande försäljningsvägen om du inte kan skilja ut rummet för piloten eller om samma sista lediga natt måste gå att boka i flera kanaler. Börja med att välja vilken del du vill förändra. Ett enklare webbformulär, färre manuella kontroller och en tydligare bekräftelse är olika mål. Du behöver inte byta system för att ta reda på vilket som belastar personalen mest. I ett litet test går det att följa hur många bekräftade direktbokningar som faktiskt kom in och uppskatta personalens tid per bokning, utan att förväxla förändringen med en prognos för högsäsong."
          }
        </p>
        <p className="mt-4 leading-relaxed text-[color:var(--ink)]/85">
          {
            "StayBoost har ett bokningsformulär för den egna webbplatsen. Kalenderkopplingar via iCal kan föra över tillgänglighet, men uppdateras inte i realtid. StayBoost är inte en kanalhanterare för Booking.com eller Airbnb. Om du redan har ett bokningssystem kan du "
          }
          <a className="font-semibold underline underline-offset-4" href={"/#faq"}>
            {"läsa de vanliga frågorna om att behålla det"}
          </a>
          {
            " innan du bestämmer hur du vill börja. Vill du se hur ett eget webbflöde skulle fungera? "
          }
          <a className="font-semibold underline underline-offset-4" href={"/produkten/boka"}>
            {"Prova bokningsdemon"}
          </a>
          {
            " med exempeldata. Ta sedan med en enhet och ett datumblock till din egen kontrollista, i stället för att öppna alla lediga nätter samtidigt."
          }
        </p>
        <Link to="/produkten/boka" className="btn-primary mt-8 inline-flex min-h-11 items-center">
          Prova bokningsdemon
        </Link>
      </div>
    </article>
  );
}
