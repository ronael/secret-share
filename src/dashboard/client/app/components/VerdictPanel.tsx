import { useStore } from "../../../../client/core/use-store";
import { Button } from "../../../../client/design-system/Button";
import { cn } from "../../../../client/design-system/cn";
import { Crossfade } from "../../../../client/design-system/Crossfade";
import { DrawnCheck } from "../../../../client/design-system/DrawnCheck";
import { Icon } from "../../../../client/design-system/Icon";
import { Spinner } from "../../../../client/design-system/Spinner";
import { StepHeading } from "../../../../client/design-system/StepHeading";
import { TEXT_LINK } from "../../../../client/design-system/text-link";
import { NEW_TAB } from "../../../../client/core/links";
import { useDocumentTitle } from "../../../../client/core/use-document-title";
import type { CheckLine, CheckState } from "../../core/check";
import { activityMessages } from "../../features/activity/messages";
import { healthMessages } from "../../features/health/messages";
import { useMessages } from "../../i18n/context";
import { checkLine } from "../check-lines";
import { appMessages } from "../messages";
import type { BoardStore } from "../store";

const FACES: Record<CheckState, () => React.ReactNode> = {
  pending: () => <Spinner className="text-muted-foreground" />,
  fine: () => <DrawnCheck drawn className="size-[1.125rem]" />,
  problem: () => <Icon name="alert" className="size-[1.125rem] text-danger-text" />,
  unknown: () => <Icon name="wifi-off" className="size-[1.125rem] text-muted-foreground" />,
  later: () => <Icon name="clock" className="size-[1.125rem] text-muted-foreground" />,
};

/** Ce qu'un problème veut dire, et où aller voir. */
function Explanation({ line }: { line: CheckLine }) {
  return (
    <>
      {line.explain}
      {line.link === undefined ? null : (
        <>
          {" "}
          <a href={line.link.href} {...NEW_TAB} className={cn(TEXT_LINK, "whitespace-nowrap")}>
            {line.link.label}
          </a>
        </>
      )}
    </>
  );
}

function CheckRow({ line, said, unanswered }: { line: CheckLine; said: string; unanswered: string }) {
  const detail = line.state === "unknown" ? unanswered : line.detail;
  const quiet = line.state !== "fine" && line.state !== "problem";
  return (
    <li className="grid grid-cols-[1.125rem_minmax(0,1fr)] gap-x-3.5 border-t border-border py-3 first:border-t-0">
      <Crossfade id={line.state} className="pt-[0.1875rem]">
        {FACES[line.state]()}
      </Crossfade>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <p className={cn(quiet && "text-muted-foreground", line.state === "problem" && "font-medium")}>
          {line.label}
          <span className="sr-only">, {said}</span>
        </p>
        {detail === undefined ? null : <p className="text-sm text-muted-foreground tabular-nums">{detail}</p>}
        {line.explain === undefined ? null : (
          <p className="mt-0.5 w-full text-[0.9375rem] text-muted-foreground">
            <Explanation line={line} />
          </p>
        )}
      </div>
    </li>
  );
}

/** Tout va-t-il bien ? La réponse en toutes lettres, puis ce qui a été vérifié pour le dire. */
export function VerdictPanel({ store }: { store: BoardStore }) {
  const t = useMessages(appMessages);
  const activity = useMessages(activityMessages);
  const health = useMessages(healthMessages);
  const { verdict, checks } = useStore(store);
  const lines = checks.map((check) => checkLine(check, { activity: activity.check, health: health.check }));
  // Le problème le plus pressant est le titre de la page : il ne se répète pas dans la liste.
  const worst = verdict.name === "problem" ? lines[0] : undefined;
  const { lead, soft } = t.verdict(verdict, worst?.label ?? "");
  useDocumentTitle(lead.replace(/\.$/, ""));
  return (
    <section aria-label={t.checks}>
      <div role="status">
        <StepHeading step={worst?.id ?? verdict.name} lead={lead} soft={soft} />
        {worst?.explain === undefined ? null : (
          <p className="mt-6 grid max-w-[34rem] grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3 text-lead text-muted-foreground">
            <Icon name="alert" className="mt-[0.3em] text-danger-text" />
            <span>
              <Explanation line={worst} />
            </span>
          </p>
        )}
      </div>
      {verdict.name === "session" ? (
        <Button className="mt-7" onClick={() => window.location.reload()}>
          {t.signIn}
        </Button>
      ) : null}
      <ul className="mt-7 max-w-[38rem] sm:mt-9">
        {lines
          .filter((line) => line !== worst)
          .map((line) => (
            <CheckRow key={line.id} line={line} said={t.states[line.state]} unanswered={t.unanswered} />
          ))}
      </ul>
    </section>
  );
}
