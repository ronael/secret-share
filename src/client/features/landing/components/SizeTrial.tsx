import { useInView, useReducedMotion } from "motion/react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useStore } from "../../../core/use-store";
import { cn } from "../../../design-system/cn";
import { FIELD_TEXT, SECRET_FIELD } from "../../../design-system/Field";
import { Segmented } from "../../../design-system/Segmented";
import { TextArea } from "../../../design-system/TextArea";
import { useFormat, useMessages } from "../../../i18n/context";
import { type LandingMessages, landingMessages } from "../messages";
import { DEMO_MAX_CHARS, type DemoStore } from "../store";
import { CipherStream } from "./CipherStream";
import { TrialWindow } from "./TrialWindow";

/** Du plus court au plus long. */
const EXAMPLES = ["code", "message", "page"] as const;
type Example = (typeof EXAMPLES)[number];

/**
 * Ce que l'essai montre de lui-même à l'arrivée, avant de revenir au premier exemple : un champ
 * presque vide invite à écrire, et ne retient pas le doigt qui fait défiler la page.
 */
const TOUR: readonly Example[] = ["message", "page", "code"];
/** Le temps de voir la longueur du texte changer, et la taille reçue rester. Moins de cinq secondes en tout. */
const STEP_MS = 1400;

/** « Une page » : celle qu'on est en train de lire. */
function thisPage({ hero, steps, server, files, openSource }: LandingMessages): string {
  const paragraphs = [
    { ...hero, body: hero.intro },
    steps,
    ...steps.items.map(({ title, body }) => ({ lead: title, body })),
    { ...server, body: server.fullAccess },
    ...Object.values(server.limits).map(({ title, body }) => ({ lead: `${title}.`, body })),
    files,
    openSource,
  ];
  return paragraphs.map((each) => [each.lead, "soft" in each ? each.soft : "", "body" in each ? each.body : ""].filter(Boolean).join(" ")).join("\n\n");
}

/**
 * L'essai de la taille : on écrit ce qu'on veut, et ce que recevrait le serveur pèse toujours
 * autant. Tout est chiffré sur place, par le code qui chiffre les vrais secrets.
 */
export function SizeTrial({ trial }: { trial: DemoStore }) {
  const { text, preview } = useStore(trial);
  const t = useMessages(landingMessages);
  const { proof } = t;
  const format = useFormat();
  const id = useId();
  // null : la personne a écrit le sien.
  const [example, setExample] = useState<Example | null>("code");

  // Un exemple suit la langue de la page.
  const texts = useMemo(() => ({ code: t.proof.code.text, message: t.proof.message.text, page: thisPage(t) }), [t]);
  useEffect(() => {
    if (example !== null) trial.setText(texts[example]);
  }, [trial, example, texts]);

  // À l'arrivée, les exemples passent une fois ; le premier geste du visiteur les arrête.
  const card = useRef<HTMLDivElement>(null);
  const seen = useInView(card, { once: true, amount: 0.6 });
  const reduce = useReducedMotion() ?? false;
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (!seen || reduce || touched) return;
    const timers = TOUR.map((next, index) => setTimeout(() => setExample(next), (index + 1) * STEP_MS));
    return () => {
      for (const timer of timers) clearTimeout(timer);
    };
  }, [seen, reduce, touched]);
  const take = () => setTouched(true);

  return (
    <TrialWindow ref={card} onPointerDownCapture={take} onFocusCapture={take} className="bg-card shadow-card">
      <div className="@container rounded-[22px] bg-background/70 shadow-[inset_0_0_0_1px_var(--border)] has-[textarea:focus-visible]:shadow-[inset_0_0_0_1.5px_var(--ring)]">
        <div className="flex items-baseline justify-between gap-4 px-4 pt-3 text-[0.8125rem] text-muted-foreground">
          <label htmlFor={`${id}-texte`}>{proof.label}</label>
          <span className="tabular-nums">{format.characters([...text].length)}</span>
        </div>
        <TextArea
          id={`${id}-texte`}
          value={text}
          onValueChange={(next) => {
            setExample(null);
            trial.setText(next);
          }}
          maxLength={DEMO_MAX_CHARS}
          placeholder={proof.placeholder}
          {...SECRET_FIELD}
          className={cn(
            "mt-1 block max-h-[7.5rem] min-h-[7.5rem] w-full resize-none bg-transparent px-4 font-mono leading-[1.6] text-foreground focus-visible:outline-hidden placeholder:font-sans placeholder:text-muted-foreground",
            FIELD_TEXT,
          )}
        />
        <Segmented
          legend={proof.examples}
          options={EXAMPLES.map((value) => ({ value, label: proof[value].label, short: proof[value].short }))}
          value={example}
          onChange={setExample}
          className="px-3 pt-2 pb-3"
        />
      </div>

      <div className="ink-surface mt-1.5 rounded-[22px] px-4 pt-3 pb-4">
        <p className="text-[0.8125rem] text-ink-muted">{t.demo.received}</p>
        <p className="mt-1 text-[2rem] leading-tight font-[560] tracking-[-0.03em] text-ink-foreground tabular-nums sm:text-[2.5rem]">
          {preview === null ? "\u00a0" : format.bytes(preview.bytes)}
        </p>
        <CipherStream
          text={preview?.ciphertext ?? ""}
          className="fade-bottom mt-3 h-[5.25rem] overflow-hidden text-[0.75rem] leading-[1.05rem] text-ink-foreground/70"
        />
        <p className="mt-3 border-t border-ink-border pt-3 text-sm text-ink-muted tabular-nums">
          {preview === null ? "\u00a0" : proof.unpadded(format.bytes(preview.unpaddedBytes))}
        </p>
      </div>
    </TrialWindow>
  );
}
