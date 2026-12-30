import { PanelBody } from "../../../../../client/design-system/Panel";
import { SealBadge } from "../../../../../client/design-system/SealBadge";
import { useMessages } from "../../../i18n/context";
import { entranceMessages } from "../messages";

/**
 * La journée encore scellée, là où ses chiffres apparaîtront : même titre, même place. Le cachet
 * palpite pendant qu'on vérifie la passkey, puis se dissout. Une image, que la porte dit déjà en mots.
 */
export function SealedDay({ opening }: { opening: boolean }) {
  const t = useMessages(entranceMessages);
  return (
    // Quatre pixels de plus que le pli du site, de chaque côté : le bruit s'aligne ainsi sur le titre, et sur les chiffres qui prendront sa place.
    <div aria-hidden="true" className="flex min-h-[17rem] flex-col px-1 lg:min-h-[31.6875rem]">
      <p className="px-5 pt-5 text-sm font-medium text-ink-foreground sm:px-7 sm:pt-6">{t.today}</p>
      <PanelBody noise={opening ? "busy" : "calm"}>
        <div className="relative grid place-items-center pb-6">
          <SealBadge opening={opening} />
        </div>
      </PanelBody>
    </div>
  );
}
