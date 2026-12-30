import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { suggestPassphrase } from "../../../core/passphrase";
import { AutoHeight } from "../../../design-system/AutoHeight";
import { Button } from "../../../design-system/Button";
import { Collapse } from "../../../design-system/Collapse";
import { CopyButton } from "../../../design-system/CopyButton";
import { Crossfade } from "../../../design-system/Crossfade";
import { focusAboveKeyboard } from "../../../design-system/focus-above-keyboard";
import { IconRow } from "../../../design-system/IconRow";
import { NewPassphrase, type PassphraseCopy } from "../../../design-system/NewPassphrase";
import { selectText } from "../../../design-system/select-text";
import { useFormat, useMessages } from "../../../i18n/context";
import { askMessages } from "../messages";
import type { Adding, AskStore, Spare } from "../store";
import type { OpenRequest } from "../usecases/ask-secret";

export interface WaysBackProps {
  store: AskStore;
  info: OpenRequest;
  /** Un de ces moyens est prêt. */
  kept: boolean;
  adding: Adding | null;
}

/** Fermer la page sans perdre la réponse : trois moyens de la retrouver, à choisir. */
export function WaysBack({ store, info, kept, adding }: WaysBackProps) {
  const t = useMessages(askMessages).ways;
  const id = useId();
  return (
    <section aria-labelledby={id} className="pt-5 pb-1">
      <h2 id={id} className="font-medium">
        {t.title}
      </h2>
      {/* « Vous pouvez fermer cette page » : un lecteur d'écran le dit dès que c'est vrai. */}
      <div aria-live="polite">
        <AutoHeight>
          <Crossfade id={kept ? "pret" : "choisir"} className="pt-1 text-[0.9375rem] text-muted-foreground [text-wrap:pretty]">
            <p>{kept ? t.ready : t.needed}</p>
          </Crossfade>
        </AutoHeight>
      </div>
      <ul className="mt-1 divide-y divide-border">
        {store.takesPasskeys ? <PasskeyRow store={store} done={info.spares.passkey} main={!kept} adding={about(adding, "passkey")} /> : null}
        <PassphraseRow store={store} info={info} done={info.spares.passphrase === true} adding={about(adding, "passphrase")} />
        <PrivateLinkRow link={info.privateLink} main={!kept && !store.takesPasskeys} onCopied={() => store.linkKept()} />
      </ul>
    </section>
  );
}

const about = (adding: Adding | null, spare: Spare) => (adding?.spare === spare ? adding : null);

interface SpareRowProps {
  store: AskStore;
  done: boolean;
  adding: Adding | null;
}

/** `main` : rien n'est encore prêt, et c'est le moyen le plus simple. */
function PasskeyRow({ store, done, main, adding }: SpareRowProps & { main: boolean }) {
  const { ways } = useMessages(askMessages);
  const t = ways.passkey;
  const title = useRef<HTMLHeadingElement>(null);
  // Le bouton pressé disparaît : le focus va au titre de sa ligne.
  const added = useRef(false);
  useEffect(() => {
    if (added.current && done) title.current?.focus({ preventScroll: true });
  }, [done]);
  return (
    <IconRow
      icon="fingerprint"
      level={3}
      title={t.title}
      titleRef={title}
      text={t.text}
      progress={{ done, error: adding === null || adding.problem === null ? null : ways.problem(adding.problem) }}
      action={
        <Crossfade id={done ? "fait" : "ajouter"} className="justify-items-end">
          {done ? (
            <p className="flex h-8 items-center text-sm text-muted-foreground">{t.done}</p>
          ) : (
            <Button
              variant={main ? "primary" : "secondary"}
              size="sm"
              busy={adding?.busy ?? false}
              busyLabel={t.busy}
              onClick={async () => {
                added.current = true;
                await store.addPasskey();
              }}
            >
              {t.action}
            </Button>
          )}
        </Crossfade>
      }
    >
      <Said>{done ? t.doneAnnouncement : ""}</Said>
    </IconRow>
  );
}

