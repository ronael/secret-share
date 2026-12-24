import type { ReactNode } from "react";
import { CHECKED_ON, ELSEWHERE, type Fact, QUESTIONS, type QuestionId, SERVICES, UNREAD } from "../../../../project/comparison";
import { projectConfig } from "../../../../project/config/index";
import { IN_PLACE, NEW_TAB } from "../../../core/links";
import { AnswerTable } from "../../../design-system/AnswerTable";
import { Heading } from "../../../design-system/Heading";
import { Template } from "../../../design-system/Template";
import { TEXT_LINK } from "../../../design-system/text-link";
import { useLocale, useMessages } from "../../../i18n/context";
import { compareMessages } from "../messages";

const WIDTH = "gutter mx-auto w-full max-w-[76rem]";

/** Une réponse mène à la page où elle a été lue : c'est la réponse elle-même qu'on ouvre. */
function Sourced({ fact }: { fact: Fact }) {
  const locale = useLocale();
  return (
    <a href={fact.source} {...NEW_TAB} className={TEXT_LINK}>
      {fact[locale]}
    </a>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="text-card-title">
        {title}
      </h2>
      <div className="mt-4 grid gap-4 text-muted-foreground">{children}</div>
    </section>
  );
}

/** Les mêmes questions à chaque service, une source par réponse. Les faits viennent de src/project/comparison.ts. */
export function ComparePage() {
  const locale = useLocale();
  const t = useMessages(compareMessages);
  const { abuse } = projectConfig.contact;
  const date = <time dateTime={CHECKED_ON.day}>{CHECKED_ON[locale]}</time>;
  const kinds = SERVICES.map(({ name, url, kind }) => <Sourced key={name} fact={{ ...kind, source: url }} />);
  const questions = Object.keys(QUESTIONS) as QuestionId[];

  return (
    <>
      <div className={`${WIDTH} pt-8 sm:pt-[clamp(1.5rem,9svh,5rem)]`}>
        <Heading lead={t.title} />
        <p className="mt-6 max-w-[44rem] text-lead text-muted-foreground">
          <Template
            text={t.intro}
            slots={{
              check: (
                <a href={projectConfig.pages.trust[locale].path} {...IN_PLACE} className={TEXT_LINK}>
                  {t.check}
                </a>
              ),
            }}
          />
        </p>
      </div>

      <div className={`${WIDTH} mt-10 sm:mt-14`}>
        <AnswerTable
          caption={<Template text={t.table.caption} slots={{ date }} />}
          corner={t.table.corner}
          columns={SERVICES.map(({ name }) => name)}
          rows={[
            { question: t.table.kind, answers: kinds },
            ...questions.map((id) => ({
              question: QUESTIONS[id][locale],
              answers: SERVICES.map(({ name, answers }) => <Sourced key={name} fact={answers[id]} />),
            })),
          ]}
        />
      </div>

      <div className={`${WIDTH} grid grid-cols-[minmax(0,1fr)] gap-x-20 gap-y-14 pt-16 pb-24 lg:grid-cols-2 lg:pt-20`}>
        <Section id="ailleurs" title={t.elsewhere.title}>
          <p>{t.elsewhere.body}</p>
          <dl className="grid border-b border-border">
            {ELSEWHERE.map(({ name, url, facts }) => (
              <div key={name} className="grid gap-1 border-t border-border py-5 sm:grid-cols-[7rem_minmax(0,1fr)] sm:gap-6">
                <dt>
                  <a href={url} {...NEW_TAB} className={`${TEXT_LINK} font-medium`}>
                    {name}
                  </a>
                </dt>
                <dd className="grid gap-1.5">
                  {facts.length === 0 ? <p>{UNREAD[locale]}</p> : null}
                  {facts.map((fact) => (
                    <p key={fact.source}>
                      <Sourced fact={fact} />
                    </p>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </Section>
        <div className="grid content-start gap-y-14">
          <Section id="lecture" title={t.method.title}>
            {t.method.body.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </Section>
          {abuse === null ? null : (
            <Section id="erreur" title={t.correction.title}>
              <p>
                <Template
                  text={t.correction.body}
                  slots={{
                    email: (
                      <a href={`mailto:${abuse}`} className={`${TEXT_LINK} whitespace-nowrap`}>
                        {abuse}
                      </a>
                    ),
                  }}
                />
              </p>
            </Section>
          )}
        </div>
      </div>
    </>
  );
}
