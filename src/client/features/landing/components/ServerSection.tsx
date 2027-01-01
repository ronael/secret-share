import { useInView } from "motion/react";
import { useRef, useState } from "react";
import { isPublished, projectConfig } from "../../../../project/config/index";
import { TEXT_CIPHERTEXT_BYTES } from "../../../../shared/layout";
import { IN_PLACE } from "../../../core/links";
import { CipherText } from "../../../design-system/CipherText";
import { randomGlyphs } from "../../../design-system/glyphs";
import { Heading } from "../../../design-system/Heading";
import { Icon, type IconName } from "../../../design-system/Icon";
import { useFormat, useLocale, useMessages } from "../../../i18n/context";
import { landingMessages } from "../messages";
import { Reveal } from "./Reveal";

/** Ce que le chiffrement ne peut pas faire, dans cet ordre ; les textes viennent des messages. */
const LIMIT_ICONS = { device: "laptop", link: "link", code: "shield", traces: "server" } as const satisfies Record<string, IconName>;
type LimitName = keyof typeof LIMIT_ICONS;
export const LIMITS = Object.keys(LIMIT_ICONS) as LimitName[];

/** Une chose que le chiffrement ne peut pas faire. Celle qui touche au code du site mène à la page qui explique comment le vérifier. */
export function Limit({ limit }: { limit: LimitName }) {
  const locale = useLocale();
  const { server } = useMessages(landingMessages);
  const { title, body } = server.limits[limit];
  return (
    <>
      <Icon name={LIMIT_ICONS[limit]} className="size-5 text-ink-muted" />
      <h4 className="mt-4 font-medium text-ink-foreground">{title}</h4>
      <p className="mt-2 text-ink-muted">{body}</p>
      {limit === "code" && isPublished("trust") ? (
        <a
          href={projectConfig.pages.trust[locale].path}
          {...IN_PLACE}
          className="touch-target relative mt-3 inline-block rounded-sm text-ink-foreground underline decoration-ink-muted underline-offset-[0.2em] transition-colors duration-150 hover:decoration-ink-foreground"
        >
          {server.trust}
        </a>
      ) : null}
    </>
  );
}

/** Ce que garde le serveur, montré tel quel, puis ce que le chiffrement ne peut pas faire. */
export function ServerSection() {
  const record = useRef<HTMLDListElement>(null);
  const seen = useInView(record, { once: true, margin: "0px 0px -20% 0px" });
  const [values] = useState(() => ({ id: randomGlyphs(22), hash: randomGlyphs(43), follow: randomGlyphs(43) }));
  const { server } = useMessages(landingMessages);
  const format = useFormat();

  const rows: readonly { key: string; label: string; value: string; note: string }[] = [
    { key: "id", ...server.rows.id, value: values.id },
    { key: "hash", ...server.rows.hash, value: `${values.hash.slice(0, 22)}…` },
    { key: "follow", ...server.rows.follow, value: `${values.follow.slice(0, 22)}…` },
    { key: "content", ...server.rows.content, value: format.bytes(TEXT_CIPHERTEXT_BYTES) },
    { key: "attempts", ...server.rows.attempts, value: String(projectConfig.limits.openAttempts) },
    { key: "expiry", ...server.rows.expiry, value: format.duration(projectConfig.ttl.defaultSeconds) },
  ];

  return (
    <section aria-labelledby="serveur-titre" className="px-3 sm:px-4">
      <div className="ink-surface mx-auto w-full max-w-[82rem] rounded-[2rem] px-5 py-20 sm:rounded-[2.5rem] sm:px-10 lg:px-16 lg:py-28">
        <Reveal>
          <Heading id="serveur-titre" level={2} size="heading" tone="ink" lead={server.title} className="max-w-[44rem]" />
        </Reveal>

        <div className="mt-14 grid gap-12 lg:grid-cols-[1.25fr_1fr] lg:gap-16">
          <Reveal>
            <figure className="rounded-[22px] bg-ink-raised p-5 shadow-[inset_0_0_0_1px_var(--ink-border)] sm:p-7">
              <figcaption className="flex items-center gap-2 text-sm text-ink-muted">
                <Icon name="server" className="size-4" />
                {server.record}
              </figcaption>
              <dl ref={record} className="mt-6 grid gap-5">
                {rows.map((row) => (
                  <div key={row.key} className="grid gap-1 sm:grid-cols-[7.5rem_1fr] sm:gap-4">
                    <dt className="font-mono text-[0.8125rem] text-ink-muted">{row.label}</dt>
                    <dd className="min-w-0">
                      <p className="font-mono text-[0.875rem] break-all text-ink-foreground">
                        {seen ? <CipherText text={row.value} mode="decipher" /> : <span className="opacity-0">{row.value}</span>}
                      </p>
                      <p className="mt-0.5 text-sm text-ink-muted">{row.note}</p>
                    </dd>
                  </div>
                ))}
              </dl>
            </figure>
          </Reveal>

          <Reveal delay={0.1}>
            <h3 className="text-lg font-medium text-ink-foreground">{server.neverTitle}</h3>
            <ul className="mt-5 grid gap-3.5">
              {server.never.map((item) => (
                <li key={item} className="flex items-start gap-3 text-ink-foreground/90">
                  <Icon name="eye-off" className="mt-0.5 size-5 text-ink-muted" />
                  {item}
                </li>
              ))}
            </ul>
            <p className="mt-8 text-sm leading-relaxed text-ink-muted">
              {server.fullAccess}
            </p>
          </Reveal>
        </div>

        <div className="mt-24 border-t border-ink-border pt-14 lg:mt-28">
          <Reveal>
            <h3 className="text-heading text-ink-foreground">{server.limitsTitle}</h3>
          </Reveal>
          <div className="mt-10 grid gap-x-12 gap-y-10 sm:grid-cols-2">
            {LIMITS.map((limit, index) => (
              <Reveal key={limit} delay={index * 0.06}>
                <Limit limit={limit} />
              </Reveal>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
