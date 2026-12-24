import { useEffect, useRef, useState } from "react";
import { AutoHeight } from "../../../design-system/AutoHeight";
import { Button } from "../../../design-system/Button";
import { Collapse } from "../../../design-system/Collapse";
import { Crossfade } from "../../../design-system/Crossfade";
import { Field } from "../../../design-system/Field";
import { Icon } from "../../../design-system/Icon";
import { PasswordInput } from "../../../design-system/PasswordInput";
import { useArrivals } from "../../../design-system/use-arrivals";
import { useMessages } from "../../../i18n/context";
import { answerMessages } from "../messages";
import type { AnswerState, AnswerStore, Claim } from "../store";

/** Qui a fait la demande a laissé de quoi la retrouver ici ; ou l'on vient d'essayer, et il reste à dire pourquoi c'est fini. */
export function isClaimable({ ways, claim }: AnswerState): boolean {
  return ways.passkey || ways.passphrase || claim !== null;
}

export interface OwnRequestProps {
  store: AnswerStore;
  state: AnswerState;
  body: string;
  /** Rien d'autre à faire sur cette page : son premier bouton passe devant. */
  main?: boolean;
}

/** Retrouver sa propre demande par le lien qu'on a envoyé, avec la passkey ou la phrase de passe choisie en la créant. */
export function OwnRequest({ store, state, body, main = false }: OwnRequestProps) {
  const t = useMessages(answerMessages).own;
  const { ways, claim } = state;
  // Sous le champ, ce qui concerne la phrase, tant qu'il est là ; ici, tout le reste.
  const inField = claim?.way === "passphrase" && ways.passphrase;
  const problem = claim === null || claim.problem === null || inField ? null : t.problem(claim.problem);
  const arrivals = useArrivals(problem !== null);
  // Au dernier essai raté, le champ s'en va : le focus passe à ce qui explique pourquoi.
  const explanation = useRef<HTMLParagraphElement>(null);
  const spent = problem !== null && claim?.way === "passphrase";
  useEffect(() => {
    if (spent) explanation.current?.focus({ preventScroll: true });
  }, [spent]);
  return (
    <div className="text-[0.9375rem] [text-wrap:pretty]">
      <AutoHeight>
        <Crossfade id={problem === null ? "texte" : `${arrivals} ${problem}`}>
          {problem === null ? (
            <p className="text-muted-foreground">{body}</p>
          ) : (
            <p ref={explanation} role="alert" tabIndex={-1} className="flex items-start gap-2 text-danger-text outline-none">
              <Icon name="alert" className="mt-0.5 size-[1.125rem]" />
              {problem}
            </p>
          )}
        </Crossfade>
      </AutoHeight>
      {ways.passkey ? (
        <div className="pt-4">
          <Button
            variant={main ? "primary" : "secondary"}
            icon="fingerprint"
            busy={claim?.way === "passkey" && claim.busy}
            busyLabel={t.busy}
            disabled={claim?.way === "passphrase" && claim.busy}
            onClick={() => void store.claimWithPasskey()}
            className="max-sm:w-full"
          >
            {t.passkey}
          </Button>
        </div>
      ) : null}
      <Collapse open={ways.passphrase}>
        <PassphraseForm store={store} claim={claim} main={main && !ways.passkey} />
      </Collapse>
    </div>
  );
}

function PassphraseForm({ store, claim, main }: { store: AnswerStore; claim: Claim | null; main: boolean }) {
  const t = useMessages(answerMessages).own;
  const [phrase, setPhrase] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const mine = claim?.way === "passphrase" ? claim : null;
  const busy = mine?.busy ?? false;
  const problem = mine?.problem ?? null;
  // Refusée : elle est prête à être retapée.
  useEffect(() => {
    if (problem?.name === "wrong-passphrase") input.current?.select();
  }, [problem]);
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (phrase.trim() === "") input.current?.focus();
        else void store.claimWithPassphrase(phrase);
      }}
      className="flex flex-col gap-3 pt-4 sm:flex-row sm:items-start"
    >
      <Field label={t.passphrase} hideLabel hint="" error={problem === null ? null : t.problem(problem)} className="min-w-0 grow">
        {(control) => (
          <PasswordInput
            ref={input}
            {...control}
            value={phrase}
            onValueChange={(value) => {
              setPhrase(value);
              store.forgetProblem();
            }}
            placeholder={t.passphrase}
            readOnly={busy}
            enterKeyHint="go"
            remembered="current-password"
            revealLabel={t.reveal}
          />
        )}
      </Field>
      <Button
        type="submit"
        variant={main ? "primary" : "secondary"}
        size="lg"
        busy={busy}
        busyLabel={t.opening}
        disabled={claim?.way === "passkey" && claim.busy}
        className="max-sm:w-full"
      >
        {t.open}
      </Button>
    </form>
  );
}
