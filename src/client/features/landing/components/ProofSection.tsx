import { projectConfig } from "../../../../project/config/index";
import { COMMIT } from "../../../core/commit";
import { NEW_TAB } from "../../../core/links";
import { Heading } from "../../../design-system/Heading";
import { Icon } from "../../../design-system/Icon";
import { TEXT_LINK } from "../../../design-system/text-link";
import { useMessages } from "../../../i18n/context";
import { landingMessages } from "../messages";
import type { DemoStore } from "../store";
import { Reveal } from "./Reveal";
import { SizeTrial } from "./SizeTrial";

/** Ce que la page affirme, rendu vérifiable : la taille se mesure ici même, le reste se lit sur GitHub. */
export function ProofSection({ trial }: { trial: DemoStore }) {
  const { proof } = useMessages(landingMessages);
  const { sourceUrl } = projectConfig;
  return (
    <section aria-labelledby="preuve-titre" className="gutter mx-auto w-full max-w-[76rem] py-16 lg:py-24">
      {/* Sur téléphone : l'affirmation, l'essai, puis les preuves. Sur grand écran, l'essai passe à droite. */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] lg:grid-rows-[auto_1fr] lg:gap-x-20 lg:gap-y-12">
        <Reveal>
          <Heading id="preuve-titre" level={2} size="heading" lead={proof.lead} soft={proof.soft} />
          <p className="mt-6 max-w-[30rem] text-lead text-muted-foreground">{proof.body}</p>
        </Reveal>
        <Reveal delay={0.1} className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <SizeTrial trial={trial} />
        </Reveal>
        {sourceUrl === null ? null : (
          <Reveal>
            <Evidence sourceUrl={sourceUrl} />
          </Reveal>
        )}
      </div>
    </section>
  );
}

export function Evidence({ sourceUrl }: { sourceUrl: string }) {
  const { once, daily } = useMessages(landingMessages).proof;
  const { singleReadTest, dailyCheck } = projectConfig.evidence;
  // Le test tel qu'il était au commit en ligne : c'est cette version-là qu'on vérifie.
  const rows = [
    { ...once, href: `${sourceUrl}/blob/${COMMIT ?? "main"}/${singleReadTest}` },
    { ...daily, href: `${sourceUrl}/actions/workflows/${dailyCheck}` },
  ];
  return (
    <ul className="divide-y divide-border border-y border-border">
      {rows.map(({ title, body, action, href }) => (
        <li key={href} className="py-5">
          <h3 className="font-medium">{title}</h3>
          <p className="mt-1 max-w-[30rem] text-muted-foreground">{body}</p>
          <a href={href} {...NEW_TAB} className={`touch-target relative mt-2 inline-flex items-center gap-1.5 ${TEXT_LINK}`}>
            {action}
            <Icon name="external" className="size-4" />
          </a>
        </li>
      ))}
    </ul>
  );
}
