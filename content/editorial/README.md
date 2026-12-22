# Egen redaktion för https://stayboost.se

Ägarmandat: Christoffer bad den 7 september 2026 om egna nischartiklar som riktiga blogginlägg. Kod, innehåll, tester, merge och publicering ingår. Artikeldata i `src/content/editorial/articles.json` läses av både webbplatsen och byggets HTML/webbplatskarta. En ny artikel läggs överst i denna array. Gamla artiklar får inte tappas bort eller skrivas över när nästa läggs till.

Nisch: frågor som en boendeägare söker svar på innan hen väljer bokningssystem. Det gäller pris, kalenderkoppling, direktbokning, provision och byte av system. Beskriv produktdemon som exempel, inte som bevis för driftresultat.

De 17 första inläggen handlade mest om gästinformation och arbetsrutiner. Hela sajten visades 8 gånger i Googles sökresultat på 28 dagar (Search Console, hämtat 17 december 2026). Skriv inte fler inlägg om rutiner förrän ämnena nedan är klara.

## Ämnen i turordning

Sökorden är förslag som Google visade i Sverige den 17 december 2026. De visar att frågan ställs, inte hur ofta. Sök på ordet igen innan du skriver.

| Sökord                                                                            | Sida                                                                                                                                       |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| bokningssystem stugor, vad kostar ett bokningssystem, billigaste bokningssystemet | Klar: `/vad-kostar-bokningssystem-stugor`. Läs av Sirvoys priser igen varje kvartal och ändra dem i `src/content/booking-system-prices.ts` |
| booking.com provision                                                             | Nästa: vad en bokning genom Booking.com kostar ett litet boende, med räkneexempel                                                          |
| bokningssystem camping                                                            | Vad en liten camping behöver av ett bokningssystem och vad StayBoost inte klarar                                                           |
| bokningssystem för uthyrning, bokningssystem boende                               | Ta emot direktbokningar på egen hemsida, från första priset till betalning                                                                 |
| Inget sökförslag för ”Sirvoy alternativ”                                          | Skriv ingen egen sida om det. Bytet beskrivs på prissidan                                                                                  |

Guiden om iCal finns på `/produkten/kanaler`. Länka dit i stället för att skriva en ny.
Publiceringsadress: `https://stayboost.se/blogg/<slug>`.
Redaktionen ägs av Codex-uppgift `01a07855-4957-73c2-85a1-3c1980378daf`. Använd dess befintliga redaktionsautomation och skapa inga dubbla publiceringsjobb. Daglig kontroll kl. 09.00 Europe/Stockholm; högst en ny originalartikel varannan kalenderdag per sajt. Läs aktuell automationskonfiguration eftersom namnet kan utökas när fler projekt ansluts.

## Vid varje publicering

1. Läs senaste main och hela artikelinventeringen, inklusive databasartiklar där sådana finns. Kontrollera i Search Console vilka befintliga sidor som visas för den tänkta sökfrågan. Om en sida redan besvarar frågan, förbättra den på samma URL. Välj en ny sida när läsaren har ett annat behov. Anteckna sökfråga, undersökt period och relevant URL i PR:n. Om data saknas, ange det och utgå från artikelinventeringen.
2. Kontrollera aktuellt erbjudande, källor och interna länkar. Källor för regler, priser, säkerhet och produktfunktioner måste vara aktuella förstahandskällor. Fabricera inte erfarenheter, kundresultat, antal kunder, lokala kontor eller funktioner.
3. Skriv ett original med relevanta nästa steg. AI-medverkan ska vara tydlig och ingen mänsklig granskning får påstås utan belägg. Fyll i verkligt publiceringsdatum och `editorial.publishedAt`, `sourceCheckedAt`, `sourceUrls` samt sökintention.
4. Kör `npm run editorial:check` och relevanta repo-kontroller. Öppna PR, kontrollera CI och aktuell main. Merge och publicera via projektets befintliga Lovable-projekt efter att dess SHA matchar den mergade versionen.
5. Kontrollera artikelns plats i listan, full text i HTML, en H1, korrekt canonical, indexerbarhet, fungerande produkt-/källänkar och sitemap. Om något fallerar: rätta eller avbryt nästa publicering på just sajten. Skriv inte samma text under en ny slug vid återförsök.
6. Logga URL, publiceringsdatum, commit, innehållshash och kontrollresultat. Kontrollera kalenderavstånd och dubbletter igen omedelbart före nästa publicering. Följ kvalificerade förfrågningar när tillförlitlig mätning finns; inga effekter antas från enbart publicering.

Första artikeln i den egna kön publiceras den 7 september 2026. Nästa nya artikel får därför publiceras tidigast den 9 september, efter verifierad livekontroll. Den faktiska publiceringsloggen är styrande om lanseringen försenas.
