import type { ChangeEvent } from "react";
import { useStore } from "../../../../../client/core/use-store";
import { AutoHeight } from "../../../../../client/design-system/AutoHeight";
import { Button } from "../../../../../client/design-system/Button";
import { cn } from "../../../../../client/design-system/cn";
import { Crossfade } from "../../../../../client/design-system/Crossfade";
import { DrawnCheck } from "../../../../../client/design-system/DrawnCheck";
import { Field, FIELD_CLASS, SECRET_FIELD } from "../../../../../client/design-system/Field";
import { Icon } from "../../../../../client/design-system/Icon";
import { Notice } from "../../../../../client/design-system/Notice";
import { problemMessages } from "../../../core/problem-messages";
import { Card } from "../../../design-system/Card";
import { useMessages } from "../../../i18n/context";
import { reportMessages } from "../messages";
import type { ReportPhase, ReportStore } from "../store";

/** Le champ : dès qu'un lien y est reconnu, il disparaît avec la clé qu'il contenait. */
function LinkField({ unreadable, onRead }: { unreadable: boolean; onRead: ReportStore["read"] }) {
  const t = useMessages(reportMessages);
  function change(event: ChangeEvent<HTMLInputElement>): void {
    // Un texte collé arrive entier : on peut dire tout de suite s'il ne contient aucun lien.
    const pasted = (event.nativeEvent as InputEvent).inputType === "insertFromPaste";
    onRead(event.target.value, pasted);
  }
  return (
    <Field label={t.field} hint={t.hint} error={unreadable ? t.unreadable : null}>
      {(control) => (
        <input
          {...control}
          {...SECRET_FIELD}
          type="text"
          inputMode="url"
          placeholder={t.placeholder}
          onChange={change}
          onKeyDown={(event) => {
            if (event.key === "Enter") onRead(event.currentTarget.value, true);
          }}
          className={cn(FIELD_CLASS, "h-12 font-mono")}
        />
      )}
    </Field>
  );
}

function Found({ phase, store }: { phase: Extract<ReportPhase, { name: "found" }>; store: ReportStore }) {
  const t = useMessages(reportMessages);
  const explain = useMessages(problemMessages);
  const { kind, id } = phase.reported;
  return (
    <div>
      <p className="text-sm font-medium">{t.found[kind]}</p>
      <p className="mt-2 flex h-12 items-center gap-2.5 rounded-field bg-muted px-4 font-mono text-[0.9375rem]">
        <Icon name="link" className="size-[1.125rem] text-muted-foreground" />
        <span translate="no" className="min-w-0 truncate">
          {id}
        </span>
      </p>
      <p className="mt-2 text-sm text-muted-foreground">{t.warning[kind]}</p>
      <div className="mt-5 flex flex-wrap gap-2.5">
        <Button icon="trash" busy={phase.erasing} busyLabel={t.erasing} onClick={() => void store.erase()}>
          {t.erase[kind]}
        </Button>
        <Button variant="secondary" disabled={phase.erasing} onClick={() => store.reset()}>
          {t.other}
        </Button>
      </div>
      <Notice message={phase.problem === null ? null : explain(phase.problem)} className="pt-4" />
    </div>
  );
}

function Done({ phase, onReset }: { phase: Extract<ReportPhase, { name: "done" }>; onReset: () => void }) {
  const t = useMessages(reportMessages);
  const { lead, body } = t.outcome(phase.reported.kind, phase.erasure);
  return (
    <div role="status">
      <p className="flex items-start gap-2.5 font-medium">
        {phase.erasure.erased ? <DrawnCheck drawn className="mt-[0.1875rem] size-[1.125rem]" /> : <Icon name="info" className="mt-[0.1875rem] size-[1.125rem] text-muted-foreground" />}
        {lead}
      </p>
      <p className="mt-1 pl-7 text-muted-foreground">{body}</p>
      <Button variant="secondary" className="mt-5" onClick={onReset}>
        {t.other}
      </Button>
    </div>
  );
}

function Step({ phase, store }: { phase: ReportPhase; store: ReportStore }) {
  switch (phase.name) {
    case "waiting":
      return <LinkField unreadable={phase.unreadable} onRead={store.read} />;
    case "found":
      return <Found phase={phase} store={store} />;
    case "done":
      return <Done phase={phase} onReset={store.reset} />;
  }
}

/** Effacer un lien qu'on a signalé : coller, vérifier, confirmer. Rien n'est jamais ouvert. */
export function ReportPanel({ store, className }: { store: ReportStore; className?: string }) {
  const t = useMessages(reportMessages);
  const phase = useStore(store);
  return (
    <Card title={t.title} lead={t.body} split className={className}>
      <div className="mt-6 @3xl:mt-1">
        <AutoHeight step={phase.name}>
          <Crossfade id={phase.name}>
            <Step phase={phase} store={store} />
          </Crossfade>
        </AutoHeight>
      </div>
    </Card>
  );
}
