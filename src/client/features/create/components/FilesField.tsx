import { type RefObject, useMemo, useState } from "react";
import { FilePicker } from "../../../design-system/FilePicker";
import type { Format } from "../../../i18n/format";
import { useFormat, useMessages } from "../../../i18n/context";
import { archiveEntries } from "../archive-entries";
import { type CreateMessages, createMessages } from "../messages";
import { filesUsage } from "../usage";

/** Deux fichiers peuvent porter le même nom : c'est un numéro qui les distingue à l'écran. */
const ids = new WeakMap<File, number>();
let lastId = 0;
function idOf(file: File): number {
  const id = ids.get(file) ?? ++lastId;
  ids.set(file, id);
  return id;
}

/** Le nom de chacun à l'écran : à plusieurs, celui qu'il aura dans l'archive. */
function shownNames(files: readonly File[]): string[] {
  return files.length > 1 ? archiveEntries(files).map((entry) => entry.name) : files.map((file) => file.name);
}

export interface FilesFieldProps {
  files: readonly File[];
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
export function FilesField({ files, onAdd, onRemove, ...rest }: FilesFieldProps) {
  const t = useMessages(createMessages).composer.file;
  const format = useFormat();
  const picked = useMemo(() => {
    const names = shownNames(files);
    return files.map((file, index) => ({ id: idOf(file), name: names[index] ?? "", size: format.size(file.size) }));
  }, [files, format]);
  return (
    <FilePicker
      files={picked}
      bundle={{ name: t.archiveName(files.length), size: format.size(filesUsage(files).bytes) }}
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

/** Ce qui vient d'arriver ou de partir, puis ce qu'il y a en tout. */
function changeBetween(before: readonly File[], after: readonly File[], t: CreateMessages["composer"]["file"], format: Format): string {
  const missingFrom = (files: readonly File[], others: readonly File[]) => shownNames(files).filter((_, index) => !others.includes(files[index] as File));
  const [added = "", ...alsoAdded] = missingFrom(after, before);
  const [removed = ""] = missingFrom(before, after);
  const change = added === "" ? t.removed(removed) : t.added(1 + alsoAdded.length, added);
  return `${change} ${t.total(after.length, format.size(filesUsage(after).bytes))}`;
}

/** À l'écran, la liste montre ce qui change. Un lecteur d'écran, lui, l'entend dire ici, où que soit le focus. */
export function FilesAnnouncement({ files }: { files: readonly File[] }) {
  const t = useMessages(createMessages).composer.file;
  const format = useFormat();
  const [said, setSaid] = useState({ files, text: "" });
  if (said.files !== files) setSaid({ files, text: changeBetween(said.files, files, t, format) });
  return (
    // Elle nomme des fichiers : la traduction du navigateur les enverrait à un service en ligne.
    <p aria-live="polite" translate="no" className="sr-only">
      {said.text}
    </p>
  );
}
