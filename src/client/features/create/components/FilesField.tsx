import { type RefObject, useMemo, useState } from "react";
import { FilePicker } from "../../../design-system/FilePicker";
import type { Format } from "../../../i18n/format";
import { useFormat, useMessages } from "../../../i18n/context";
import { type CreateMessages, createMessages } from "../messages";
import { shownNames } from "../photo/leaving";
import { filesUsage } from "../usage";

/** Deux fichiers peuvent porter le même nom : c'est un numéro qui les distingue à l'écran. */
const ids = new WeakMap<File, number>();
let lastId = 0;
function idOf(file: File): number {
  const id = ids.get(file) ?? ++lastId;
  ids.set(file, id);
  return id;
}

export interface FilesFieldProps {
  files: readonly File[];
  /** Les mêmes, dans le même ordre, tels qu'ils partiront : c'est leur nom et leur poids que l'on montre. */
  leaving: readonly File[];
  onAdd: (files: File[]) => void;
  onRemove: (file: File) => void;
  disabled: boolean;
  invalid: boolean;
  describedBy?: string | undefined;
  inputRef: RefObject<HTMLInputElement | null>;
  className: string;
  listClassName: string;
}

/** Les fichiers à transmettre : un seul part tel quel, plusieurs partent réunis dans une archive. */
export function FilesField({ files, leaving, onAdd, onRemove, ...rest }: FilesFieldProps) {
  const t = useMessages(createMessages).composer.file;
  const format = useFormat();
  const picked = useMemo(() => {
    const names = shownNames(leaving);
    return files.map((file, index) => ({ id: idOf(file), name: names[index] ?? "", size: format.size((leaving[index] ?? file).size) }));
  }, [files, leaving, format]);
  return (
    <FilePicker
      files={picked}
      bundle={{ name: t.archiveName(files.length), size: format.size(filesUsage(leaving).bytes) }}
      onAdd={onAdd}
      onRemove={(id) => {
        const file = files.find((each) => idOf(each) === id);
        if (file !== undefined) onRemove(file);
      }}
      inputLabel={t.label}
      title={t.title}
      touchTitle={t.touchTitle}
      hint={t.hint}
      touchHint={t.touchHint}
      addLabel={t.add}
      removeLabel={t.remove}
      removeNamedLabel={t.removeNamed}
      listLabel={t.list}
      {...rest}
    />
  );
}

/** Une liste de fichiers, et la même telle qu'elle partira. */
type Listed = Pick<FilesFieldProps, "files" | "leaving">;

/** Ce qui vient d'arriver ou de partir, puis ce qu'il y a en tout. */
function changeBetween(before: Listed, after: Listed, t: CreateMessages["composer"]["file"], format: Format): string {
  const missingFrom = (list: Listed, other: Listed) => shownNames(list.leaving).filter((_, index) => !other.files.includes(list.files[index] as File));
  const [added = "", ...alsoAdded] = missingFrom(after, before);
  const [removed = ""] = missingFrom(before, after);
  const change = added === "" ? t.removed(removed) : t.added(1 + alsoAdded.length, added);
  return `${change} ${t.total(after.files.length, format.size(filesUsage(after.leaving).bytes))}`;
}

/** À l'écran, la liste montre ce qui change. Un lecteur d'écran, lui, l'entend dire ici, où que soit le focus. */
export function FilesAnnouncement({ files, leaving }: Listed) {
  const t = useMessages(createMessages).composer.file;
  const format = useFormat();
  const [said, setSaid] = useState({ files, leaving, text: "" });
  if (said.files !== files) setSaid({ files, leaving, text: changeBetween(said, { files, leaving }, t, format) });
  // Lue après coup, une photo change parfois de nom : c'est sous celui-là qu'on dira son départ.
  else if (said.leaving !== leaving) setSaid({ ...said, leaving });
  return (
    // Elle nomme des fichiers : la traduction du navigateur les enverrait à un service en ligne.
    <p aria-live="polite" translate="no" className="sr-only">
      {said.text}
    </p>
  );
}
