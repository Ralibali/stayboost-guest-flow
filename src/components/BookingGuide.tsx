import type { ReactNode } from "react";
import { EditorialLayout } from "./EditorialLayout";

type Props = {
  title: string;
  intro: string;
  action: string;
  href: string;
  children: ReactNode;
};

export function BookingGuide({ title, intro, action, href, children }: Props) {
  return (
    <EditorialLayout>
      <article className="text-base leading-7">
        <p className="text-sm text-ink/75">Guide för boendeägare · AI-assisterad text</p>
        <h1 className="mt-4 text-balance text-3xl leading-tight sm:text-4xl">{title}</h1>
        <p className="mt-5 text-lg leading-8">{intro}</p>
        <a href={href} className="btn-primary mt-6 text-center">
          {action}
        </a>
        <div className="mt-10 space-y-10 [&_a]:underline [&_a]:underline-offset-4 [&_h2]:mb-3 [&_h2]:text-2xl [&_h2]:leading-tight [&_p+p]:mt-4 [&_li+li]:mt-3 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5">
          {children}
        </div>
      </article>
    </EditorialLayout>
  );
}
