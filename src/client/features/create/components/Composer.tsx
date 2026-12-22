import { AnimatePresence, m } from "motion/react";
import { type ClipboardEvent, type RefObject, useEffect, useId, useImperativeHandle, useRef, useState } from "react";
import { projectConfig } from "../../../../project/config/index";
import { ActionBar, BAR_ACTION } from "../../../design-system/ActionBar";
import { AutoHeight } from "../../../design-system/AutoHeight";
import { Button, ProgressButton } from "../../../design-system/Button";
import { CipherText } from "../../../design-system/CipherText";
import { cn } from "../../../design-system/cn";
import { Collapse } from "../../../design-system/Collapse";
import { Crossfade } from "../../../design-system/Crossfade";
import { Field, FIELD_TEXT, SECRET_FIELD } from "../../../design-system/Field";
import { FilePicker } from "../../../design-system/FilePicker";
import { Icon } from "../../../design-system/Icon";
import { ENTER, EXIT } from "../../../design-system/motion";
import { Notice } from "../../../design-system/Notice";
import { PasswordInput } from "../../../design-system/PasswordInput";
import { Segmented } from "../../../design-system/Segmented";
import { Switch } from "../../../design-system/Switch";
import { TextArea } from "../../../design-system/TextArea";
import { useFormat, useMessages } from "../../../i18n/context";
import { createMessages } from "../messages";
import { isShortPassphrase, problemPlace } from "../problems";
import { type CreateMode, type CreateState, type CreateStore, textUsage } from "../store";

/** Le compteur n'apparaît qu'à l'approche de la limite. */
const COUNTER_FROM = 0.75;

/**
 * Le champ du texte et la zone du fichier ont la même hauteur, marges comprises (voir plus
 * bas) : passer de l'un à l'autre ne déplace ni les réglages ni le bouton.
 *
 * Le texte et son double qui se chiffre par-dessus : mêmes marges, même police, au pixel près. */
const WRITING = "px-4 pt-3 pb-4 font-mono leading-[1.65] sm:px-5 sm:pt-4 " + FIELD_TEXT;

export interface ComposerHandle {
  /** Place le curseur dans le champ du secret (ou sur le choix du fichier). */
  focus(): void;
}

export interface ComposerProps {
  handle?: RefObject<ComposerHandle | null>;
  /** « page » : seul à l'écran, plus haut. « embedded » : à côté du titre de la page d'accueil. */
  variant: "page" | "embedded";
  store: CreateStore;
  state: CreateState;
  /** Texte en train de se chiffrer sous les yeux, pendant l'envoi. */
  sealingText: string | null;
  onSealed: () => void;
  onSubmit: () => void;
  /** Au retour d'un lien créé : le curseur attend déjà dans le champ. */
  focusOnMount: boolean;
}

