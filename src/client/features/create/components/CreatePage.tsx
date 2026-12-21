import type { CreateStore } from "../store";
import { CreatePanel } from "./CreatePanel";

/** Écran de création, quand elle est réservée : rédiger, régler, chiffrer, puis recevoir le lien. */
export function CreatePage({ store }: { store: CreateStore }) {
  return (
    <div className="gutter mx-auto w-full max-w-[42rem] pt-8 pb-24 sm:pt-[clamp(1.5rem,9svh,5rem)]">
      <CreatePanel store={store} variant="page" />
    </div>
  );
}
