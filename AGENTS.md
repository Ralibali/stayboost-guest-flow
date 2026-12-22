<!-- LOVABLE:BEGIN -->

> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

> Before resuming a Lovable edit or paused plan, verify that its actual checkout
> matches the latest connected GitHub branch. Project metadata alone is not
> enough: a resumed older sandbox can commit a stale snapshot that removes newer
> files. If the checkout is stale, stop that edit and refresh it before continuing.
> Recover accidental stale snapshots with ordinary commits; preserve published
> history. Publishing with the deployment connector does not require an AI edit.

<!-- LOVABLE:END -->

# StayBoost

Sajten stayboost.se på TanStack Start. `DEPLOY.md` beskriver driften.

## Arbeta så här

- Läs öppna PR:er som rör samma sida. Har någon redan börjat, fortsätt där.
- Skriv vad värden eller gästen ska kunna göra när ändringen är klar. Kör det flödet före ändringen och samma kontroll efter.
- Syns ändringen för värden eller gästen, kontrollera den i 390 pixlars bredd och bifoga bilden i PR:en.
- Kör testerna för det du ändrat en gång och hela sviten en gång i slutet: `bunx tsc --noEmit`, `bun run test` och `bun run build`. Betalning, databas och utskick kontrollerar du så mycket som behövs.
- Skriv PR:er och svar på svenska.

## Publicering

- En sammanslagen PR syns inte på stayboost.se förrän Christoffer publicerar i Lovable.
- Räkna inte med att databasändringar och funktioner under `supabase/` följer med. Avsluta PR:en med det som ska köras för hand, eller skriv "inget".

## Fasta regler

- Bergs Slussar Glamping tar emot riktiga bokningar i systemet. Prova med testdata, aldrig mot den anläggningen.
- Hämta priserna för StayBoost från `amountForPlan` i `supabase/functions/_shared/saas-stripe`. Skriv dem inte för hand.
