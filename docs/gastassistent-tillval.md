# Fråga om tider och tillval

Öppna den svenska bokningssidan, välj datum och ett ledigt boende med tillval. Öppna **Fråga om tider och tillval** ovanför listan i tillvalsteget eller i kassan. Prova **Utcheckning**, skriv ”Vad kostar det att ta med hund?” och välj **Visa i listan**. Fokus flyttas till det aktuella tillvalet. Gästen väljer själv om något ska läggas till.

Assistenten använder lokal svensk textmatchning. Den läser bara tider och de tillval som visas i det aktuella steget. Priserna räknas för hela vistelsen med samma antal som i listan. Ett visat pris gäller för ett exemplar om gästen ännu inte har valt ett antal. Ett tillval innebär inget generellt tillstånd, exempelvis att alla husdjur är tillåtna. Frågor om villkor eller saknade uppgifter hänvisas till boendet.

Inget anrop till en språkmodell, inga utskick, ingen lagring av frågor. En ny anläggning, boendeenhet, nytt sällskap eller ändrade datum nollställer frågan. Pris- och utbudsändringar slår igenom även när ett svar redan visas. Värdens befintliga AI-utkast, bokningsmotor och betalningar ändras inte.

Kör lokalt med npm test -- src/components/booking/GuestAssistant.test.tsx src/components/booking/ExtrasList.test.tsx src/lib/booking-offer.test.ts. Kontrollera även att Enter i frågefältet aldrig startar ett köp. För pilotuppföljning kan en värd observera hur många testgäster som hittar rätt tillval utan hjälp och hur många som behöver kontakta boendet. Undvik att samla gästens fritext.
