import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { projectConfig } from "../../../../project/config/index";
import { formatDeadline, formatDuration, formatPercent } from "../../../core/format";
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
import { sealedLabel, sealedProblemMessage } from "../messages";
import { isProgram } from "../program";
import type { OpenPhase, OpenState, OpenStore } from "../store";
import { FilePanel } from "./FilePanel";
import { SecretText } from "./SecretText";

export type EnvelopePhase = Exclude<OpenPhase, { name: "checking" | "gone" | "corrupt" | "invalid-link" }>;

const FADE = {
  initial: { opacity: 0, filter: "blur(4px)" },
  animate: { opacity: 1, filter: "blur(0px)", transition: { duration: 0.3, ease: EASE_OUT }, transitionEnd: UNFILTERED },
  exit: { opacity: 0, filter: "blur(4px)", transition: { duration: 0.2, ease: EASE_EXIT } },
};

/** Chaque titre tient en deux lignes sur un ordinateur ; sur un téléphone, le pli glisse au lieu de sauter. */
function headingFor(phase: EnvelopePhase): { key: string; lead: string; soft: string } {
  switch (phase.name) {
    case "sealed":
    case "opening":
      return { key: "scelle", lead: "Un secret vous attend.", soft: "Il s'effacera une fois lu." };
    case "text":
      return { key: "texte", lead: "Voici le secret.", soft: "Le serveur l'a effacé." };
    case "file-downloading":
      return { key: "arrive", lead: "Le fichier se déchiffre.", soft: "Ici, sur cet appareil." };
    case "file-failed":
      return { key: "coupe", lead: "Connexion perdue.", soft: "Vous pouvez réessayer." };
    case "file-ready":
      return { key: "pret", lead: "Le fichier est prêt.", soft: "Le serveur l'a effacé." };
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
  const heading = headingFor(phase);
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
  return (
    <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 pt-4 text-sm text-ink-muted sm:px-7 sm:pt-5">
      <p className="flex items-center gap-2">
        <Icon name="lock" className="size-4" />
        <Swap align="start" showAlt={info !== null} main="Contenu chiffré" alt={info === null ? null : sealedLabel(info)} />
      </p>
      <p aria-hidden={info === null || undefined} className={cn("flex items-center gap-2 transition-opacity duration-300 ease-out", info === null && "opacity-0")}>
        <Icon name="clock" className="size-4" />
        {info === null ? null : `Expire ${formatDeadline(info.expiresAt)}`}
      </p>
    </div>
  );
}

function SealedControls({ store, state }: { store: OpenStore; state: OpenState }) {
  const { phase, hasPassphrase } = state;
  const opening = phase.name === "opening";
  const problem = phase.name === "sealed" ? phase.problem : null;
  const attemptsLeft = phase.name === "sealed" ? phase.attemptsLeft : null;
  const message = problem === null ? null : sealedProblemMessage(problem, attemptsLeft);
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
        <Field label="Phrase de passe" hint="La personne qui vous a envoyé le lien vous l'a donnée à part." invalid={problem === "bad-passphrase" || problem === "passphrase-required"}>
          {(control) => (
            <div ref={field}>
              <PasswordInput
                ref={input}
                {...control}
                value={state.passphrase}
                onValueChange={(value) => store.setPassphrase(value)}
                revealLabel="Afficher la phrase de passe"
              />
            </div>
          )}
        </Field>
      ) : null}
      <Notice message={message} className="px-1" />
      <div className="mt-6 flex flex-col-reverse gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          {state.info?.kind === "file" ? "Ouvrez-le sur l'appareil où vous voulez l'enregistrer." : "Ouvrez-le sur l'appareil où vous en avez besoin."}
        </p>
        <Button type="submit" size="lg" icon="unlock" busy={opening} busyLabel="Ouverture…" className="max-sm:w-full sm:min-w-48">
          Ouvrir le secret
        </Button>
      </div>
    </form>
  );
}

function TextControls({ text }: { text: string }) {
  // Copié, le secret reste dans le presse-papiers (et dans son historique, s'il y en a un).
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-6 flex flex-col-reverse gap-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-muted-foreground">
        <Swap
          align="start"
          showAlt={copied}
          main={<span>Il n'existe plus que sur cette page. Copiez-le avant de la fermer.</span>}
          alt={<span>Une fois collé, copiez autre chose pour l'effacer du presse-papiers.</span>}
        />
      </p>
      <CopyButton
        value={() => text}
        label="Copier le secret"
        copiedAnnouncement="Secret copié."
        onCopied={() => setCopied(true)}
        className="max-sm:w-full sm:min-w-48"
      />
    </div>
  );
}

function FileControls({ store, phase }: { store: OpenStore; phase: Extract<EnvelopePhase, { name: "file-downloading" | "file-failed" | "file-ready" }> }) {
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(false), 2500);
    return () => clearTimeout(timer);
  }, [saved]);

  const progress = phase.name === "file-downloading" ? (phase.size === 0 ? 1 : phase.received / phase.size) : null;
  const header = phase.name === "file-ready" ? phase.file.header : phase.header;
  return (
    <div>
      <Notice
        message={
          phase.name === "file-failed"
            ? `Le téléchargement s'est arrêté en route. Réessayez dans les ${formatDuration(projectConfig.limits.downloadWindowSeconds)} qui suivent l'ouverture\u00a0: passé ce délai, le fichier est effacé.`
            : header !== null && isProgram(header.name)
              ? "Ce fichier est un programme. Ne l'ouvrez que si vous l'attendiez."
              : null
        }
        className="px-1"
      />
      <div className="mt-6 flex flex-col-reverse gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          {phase.name === "file-ready" ? "Il n'existe plus que sur cet appareil." : "Rien n'est enregistré tant que vous ne le demandez pas."}
        </p>
        {phase.name === "file-failed" ? (
          <Button size="lg" icon="retry" onClick={() => void store.retryDownload()} className="max-sm:w-full sm:min-w-48">
            Réessayer
          </Button>
        ) : (
          <ProgressButton
            busy={phase.name === "file-downloading"}
            busyLabel="Déchiffrement"
            progress={progress}
            progressLabel={progress === null ? undefined : formatPercent(progress)}
            onClick={() => {
              if (phase.name !== "file-ready") return;
              saveFile(phase.file.blob, phase.file.header.name);
              setSaved(true);
            }}
            className={cn("max-sm:w-full sm:min-w-56")}
          >
            {/* L'icône change avec le libellé : chaque face reste centrée d'un seul bloc. */}
            <Swap
              showAlt={saved}
              main={
                <>
                  <Icon name="download" className="size-5" />
                  Enregistrer le fichier
                </>
              }
              alt={
                <>
                  <Icon name="check" className="size-5" strokeWidth={2} />
                  Enregistré
                </>
              }
            />
          </ProgressButton>
        )}
      </div>
    </div>
  );
}
