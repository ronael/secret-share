import { AnimatePresence, m } from "motion/react";
import { type RefObject, useEffect, useId, useImperativeHandle, useMemo, useRef } from "react";
import { flushSync } from "react-dom";
import { projectConfig } from "../../../../project/config/index";
import { useLast } from "../../../core/use-last";
import { ActionBar, BAR_ACTION } from "../../../design-system/ActionBar";
import { AutoHeight } from "../../../design-system/AutoHeight";
import { Button, ProgressButton } from "../../../design-system/Button";
import { CipherText } from "../../../design-system/CipherText";
import { cn } from "../../../design-system/cn";
import { Collapse } from "../../../design-system/Collapse";
import { Crossfade } from "../../../design-system/Crossfade";
import { FIELD_TEXT, SECRET_FIELD } from "../../../design-system/Field";
import { focusAboveKeyboard } from "../../../design-system/focus-above-keyboard";
import { Icon } from "../../../design-system/Icon";
import { ENTER, EXIT } from "../../../design-system/motion";
import { Notice } from "../../../design-system/Notice";
import { Segmented } from "../../../design-system/Segmented";
import { SwitchRow } from "../../../design-system/SwitchRow";
import { TextArea } from "../../../design-system/TextArea";
import { useFormat, useMessages } from "../../../i18n/context";
import { createMessages } from "../messages";
import { leavingFiles, whatPhotosTell } from "../photo/leaving";
import { namesFile, problemPlace } from "../problems";
import type { CreateMode, CreatePhase, CreateState, CreateStore } from "../store";
import { filesUsage, textUsage } from "../usage";
import { FilesAnnouncement, FilesField } from "./FilesField";
import { PassphraseField } from "./PassphraseField";
import { PhotoSettings } from "./PhotoSettings";

/** Le compteur n'apparaît qu'à l'approche de la limite. */
const COUNTER_FROM = 0.75;

/**
 * Le champ du texte et la zone du fichier ont la même hauteur, marges comprises (voir plus
 * bas) : passer de l'un à l'autre ne déplace ni les réglages ni le bouton.
 *
 * Le texte et son double qui se chiffre par-dessus : mêmes marges, même police, au pixel près. */
const WRITING = "px-4 pt-3 pb-4 font-mono leading-[1.65] sm:px-5 sm:pt-4 " + FIELD_TEXT;

/** Trois fichiers et demi au plus : la carte tient à l'écran avec son bouton, et l'on voit que la liste continue. */
const LIST = "max-h-[clamp(6.5rem,calc(100svh-27rem),9rem)] scroll-py-6 pointer-coarse:max-h-[clamp(7rem,calc(100svh-27rem),10rem)]";

/** Tant que le lien n'existe pas, le store tient encore ce qu'on envoie. */
type Unsent = CreateState & { phase: Exclude<CreatePhase, { name: "done" }> };
const isUnsent = (state: CreateState): state is Unsent => state.phase.name !== "done";

export interface ComposerHandle {
  /** Place le curseur dans le champ du secret (ou sur le choix du fichier). */
  focus(): void;
}

/**
 * « page » : l'écran de création, avec son titre. « embedded » : à côté du titre de la page d'accueil.
 * « answer » : pour répondre à une demande, sur un écran qui a le sien ; il n'y a rien à régler, et
 * le lien ne s'affiche pas, puisqu'une seule personne l'attend.
 */
export type CreateVariant = "page" | "embedded" | "answer";

export interface ComposerProps {
  handle?: RefObject<ComposerHandle | null>;
  variant: CreateVariant;
  store: CreateStore;
  state: CreateState;
  /** Texte en train de se chiffrer sous les yeux, pendant l'envoi. */
  sealingText: string | null;
  onSealed: () => void;
  onFiles: (files: File[]) => void;
  onSubmit: () => void;
  /** Au retour d'un lien créé : le curseur attend déjà dans le champ. */
  focusOnMount: boolean;
}

