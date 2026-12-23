import { useReducedMotion } from "motion/react";
import { type Ref, useEffect, useImperativeHandle, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { pageTitle } from "../../../../project/config/index";
import { useDocumentTitle } from "../../../core/use-document-title";
import { useStore } from "../../../core/use-store";
import { AutoHeight } from "../../../design-system/AutoHeight";
import { cn } from "../../../design-system/cn";
import { Crossfade } from "../../../design-system/Crossfade";
import { followGrowth } from "../../../design-system/follow-growth";
import { Heading } from "../../../design-system/Heading";
import { InTurn } from "../../../design-system/InTurn";
import { useLocale, useMessages } from "../../../i18n/context";
import type { IncomingFiles } from "../incoming-files";
import { createMessages } from "../messages";
import type { CreateStore } from "../store";
import { Composer, type ComposerHandle } from "./Composer";
import { DropOverlay } from "./DropOverlay";
import { ResultView } from "./ResultView";
import { usePastedFiles } from "./use-pasted-files";

/**
 * La carte est le champ du secret : c'est elle qui montre qu'on y écrit, ou qu'il
 * faut le corriger. Le halo s'ajoute à son ombre, sans rien déplacer.
 */
const CARD =
  "rounded-card shadow-card transition-shadow duration-200 ease-out " +
  "has-[textarea:focus-visible]:shadow-[0_0_0_1px_color-mix(in_oklab,var(--ring)_80%,transparent),0_0_0_4px_color-mix(in_oklab,var(--ring)_9%,transparent),var(--shadow-card)] " +
  "has-[textarea[aria-invalid=true]]:shadow-[0_0_0_1.5px_var(--danger),0_0_0_5px_color-mix(in_oklab,var(--danger)_12%,transparent),var(--shadow-card)]";

export interface CreatePanelHandle {
  /** Amène la création à l'écran : le champ du secret, ou le lien s'il vient d'être créé. */
  focus(): void;
}

/**
 * « page » : l'écran de création, avec son titre. « embedded » : à côté du titre de la page d'accueil.
 * « answer » : pour répondre à une demande, sur un écran qui a le sien ; il n'y a rien à régler, et
 * le lien ne s'affiche pas, puisqu'une seule personne l'attend.
 */
export type CreateVariant = "page" | "embedded" | "answer";

export interface CreatePanelProps {
  store: CreateStore;
  variant: CreateVariant;
  /** Le secret est déposé, et on l'a vu se chiffrer. */
  onSealed?: () => void;
  ref?: Ref<CreatePanelHandle>;
}

/** Rédiger, régler, chiffrer, puis recevoir le lien : tout le geste de la création, dans une seule carte. */
export function CreatePanel({ store, variant, onSealed, ref }: CreatePanelProps) {
  const state = useStore(store);
  const reduce = useReducedMotion() ?? false;
  // Le texte se chiffre sous les yeux pendant l'envoi ; le lien attend la fin de ce geste.
  const [sealing, setSealing] = useState<{ text: string; finished: boolean } | null>(null);
  const firstView = useRef(true);
  const root = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const composer = useRef<ComposerHandle>(null);
  useEffect(() => {
    firstView.current = false;
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      focus() {
        const element = root.current;
        if (element === null) return;
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        element.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
        // Le lien créé n'est affiché qu'une fois : on y ramène, sans rien effacer.
        if (store.get().phase.name === "done") element.querySelector<HTMLElement>("h1, h2")?.focus({ preventScroll: true });
        else composer.current?.focus();
      },
    }),
    [store],
  );

  const submit = () => {
    const current = store.get();
    if (current.phase.name !== "editing") return;
    if (current.mode === "text" && current.text.trim() !== "" && !reduce) setSealing({ text: current.text, finished: false });
    void store.submit();
  };

  const take = ({ files, folder }: IncomingFiles) => {
    const writing = document.activeElement instanceof HTMLTextAreaElement && root.current?.contains(document.activeElement) === true;
    flushSync(() => {
      store.setMode("file");
      if (files.length > 0) store.addFiles(files);
      if (folder) store.refuseFolder();
    });
    // Collés dans le champ du texte, ils le remplacent : le focus les suit.
    if (writing) composer.current?.focus();
    if (card.current !== null) followGrowth(card.current);
  };
  // Lâchés ou collés, ils peuvent arriver loin de la carte : elle vient à l'écran.
  const takeFromAnywhere = (incoming: IncomingFiles) => {
    take(incoming);
    card.current?.scrollIntoView({ block: "nearest" });
  };
  const { phase } = state;
  const editing = phase.name === "editing";
  usePastedFiles(root, editing, takeFromAnywhere);

  const { titles, composer: writing, result } = useMessages(createMessages);
  const homeTitle = pageTitle("home", useLocale());
  const tabTitles = {
    page: titles.create,
    embedded: homeTitle,
    answer: undefined,
  } satisfies Record<CreateVariant, string | undefined>;
  useDocumentTitle(variant !== "answer" && phase.name === "done" ? titles.ready : tabTitles[variant]);
  const sealed = phase.name === "done" && (sealing === null || sealing.finished) ? phase.result : null;
  const isSealed = sealed !== null;
  useEffect(() => {
    if (isSealed) onSealed?.();
  }, [isSealed, onSealed]);
  const ready = variant === "answer" ? null : sealed;
  // Plus rien ne se chiffre sous les yeux : le texte n'a pas à rester en mémoire.
  const settled = editing || ready !== null;
  useEffect(() => {
    if (settled) setSealing(null);
  }, [settled]);
  const sealingText = sealing !== null && phase.name !== "editing" ? sealing.text : null;
  const view = ready === null ? "creation" : "resultat";

  return (
    <div ref={root}>
      <DropOverlay enabled={editing} chosen={state.files.length} onFiles={takeFromAnywhere} />
      {variant === "page" ? (
        <InTurn id={view} className="mb-8 sm:mb-10">
          <Heading {...(ready === null ? { lead: writing.lead, soft: writing.soft } : { lead: result.lead, soft: result.soft })} focusOnMount={ready !== null} />
        </InTurn>
      ) : null}
      <div ref={card} className={cn(CARD, "scroll-my-6", variant === "embedded" ? "bg-card/90 backdrop-blur-xl backdrop-saturate-150" : "bg-card")}>
        <AutoHeight step={view}>
          <Crossfade id={view}>
            {ready === null ? (
              <Composer
                handle={composer}
                variant={variant}
                store={store}
                state={state}
                sealingText={sealingText}
                onSealed={() => setSealing((current) => (current === null ? null : { ...current, finished: true }))}
                onFiles={(files) => take({ files, folder: false })}
                onSubmit={submit}
                focusOnMount={!firstView.current}
              />
            ) : (
              <ResultView result={ready} onStartOver={() => store.startOver()} titled={variant === "embedded"} />
            )}
          </Crossfade>
        </AutoHeight>
      </div>
    </div>
  );
}
