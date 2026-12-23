import { useEffect, useState } from "react";
import { ActionBar, BAR_ACTION } from "./ActionBar";
import { Button } from "./Button";
import { DrawnCheck } from "./DrawnCheck";
import { Icon } from "./Icon";
import { Swap } from "./Swap";

export interface CheckBarProps {
  /** De quand date ce qui est affiché. */
  note: string;
  /** La dernière vérification n'a pas abouti. */
  error: string | null;
  texts: { again: string; checking: string; /** Rien n'a changé. */ still: string };
  checking: boolean;
  disabled: boolean;
  /** Redemande ; vrai si rien n'a changé. */
  onCheck: () => Promise<boolean>;
  className?: string;
}

/** De quand date ce qu'on voit, et de quoi redemander. */
export function CheckBar({ note, error, texts, checking, disabled, onCheck, className }: CheckBarProps) {
  // Rien n'a changé : le bouton le dit un instant, sinon on croirait qu'il n'a rien fait.
  const [still, setStill] = useState(false);
  useEffect(() => {
    if (!still) return;
    const timer = setTimeout(() => setStill(false), 2500);
    return () => clearTimeout(timer);
  }, [still]);

  async function checkAgain() {
    setStill(false);
    setStill(await onCheck());
  }

  return (
    <ActionBar note={note} noteIcon="clock" error={error} {...(className === undefined ? {} : { className })} noteClassName="max-sm:min-h-5">
      <Button
        variant="secondary"
        size="lg"
        onClick={() => void checkAgain()}
        disabled={disabled}
        busy={checking}
        busyLabel={texts.checking}
        className={BAR_ACTION}
      >
        <Swap
          showAlt={still}
          main={
            <>
              <Icon name="retry" className="size-5" />
              {texts.again}
            </>
          }
          alt={
            <>
              <DrawnCheck drawn={still} className="size-5" />
              {texts.still}
            </>
          }
        />
      </Button>
      {/* Hors du bouton : l'annonce ne se mêle pas à son nom. */}
      <span aria-live="polite" className="sr-only">
        {still ? texts.still : ""}
      </span>
    </ActionBar>
  );
}
