import { m, useInView } from "motion/react";
import { Fragment, useRef } from "react";
import { projectConfig } from "../../../../project/config/index";
import { NEW_TAB } from "../../../core/links";
import { ButtonLink } from "../../../design-system/Button";
import { Heading } from "../../../design-system/Heading";
import { Icon } from "../../../design-system/Icon";
import { EASE_OUT } from "../../../design-system/motion";
import { useMessages } from "../../../i18n/context";
import { landingMessages } from "../messages";
import { Reveal } from "./Reveal";

/**
 * Une commande coupée seulement entre ses mots : « --abbrev » ne se scinde pas au
 * tiret. Une adresse, plus large qu'une ligne de téléphone, se coupe après ses
 * barres obliques, jamais au milieu d'un nom (« secr / et-share »).
 */
export function Words({ text }: { text: string }) {
  return text.split(" ").map((word, index) => (
    <Fragment key={index}>
      {index > 0 ? " " : null}
      {word.includes("/") ? (
        <Address text={word} />
      ) : (
        <span className={word.length > 24 ? "[overflow-wrap:anywhere]" : "whitespace-nowrap"}>{word}</span>
      )}
    </Fragment>
  ));
}

function Address({ text }: { text: string }) {
  // « https:// », « github.com/ », « ronael/ », « secret-share » : une coupure possible entre chaque.
  return text.split(/(?<=\/)(?!\/)/).map((part, index) => (
    <Fragment key={index}>
      {index > 0 ? <wbr /> : null}
      <span className="whitespace-nowrap">{part}</span>
    </Fragment>
  ));
}

/**
 * Les commandes réelles pour vérifier la signature du dernier déploiement et comparer
 * ce site-ci à sa construction. Les mêmes que dans le README.
 */
export function verifyCommands(origin: string): readonly string[] {
  const source = projectConfig.sourceUrl ?? "https://github.com/…";
  return [
    `git clone ${source} && cd ${source.slice(source.lastIndexOf("/") + 1)}`,
    "tag=$(git describe --tags --match 'deploy-*' --abbrev=0)",
    'gpg --import .github/deploy-key.asc && git verify-tag "$tag"',
    'git checkout "$tag" && pnpm install --frozen-lockfile',
    `pnpm live-check ${origin}`,
  ];
}

/** Ces commandes, puis la réponse à attendre : la page ne la vérifie pas elle-même. */
function Terminal({ origin }: { origin: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, margin: "0px 0px -15% 0px" });
  const { openSource } = useMessages(landingMessages);
  const lines = [...verifyCommands(origin).map((text) => ({ kind: "command", text })), { kind: "result", text: openSource.expected }];

  return (
    <div ref={ref} className="ink-surface overflow-hidden rounded-[22px] shadow-window">
      <div className="flex items-center gap-2 border-b border-ink-border px-5 py-3 text-[0.8125rem] text-ink-muted">
        <Icon name="shield" className="size-4" />
        {openSource.terminal}
      </div>
      <div className="grid gap-2.5 p-5 font-mono text-[0.8125rem] leading-relaxed sm:p-6">
        {lines.map((line, index) => (
          <m.p
            key={line.text}
            initial={{ opacity: 0, y: 4 }}
            animate={seen ? { opacity: 1, y: 0 } : { opacity: 0, y: 4 }}
            transition={{ duration: 0.4, delay: 0.15 + index * 0.45, ease: EASE_OUT }}
            className={line.kind === "result" ? "flex gap-2 pt-2 text-ink-foreground" : "flex gap-2 text-ink-foreground/85"}
          >
            {line.kind === "result" ? <Icon name="check" className="mt-0.5 size-4 shrink-0 text-seal" strokeWidth={2} /> : <span className="shrink-0 select-none text-ink-muted">$</span>}
            {/* Une ligne trop longue passe à la suivante entre deux mots, alignée sur la commande. */}
            {/* La réponse est une phrase : coupée en mots, un lecteur d'écran de téléphone s'arrêterait à chacun. */}
            <span className="min-w-0">{line.kind === "result" ? line.text : <Words text={line.text} />}</span>
          </m.p>
        ))}
      </div>
    </div>
  );
}

export function OpenSourceSection({ origin }: { origin: string }) {
  const { sourceUrl, creation } = projectConfig;
  const { openSource } = useMessages(landingMessages);
  return (
    <section aria-labelledby="code-titre" className="gutter mx-auto w-full max-w-[76rem] pt-8 pb-14 lg:pb-20">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-12 rounded-window bg-card p-6 shadow-card sm:p-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-14 lg:p-14">
        <Reveal>
          <Heading id="code-titre" level={2} size="heading" lead={openSource.title} />
          <p className="mt-6 text-muted-foreground">{openSource.body}</p>
          {creation === "private" ? <p className="mt-4 text-muted-foreground">{openSource.private}</p> : null}
          {sourceUrl === null ? null : (
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink href={sourceUrl} {...NEW_TAB} variant="primary" icon="github">
                {openSource.viewSource}
              </ButtonLink>
            </div>
          )}
        </Reveal>
        <Reveal delay={0.1}>
          <Terminal origin={origin} />
        </Reveal>
      </div>
    </section>
  );
}
