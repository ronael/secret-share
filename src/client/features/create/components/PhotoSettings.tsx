import { type RefObject, useEffect, useRef } from "react";
import { Collapse } from "../../../design-system/Collapse";
import { focusAboveKeyboard } from "../../../design-system/focus-above-keyboard";
import { SwitchRow } from "../../../design-system/SwitchRow";
import { useMessages } from "../../../i18n/context";
import { createMessages } from "../messages";
import type { PhotosMeant } from "../messages/fr";
import { type PhotosTell, whatPhotosTell } from "../photo/leaving";
import type { CreateState, CreateStore } from "../store";
import { WatermarkField } from "./WatermarkField";

function meantBy({ photos, telling }: PhotosTell): PhotosMeant {
  if (photos === 1) return "only";
  return telling === 1 ? "one" : "several";
}

export interface PhotoSettingsProps {
  store: CreateStore;
  state: CreateState;
  working: boolean;
  /** Ce qui manque au filigrane pour envoyer. */
  error: string | null;
  inputRef: RefObject<HTMLInputElement | null>;
}

/**
 * Ce que la page peut faire d'une photo avant qu'elle ne parte : lui retirer ce qu'elle dit sans le montrer, et
 * poser un texte en travers. N'apparaît qu'avec une photo, et ne parle que de ce qu'elle contient vraiment.
 */
export function PhotoSettings({ store, state, working, error, inputRef }: PhotoSettingsProps) {
  const t = useMessages(createMessages).composer.photos;
  const tell = whatPhotosTell(state.files, state.photos);
  const several = tell.photos > 1;
  const others = tell.others > 0;
  const told = t.tells(meantBy(tell), tell.clues);
  const kept = others ? `${told} ${t.othersAsTheyAre}` : told;

  // Demander un filigrane amène tout de suite dans son champ.
  const wasOn = useRef(state.watermarkOn);
  useEffect(() => {
    if (state.watermarkOn && !wasOn.current) focusAboveKeyboard(inputRef.current);
    wasOn.current = state.watermarkOn;
  }, [state.watermarkOn, inputRef]);

  return (
    <Collapse open={state.mode === "file" && tell.photos > 0}>
      <div className="border-t border-border px-4 sm:px-5">
        <Collapse open={tell.telling > 0}>
          <SwitchRow
            label={t.clean}
            hint={state.watermarkOn ? t.cleanAnyway : kept}
            checked={state.photosCleaned || state.watermarkOn}
            onChange={(on) => store.setPhotosCleaned(on)}
            disabled={working || state.watermarkOn}
          />
        </Collapse>
        <SwitchRow
          label={t.watermark}
          hint={several ? t.watermarkHintSeveral : t.watermarkHint}
          checked={state.watermarkOn}
          onChange={(on) => store.setWatermarkOn(on)}
          disabled={working}
          divided={tell.telling > 0}
        >
          <WatermarkField
            value={state.watermark}
            onValueChange={(text) => store.setWatermark(text)}
            photo={state.files.map((file) => state.photos.get(file) ?? null).find((photo) => photo !== null)}
            several={several}
            others={others}
            error={error}
            readOnly={working}
            inputRef={inputRef}
          />
        </SwitchRow>
      </div>
    </Collapse>
  );
}
