import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { saveFile } from "../../../core/save-file";
import { AutoHeight } from "../../../design-system/AutoHeight";
import { Button, ProgressButton } from "../../../design-system/Button";
import { cn } from "../../../design-system/cn";
import { CopyButton } from "../../../design-system/CopyButton";
import { Field } from "../../../design-system/Field";
import { Heading } from "../../../design-system/Heading";
import { Icon } from "../../../design-system/Icon";
import { EASE_EXIT, EASE_OUT, UNFILTERED } from "../../../design-system/motion";
import { Noise } from "../../../design-system/Noise";
import { Notice } from "../../../design-system/Notice";
import { PasswordInput } from "../../../design-system/PasswordInput";
import { SealBadge } from "../../../design-system/SealBadge";
import { Slab } from "../../../design-system/Slab";
import { Swap } from "../../../design-system/Swap";
import { useFormat, useMessages } from "../../../i18n/context";
import { type OpenMessages, openMessages } from "../messages";
import { isRiskyFile } from "../risky-file";
import type { OpenPhase, OpenState, OpenStore } from "../store";
import { FilePanel } from "./FilePanel";
import { SecretText } from "./SecretText";

export type EnvelopePhase = Exclude<OpenPhase, { name: "checking" | "gone" | "corrupt" | "invalid-link" }>;

const FADE = {
  initial: { opacity: 0, filter: "blur(4px)" },
  animate: { opacity: 1, filter: "blur(0px)", transition: { duration: 0.3, ease: EASE_OUT }, transitionEnd: UNFILTERED },
  exit: { opacity: 0, filter: "blur(4px)", transition: { duration: 0.2, ease: EASE_EXIT } },
};

/** Le titre de chaque étape ; chacun tient en deux lignes sur un ordinateur. */
function headingFor(phase: EnvelopePhase, headings: OpenMessages["headings"]): { key: string; lead: string; soft: string } {
  switch (phase.name) {
    case "sealed":
    case "opening":
      return { key: "scelle", ...headings.sealed };
    case "text":
      return { key: "texte", lead: headings.text, soft: phase.erased ? headings.erased : headings.toErase };
    case "file-downloading":
      return { key: "arrive", ...headings.downloading };
    case "file-failed":
      return { key: "coupe", ...headings.failed };
    case "file-ready":
      return { key: "pret", lead: headings.ready, soft: phase.erased ? headings.erased : headings.toErase };
  }
}

function slabKey(phase: EnvelopePhase): "scelle" | "texte" | "fichier" {
  if (phase.name === "sealed" || phase.name === "opening") return "scelle";
  return phase.name === "text" ? "texte" : "fichier";
}

/**
 * Le pli reçu, de sa fermeture à sa lecture : il reste en place et change
 * de contenu, pour qu'on voie le secret s'ouvrir là où il était scellé.
 */