/** Le contenu de la carte : ce qu'on transmet, ses réglages, puis le bouton. */
export function Composer({ handle, variant, store, state: latest, sealingText, onSealed, onFiles, onSubmit, focusOnMount }: ComposerProps) {
  const { phase } = latest;
  // Une fois le lien créé, le store oublie tout ; la carte le montre encore, jusqu'à ce que l'écran suivant la remplace.
  const state = useLast(latest, isUnsent, latest as Unsent);
  const { mode } = state;
  // « done » ici : le lien existe, mais le texte finit de se chiffrer à l'écran.
  const working = phase.name !== "editing";
  const problem = phase.name === "editing" ? phase.problem : null;
  const t = useMessages(createMessages);
  const c = t.composer;
  const format = useFormat();
  const place = problem === null ? null : problemPlace(problem);
  const { files, photos, photosCleaned, watermarkOn } = state;
  const leaving = useMemo(() => leavingFiles(files, photos, { cleaned: photosCleaned, watermark: watermarkOn ? "" : null }), [files, photos, photosCleaned, watermarkOn]);
  const message =
    phase.name === "editing" && problem !== null
      ? t.problem(problem, { mode, bytes: filesUsage(leaving).bytes, fileName: phase.fileName ?? "", photos: whatPhotosTell(files, photos).photos })
      : null;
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
  const passphraseRef = useRef<HTMLInputElement>(null);
  const watermarkRef = useRef<HTMLInputElement>(null);

  // Un oubli signalé ramène dans le champ à corriger, prêt à être repris. Chaque refus apporte une
  // nouvelle `phase` : le même oubli, une seconde fois, y ramène aussi.
  const textRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (place === "content") (mode === "text" ? textRef.current : fileRef.current)?.focus();
    else if (place === "watermark") watermarkRef.current?.focus();
    else if (place === "passphrase") passphraseRef.current?.focus();
  }, [phase, place, mode]);

  const focusField = () => (store.get().mode === "text" ? textRef.current : fileRef.current)?.focus({ preventScroll: true });
  useImperativeHandle(handle, () => ({ focus: focusField }));

  const focusAtMount = useRef(focusOnMount);
  useEffect(() => {
    if (focusAtMount.current) focusField();
    // oxlint-disable-next-line react/exhaustive-deps -- à l'arrivée seulement : focusField lit le store et les refs, rien qui vieillisse.
  }, []);

  // « Annuler » s'en va avec l'envoi : le focus revient au bouton qui l'avait lancé.
  const submitRef = useRef<HTMLButtonElement>(null);
  const cancelled = useRef(false);
  useEffect(() => {
    if (working || !cancelled.current) return;
    cancelled.current = false;
    submitRef.current?.focus();
  }, [working]);

  // Activer la phrase de passe amène tout de suite dans son champ.
  const passphraseWasOn = useRef(state.passphraseOn);
  useEffect(() => {
    if (state.passphraseOn && !passphraseWasOn.current) focusAboveKeyboard(passphraseRef.current);
    passphraseWasOn.current = state.passphraseOn;
  }, [state.passphraseOn]);

  const preparing = phase.name === "working" && phase.progress === null;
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
              <FilesField
                inputRef={fileRef}
                files={files}
                leaving={leaving}
                onAdd={onFiles}
                onRemove={(file) => store.removeFile(file)}
                disabled={working}
                invalid={place === "content"}
                describedBy={place === "content" ? contentProblemId : undefined}
                className={embedded ? "min-h-19 sm:min-h-31" : "min-h-33 sm:min-h-47"}
                listClassName={LIST}
              />
            </div>
          )}
        </Crossfade>
        <Notice
          id={contentProblemId}
          message={place === "content" ? message : null}
          namesFile={namesFile(problem)}
          action={
            problem === "text-too-long" ? (
              <Button
                variant="secondary"
                size="sm"
                icon="paperclip"
                onClick={() => {
                  // Le bouton s'en va avec le texte : le focus passe à la zone du fichier.
                  flushSync(() => store.sendTextAsFile(c.asFileName));
                  focusField();
                }}
              >
                {c.asFile}
              </Button>
            ) : null
          }
          className="px-4 pt-1 pb-4 sm:px-5"
        />
        {working ? null : <FilesAnnouncement files={files} leaving={leaving} />}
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

      <PhotoSettings store={store} state={state} working={working} error={place === "watermark" ? message : null} inputRef={watermarkRef} />

      {variant === "answer" ? null : (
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
          <SwitchRow
            label={c.passphrase}
            hint={c.passphraseHint}
            checked={state.passphraseOn}
            onChange={(on) => store.setPassphraseOn(on)}
            disabled={working}
            divided
          >
            <PassphraseField store={store} state={state} working={working} error={place === "passphrase" ? message : null} inputRef={passphraseRef} />
          </SwitchRow>
        </div>
      )}

      <ActionBar
        note={c.local}
        noteIcon="shield"
        error={place === "general" ? message : null}
        aside={
          mode === "file" && phase.name === "working" ? (
            <Button
              variant="ghost"
              onClick={() => {
                cancelled.current = true;
                store.cancel();
              }}
              className="-my-2.5 justify-self-center sm:-ml-4 sm:justify-self-start"
            >
              {c.cancel}
            </Button>
          ) : null
        }
        className="border-t border-border p-4 sm:px-5"
      >
        <ProgressButton
          ref={submitRef}
          type="submit"
          icon="lock"
          busy={working}
          busyLabel={mode === "file" ? (preparing ? c.preparing : c.sending) : c.encrypting}
          progress={fileProgress}
          progressLabel={fileProgress === null ? undefined : format.percent(fileProgress)}
          className={BAR_ACTION}
        >
          {variant === "answer" ? c.submitAnswer : c.submit}
        </ProgressButton>
      </ActionBar>
    </form>
  );
}
