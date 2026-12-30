import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "./Button";
import { CopyButton } from "./CopyButton";
import { Field } from "./Field";
import { PasswordInput } from "./PasswordInput";

/** Ce qu'est devenue la phrase proposée : copiée, ou le navigateur a refusé. */
export type PassphraseCopy = "copied" | "refused" | null;

export interface NewPassphraseTexts {
  label: string;
  placeholder: string;
  reveal: string;
  suggest: string;
  /** Annoncé aux lecteurs d'écran, une fois la phrase proposée. */
  suggestedAnnouncement: string;
  copy: string;
  copied: string;
  copiedAnnouncement: string;
}

export interface NewPassphraseProps {
  texts: NewPassphraseTexts;
  value: string;
  onValueChange: (value: string) => void;
  /** La phrase affichée est celle qu'on vient de proposer. */
  suggested: boolean;
  onSuggest: () => void;
  /** Sous le champ : ce qui presse le plus, selon ce qu'on a fait de la phrase. */
  hint: (copy: PassphraseCopy) => string;
  error: string | null;
  readOnly: boolean;
  /**
   * La personne la choisit pour elle, et son gestionnaire de mots de passe peut la retenir sous ce
   * nom. Absent : la phrase est pour quelqu'un d'autre, et rien ne doit la mémoriser.
   */
  savedAs?: string;
  inputRef: RefObject<HTMLInputElement | null>;
}

/**
 * Une phrase de passe à choisir. Tant que le champ est vide, « Proposer » y tire une phrase
 * au hasard, qui s'affiche en clair ; « Copier » prend alors sa place, le temps de la noter :
 * ensuite, elle ne s'affiche plus nulle part.
 */
export function NewPassphrase({
  texts,
  value,
  onValueChange,
  suggested,
  onSuggest,
  hint,
  error,
  readOnly,
  savedAs,
  inputRef,
}: NewPassphraseProps) {
  const [shown, setShown] = useState(false);
  const [copy, setCopy] = useState<PassphraseCopy>(null);
  const copyRef = useRef<HTMLButtonElement>(null);
  // « Proposer » pressé au clavier : « Copier », qui le remplace, reprend le focus.
  const focusCopy = useRef(false);
  useEffect(() => {
    if (!focusCopy.current || !suggested) return;
    focusCopy.current = false;
    copyRef.current?.focus();
  }, [suggested]);

  let command: ReactNode = null;
  if (!readOnly && value === "") {
    command = (
      <Button
        key="proposer"
        variant="ghost"
        size="sm"
        onClick={(event) => {
          focusCopy.current = document.activeElement === event.currentTarget;
          setShown(true);
          setCopy(null);
          onSuggest();
        }}
      >
        {texts.suggest}
      </Button>
    );
  } else if (!readOnly && suggested) {
    command = (
      <CopyButton
        key="copier"
        ref={copyRef}
        value={() => value}
        label={texts.copy}
        copiedLabel={texts.copied}
        copiedAnnouncement={texts.copiedAnnouncement}
        onCopied={() => setCopy("copied")}
        onRefused={() => {
          // Masquée, elle ne se copierait pas à la main : un navigateur ne laisse rien sortir d'un champ masqué.
          flushSync(() => {
            setCopy("refused");
            setShown(true);
          });
          inputRef.current?.focus();
          inputRef.current?.select();
        }}
        shrinks
        variant="ghost"
        size="sm"
      />
    );
  }

  return (
    <>
      {/* Sans nom, un gestionnaire remplacerait la phrase d'avant par celle-ci. */}
      {savedAs === undefined ? null : <input type="text" name="username" autoComplete="username" value={savedAs} readOnly hidden />}
      <Field label={texts.label} hideLabel hint={hint(copy)} error={error}>
        {(control) => (
          <PasswordInput
            ref={inputRef}
            {...control}
            value={value}
            onValueChange={(next) => {
              setCopy(null);
              onValueChange(next);
            }}
            readOnly={readOnly}
            placeholder={texts.placeholder}
            enterKeyHint="go"
            revealLabel={texts.reveal}
            visible={shown}
            onVisibleChange={setShown}
            trailing={command}
            trailingShrinks={suggested}
            {...(savedAs === undefined ? {} : { remembered: "new-password" as const })}
          />
        )}
      </Field>
      {/* La phrase s'affiche sans qu'on la lise à voix haute : on dit seulement où la trouver. */}
      <span aria-live="polite" className="sr-only">
        {suggested ? texts.suggestedAnnouncement : ""}
      </span>
    </>
  );
}