/** Le contenu de la carte : ce qu'on transmet, ses réglages, puis le bouton. */
export function Composer({ handle, variant, store, state, sealingText, onSealed, onSubmit, focusOnMount }: ComposerProps) {
  const { phase, mode } = state;
  // « done » ici : le lien existe, mais le texte finit de se chiffrer à l'écran.
  const working = phase.name !== "editing";
  const problem = phase.name === "editing" ? phase.problem : null;
  const t = useMessages(createMessages);
  const c = t.composer;
  const format = useFormat();
  const place = problem === null ? null : problemPlace(problem);
  const message = problem === null ? null : t.problem(problem, mode);
  const modes = [
    { value: "text", label: c.modes.text, icon: "text" },
    { value: "file", label: c.modes.file, icon: "paperclip" },
  ] as const;
  const ttlOptions = projectConfig.ttl.optionsSeconds.map((seconds) => ({
    value: String(seconds),
    label: format.duration(seconds),
    short: format.shortDuration(seconds),
  }));
  const usage = textUsage(state.text);
  const showCounter = mode === "text" && usage.bytes >= usage.limit * COUNTER_FROM;
  const over = usage.bytes > usage.limit;

  const ids = useId();
  const contentProblemId = `${ids}-contenu`;
  const counterId = `${ids}-taille`;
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

  const focusAtMount = useRef(focusOnMount);
  useEffect(() => {
    if (focusAtMount.current) focusField();
    // À l'arrivée seulement : focusField lit le store et les refs, rien qui vieillisse.
    // oxlint-disable-next-line react/exhaustive-deps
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

  // Une image ou un fichier collé part comme fichier : le champ, lui, n'en garderait rien.
  const pasteFile = (event: ClipboardEvent) => {
    const file = event.clipboardData.files[0];
    if (file === undefined || event.clipboardData.types.includes("text/plain")) return;
    event.preventDefault();
    store.setMode("file");
    store.setFile(file);
  };

  const fileProgress = mode !== "file" ? null : phase.name === "working" ? phase.progress : phase.name === "done" ? 1 : null;
  const embedded = variant === "embedded";

  return (
    <form
      noValidate
      aria-label={c.region}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 pt-4 sm:px-5 sm:pt-5">
        <Segmented legend={c.modesLegend} options={modes} value={mode} onChange={(next: CreateMode) => store.setMode(next)} disabled={working} />
        <AnimatePresence initial={false}>
          {showCounter ? (
            <m.span
              key="compteur"
              id={counterId}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: ENTER }}
              exit={{ opacity: 0, transition: EXIT }}
              className={cn(
                "text-sm whitespace-nowrap tabular-nums transition-colors duration-200",
                over ? "font-medium text-danger-text" : "text-muted-foreground",
              )}
            >
              {over ? c.over(format.size(usage.bytes - usage.limit)) : c.usage(format.size(usage.bytes), format.size(usage.limit))}
            </m.span>
          ) : null}
        </AnimatePresence>
      </div>

      {/* Hors du passage texte / fichier, la hauteur est libre : une ligne de plus, à la frappe, s'ouvre d'un coup. */}
      <AutoHeight step={mode}>
        <Crossfade id={mode}>
          {mode === "text" ? (
            <div className="relative">
              <label htmlFor={`${ids}-texte`} className="sr-only">
                {c.textLabel}
              </label>
              <TextArea
                ref={textRef}
                id={`${ids}-texte`}
                value={sealingText ?? state.text}
                onValueChange={(text) => store.setText(text)}
                readOnly={working}
                rows={1}
                placeholder={c.textPlaceholder}
                aria-invalid={place === "content" || over || undefined}
                aria-describedby={place === "content" ? contentProblemId : showCounter ? counterId : undefined}
                onPaste={pasteFile}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                    event.preventDefault();
                    onSubmit();
                  }
                }}
                {...SECRET_FIELD}
                className={cn(
                  // Le focus se voit sur la carte entière (voir CreatePanel) : elle est ce champ.
                  "block w-full resize-none bg-transparent text-foreground outline-hidden placeholder:font-sans placeholder:text-muted-foreground",
                  WRITING,
                  embedded ? "max-h-52 min-h-26 sm:max-h-64 sm:min-h-40" : "max-h-[45svh] min-h-40 sm:min-h-56",
                  sealingText !== null && "opacity-0",
                )}
              />
              {sealingText !== null ? (
                <div aria-hidden="true" className={cn("pointer-events-none absolute inset-0 overflow-hidden text-muted-foreground", WRITING)}>
                  <CipherText text={sealingText} mode="encipher" onDone={onSealed} />
                </div>
              ) : null}
            </div>
          ) : (
            <div className="px-4 pt-3 pb-4 sm:px-5 sm:pt-4 sm:pb-5">
              <FilePicker
                inputRef={fileRef}
                file={state.file}
                sizeText={state.file === null ? null : format.size(state.file.size)}
                onFileChange={(file) => store.setFile(file)}
                disabled={working}
                invalid={place === "content"}
                describedBy={place === "content" ? contentProblemId : undefined}
                inputLabel={c.file.label}
                title={c.file.title}
                touchTitle={c.file.touchTitle}
                hint={c.file.hint}
                touchHint={c.file.touchHint}
                changeLabel={c.file.change}
                removeLabel={c.file.remove}
                className={embedded ? "min-h-19 sm:min-h-31" : "min-h-33 sm:min-h-47"}
              />
            </div>
          )}
        </Crossfade>
        <Notice
          id={contentProblemId}
          message={place === "content" ? message : null}
          action={
            problem === "text-too-long" ? (
              <Button variant="secondary" size="sm" icon="paperclip" onClick={() => store.sendTextAsFile(c.asFileName)}>
                {c.asFile}
              </Button>
            ) : null
          }
          className="px-4 pt-1 pb-4 sm:px-5"
        />
        {/* Toujours là : un lecteur d'écran annonce le message dès qu'il y apparaît. */}
        <div role="status">
          <Collapse open={phase.name === "working" && phase.waiting}>
            <p className="flex items-start gap-2 px-4 pt-1 pb-4 text-sm text-muted-foreground sm:px-5">
              <Icon name="wifi-off" className="mt-px size-[1.125rem]" />
              {c.waiting}
            </p>
          </Collapse>
        </div>
      </AutoHeight>

      <div className="@container border-t border-border px-4 sm:px-5">
        <div className="flex min-h-15 items-center justify-between gap-4">
          <p className="text-[0.9375rem] font-medium">{c.ttl}</p>
          <Segmented
            legend={c.ttl}
            options={ttlOptions}
            value={String(state.ttlSeconds)}
            onChange={(value) => store.setTtl(Number(value))}
            disabled={working}
          />
        </div>
        <div className="border-t border-border py-3">
          <div className="flex items-center justify-between gap-4">
            <div>
              <label htmlFor={passphraseId} className="text-[0.9375rem] font-medium">
                {c.passphrase}
              </label>
              <p id={passphraseHintId} className="text-sm text-muted-foreground">
                {c.passphraseHint}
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
            <div className="pt-3 pb-1">
              <Field
                label={c.passphrase}
                hideLabel
                hint={isShortPassphrase(state.passphrase) ? c.passphraseShort : c.passphraseApart}
                error={place === "passphrase" ? message : null}
              >
                {(control) => (
                  <PasswordInput
                    ref={passphraseRef}
                    {...control}
                    value={working ? shownPassphrase : state.passphrase}
                    onValueChange={(value) => store.setPassphrase(value)}
                    readOnly={working}
                    placeholder={c.passphrasePlaceholder}
                    enterKeyHint="go"
                    revealLabel={c.reveal}
                  />
                )}
              </Field>
            </div>
          </Collapse>
        </div>
      </div>

      <ActionBar
        note={c.local}
        noteIcon="shield"
        error={place === "general" ? message : null}
        aside={
          mode === "file" && phase.name === "working" ? (
            <Button variant="ghost" onClick={() => store.cancel()} className="-my-2.5 justify-self-center sm:-ml-4 sm:justify-self-start">
              {c.cancel}
            </Button>
          ) : null
        }
        className="border-t border-border p-4 sm:px-5"
      >
        <ProgressButton
          type="submit"
          icon="lock"
          busy={working}
          busyLabel={mode === "file" ? c.sending : c.encrypting}
          progress={fileProgress}
          progressLabel={fileProgress === null ? undefined : format.percent(fileProgress)}
          className={BAR_ACTION}
        >
          {c.submit}
        </ProgressButton>
      </ActionBar>
    </form>
  );
}
