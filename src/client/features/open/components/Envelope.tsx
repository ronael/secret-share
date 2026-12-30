import { type ReactNode, type RefObject, useCallback, useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { projectConfig } from "../../../../project/config/index";
import { IN_PLACE } from "../../../core/links";
import { inAppBrowser } from "../../../core/in-app-browser";
import { type SaveOutcome, saveFile } from "../../../core/save-file";
import { useLeaveWarning } from "../../../core/use-leave-warning";
import { isPhotographedOnLeave, useLeaving } from "../../../core/use-leaving";
import { ActionBar, BAR_ACTION } from "../../../design-system/ActionBar";
import { AutoHeight } from "../../../design-system/AutoHeight";
import { Collapse } from "../../../design-system/Collapse";
import { Button, ButtonLink, ProgressButton } from "../../../design-system/Button";
import { CopyButton } from "../../../design-system/CopyButton";
import { Crossfade } from "../../../design-system/Crossfade";
import { DrawnCheck } from "../../../design-system/DrawnCheck";
import { EndPanel } from "../../../design-system/EndPanel";
import { Icon } from "../../../design-system/Icon";
import { selectText } from "../../../design-system/select-text";
import { Slab } from "../../../design-system/Slab";
import { StepHeading } from "../../../design-system/StepHeading";
import { Swap } from "../../../design-system/Swap";
import { useFormat, useLocale, useMessages } from "../../../i18n/context";
import { type EndCopy, type EndPhase, type OpenMessages, openMessages, type Source } from "../messages";
import { aboutPassphrase, type OpenPhase, type OpenState, type OpenStore } from "../store";
import { downloaded, FilePanel, type FilePhase } from "./FilePanel";
import { LinkHelp } from "./LinkHelp";
import { SealedPanel } from "./SealedPanel";
import { TextPanel } from "./TextPanel";

export type EnvelopePhase = Exclude<OpenPhase, { name: "checking" }>;

const HEADING_ID = "pli-titre";

/** Les états qui se partagent le même contenu : passer de l'un à l'autre ne remplace pas le panneau. */
type Step = "scelle" | "texte" | "fichier" | "fin";

const STEPS: Record<EnvelopePhase["name"], Step> = {
  sealed: "scelle",
  opening: "scelle",
  text: "texte",
  "file-downloading": "fichier",
  "file-failed": "fichier",
  "file-ready": "fichier",
  gone: "fin",
  corrupt: "fin",
  "invalid-link": "fin",
};

export function isEnd(phase: OpenPhase): phase is EndPhase {
  return phase.name === "gone" || phase.name === "corrupt" || phase.name === "invalid-link";
}

/** Pourquoi il n'y a plus rien à ouvrir, dit à qui a reçu un lien, ou à qui avait fait une demande. */
export function endOf(phase: EndPhase, source: Source, t: OpenMessages): EndCopy {
  return source === "sent" ? t.end(phase) : t.answerEnd(phase);
}

/** Le titre de chaque étape ; chacun tient en deux lignes sur un ordinateur. */
function headingFor(phase: EnvelopePhase, source: Source, t: OpenMessages): { key: string; lead: string; soft: string } {
  const { headings } = t;
  switch (phase.name) {
    case "sealed":
    case "opening":
      return { key: "scelle", ...(source === "sent" ? headings.sealed : headings.answer) };
    case "text":
      return { key: "texte", lead: headings.text, soft: phase.erased ? headings.erased : headings.toErase };
    case "file-downloading":
      return { key: "arrive", ...headings.downloading };
    case "file-failed":
      return { key: phase.why, ...(phase.why === "no-room" ? headings.noRoom : headings.failed) };
    case "file-ready":
      return { key: "pret", lead: headings.ready, soft: phase.erased ? headings.erased : headings.toErase };
    default: {
      const { lead, soft } = endOf(phase, source, t);
      return { key: "reason" in phase ? phase.reason : phase.name, lead, soft };
    }
  }
}

/**
 * Le pli reçu, de sa fermeture à sa lecture : un titre, un panneau, un bouton. Les trois
 * restent en place et changent de contenu, pour qu'on voie le secret s'ouvrir là où il
 * était scellé ; et s'il n'y a plus rien à ouvrir, c'est là aussi qu'on dit pourquoi.
 */
export function Envelope({ store, state, source, firstView }: { store: OpenStore; state: OpenState; source: Source; firstView: boolean }) {
  const phase = state.phase as EnvelopePhase;
  const t = useMessages(openMessages);
  const heading = headingFor(phase, source, t);
  const step = STEPS[phase.name];
  const formId = useId();
  const secretRef = useRef<HTMLParagraphElement>(null);
  // Copié ou enregistré, la phrase du bas dit ce qu'il reste à faire ; copie refusée, comment s'en passer.
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  // Le secret caché n'est plus sélectionné.
  if (outcome === "refused" && state.mask !== null) setOutcome(null);

  // Un secret ouvert ne reste pas affiché quand on quitte la page : ni dans l'aperçu des
  // onglets, ni pour la personne qui reprend l'appareil.
  useLeaving(
    phase.name === "text",
    useCallback(() => store.hideText("away"), [store]),
  );

  return (
    <section aria-labelledby={HEADING_ID}>
      <StepHeading step={heading.key} id={HEADING_ID} lead={heading.lead} soft={heading.soft} focusOnMount={!firstView} />

      <Slab className="mt-8 sm:mt-10">
        <AutoHeight>
          <Crossfade id={step}>
            {step === "scelle" ? (
              <SealedPanel store={store} state={state} formId={formId} />
            ) : phase.name === "text" ? (
              <TextPanel
                text={phase.text}
                mask={state.mask}
                textRef={secretRef}
                onHide={() => store.hideText("asked")}
                onShow={() => store.showText()}
                // Le reste n'est toujours lisible qu'ici : la phrase du bas ne change pas, sauf après un refus.
                onLineCopied={() => setOutcome((current) => (current === "refused" ? null : current))}
                onLineRefused={() => setOutcome("refused")}
              />
            ) : isEnd(phase) ? (
              <EndPanel body={endOf(phase, source, t).body} />
            ) : (
              <FilePanel phase={phase as FilePhase} info={state.info} />
            )}
          </Crossfade>
        </AutoHeight>
      </Slab>

      <AutoHeight>
        <Crossfade id={isEnd(phase) ? "fin" : "action"}>
          {isEnd(phase) ? (
            // La marge du bas laisse voir le contour du bouton pendant que la hauteur s'ajuste.
            <div className="mt-6 pb-1">
              <EndLink asked={source !== "sent"} />
            </div>
          ) : (
            <Footer
              store={store}
              state={state}
              source={source}
              phase={phase}
              formId={formId}
              secretRef={secretRef}
              outcome={outcome}
              setOutcome={setOutcome}
            />
          )}
        </Crossfade>
      </AutoHeight>

      {/* Le temps de décider d'ouvrir : une fois le secret ouvert, la question ne se pose plus. */}
      <Collapse open={step === "scelle"}>
        <LinkHelp asked={source !== "sent"} />
      </Collapse>
    </section>
  );
}

/** Il n'y a plus rien à ouvrir : qui attendait une réponse peut refaire sa demande, les autres découvrir le service. */
function EndLink({ asked }: { asked: boolean }) {
  const locale = useLocale();
  const t = useMessages(openMessages);
  return (
    <ButtonLink
      href={asked ? projectConfig.pages.request[locale].path : projectConfig.paths.open}
      {...IN_PLACE}
      variant="secondary"
      size="lg"
      iconEnd="arrow-right"
      className="max-sm:w-full"
    >
      {asked ? t.anotherRequest : t.discover}
    </ButtonLink>
  );
}

type Outcome = "done" | "shared" | "refused";

interface FooterProps {
  store: OpenStore;
  state: OpenState;
  source: Source;
  phase: Exclude<EnvelopePhase, EndPhase>;
  formId: string;
  secretRef: RefObject<HTMLParagraphElement | null>;
  outcome: Outcome | null;
  setOutcome: (outcome: Outcome) => void;
}

/** Le bouton de l'étape, et la phrase à lire avant de le presser. */
function Footer({ store, state, source, phase, formId, secretRef, outcome, setOutcome }: FooterProps) {
  const t = useMessages(openMessages);
  const step = STEPS[phase.name];
  // Un fichier reçu mais pas encore enregistré serait perdu pour de bon.
  useLeaveWarning(phase.name === "file-downloading" || phase.name === "file-failed" || (phase.name === "file-ready" && !phase.saved));

  let note: string;
  let noteIcon: "alert" | undefined;
  let error: string | null = null;
  let action: ReactNode;
  let actionId: string = step;
  switch (phase.name) {
    case "sealed":
    case "opening": {
      const inApp = state.info?.kind === "file" ? inAppBrowser(navigator.userAgent) : null;
      if (inApp !== null) {
        note = t.sealed.inApp(inApp, source);
        noteIcon = "alert";
      } else {
        note = t.sealed.where(state.info?.kind ?? "text", source);
      }
      if (phase.name === "sealed" && phase.problem !== null && !aboutPassphrase(phase.problem)) {
        error = phase.problem === "no-room" ? t.sealed.noRoom(source) : t.sealed.serviceProblem(phase.problem, state.info?.expiresAt ?? null, state.lostTry);
      }
      action = (
        <Button
          {...(state.hasPassphrase ? { type: "submit", form: formId } : { onClick: () => void store.open() })}
          // Le curseur attend déjà dans le champ, plus bas que le titre : le bouton redit que le secret s'effacera une fois lu.
          aria-describedby={HEADING_ID}
          size="lg"
          icon="unlock"
          busy={phase.name === "opening"}
          busyLabel={t.sealed.opening}
          className={BAR_ACTION}
        >
          {t.sealed.open}
        </Button>
      );
      break;
    }
    case "text": {
      note = outcome === "done" ? t.text.clipboard : t.text.onlyHere;
      if (outcome === "refused") error = t.text.copyRefused;
      const photographed = isPhotographedOnLeave();
      action = (
        <CopyButton
          value={() => phase.text}
          label={t.text.copy}
          copiedLabel={t.text.copied}
          copiedAnnouncement={photographed ? t.text.hidden.copied : t.text.copiedAnnouncement}
          onCopied={() => {
            setOutcome("done");
            // On part coller ailleurs : la photo que l'appareil prendra ne doit pas montrer le secret.
            if (photographed) store.hideText("copied");
          }}
          onRefused={() => {
            flushSync(() => {
              store.showText();
              setOutcome("refused");
            });
            selectText(secretRef.current);
          }}
          className={BAR_ACTION}
        />
      );
      break;
    }
    case "file-failed":
      note = "";
      error = phase.why === "no-room" ? t.file.noRoom(phase.size, source) : t.file.failed(phase.size);
      actionId = "reessayer";
      action = (
        <Button size="lg" icon="retry" onClick={() => void store.retryDownload()} className={BAR_ACTION}>
          {t.file.retry}
        </Button>
      );
      break;
    case "file-downloading":
    case "file-ready":
      if (phase.name === "file-downloading") note = t.file.notSaved;
      else if (!phase.saved) note = t.file.onlyHere;
      else note = outcome === "shared" ? t.file.checkShared : t.file.check;
      action = (
        <SaveButton
          phase={phase}
          onSaved={(how) => {
            setOutcome(how === "shared" ? "shared" : "done");
            void store.fileSaved();
          }}
        />
      );
      break;
  }

  return (
    // Deux lignes sur un téléphone, trois ailleurs : la phrase change sans déplacer le bouton.
    <ActionBar
      note={note}
      {...(noteIcon === undefined ? {} : { noteIcon })}
      spoken={outcome !== null}
      error={error}
      actionId={actionId}
      className="mt-5 sm:mt-6 sm:min-h-16"
      noteClassName="max-sm:min-h-10"
    >
      {action}
    </ActionBar>
  );
}

type Saved = Exclude<SaveOutcome, "cancelled">;

/** Le bouton est la jauge du téléchargement, puis il enregistre le fichier. */
function SaveButton({ phase, onSaved }: { phase: Extract<FilePhase, { name: "file-downloading" | "file-ready" }>; onSaved: (how: Saved) => void }) {
  // La page ne peut pas savoir si le fichier est arrivé : un iPhone, par exemple, demande
  // d'abord l'accord, qu'on peut refuser. Elle dit ce qu'elle a fait, puis où vérifier.
  const [started, setStarted] = useState(false);
  // Gardé après coup : le libellé ne change pas pendant qu'il s'efface.
  const [how, setHow] = useState<Saved>("downloaded");
  const t = useMessages(openMessages).file;
  const format = useFormat();
  useEffect(() => {
    if (!started) return;
    const timer = setTimeout(() => setStarted(false), 2500);
    return () => clearTimeout(timer);
  }, [started]);

  const downloading = phase.name === "file-downloading";
  const progress = downloading ? downloaded(phase) : null;
  return (
    <ProgressButton
      busy={downloading}
      busyLabel={t.decrypting}
      progress={progress}
      progressLabel={progress === null ? undefined : format.percent(progress)}
      onClick={() => {
        if (phase.name !== "file-ready") return;
        // La feuille de partage annulée n'a rien enregistré : le bouton reste à presser.
        void saveFile(phase.file.blob, phase.file.header.name).then((outcome) => {
          if (outcome === "cancelled") return;
          setHow(outcome);
          setStarted(true);
          onSaved(outcome);
        });
      }}
      className={BAR_ACTION}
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
            <DrawnCheck drawn={started} className="size-5" />
            {how === "shared" ? t.shared : t.started}
          </>
        }
      />
    </ProgressButton>
  );
}
