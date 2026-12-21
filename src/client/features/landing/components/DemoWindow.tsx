import { type Ref, useEffect, useId } from "react";
import { useStore } from "../../../core/use-store";
import { SECRET_FIELD } from "../../../design-system/Field";
import { Icon } from "../../../design-system/Icon";
import { useFormat, useMessages } from "../../../i18n/context";
import { landingMessages } from "../messages";
import { DEMO_MAX_CHARS, type DemoStore } from "../store";
import { CipherStream } from "./CipherStream";

/**
 * L'essai : on tape un secret, on voit ce que recevrait le serveur et le
 * lien qu'on enverrait. Le chiffrement est le vrai ; rien n'est envoyé.
 */
export function DemoWindow({ demo, ref }: { demo: DemoStore; ref?: Ref<HTMLDivElement> }) {
  const state = useStore(demo);
  const id = useId();
  const { demo: t } = useMessages(landingMessages);
  const format = useFormat();
  useEffect(() => demo.start(), [demo]);
  // Le texte de départ suit la langue tant que personne ne l'a changé.
  useEffect(() => {
    const { text } = demo.get();
    if (text !== t.sample && demo.isSample(text)) demo.setText(t.sample);
  }, [demo, t.sample]);

  const preview = state.preview;
  const hash = preview?.link.indexOf("#") ?? -1;
  const address = preview === null ? "" : preview.link.slice(0, hash + 1).replace(/^https?:\/\//, "");
  const key = preview === null ? "" : preview.link.slice(hash + 1);

  return (
    <div ref={ref} className="rounded-window bg-card/80 p-1.5 shadow-window backdrop-blur-xl backdrop-saturate-150">
      <div className="flex items-center justify-between gap-4 px-3.5 pt-2.5 pb-3">
        <p className="text-sm font-medium">{t.title}</p>
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Icon name="shield" className="size-4" />
          {t.nothingSent}
        </p>
      </div>

      <div className="rounded-[22px] bg-background/70 px-4 pt-3 pb-3.5 shadow-[inset_0_0_0_1px_var(--border)] has-focus-visible:shadow-[inset_0_0_0_1.5px_var(--ring)]">
        <label htmlFor={`${id}-essai`} className="text-[0.8125rem] text-muted-foreground">
          {t.label}
        </label>
        <input
          id={`${id}-essai`}
          value={state.text}
          maxLength={DEMO_MAX_CHARS}
          onChange={(event) => demo.setText(event.target.value)}
          placeholder={t.placeholder}
          {...SECRET_FIELD}
          className="mt-0.5 block w-full bg-transparent font-mono text-[0.9375rem] text-foreground focus-visible:outline-hidden placeholder:font-sans placeholder:text-muted-foreground"
        />
      </div>

      <div className="ink-surface mt-1.5 rounded-[22px] px-4 pt-3 pb-4">
        <div className="flex items-baseline justify-between gap-4 text-[0.8125rem] text-ink-muted">
          <span>{t.received}</span>
          <span className="tabular-nums">{preview === null ? "" : format.bytes(preview.bytes)}</span>
        </div>
        <CipherStream
          text={preview?.ciphertext ?? ""}
          className="fade-bottom mt-2 h-[6.25rem] overflow-hidden text-[0.75rem] leading-[1.05rem] text-ink-foreground/80"
        />
      </div>

      <div className="mt-1.5 rounded-[22px] bg-background/70 px-4 pt-3 pb-3.5 shadow-[inset_0_0_0_1px_var(--border)]">
        <p className="text-[0.8125rem] text-muted-foreground">{t.link}</p>
        <p translate="no" className="mt-1 font-mono text-[0.75rem] leading-[1.15rem] break-all">
          <span className="text-muted-foreground">{address}</span>
          <span className="text-seal-text">{key}</span>
        </p>
        <p className="mt-2 text-[0.8125rem] leading-snug text-muted-foreground">
          {t.linkNote}
        </p>
      </div>
    </div>
  );
}
