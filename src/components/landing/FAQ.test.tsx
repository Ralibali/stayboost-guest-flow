// @vitest-environment happy-dom
import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { amountForPlan } from "../../../supabase/functions/_shared/saas-stripe";
import { FAQ } from "./FAQ";

it("shows the three-tent example, its costs and next steps before and after hydration", async () => {
  const box = document.createElement("div");
  box.innerHTML = renderToString(<FAQ />);
  const checkAnswer = () => {
    const item = box.querySelector("details[open]")!;
    const question = item.querySelector("summary")!.textContent;
    const answer = item.querySelector("p")!.firstChild!.textContent;
    const monthly = (amountForPlan("booking", "month") / 100).toLocaleString("sv-SE");
    expect(question).toContain("glamping med tre tält");
    expect(answer).toContain("direktbokning på din egen hemsida");
    expect(answer).toContain("Bädda in formuläret");
    expect(answer).toContain("Stripe Checkout");
    expect(answer).toContain(`${monthly} kr/mån för alla tre tälten på samma anläggning`);
    expect(answer).toContain("2 kr per levererat sms");
    expect(answer).toContain("exklusive moms");
    expect(answer).toContain("Betalavgifter tillkommer");
    expect(item.querySelector('a[href="/app/login?mode=up"]')?.textContent).toContain("30 dagar");
    expect(item.querySelector('a[href="#case-study"]')?.textContent).toContain(
      "vår egen anläggning, Bergs Slussar Glamping",
    );
    const schema = JSON.parse(
      box.querySelector('script[type="application/ld+json"]')!.textContent!,
    );
    expect(schema.mainEntity[0]).toMatchObject({
      name: question,
      acceptedAnswer: { text: answer },
    });
  };
  checkAnswer();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let root: ReturnType<typeof hydrateRoot> | undefined;
  try {
    await act(async () => {
      root = hydrateRoot(box, <FAQ />);
    });
    checkAnswer();
  } finally {
    await act(async () => root?.unmount());
    vi.unstubAllGlobals();
  }
});
