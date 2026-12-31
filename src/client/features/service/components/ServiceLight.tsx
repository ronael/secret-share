import { useInView } from "motion/react";
import { useCallback, useEffect, useRef } from "react";
import { useRepeat } from "../../../core/use-repeat";
import { useReturn } from "../../../core/use-return";
import { useStore } from "../../../core/use-store";
import { cn } from "../../../design-system/cn";
import { Crossfade } from "../../../design-system/Crossfade";
import { useMessages } from "../../../i18n/context";
import { serviceMessages } from "../messages";
import { type ServiceStatus, type ServiceStore, type Tone, toneOf } from "../store";

/** Gris, le point prend la couleur du texte. L'ambre de la marque n'en dit rien : elle ne signale jamais un problème. */
const DOT: Record<Tone, string> = {
  good: "bg-ok ring-ok/20",
  bad: "bg-danger ring-danger/20",
  unknown: "bg-current ring-current/20",
};

/** Le point prend la place d'une icône, et son texte s'aligne : sur ceux de la liste où il se range, ou sur le nom du site, au pied de page. */
const GAP = { list: "gap-2", footer: "gap-2.5" } as const;

/** Une page qu'on garde sous les yeux regarde au moins toutes les minutes si la réponse vaut encore. */
const lookAgainMs = () => 60_000;

/**
 * Dit si le service marche, là où on le regarde : la question ne part que quand le voyant est à l'écran, et repart
 * quand on y revient. Toujours des mots avec la couleur, et rien qui clignote.
 */
export function ServiceLight({ store, place }: { store: ServiceStore; place: keyof typeof GAP }) {
  const status = useStore(store);
  const t = useMessages(serviceMessages);
  const spot = useRef<HTMLDivElement>(null);
  const inView = useInView(spot);
  const look = useCallback(async () => {
    if (inView) await store.look();
  }, [inView, store]);
  useEffect(() => void look(), [look]);
  useReturn(look);
  useRepeat(inView, look, lookAgainMs);

  const face = (shown: Exclude<ServiceStatus, "silent">) => (
    <span className={cn("flex items-start", GAP[place])}>
      <span aria-hidden="true" className="grid size-5 shrink-0 place-items-center">
        <span className={cn("size-2 rounded-full ring-[3px] forced-color-adjust-none", DOT[toneOf(shown)])} />
      </span>
      {t.status(shown)}
    </span>
  );

  return (
    <div ref={spot} className="grid">
      {/* La place de la réponse la plus courante, tenue d'avance : rien ne bouge autour quand elle arrive. */}
      <div aria-hidden="true" className="invisible col-start-1 row-start-1">
        {face("ready")}
      </div>
      <Crossfade id={status} className="col-start-1 row-start-1">
        {status === "silent" ? null : face(status)}
      </Crossfade>
    </div>
  );
}