export function Envelope({ store, state, firstView }: { store: OpenStore; state: OpenState; firstView: boolean }) {
  const phase = state.phase as EnvelopePhase;
  const heading = headingFor(phase, useMessages(openMessages).headings);
  const key = slabKey(phase);

  return (
    <section aria-labelledby="pli-titre">
      <AutoHeight>
        <AnimatePresence mode="wait" initial={false}>
          <m.div key={heading.key} variants={FADE} initial="initial" animate="animate" exit="exit">
            <Heading id="pli-titre" lead={heading.lead} soft={heading.soft} focusOnMount={!firstView || heading.key !== "scelle"} />
          </m.div>
        </AnimatePresence>
      </AutoHeight>

      <Slab className="mt-10 sm:mt-12">
        <AutoHeight>
          <AnimatePresence mode="wait" initial={false}>
            <m.div key={key} variants={FADE} initial="initial" animate="animate" exit="exit">
              {key === "scelle" ? (
                <div>
                  <SealedHeader info={state.info} />
                  <div className="relative grid h-52 place-items-center sm:h-56">
                    <Noise
                      activity={phase.name === "opening" ? "busy" : "calm"}
                      className="absolute inset-0 overflow-hidden px-5 pt-3 pb-5 text-[0.8125rem] leading-[1.6] tracking-[0.04em] text-ink-muted/70 [mask-composite:intersect] [mask-image:radial-gradient(ellipse_55%_60%_at_50%_50%,rgb(0_0_0/0.12),#000_80%),linear-gradient(to_bottom,transparent,#000_2.5rem,#000_calc(100%_-_2rem),transparent)] sm:px-7 sm:pb-7"
                    />
                    <SealBadge state={phase.name === "opening" ? "opening" : "sealed"} />
                  </div>
                </div>
              ) : phase.name === "text" ? (
                <SecretText text={phase.text} />
              ) : (
                <FilePanel
                  header={phase.name === "file-ready" ? phase.file.header : phase.name === "file-downloading" || phase.name === "file-failed" ? phase.header : null}
                  ready={phase.name === "file-ready"}
                  busy={phase.name === "file-downloading"}
                />
              )}
            </m.div>
          </AnimatePresence>
        </AutoHeight>
      </Slab>

      <AnimatePresence mode="wait" initial={false}>
        <m.div key={key} variants={FADE} initial="initial" animate="animate" exit="exit">
          {phase.name === "sealed" || phase.name === "opening" ? (
            <SealedControls store={store} state={state} />
          ) : phase.name === "text" ? (
            <TextControls text={phase.text} />
          ) : (
            <FileControls store={store} phase={phase} />
          )}
        </m.div>
      </AnimatePresence>
    </section>
  );
}

/**
 * Ce que le serveur a pu dire sans rien ouvrir : un texte ou un fichier, et
 * jusqu'à quand. Même place que « Déchiffré sur cet appareil » une fois ouvert.
 * Si la vérification a tardé, l'information arrive en fondu, sans rien déplacer.
 */
function SealedHeader({ info }: { info: OpenState["info"] }) {
  const t = useMessages(openMessages).sealed;
  const format = useFormat();
  return (
    <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 pt-4 text-sm text-ink-muted sm:px-7 sm:pt-5">
      <p className="flex items-center gap-2">
        <Icon name="lock" className="size-4" />
        <Swap align="start" showAlt={info !== null} main={t.content} alt={info === null ? null : t.label(info)} />
      </p>
      <p aria-hidden={info === null || undefined} className={cn("flex items-center gap-2 transition-opacity duration-300 ease-out", info === null && "opacity-0")}>
        <Icon name="clock" className="size-4" />
        {info === null ? null : t.expires(format.deadline(info.expiresAt))}
      </p>
    </div>
  );
}

function SealedControls({ store, state }: { store: OpenStore; state: OpenState }) {
  const { phase, hasPassphrase } = state;
  const opening = phase.name === "opening";
  const problem = phase.name === "sealed" ? phase.problem : null;
  const attemptsLeft = phase.name === "sealed" ? phase.attemptsLeft : null;
  const t = useMessages(openMessages).sealed;
  const message = problem === null ? null : t.problem(problem, attemptsLeft);
  const input = useRef<HTMLInputElement>(null);
  const field = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion() ?? false;

  // Sur un ordinateur, le curseur attend déjà dans le champ.
  useEffect(() => {
    if (hasPassphrase && window.matchMedia("(pointer: fine)").matches) input.current?.focus();
  }, [hasPassphrase]);

  // Une phrase refusée : le champ tremble, et son texte est sélectionné pour être retapé.
  useEffect(() => {
    if (problem !== "bad-passphrase") return;
    input.current?.focus();
    input.current?.select();
    if (!reduce) {
      field.current?.animate([{ translate: "0" }, { translate: "-7px" }, { translate: "7px" }, { translate: "-4px" }, { translate: "4px" }, { translate: "-1.5px" }, { translate: "0" }], {
        duration: 420,
        easing: "ease-out",
      });
    }
  }, [problem, attemptsLeft, reduce]);

  return (
    <form
      noValidate
      className="mt-8"
      onSubmit={(event) => {
        event.preventDefault();
        void store.open();
      }}
    >
      {hasPassphrase ? (
        <Field label={t.passphrase} hint={t.passphraseHint} invalid={problem === "bad-passphrase" || problem === "passphrase-required"}>
          {(control) => (
            <div ref={field}>
              <PasswordInput
                ref={input}
                {...control}
                value={state.passphrase}
                onValueChange={(value) => store.setPassphrase(value)}
                revealLabel={t.reveal}
              />
            </div>
          )}
        </Field>
      ) : null}
      <Notice message={message} className="px-1" />
      <div className="mt-6 flex flex-col-reverse gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          {state.info?.kind === "file" ? t.whereFile : t.whereText}
        </p>
        <Button type="submit" size="lg" icon="unlock" busy={opening} busyLabel={t.opening} className="max-sm:w-full sm:min-w-48">
          {t.open}
        </Button>
      </div>
    </form>
  );
}

