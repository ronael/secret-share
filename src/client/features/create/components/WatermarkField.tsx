import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "../../../design-system/cn";
import { Field, FIELD_CLASS, SECRET_FIELD } from "../../../design-system/Field";
import { useMessages } from "../../../i18n/context";
import { createMessages } from "../messages";
import type { PhotoReading } from "../photo/read-photo";
import { smallCopy } from "../photo/redraw";
import { drawWatermark } from "../photo/watermark";

/** De quoi écrire à qui, pourquoi et quand ; au-delà, le texte se lirait mal sur la photo. */
const MAX_CHARS = 60;

/** La photo telle qu'elle partira. Sa place ne change pas, quels que soient sa forme et le temps qu'elle met à s'ouvrir. */
function Preview({ photo, text, label }: { photo: PhotoReading; text: string; label: string }) {
  const t = useMessages(createMessages).composer.photos;
  const canvas = useRef<HTMLCanvasElement>(null);
  /** Ce qu'on a pu en ouvrir : null si le navigateur ne connaît pas ce format. */
  const [opened, setOpened] = useState<{ photo: PhotoReading; copy: HTMLCanvasElement | null } | null>(null);
  useEffect(() => {
    let wanted = true;
    const show = (copy: HTMLCanvasElement | null) => {
      if (wanted) setOpened({ photo, copy });
    };
    smallCopy(photo).then(show, () => show(null));
    return () => {
      wanted = false;
    };
  }, [photo]);
  const copy = opened?.photo === photo ? opened.copy : undefined;

  useLayoutEffect(() => {
    const target = canvas.current;
    const context = target?.getContext("2d");
    if (target === null || context === null || context === undefined || copy === null || copy === undefined) return;
    target.width = copy.width;
    target.height = copy.height;
    context.drawImage(copy, 0, 0);
    drawWatermark(context, copy.width, copy.height, text);
  }, [copy, text]);

  return (
    <div className="mt-3 flex h-44 items-center justify-center rounded-field bg-muted p-2 sm:h-56">
      {copy === null ? (
        <p role="status" className="max-w-sm px-3 text-center text-sm text-muted-foreground">
          {t.cannotOpen}
        </p>
      ) : (
        <canvas
          ref={canvas}
          role="img"
          aria-label={label}
          className={cn("max-h-full max-w-full rounded-sm transition-opacity duration-200 ease-out", copy === undefined ? "opacity-0" : "opacity-100")}
        />
      )}
    </div>
  );
}

export interface WatermarkFieldProps {
  value: string;
  onValueChange: (value: string) => void;
  /** La première photo choisie, qui sert d'exemple. */
  photo: PhotoReading | undefined;
  several: boolean;
  /** D'autres fichiers partent avec elles : eux ne sont pas marqués. */
  others: boolean;
  error: string | null;
  readOnly: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
}

/** Le texte à poser en travers des photos, et ce que cela donne. */
export function WatermarkField({ value, onValueChange, photo, several, others, error, readOnly, inputRef }: WatermarkFieldProps) {
  const t = useMessages(createMessages).composer.photos;
  return (
    <>
      <Field label={t.watermarkText} hideLabel hint={others ? `${t.watermarkLimits} ${t.othersUnmarked}` : t.watermarkLimits} error={error}>
        {(control) => (
          <input
            ref={inputRef}
            type="text"
            {...control}
            {...SECRET_FIELD}
            value={value}
            onChange={(event) => onValueChange(event.currentTarget.value)}
            maxLength={MAX_CHARS}
            readOnly={readOnly}
            placeholder={t.watermarkPlaceholder}
            enterKeyHint="go"
            className={cn(FIELD_CLASS, "h-12")}
          />
        )}
      </Field>
      {photo === undefined ? null : <Preview photo={photo} text={value.trim()} label={several ? t.previewSeveral : t.preview} />}
    </>
  );
}
