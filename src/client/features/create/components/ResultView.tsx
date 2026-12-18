import { useRef } from "react";
import { formatDeadline } from "../../../core/format";
import { Button } from "../../../design-system/Button";
import { CopyButton } from "../../../design-system/CopyButton";
import { Heading } from "../../../design-system/Heading";
import { Icon } from "../../../design-system/Icon";
import { Slab } from "../../../design-system/Slab";
import type { CreatedSecret } from "../usecases/create-secret";

function canShare(link: string): boolean {
  return typeof navigator.share === "function" && (navigator.canShare?.({ url: link }) ?? true);
}

/**
 * Le lien créé : à copier ou partager tout de suite, il n'est affiché qu'ici.
 * `variant` : « page » sur l'écran de création ; « embedded » sous le titre de la page d'accueil, un cran plus discret.
 */
export function ResultView({ result, onStartOver, variant = "page" }: { result: CreatedSecret; onStartOver: () => void; variant?: "page" | "embedded" }) {
  const embedded = variant === "embedded";
  const linkRef = useRef<HTMLParagraphElement>(null);
  const hash = result.link.indexOf("#");
  const address = result.link.slice(0, hash + 1);
  const key = result.link.slice(hash + 1);

  const selectLink = () => {
    const element = linkRef.current;
    const selection = window.getSelection();
    if (element === null || selection === null) return;
    const range = document.createRange();
    range.selectNodeContents(element);
    selection.removeAllRanges();
    selection.addRange(range);
  };

  return (
    <section aria-labelledby="resultat-titre">
      <Heading
        id="resultat-titre"
        level={embedded ? 2 : 1}
        size={embedded ? "heading" : "title"}
        lead="Le lien est prêt."
        soft="À vous de l'envoyer."
        focusOnMount
      />

      <Slab className={embedded ? "mt-7" : "mt-10 sm:mt-12"}>
        <div className="p-5 sm:p-7">
          <p className="flex items-center gap-2 text-sm text-ink-muted">
            <Icon name="link" className="size-4" />
            Lien à usage unique
          </p>
          <p ref={linkRef} className="mt-3 font-mono text-[0.9375rem] leading-[1.7] break-all select-all">
            <span className="text-ink-muted">{address}</span>
            <span className="text-ink-foreground">{key}</span>
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <CopyButton
              value={() => result.link}
              label="Copier le lien"
              copiedAnnouncement="Lien copié."
              onFallback={selectLink}
              fallbackAnnouncement="Le lien est sélectionné. Copiez-le avec le raccourci du clavier."
              variant="inverse"
              className="max-sm:flex-1"
            />
            {canShare(result.link) ? (
              <Button
                variant="inverse-soft"
                size="lg"
                icon="share"
                className="max-sm:flex-1"
                onClick={() => {
                  navigator.share({ url: result.link }).catch(() => undefined);
                }}
              >
                Partager
              </Button>
            ) : null}
          </div>
        </div>
      </Slab>

      <dl className="mt-8 grid gap-5 px-1 sm:grid-cols-2">
        <div className="flex gap-3">
          <Icon name="clock" className="mt-0.5 size-5 text-muted-foreground" />
          <div>
            <dt className="text-sm text-muted-foreground">Expire</dt>
            <dd className="font-medium first-letter:uppercase">{formatDeadline(result.expiresAt)}</dd>
          </div>
        </div>
        <div className="flex gap-3">
          <Icon name="key" className="mt-0.5 size-5 text-muted-foreground" />
          <div>
            <dt className="text-sm text-muted-foreground">Phrase de passe</dt>
            <dd className="font-medium">{result.hasPassphrase ? "À donner à part, jamais avec le lien" : "Aucune"}</dd>
          </div>
        </div>
      </dl>

      <div className="mt-10 flex flex-col gap-4 border-t border-border pt-6 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">Ce lien n'est affiché qu'ici. Copiez-le avant de quitter la page.</p>
        <Button variant="ghost" icon="back" onClick={onStartOver} className="-ml-3 self-start sm:ml-0">
          Créer un autre secret
        </Button>
      </div>
    </section>
  );
}