function TextControls({ text }: { text: string }) {
  // Copié, le secret reste dans le presse-papiers (et dans son historique, s'il y en a un).
  const [copied, setCopied] = useState(false);
  const t = useMessages(openMessages).text;
  return (
    <div className="mt-6 flex flex-col-reverse gap-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-muted-foreground">
        <Swap
          align="start"
          showAlt={copied}
          main={<span>{t.onlyHere}</span>}
          alt={<span>{t.clipboard}</span>}
        />
      </p>
      <CopyButton
        value={() => text}
        label={t.copy}
        copiedLabel={t.copied}
        copiedAnnouncement={t.copiedAnnouncement}
        onCopied={() => setCopied(true)}
        className="max-sm:w-full sm:min-w-48"
      />
    </div>
  );
}

function FileControls({ store, phase }: { store: OpenStore; phase: Extract<EnvelopePhase, { name: "file-downloading" | "file-failed" | "file-ready" }> }) {
  // La page ne peut pas savoir si le fichier est arrivé : un iPhone, par exemple, demande
  // d'abord l'accord, qu'on peut refuser. Elle dit ce qu'elle a fait, puis où vérifier.
  const [started, setStarted] = useState(false);
  const [toCheck, setToCheck] = useState(false);
  const t = useMessages(openMessages).file;
  const format = useFormat();
  useEffect(() => {
    if (!started) return;
    const timer = setTimeout(() => setStarted(false), 2500);
    return () => clearTimeout(timer);
  }, [started]);

  const progress = phase.name === "file-downloading" ? (phase.size === 0 ? 1 : phase.received / phase.size) : null;
  const header = phase.name === "file-ready" ? phase.file.header : phase.header;
  return (
    <div>
      <Notice
        message={
          phase.name === "file-failed" ? t.failed : header !== null && isRiskyFile(header.name) ? t.risky : null
        }
        className="px-1"
      />
      <div className="mt-6 flex flex-col-reverse gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          {phase.name === "file-ready" ? (
            <Swap align="start" showAlt={toCheck} main={<span>{t.onlyHere}</span>} alt={<span>{t.check}</span>} />
          ) : (
            t.notSaved
          )}
        </p>
        {phase.name === "file-failed" ? (
          <Button size="lg" icon="retry" onClick={() => void store.retryDownload()} className="max-sm:w-full sm:min-w-48">
            {t.retry}
          </Button>
        ) : (
          <ProgressButton
            busy={phase.name === "file-downloading"}
            busyLabel={t.decrypting}
            progress={progress}
            progressLabel={progress === null ? undefined : format.percent(progress)}
            onClick={() => {
              if (phase.name !== "file-ready") return;
              saveFile(phase.file.blob, phase.file.header.name);
              setStarted(true);
              setToCheck(true);
            }}
            className={cn("max-sm:w-full sm:min-w-56")}
          >
            {/* L'icône change avec le libellé : chaque face reste centrée d'un seul bloc. */}
            <Swap
              showAlt={started}
              main={
                <>
                  <Icon name="download" className="size-5" />
                  {t.save}
                </>
              }
              alt={
                <>
                  <Icon name="check" className="size-5" strokeWidth={2} />
                  {t.started}
                </>
              }
            />
          </ProgressButton>
        )}
      </div>
    </div>
  );
}
