import type { ReactNode } from "react";
import { isPublished, projectConfig } from "../../../../project/config/index";
import { TEXT_CIPHERTEXT_BYTES } from "../../../../shared/layout";
import { IN_PLACE, NEW_TAB } from "../../../core/links";
import { ButtonLink } from "../../../design-system/Button";
import { cn } from "../../../design-system/cn";
import { Heading } from "../../../design-system/Heading";
import { Icon } from "../../../design-system/Icon";
import { useFormat, useLocale, useMessages } from "../../../i18n/context";
import { landingMessages } from "../messages";
import { REQUEST_LINKS } from "./AskSection";
import { FullComparison, ShortTable } from "./CompareSection";
import { CHUNKS } from "./FilesSection";
import { Facts, Title, TITLE_FIT } from "./Hero";
import { verifyCommands, Words } from "./OpenSourceSection";
import { Evidence } from "./ProofSection";
import { LIMIT_ICONS } from "./ServerSection";

const WIDTH = "gutter mx-auto w-full max-w-[76rem]";
const TWO_COLUMNS = "grid grid-cols-[minmax(0,1fr)] gap-x-20 gap-y-10 lg:grid-cols-2";
const BODY = "mt-6 max-w-[30rem] text-lead text-muted-foreground";

/**
 * L'accueil sans script : les textes de HomePage, dans le même ordre, sans les scènes animées ni les
 * essais, qui ont besoin de JavaScript (`notice` le dit, à la place du formulaire). Un texte ajouté à
 * l'accueil doit aussi paraître ici : test/node/public-pages.test.ts le vérifie. Aucun style en ligne,
 * que la CSP refuserait, et rien de tiré au hasard, pour que la construction reste reproductible.
 */
export function PlainHome({ notice }: { notice: ReactNode }) {
  return (
    <>
      <Start notice={notice} />
      <Proof />
      <Steps />
      <Received />
      <Storage />
      <Files />
      {isPublished("request") ? <Asking /> : null}
      <OpenSource />
      {isPublished("compare") ? <Comparing /> : null}
    </>
  );
}

/** Les mêmes places que dans Hero : sur téléphone, le titre, l'avis, puis l'explication ; sur grand écran, l'avis à droite. */
function Start({ notice }: { notice: ReactNode }) {
  const { hero } = useMessages(landingMessages);
  return (
    <section
      className={cn(
        WIDTH,
        "grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-8 pt-2 pb-16 sm:pt-[clamp(0.75rem,6svh,3rem)]",
        "lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] lg:grid-rows-[auto_1fr] lg:gap-y-7 lg:pt-16 lg:pb-24",
      )}
    >
      <div className={cn(TITLE_FIT, "lg:col-start-1 lg:row-start-1 lg:pt-10")}>
        <Title />
      </div>
      <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:pt-10">{notice}</div>
      <div className="lg:col-start-1 lg:row-start-2">
        <p className="max-w-[31rem] text-lead text-muted-foreground">{hero.intro}</p>
        <Facts className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground lg:mt-10" />
      </div>
    </section>
  );
}

function Proof() {
  const { proof } = useMessages(landingMessages);
  const { sourceUrl } = projectConfig;
  return (
    <section aria-labelledby="preuve-titre" className={cn(WIDTH, TWO_COLUMNS, "py-16 lg:py-24")}>
      <div>
        <Heading id="preuve-titre" level={2} size="heading" lead={proof.lead} soft={proof.soft} />
        <p className={BODY}>{proof.body}</p>
      </div>
      {sourceUrl === null ? null : <Evidence sourceUrl={sourceUrl} />}
    </section>
  );
}

