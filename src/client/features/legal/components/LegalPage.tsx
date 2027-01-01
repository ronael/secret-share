import type { ReactNode } from "react";
import { projectConfig } from "../../../../project/config/index";
import { NEW_TAB } from "../../../core/links";
import { Heading } from "../../../design-system/Heading";
import { Template } from "../../../design-system/Template";
import { TEXT_LINK } from "../../../design-system/text-link";
import { useMessages } from "../../../i18n/context";
import { legalMessages } from "../messages";

const CARD_TEXT = "mt-2 text-[0.9375rem] text-muted-foreground [text-wrap:pretty]";

function Card({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="rounded-[22px] bg-card p-6 shadow-card">
      <h2 id={id} className="text-sm font-medium text-muted-foreground">
        {label}
      </h2>
      {children}
    </section>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-16">
      <h2 id={id} className="text-card-title text-foreground">
        {title}
      </h2>
      <div className="mt-5 grid gap-4 text-muted-foreground [text-wrap:pretty]">{children}</div>
    </section>
  );
}

/**
 * Qui répond du site, ce qu'il interdit, comment signaler un lien, et ce qu'il garde : ce
 * que la loi demande à un hébergeur de dire, dans les mots de tout le monde. Sur le site
 * officiel, l'éditeur est un particulier, qui n'est pas nommé (projectConfig.legal).
 */
export function LegalPage() {
  const t = useMessages(legalMessages);
  const { contact, legal, sourceUrl } = projectConfig;
  const { host } = legal;
  const email =
    contact.abuse === null ? null : (
      <a href={`mailto:${contact.abuse}`} className={`${TEXT_LINK} [overflow-wrap:anywhere]`}>
        {contact.abuse}
      </a>
    );
  const policy =
    host === null ? null : (
      <a href={host.privacyPolicy} {...NEW_TAB} className={TEXT_LINK}>
        {t.data.policy}
      </a>
    );

  return (
    <div className="gutter mx-auto w-full max-w-[42rem] pt-8 pb-24 sm:pt-[clamp(1.5rem,9svh,5rem)]">
      <Heading lead={t.lead} soft={t.soft} />

      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        <Card id="editeur" label={t.publisher.label}>
          <p className="mt-2 font-medium text-foreground [overflow-wrap:anywhere]">{t.publisher.name}</p>
          {t.publisher.body === null ? null : <p className={CARD_TEXT}>{t.publisher.body}</p>}
          {email === null ? null : (
            <p className="mt-4 text-[0.9375rem] text-muted-foreground">
              {t.publisher.contact}
              <br />
              {email}
            </p>
          )}
          {legal.url === null ? null : (
            <p className="mt-4 text-[0.9375rem]">
              <a href={legal.url} {...NEW_TAB} className={TEXT_LINK}>
                {t.publisher.own}
              </a>
            </p>
          )}
        </Card>
        {t.software === null ? null : (
          <Card id="logiciel" label={t.software.label}>
            <p className="mt-2 font-medium text-foreground">{t.software.name}</p>
            <p className={CARD_TEXT}>{t.software.body}</p>
            {sourceUrl === null ? null : (
              <p className="mt-4 text-[0.9375rem]">
                <a href={sourceUrl} {...NEW_TAB} className={TEXT_LINK}>
                  {t.software.source}
                </a>
              </p>
            )}
          </Card>
        )}
        {host === null || t.host === null ? null : (
          <Card id="hebergeur" label={t.host.label}>
            <address className="mt-2 not-italic text-muted-foreground">
              <span className="block font-medium text-foreground">{host.name}</span>
              <span className="mt-2 block text-[0.9375rem]">{host.street}</span>
              <span className="block text-[0.9375rem]">{host.city}</span>
              <span className="block text-[0.9375rem]">{t.host.country}</span>
              <span className="mt-2 block text-[0.9375rem] whitespace-nowrap">{host.phone}</span>
            </address>
            <p className="mt-4 text-[0.9375rem] text-muted-foreground [text-wrap:pretty]">{t.host.storage}</p>
          </Card>
        )}
      </div>

      <Section id="interdit" title={t.rules.title}>
        {t.rules.body.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
      </Section>

      {email === null ? null : (
        <Section id="signaler" title={t.report.title}>
          <p>
            <Template text={t.report.write} slots={{ email }} />
          </p>
          <p>{t.report.how}</p>
          <p>{t.report.answered}</p>
          <p>{t.report.authorities}</p>
        </Section>
      )}

      <Section id="donnees" title={t.data.title}>
        <dl className="grid border-b border-border">
          {t.data.items.map((item) => (
            <div key={item.term} className="grid gap-1 border-t border-border py-5 sm:grid-cols-[10.5rem_minmax(0,1fr)] sm:gap-6">
              <dt className="font-medium text-foreground">{item.term}</dt>
              <dd>{item.text}</dd>
            </div>
          ))}
        </dl>
        <p>
          <Template text={t.data.host} slots={{ policy }} />
        </p>
        {email === null ? null : (
          <p>
            <Template text={t.data.rights} slots={{ email }} />
          </p>
        )}
      </Section>

      <Section id="garantie" title={t.warranty.title}>
        <p>{t.warranty.body}</p>
      </Section>

      {t.updated === null ? null : <p className="mt-16 text-sm text-muted-foreground">{t.updated}</p>}
    </div>
  );
}
