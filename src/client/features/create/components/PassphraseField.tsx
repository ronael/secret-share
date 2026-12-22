import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { Button } from "../../../design-system/Button";
import { CopyButton } from "../../../design-system/CopyButton";
import { Field } from "../../../design-system/Field";
import { PasswordInput } from "../../../design-system/PasswordInput";
import { useMessages } from "../../../i18n/context";
import { type CreateMessages, createMessages } from "../messages";
import { isShortPassphrase } from "../problems";
import type { CreateState, CreateStore } from "../store";

type Copy = "copied" | "refused" | null;

/** Sous le champ : ce qui presse le plus. Une phrase proposée se note ; une fois copiée, elle se donne à part. */
function hintFor(state: CreateState, copy: Copy, c: CreateMessages["composer"]): string {
  if (copy === "refused") return c.passphraseCopyRefused;
  if (state.passphraseSuggested && copy === null) return c.passphraseSuggested;
  return isShortPassphrase(state.passphrase) ? c.passphraseShort : c.passphraseApart;
}

export interface PassphraseFieldProps {
  store: CreateStore;
  state: CreateState;
  working: boolean;
  /** Pendant l'envoi, ce que le champ continue d'afficher. */
  shownValue: string;
  error: string | null;
  inputRef: RefObject<HTMLInputElement | null>;
}

/**
 * La phrase de passe, choisie ou proposée. Tant que le champ est vide, « Proposer » y tire
 * une phrase au hasard, qui s'affiche en clair ; « Copier » prend alors sa place, le temps
 * de la noter : une fois le lien créé, elle ne s'affiche plus nulle part.
 */
export function PassphraseField({ store, state, working, shownValue, error, inputRef }: PassphraseFieldProps) {
  const c = useMessages(createMessages).composer;
  const [shown, setShown] = useState(false);
  const [copy, setCopy] = useState<Copy>(null);
  const copyRef = useRef<HTMLButtonElement>(null);
  // « Proposer » pressé au clavier : « Copier », qui le remplace, reprend le focus.
  const focusCopy = useRef(false);
  useEffect(() => {
    if (!focusCopy.current || !state.passphraseSuggested) return;
    focusCopy.current = false;
    copyRef.current?.focus();
  }, [state.passphraseSuggested]);

  let command: ReactNode = null;
  if (!working && state.passphrase === "") {
    command = (
      <Button
        key="proposer"
        variant="ghost"
        size="sm"
        onClick={(event) => {
          focusCopy.current = document.activeElement === event.currentTarget;
          setShown(true);
          setCopy(null);
          store.suggestPassphrase();
        }}
      >
        {c.passphraseSuggest}
      </Button>
    );
  } else if (!working && state.passphraseSuggested) {
    command = (
      <CopyButton
        key="copier"
        ref={copyRef}
        value={() => store.get().passphrase}
        label={c.passphraseCopy}
        copiedLabel={c.passphraseCopied}
        copiedAnnouncement={c.passphraseCopiedAnnouncement}
        onCopied={() => setCopy("copied")}
        onRefused={() => {
          setCopy("refused");
          inputRef.current?.focus();
          inputRef.current?.select();
        }}
        variant="ghost"
        size="sm"
      />
    );
  }

  return (
    <>
      <Field label={c.passphrase} hideLabel hint={hintFor(state, copy, c)} error={error}>
        {(control) => (
          <PasswordInput
            ref={inputRef}
            {...control}
            value={working ? shownValue : state.passphrase}
            onValueChange={(value) => {
              setCopy(null);
              store.setPassphrase(value);
            }}
            readOnly={working}
            placeholder={c.passphrasePlaceholder}
            enterKeyHint="go"
            revealLabel={c.reveal}
            visible={shown}
            onVisibleChange={setShown}
            trailing={command}
          />
        )}
      </Field>
      {/* La phrase s'affiche sans qu'on la lise à voix haute : on dit seulement où la trouver. */}
      <span aria-live="polite" className="sr-only">
        {state.passphraseSuggested ? c.passphraseSuggestedAnnouncement : ""}
      </span>
    </>
  );
}
