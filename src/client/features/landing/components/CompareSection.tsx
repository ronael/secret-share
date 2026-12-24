import { CHECKED_ON, ELSEWHERE, QUESTIONS, type QuestionId, SERVICES } from "../../../../project/comparison";
import { projectConfig } from "../../../../project/config/index";
import { IN_PLACE } from "../../../core/links";
import { AnswerTable } from "../../../design-system/AnswerTable";
import { ButtonLink } from "../../../design-system/Button";
import { Heading } from "../../../design-system/Heading";
import { Template } from "../../../design-system/Template";
import { useFormat, useLocale, useMessages } from "../../../i18n/context";
import { landingMessages } from "../messages";
import { Reveal } from "./Reveal";

/** Nous et les autres, aux mêmes questions : assez pour situer le service, le détail est sur la page de comparaison. */
export function CompareSection() {
  const { compare } = useMessages(landingMessages);
  return (
    <section aria-labelledby="comparer-titre" className="gutter mx-auto w-full max-w-[76rem] pt-14 pb-24 lg:pt-20 lg:pb-32">
      <Reveal>
        <Heading id="comparer-titre" level={2} size="heading" lead={compare.title} className="max-w-[44rem]" />
        <p className="mt-6 max-w-[36rem] text-lead text-muted-foreground">{compare.body}</p>
      </Reveal>
      <Reveal delay={0.1} className="mt-10 lg:mt-14">
        <ShortTable />
      </Reveal>
      <FullComparison />
    </section>
  );
}

/** Quelques questions et quelques services, sans lien : chaque réponse a sa source sur la page de comparaison. */
export function ShortTable() {
  const locale = useLocale();
  const { compare } = useMessages(landingMessages);
  const services = SERVICES.filter(({ home }) => home);
  const questions = (Object.keys(QUESTIONS) as QuestionId[]).filter((id) => QUESTIONS[id].home);
  return (
    <AnswerTable
      caption={<Template text={compare.caption} slots={{ date: <time dateTime={CHECKED_ON.day}>{CHECKED_ON[locale]}</time> }} />}
      corner={compare.corner}
      columns={services.map(({ name }) => name)}
      rows={questions.map((id) => ({
        question: (QUESTIONS[id].short ?? QUESTIONS[id])[locale],
        answers: services.map(({ answers }) => (answers[id].short ?? answers[id])[locale]),
      }))}
    />
  );
}

/** Le chemin vers la page, et les services que le tableau ne montre pas : sans eux, notre choix pourrait tromper. */
export function FullComparison() {
  const locale = useLocale();
  const format = useFormat();
  const { compare } = useMessages(landingMessages);
  return (
    <div className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-5">
      <ButtonLink href={projectConfig.pages.compare[locale].path} {...IN_PLACE} variant="secondary" size="lg" iconEnd="arrow-right">
        {compare.action}
      </ButtonLink>
      <div className="text-[0.9375rem] text-muted-foreground">
        <p>{compare.more}</p>
        <p>
          <Template text={compare.elsewhere} slots={{ names: format.list(ELSEWHERE.map(({ name }) => name)) }} />
        </p>
      </div>
    </div>
  );
}
