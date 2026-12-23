import { AnimatePresence, m } from "motion/react";
import { projectConfig } from "../../../../project/config/index";
import { useStore } from "../../../../client/core/use-store";
import { Collapse } from "../../../../client/design-system/Collapse";
import { Icon } from "../../../../client/design-system/Icon";
import { Mark } from "../../../../client/design-system/Mark";
import { ENTER, EXIT } from "../../../../client/design-system/motion";
import { RefreshButton } from "../../design-system/RefreshButton";
import { useMessages } from "../../i18n/context";
import { appMessages } from "../messages";
import type { BoardStore } from "../store";
import { useRefreshing } from "../use-refreshing";

/**
 * De quand datent les chiffres. Sur un téléphone, la ligne s'ouvre sous le titre, dans un en-tête qui
 * garde sa hauteur : l'arrivée des chiffres ne pousse pas la page.
 */
function Freshness({ store }: { store: BoardStore }) {
  const t = useMessages(appMessages);
  const { updatedAt, stale } = useStore(store);
  return (
    <m.div exit={{ height: 0, opacity: 0, transition: EXIT }} className="overflow-y-clip">
      <Collapse open={updatedAt !== null}>
        {updatedAt === null ? null : (
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground tabular-nums">
            {stale ? <Icon name="alert" className="size-4 text-danger-text" /> : null}
            {stale ? t.stale(updatedAt) : t.updated(updatedAt)}
          </p>
        )}
      </Collapse>
    </m.div>
  );
}

/** De quoi les redemander. Tant qu'il est là, ils se tiennent aussi à jour d'eux-mêmes. */
function Refresh({ store }: { store: BoardStore }) {
  const t = useMessages(appMessages);
  useRefreshing(store);
  return (
    <m.div initial={{ opacity: 0 }} animate={{ opacity: 1, transition: ENTER }} exit={{ opacity: 0, transition: EXIT }} className="-mr-2">
      <RefreshButton onRefresh={store.refresh} labels={t.refresh} />
    </m.div>
  );
}

/** Où l'on est et, une fois le tableau ouvert (`store`), de quand datent ses chiffres. */
export function Header({ store, winks, example }: { store: BoardStore | null; winks: number; example: boolean }) {
  const t = useMessages(appMessages);
  return (
    <header className="gutter mx-auto flex min-h-18 w-full max-w-[76rem] items-center gap-x-2.5 py-4 sm:min-h-19 sm:py-5">
      <Mark winks={winks} />
      <div className="min-w-0 flex-1 sm:contents">
        <p className="flex flex-wrap items-baseline gap-x-2.5 text-[0.9375rem] leading-tight tracking-[-0.02em] sm:flex-1">
          <span className="font-semibold max-sm:hidden">{projectConfig.name.display}</span>
          <span className="max-sm:font-semibold sm:text-muted-foreground">{t.title}</span>
          {example ? <span className="text-sm text-seal-text">{t.example}</span> : null}
        </p>
        <AnimatePresence initial={false}>{store === null ? null : <Freshness key="date" store={store} />}</AnimatePresence>
      </div>
      <AnimatePresence initial={false}>{store === null ? null : <Refresh key="actualiser" store={store} />}</AnimatePresence>
    </header>
  );
}
