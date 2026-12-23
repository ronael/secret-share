import type { RefObject } from "react";
import { isShortPassphrase } from "../../../core/passphrase";
import { NewPassphrase, type PassphraseCopy } from "../../../design-system/NewPassphrase";
import { useMessages } from "../../../i18n/context";
import { type CreateMessages, createMessages } from "../messages";
import type { CreateState, CreateStore } from "../store";

/** Sous le champ : ce qui presse le plus. Une phrase proposée se note ; une fois copiée, elle se donne à part. */
function hintFor(state: CreateState, copy: PassphraseCopy, c: CreateMessages["composer"]): string {
  if (copy === "refused") return c.passphraseCopyRefused;
  if (state.passphraseSuggested && copy === null) return c.passphraseSuggested;
  return isShortPassphrase(state.passphrase) ? c.passphraseShort : c.passphraseApart;
}

export interface PassphraseFieldProps {
  store: CreateStore;
  state: CreateState;
  working: boolean;
  error: string | null;
  inputRef: RefObject<HTMLInputElement | null>;
}

/** La phrase de passe qui s'ajoute au lien, choisie ou proposée : le destinataire la recevra à part. */
export function PassphraseField({ store, state, working, error, inputRef }: PassphraseFieldProps) {
  const c = useMessages(createMessages).composer;
  return (
    <NewPassphrase
      texts={{
        label: c.passphrase,
        placeholder: c.passphrasePlaceholder,
        reveal: c.reveal,
        suggest: c.passphraseSuggest,
        suggestedAnnouncement: c.passphraseSuggestedAnnouncement,
        copy: c.passphraseCopy,
        copied: c.passphraseCopied,
        copiedAnnouncement: c.passphraseCopiedAnnouncement,
      }}
      value={state.passphrase}
      onValueChange={(value) => store.setPassphrase(value)}
      suggested={state.passphraseSuggested}
      onSuggest={() => store.suggestPassphrase()}
      hint={(copy) => hintFor(state, copy, c)}
      error={error}
      readOnly={working}
      inputRef={inputRef}
    />
  );
}
