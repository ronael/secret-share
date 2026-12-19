import { AnimatePresence, m } from "motion/react";
import { type RefObject, useEffect, useId, useImperativeHandle, useRef, useState } from "react";
import { projectConfig } from "../../../../project/config/index";
import { formatDuration, formatPercent, formatSize } from "../../../core/format";
import { AutoHeight } from "../../../design-system/AutoHeight";
import { Button, ProgressButton } from "../../../design-system/Button";
import { CipherText } from "../../../design-system/CipherText";
import { cn } from "../../../design-system/cn";
import { Collapse } from "../../../design-system/Collapse";
import { FIELD_FOCUS, SECRET_FIELD } from "../../../design-system/Field";
import { FilePicker } from "../../../design-system/FilePicker";
import { Heading } from "../../../design-system/Heading";
import { Icon } from "../../../design-system/Icon";
import { EASE_EXIT, EASE_OUT, UNFILTERED } from "../../../design-system/motion";
import { Notice } from "../../../design-system/Notice";
import { PasswordInput } from "../../../design-system/PasswordInput";
import { Segmented } from "../../../design-system/Segmented";
import { Switch } from "../../../design-system/Switch";
import { TextArea } from "../../../design-system/TextArea";
import { problemMessage, problemPlace } from "../messages";
import { type CreateMode, type CreateState, type CreateStore, textUsage } from "../store";

const MODES = [
  { value: "text", label: "Texte", icon: "text" },
  { value: "file", label: "Fichier", icon: "paperclip" },
] as const;

const TTL_OPTIONS = projectConfig.ttl.optionsSeconds.map((seconds) => ({ value: String(seconds), label: formatDuration(seconds) }));

const SWAP = {
  initial: { opacity: 0, filter: "blur(3px)" },
  animate: { opacity: 1, filter: "blur(0px)", transition: { duration: 0.26, ease: EASE_OUT }, transitionEnd: UNFILTERED },
  exit: { opacity: 0, filter: "blur(3px)", transition: { duration: 0.18, ease: EASE_EXIT } },
};

/** Le compteur n'apparaît qu'à l'approche de la limite. */
const COUNTER_FROM = 0.75;

export interface ComposerHandle {
  /** Place le curseur dans le champ du secret (ou sur le choix du fichier). */
  focus(): void;
}

export interface ComposerProps {
  handle?: RefObject<ComposerHandle | null>;
  /** « page » : avec son titre. « embedded » : sous le titre de la page d'accueil, plus compact. */
  variant: "page" | "embedded";
  store: CreateStore;
  state: CreateState;
  /** Texte en train de se chiffrer sous les yeux, pendant l'envoi. */
  sealingText: string | null;
  onSealed: () => void;
  onSubmit: () => void;
  /** Au retour d'un lien créé : le titre prend le focus, ou le champ, faute de titre. */
  focusOnMount: boolean;
}