function Steps() {
  const { steps } = useMessages(landingMessages);
  return (
    <section aria-labelledby="etapes-titre" className={cn(WIDTH, "py-16 lg:py-24")}>
      <Heading id="etapes-titre" level={2} size="heading" lead={steps.lead} soft={steps.soft} className="max-w-[44rem]" />
      <ol className="mt-14 grid gap-x-12 gap-y-14 lg:grid-cols-3">
        {steps.items.map((step, index) => (
          <li key={step.title}>
            <p className="font-mono text-sm text-seal-text">{String(index + 1).padStart(2, "0")}</p>
            <h3 className="mt-3 text-[1.625rem] leading-tight font-medium tracking-[-0.03em] text-balance">{step.title}</h3>
            <p className="mt-4 max-w-[30rem] text-muted-foreground">{step.body}</p>
            <p className="mt-5 max-w-[30rem] border-t border-border pt-4 text-muted-foreground">
              <span className="font-medium text-foreground">{steps.instead}</span> {step.instead}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Received() {
  const { received } = useMessages(landingMessages);
  return (
    <section aria-labelledby="destinataire-titre" className={cn(WIDTH, "pt-8 pb-24 lg:pt-12 lg:pb-32")}>
      <Heading id="destinataire-titre" level={2} size="heading" lead={received.lead} soft={received.soft} className="max-w-[44rem]" />
      <p className="mt-6 max-w-[36rem] text-lead text-muted-foreground">{received.body}</p>
    </section>
  );
}

function Storage() {
  const { server } = useMessages(landingMessages);
  const format = useFormat();
  const { id, hash, follow, content, attempts, expiry } = server.rows;
  // L'identifiant et les empreintes ne sont que du bruit, que la page animée tire au hasard : rien à en montrer.
  const rows: readonly { label: string; note: string; value?: string }[] = [
    id,
    hash,
    follow,
    { ...content, value: format.bytes(TEXT_CIPHERTEXT_BYTES) },
    { ...attempts, value: String(projectConfig.limits.openAttempts) },
    { ...expiry, value: format.duration(projectConfig.ttl.defaultSeconds) },
  ];
  return (
    <section aria-labelledby="serveur-titre" className="px-3 sm:px-4">
      <div className="ink-surface mx-auto w-full max-w-[82rem] rounded-[2rem] px-5 py-20 sm:rounded-[2.5rem] sm:px-10 lg:px-16 lg:py-28">
        <Heading id="serveur-titre" level={2} size="heading" tone="ink" lead={server.lead} soft={server.soft} className="max-w-[44rem]" />
        <div className="mt-14 grid gap-12 lg:grid-cols-[1.25fr_1fr] lg:gap-16">
          <figure className="rounded-[22px] bg-ink-raised p-5 shadow-[inset_0_0_0_1px_var(--ink-border)] sm:p-7">
            <figcaption className="flex items-center gap-2 text-sm text-ink-muted">
              <Icon name="server" className="size-4" />
              {server.record}
            </figcaption>
            <dl className="mt-6 grid gap-5">
              {rows.map(({ label, value, note }) => (
                <div key={label} className="grid gap-1 sm:grid-cols-[7.5rem_1fr] sm:gap-4">
                  <dt className="font-mono text-[0.8125rem] text-ink-muted">{label}</dt>
                  <dd className="min-w-0">
                    {value === undefined ? null : <p className="font-mono text-[0.875rem] break-all text-ink-foreground">{value}</p>}
                    <p className="mt-0.5 text-sm text-ink-muted">{note}</p>
                  </dd>
                </div>
              ))}
            </dl>
          </figure>
          <div>
            <h3 className="text-lg font-medium text-ink-foreground">{server.neverTitle}</h3>
            <ul className="mt-5 grid gap-3.5">
              {server.never.map((item) => (
                <li key={item} className="flex items-start gap-3 text-ink-foreground/90">
                  <Icon name="eye-off" className="mt-0.5 size-5 text-ink-muted" />
                  {item}
                </li>
              ))}
            </ul>
            <p className="mt-8 text-sm leading-relaxed text-ink-muted">{server.fullAccess}</p>
          </div>
        </div>
        <div className="mt-24 border-t border-ink-border pt-14 lg:mt-28">
          <h3 className="text-heading text-ink-foreground">
            {server.limitsLead} <span className="text-ink-muted">{server.limitsSoft}</span>
          </h3>
          <div className="mt-10 grid gap-x-12 gap-y-10 sm:grid-cols-2">
            {(Object.keys(LIMIT_ICONS) as (keyof typeof LIMIT_ICONS)[]).map((key) => (
              <div key={key}>
                <Icon name={LIMIT_ICONS[key]} className="size-5 text-ink-muted" />
                <h4 className="mt-4 font-medium text-ink-foreground">{server.limits[key].title}</h4>
                <p className="mt-2 text-ink-muted">{server.limits[key].body}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function Files() {
  const { files } = useMessages(landingMessages);
  return (
    <section aria-labelledby="fichiers-titre" className={cn(WIDTH, TWO_COLUMNS, "items-center py-24 lg:py-28")}>
      <div>
        <Heading id="fichiers-titre" level={2} size="heading" lead={files.lead} soft={files.soft} />
        <p className={BODY}>{files.body}</p>
      </div>
      <div className="rounded-window bg-card p-5 shadow-card sm:p-7">
        <div className="flex items-center gap-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-[14px] bg-muted text-foreground shadow-[inset_0_0_0_1px_var(--border)]">
            <Icon name="file" />
          </span>
          <div className="min-w-0">
            <p className="truncate font-mono text-[0.9375rem]">{files.sampleName}</p>
            <p className="text-sm text-muted-foreground tabular-nums">{files.sampleSize}</p>
          </div>
        </div>
        <p className="mt-5 text-sm text-muted-foreground">{files.chunks(CHUNKS)}</p>
      </div>
    </section>
  );
}

function Asking() {
  const locale = useLocale();
  const { ask } = useMessages(landingMessages);
  return (
    <section aria-labelledby="demander-titre" className={cn(WIDTH, TWO_COLUMNS, "items-center pt-6 pb-24 lg:pt-8 lg:pb-32")}>
      <div>
        <Heading id="demander-titre" level={2} size="heading" lead={ask.lead} soft={ask.soft} />
        <p className={BODY}>{ask.body}</p>
        <ButtonLink href={projectConfig.pages.request[locale].path} {...IN_PLACE} variant="secondary" size="lg" iconEnd="arrow-right" className="mt-8">
          {ask.action}
        </ButtonLink>
      </div>
      <dl className="grid gap-6 rounded-window bg-card p-5 shadow-card sm:p-7">
        {(Object.keys(REQUEST_LINKS) as (keyof typeof REQUEST_LINKS)[]).map((link) => (
          <div key={link}>
            <dt className="flex items-center gap-2 font-medium">
              <Icon name={REQUEST_LINKS[link]} className="size-4 text-muted-foreground" />
              {ask.links[link].name}
            </dt>
            <dd className="mt-1.5 text-muted-foreground">
              <p>{ask.links[link].place}</p>
              <p>{ask.links[link].right}</p>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function OpenSource() {
  const { sourceUrl, creation, domain } = projectConfig;
  const { openSource } = useMessages(landingMessages);
  return (
    <section aria-labelledby="code-titre" className={cn(WIDTH, "pt-8 pb-14 lg:pb-20")}>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-12 rounded-window bg-card p-6 shadow-card sm:p-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-14 lg:p-14">
        <div>
          <Heading id="code-titre" level={2} size="heading" lead={openSource.lead} soft={openSource.soft} />
          <p className="mt-6 text-muted-foreground">{openSource.body}</p>
          {creation === "private" ? <p className="mt-4 text-muted-foreground">{openSource.private}</p> : null}
          {sourceUrl === null ? null : (
            <ButtonLink href={sourceUrl} {...NEW_TAB} icon="github" className="mt-8">
              {openSource.viewSource}
            </ButtonLink>
          )}
        </div>
        <div className="ink-surface overflow-hidden rounded-[22px] shadow-window">
          <h3 className="flex items-center gap-2 border-b border-ink-border px-5 py-3 text-[0.8125rem] text-ink-muted">
            <Icon name="shield" className="size-4" />
            {openSource.terminal}
          </h3>
          <div className="grid gap-2.5 p-5 font-mono text-[0.8125rem] leading-relaxed sm:p-6">
            {verifyCommands(`https://${domain}`).map((command) => (
              <p key={command} className="flex gap-2 text-ink-foreground/85">
                <span className="shrink-0 select-none text-ink-muted">$</span>
                <span className="min-w-0">
                  <Words text={command} />
                </span>
              </p>
            ))}
            <p className="flex gap-2 pt-2 text-ink-foreground">
              <Icon name="check" className="mt-0.5 size-4 shrink-0 text-seal" strokeWidth={2} />
              <span className="min-w-0">{openSource.expected}</span>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

function Comparing() {
  const { compare } = useMessages(landingMessages);
  return (
    <section aria-labelledby="comparer-titre" className={cn(WIDTH, "pt-14 pb-24 lg:pt-20 lg:pb-32")}>
      <Heading id="comparer-titre" level={2} size="heading" lead={compare.lead} soft={compare.soft} className="max-w-[44rem]" />
      <p className="mt-6 mb-10 max-w-[36rem] text-lead text-muted-foreground lg:mb-14">{compare.body}</p>
      <ShortTable />
      <FullComparison />
    </section>
  );
}
