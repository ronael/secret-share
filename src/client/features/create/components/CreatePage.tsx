import { Column } from "../../../design-system/Column";
import type { CreateStore } from "../store";
import { CreatePanel } from "./CreatePanel";

/** Écran de création, quand elle est réservée : rédiger, régler, chiffrer, puis recevoir le lien. */
export function CreatePage({ store }: { store: CreateStore }) {
  return (
    <Column>
      <CreatePanel store={store} variant="page" />
    </Column>
  );
}
