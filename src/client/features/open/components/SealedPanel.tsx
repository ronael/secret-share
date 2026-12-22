import { useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";
import { cn } from "../../../design-system/cn";
import { Field } from "../../../design-system/Field";
import { Icon } from "../../../design-system/Icon";
import { PasswordInput } from "../../../design-system/PasswordInput";
import { SealBadge } from "../../../design-system/SealBadge";
import { useFormat, useMessages } from "../../../i18n/context";
import { openMessages } from "../messages";
import type { OpenState, OpenStore } from "../store";
import { Panel, PanelBody, PanelHeader } from "./Panel";

const SHAKE = ["0", "-7px", "7px", "-4px", "4px", "-1.5px", "0"].map((translate) => ({ translate }));

/**
 * Le pli fermé. Le serveur a pu dire, sans rien ouvrir, si c'est un texte ou un fichier et
 * jusqu'à quand : si sa réponse a tardé, l'information arrive en fondu, sans rien déplacer.
 * Au centre, le cachet, ou le champ de la phrase de passe : là où le secret apparaîtra.
 */
export function SealedPanel({ store, state, formId }: { store: OpenStore; state: OpenState; formId: string }) {
  const { info, hasPassphrase, phase } = state;
  const opening = phase.name === "opening";
  const t = useMessages(openMessages).sealed;
  const format = useFormat();
  return (
    <Panel>
      <PanelHeader icon="lock" label={info === null ? t.content : t.label(info)}>
        <p aria-hidden={info === null || undefined} className={cn("flex items-center gap-2 transition-opacity duration-300 ease-out", info === null && "opacity-0")}>
          <Icon name="clock" className="size-4" />
          {info === null ? null : (
            <>
              <span className="max-[23rem]:hidden">{t.expires(format.deadline(info.expiresAt))}</span>
              <span className="min-[23rem]:hidden">{t.expires(format.shortDeadline(info.expiresAt))}</span>
            </>
          )}
        </p>
      </PanelHeader>
      <PanelBody noise={opening ? "busy" : "calm"} hole={hasPassphrase ? "wide" : "seal"}>
        <div className="relative grid place-items-center pt-2 pb-5">
          {hasPassphrase ? <PassphraseForm store={store} state={state} id={formId} /> : <SealBadge opening={opening} />}
        </div>
      </PanelBody>
    </Panel>
  );
}

function PassphraseForm({ store, state, id }: { store: OpenStore; state: OpenState; id: string }) {
  const { phase } = state;
  const opening = phase.name === "opening";
  const problem = phase.name === "sealed" && (phase.problem === "passphrase-required" || phase.problem === "bad-passphrase") ? phase.problem : null;
  const attemptsLeft = phase.name === "sealed" ? phase.attemptsLeft : null;
  const t = useMessages(openMessages).sealed;
  const input = useRef<HTMLInputElement>(null);
  const field = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion() ?? false;

  // Sur un ordinateur, le curseur attend déjà dans le champ.
  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) input.current?.focus({ preventScroll: true });
  }, []);

  // Une phrase oubliée ramène au champ ; une phrase refusée le fait trembler, prête à être retapée.
  useEffect(() => {
    if (problem === null) return;
    input.current?.focus();
    if (problem !== "bad-passphrase") return;
    input.current?.select();
    if (!reduce) field.current?.animate(SHAKE, { duration: 420, easing: "ease-out" });
  }, [problem, attemptsLeft, reduce]);

  return (
    <form
      id={id}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void store.open();
      }}
      className="w-full max-w-[26rem] px-5"
    >
      <Field label={t.passphrase} hint={t.passphraseHint} error={problem === null ? null : t.problem(problem, attemptsLeft)} tone="ink">
        {(control) => (
          <div ref={field}>
            <PasswordInput
              ref={input}
              {...control}
              tone="ink"
              leading={<SealBadge size="sm" opening={opening} />}
              value={state.passphrase}
              onValueChange={(value) => store.setPassphrase(value)}
              readOnly={opening}
              enterKeyHint="go"
              revealLabel={t.reveal}
            />
          </div>
        )}
      </Field>
    </form>
  );
}