export function Composer({ handle, variant, store, state, sealingText, onSealed, onSubmit, focusOnMount }: ComposerProps) {
  const { phase, mode } = state;
  // « done » ici : le lien existe, mais le texte finit de se chiffrer à l'écran.
  const working = phase.name !== "editing";
  const problem = phase.name === "editing" ? phase.problem : null;
  const place = problem === null ? null : problemPlace(problem);
  const message = problem === null ? null : problemMessage(problem, mode);
  const usage = textUsage(state.text);
  const showCounter = mode === "text" && usage.bytes >= usage.limit * COUNTER_FROM;
  const over = usage.bytes > usage.limit;

  const ids = useId();
  const contentProblemId = `${ids}-contenu`;
  const passphraseId = `${ids}-phrase`;
  const passphraseHintId = `${ids}-phrase-aide`;
  const passphraseRef = useRef<HTMLInputElement>(null);

  // Un oubli signalé ramène dans le champ à corriger, prêt à être repris.
  const textRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (place === "content") (mode === "text" ? textRef.current : fileRef.current)?.focus();
    else if (place === "passphrase") passphraseRef.current?.focus();
  }, [problem, place, mode]);

  const focusField = () => (store.get().mode === "text" ? textRef.current : fileRef.current)?.focus({ preventScroll: true });
  useImperativeHandle(handle, () => ({ focus: focusField }));

  // Sans titre, c'est le champ qui accueille : on le retrouve prêt après « Créer un autre secret ».
  const focusFieldAtMount = useRef(focusOnMount && variant === "embedded");
  useEffect(() => {
    if (focusFieldAtMount.current) focusField();
  }, []);

  // Activer la phrase de passe amène tout de suite dans son champ.
  const passphraseWasOn = useRef(state.passphraseOn);
  useEffect(() => {
    if (state.passphraseOn && !passphraseWasOn.current) passphraseRef.current?.focus();
    passphraseWasOn.current = state.passphraseOn;
  }, [state.passphraseOn]);

  // Pendant l'envoi, le champ garde la phrase tapée, même une fois le store vidé
  // à la fin : elle ne doit pas sembler s'effacer avant que le lien s'affiche.
  const [shownPassphrase, setShownPassphrase] = useState(state.passphrase);
  if (!working && shownPassphrase !== state.passphrase) setShownPassphrase(state.passphrase);

  const fileProgress = mode !== "file" ? null : phase.name === "working" ? phase.progress : phase.name === "done" ? 1 : null;

  const embedded = variant === "embedded";

  return (
    <section {...(embedded ? { "aria-label": "Nouveau secret" } : { "aria-labelledby": `${ids}-titre` })}>
      {embedded ? null : (
        <Heading id={`${ids}-titre`} lead="Nouveau secret." soft="Il ne s'ouvrira qu'une fois." focusOnMount={focusOnMount} />
      )}

      <form
        noValidate
        className={embedded ? undefined : "mt-10 sm:mt-12"}
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <div className={cn("rounded-card shadow-card", embedded ? "bg-card/90 backdrop-blur-xl backdrop-saturate-150" : "bg-card")}>
          <div className="flex items-center justify-between gap-3 px-3 pt-3 sm:px-4 sm:pt-4">
            <Segmented
              legend="Ce que vous transmettez"
              options={MODES}
              value={mode}
              onChange={(next: CreateMode) => store.setMode(next)}
              disabled={working}
              size="sm"
            />
            <AnimatePresence initial={false}>
              {showCounter ? (
                <m.span
                  key="compteur"
                  variants={SWAP}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  className={cn(
                    "pr-2 text-sm tabular-nums transition-colors duration-200",
                    over ? "font-medium text-seal-text" : "text-muted-foreground",
                  )}
                >
                  {/* Au-delà de la limite, l'arrondi afficherait « 64 Ko sur 64 Ko » : on dit ce qu'il faut retirer. */}
                  {over ? `${formatSize(usage.bytes - usage.limit)} de trop` : `${formatSize(usage.bytes)} sur ${formatSize(usage.limit)}`}
                </m.span>
              ) : null}
            </AnimatePresence>
          </div>

          <AutoHeight>
            <div className="p-3 sm:p-4">
              <AnimatePresence mode="wait" initial={false}>
                {mode === "text" ? (
                  <m.div key="texte" variants={SWAP} initial="initial" animate="animate" exit="exit" className="relative">
                    <label htmlFor={`${ids}-texte`} className="sr-only">
                      Secret à transmettre
                    </label>
                    <TextArea
                      ref={textRef}
                      id={`${ids}-texte`}
                      value={sealingText ?? state.text}
                      onValueChange={(text) => store.setText(text)}
                      readOnly={working}
                      rows={embedded ? 5 : 7}
                      placeholder="Mot de passe, clé d'accès, message… Collez-le ici."
                      aria-invalid={place === "content" || over || undefined}
                      aria-describedby={place === "content" ? contentProblemId : undefined}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                          event.preventDefault();
                          onSubmit();
                        }
                      }}
                      {...SECRET_FIELD}
                      className={cn(
                        "block w-full resize-none rounded-field bg-transparent px-3 py-2.5 font-mono text-[0.9375rem] leading-[1.65] text-foreground",
                        FIELD_FOCUS,
                        embedded ? "min-h-36 sm:min-h-40" : "min-h-44 sm:min-h-52",
                        "placeholder:font-sans placeholder:text-muted-foreground",
                        "focus-visible:bg-muted/40 transition-[background-color,box-shadow,opacity] duration-200",
                        sealingText !== null && "opacity-0",
                      )}
                    />
                    {sealingText !== null ? (
                      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden px-3 py-2.5 font-mono text-[0.9375rem] leading-[1.65] text-muted-foreground">
                        <CipherText text={sealingText} mode="encipher" onDone={onSealed} />
                      </div>
                    ) : null}
                  </m.div>
                ) : (
                  <m.div key="fichier" variants={SWAP} initial="initial" animate="animate" exit="exit">
                    <FilePicker
                      inputRef={fileRef}
                      file={state.file}
                      sizeText={state.file === null ? null : formatSize(state.file.size)}
                      onFileChange={(file) => store.setFile(file)}
                      disabled={working}
                      invalid={place === "content"}
                      describedBy={place === "content" ? contentProblemId : undefined}
                      inputLabel="Fichier à transmettre"
                      title="Déposez un fichier ici"
                      hint={`ou cliquez pour le choisir · ${formatSize(projectConfig.limits.fileMaxBytes)} au plus`}
                      changeLabel="Changer"
                      removeLabel="Retirer le fichier"
                    />
                  </m.div>
                )}
              </AnimatePresence>
              <Notice id={contentProblemId} message={place === "content" ? message : null} className="px-1" />
            </div>
          </AutoHeight>

          <div className="grid gap-5 border-t border-border px-4 py-5 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
              <div>
                <p className="text-[0.9375rem] font-medium">Expire dans</p>
                <p className="text-sm text-muted-foreground">S'il n'est pas ouvert d'ici là, il est effacé.</p>
              </div>
              <Segmented
                legend="Expire dans"
                options={TTL_OPTIONS}
                value={String(state.ttlSeconds)}
                onChange={(value) => store.setTtl(Number(value))}
                disabled={working}
                size="sm"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-6">
                <div>
                  <label htmlFor={passphraseId} className="text-[0.9375rem] font-medium">
                    Phrase de passe
                  </label>
                  <p id={passphraseHintId} className="text-sm text-muted-foreground">
                    Une protection en plus, à donner autrement que par le lien.
                  </p>
                </div>
                <Switch
                  id={passphraseId}
                  checked={state.passphraseOn}
                  onChange={(on) => store.setPassphraseOn(on)}
                  disabled={working}
                  aria-describedby={passphraseHintId}
                />
              </div>
              <Collapse open={state.passphraseOn}>
                <div className="pt-4">
                  <PasswordInput
                    ref={passphraseRef}
                    id={`${ids}-phrase-champ`}
                    value={working ? shownPassphrase : state.passphrase}
                    onValueChange={(value) => store.setPassphrase(value)}
                    disabled={working}
                    placeholder="Choisissez une phrase"
                    revealLabel="Afficher la phrase de passe"
                    aria-label="Phrase de passe"
                    {...(place === "passphrase" ? { "aria-invalid": true as const, "aria-describedby": `${ids}-phrase-probleme` } : {})}
                  />
                  <Notice id={`${ids}-phrase-probleme`} message={place === "passphrase" ? message : null} className="px-1" />
                </div>
              </Collapse>
            </div>
          </div>
        </div>

        <Notice message={place === "general" ? message : null} className="px-1" />

        <div className="mt-6 flex flex-col-reverse gap-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Icon name="shield" className="size-4" />
            Chiffré sur cet appareil avant l'envoi.
          </p>
          <div className="flex items-center gap-2 max-sm:flex-col-reverse max-sm:items-stretch">
            <AnimatePresence initial={false}>
              {mode === "file" && phase.name === "working" ? (
                <m.div key="annuler" variants={SWAP} initial="initial" animate="animate" exit="exit">
                  <Button variant="ghost" size="lg" onClick={() => store.cancel()} className="w-full">
                    Annuler
                  </Button>
                </m.div>
              ) : null}
            </AnimatePresence>
            <ProgressButton
              type="submit"
              icon="lock"
              busy={working}
              busyLabel={mode === "file" ? "Envoi" : "Chiffrement…"}
              progress={fileProgress}
              progressLabel={fileProgress === null ? undefined : formatPercent(fileProgress)}
              className="max-sm:w-full sm:min-w-44"
            >
              Créer le lien
            </ProgressButton>
          </div>
        </div>
      </form>
    </section>
  );
}
