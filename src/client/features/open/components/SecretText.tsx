import { useState } from "react";
import { CipherText } from "../../../design-system/CipherText";
import { cn } from "../../../design-system/cn";
import { Icon } from "../../../design-system/Icon";
import { useMessages } from "../../../i18n/context";
import { openMessages } from "../messages";

/** Le secret déchiffré, qu'on peut flouter si quelqu'un regarde l'écran. */
export function SecretText({ text }: { text: string }) {
  const [hidden, setHidden] = useState(false);
  const t = useMessages(openMessages).text;
  return (
    <div>
      <div className="flex items-center justify-between gap-4 px-5 pt-4 sm:px-7 sm:pt-5">
        <p className="flex items-center gap-2 text-sm text-ink-muted">
          <Icon name="unlock" className="size-4" />
          {t.decrypted}
        </p>
        <button
          type="button"
          onClick={() => setHidden((value) => !value)}
          className="-mr-2 inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-sm text-ink-muted transition-[background-color,color,scale] duration-150 ease-out hover:bg-[oklch(1_0_0/0.08)] hover:text-ink-foreground active:scale-[0.96]"
        >
          <Icon name={hidden ? "eye" : "eye-off"} className="size-4" />
          {hidden ? t.show : t.hide}
        </button>
      </div>
      <div className="max-h-[min(55vh,28rem)] overflow-y-auto px-5 pt-3 pb-6 sm:px-7 sm:pb-7">
        <p
          className={cn(
            "font-mono text-[0.9375rem] leading-[1.7] text-ink-foreground transition-[filter,opacity] duration-300 ease-out",
            hidden && "opacity-80 blur-[7px] select-none",
          )}
        >
          <CipherText text={text} mode="decipher" />
        </p>
      </div>
    </div>
  );
}