function PassphraseRow({ store, info, done, adding }: SpareRowProps & { info: OpenRequest }) {
  const { ways } = useMessages(askMessages);
  const format = useFormat();
  const t = ways.passphrase;
  const [open, setOpen] = useState(false);
  const [phrase, setPhrase] = useState("");
  const [suggested, setSuggested] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const busy = adding?.busy ?? false;
  useEffect(() => {
    if (open) focusAboveKeyboard(input.current);
  }, [open]);

  function close() {
    setOpen(false);
    // Elle ne s'affiche plus nulle part, et rien ne la garde ici.
    setPhrase("");
    setSuggested(false);
    store.forgetProblem();
    toggle.current?.focus({ preventScroll: true });
  }

  async function save() {
    if (await store.addPassphrase(phrase)) close();
    else input.current?.focus();
  }

  const hint = (copy: PassphraseCopy) => {
    if (copy === "refused") return t.copyRefused;
    return suggested && copy === null ? t.suggested : t.hint;
  };

  return (
    <IconRow
      icon="key"
      level={3}
      title={t.title}
      text={t.text}
      progress={{ done, error: info.spares.passphrase === "spent" ? t.spent : null }}
      action={
        <Button
          ref={toggle}
          variant="secondary"
          size="sm"
          aria-expanded={open}
          aria-controls={panelId}
          disabled={busy}
          onClick={() => {
            if (open) close();
            else setOpen(true);
          }}
        >
          {done ? t.change : t.action}
        </Button>
      }
    >
      <div id={panelId}>
        <Collapse open={open}>
          <form
            noValidate
            className="grid gap-3 pt-4 sm:pl-[2.125rem]"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <NewPassphrase
              texts={t}
              value={phrase}
              onValueChange={(value) => {
                setPhrase(value);
                setSuggested(false);
                store.forgetProblem();
              }}
              suggested={suggested}
              onSuggest={() => {
                setPhrase(suggestPassphrase());
                setSuggested(true);
                store.forgetProblem();
              }}
              hint={hint}
              error={adding === null || adding.problem === null ? null : ways.problem(adding.problem)}
              readOnly={busy}
              savedAs={t.name(format.date(info.expiresAt))}
              inputRef={input}
            />
            <Button type="submit" busy={busy} busyLabel={t.saving} className="max-sm:w-full sm:justify-self-end">
              {t.save}
            </Button>
          </form>
        </Collapse>
      </div>
      <Said>{done && !open ? t.doneAnnouncement : ""}</Said>
    </IconRow>
  );
}

function PrivateLinkRow({ link, main, onCopied }: { link: string; main: boolean; onCopied: () => void }) {
  const t = useMessages(askMessages).ways.link;
  const [copied, setCopied] = useState(false);
  const [refused, setRefused] = useState(false);
  const shown = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (refused) selectText(shown.current);
  }, [refused]);
  return (
    <IconRow
      icon="link"
      level={3}
      title={t.title}
      text={t.text}
      progress={{ done: copied, error: refused ? t.copyRefused : null }}
      action={
        <CopyButton
          value={() => link}
          label={t.copy}
          copiedLabel={t.copied}
          copiedAnnouncement={t.copiedAnnouncement}
          onCopied={() => {
            setRefused(false);
            setCopied(true);
            onCopied();
          }}
          onRefused={() => {
            setRefused(true);
            selectText(shown.current);
          }}
          variant={main ? "primary" : "secondary"}
          size="sm"
        />
      }
    >
      <Collapse open={refused}>
        <p ref={shown} translate="no" className="pt-3 font-mono text-sm leading-[1.65] break-all text-foreground select-all">
          {link}
        </p>
      </Collapse>
    </IconRow>
  );
}

/** Dit à voix haute ce que la coche montre. */
function Said({ children }: { children: ReactNode }) {
  return (
    <span aria-live="polite" className="sr-only">
      {children}
    </span>
  );
}
