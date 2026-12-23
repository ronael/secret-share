import { projectConfig } from "../../../../project/config/index";
import { useStore } from "../../../../client/core/use-store";
import { Icon } from "../../../../client/design-system/Icon";
import { Mark } from "../../../../client/design-system/Mark";
import { RefreshButton } from "../../design-system/RefreshButton";
import { useMessages } from "../../i18n/context";
import { appMessages } from "../messages";
import type { BoardStore } from "../store";

/** Où l'on est, de quand datent les chiffres, et de quoi les redemander. Sur un téléphone, la date passe sous le titre. */
export function Header({ store, example }: { store: BoardStore; example: boolean }) {
  const t = useMessages(appMessages);
  const { updatedAt, stale } = useStore(store);
  return (
    <header className="gutter mx-auto grid w-full max-w-[76rem] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 py-4 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:py-5">
      <span className="row-span-2 sm:row-span-1">
        <Mark />
      </span>
      <p className="flex flex-wrap items-baseline gap-x-2.5 text-[0.9375rem] leading-tight tracking-[-0.02em]">
        <span className="font-semibold max-sm:hidden">{projectConfig.name.display}</span>
        <span className="max-sm:font-semibold sm:text-muted-foreground">{t.title}</span>
        {example ? <span className="text-sm text-seal-text">{t.example}</span> : null}
      </p>
      {updatedAt === null ? null : (
        <p className="col-start-2 row-start-2 flex items-center gap-1.5 text-sm text-muted-foreground tabular-nums sm:col-start-3 sm:row-start-1">
          {stale ? <Icon name="alert" className="size-4 text-danger-text" /> : null}
          {stale ? t.stale(updatedAt) : t.updated(updatedAt)}
        </p>
      )}
      <div className="col-start-3 row-span-2 row-start-1 -mr-2 sm:col-start-4 sm:row-span-1">
        <RefreshButton onRefresh={store.refresh} labels={t.refresh} />
      </div>
    </header>
  );
}
