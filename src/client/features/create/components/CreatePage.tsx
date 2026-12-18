import type { CreateStore } from "../store";
import { CreatePanel } from "./CreatePanel";

/** Écran de création, quand elle est réservée : rédiger, régler, chiffrer, puis recevoir le lien. */
export function CreatePage({ store }: { store: CreateStore }) {
  return (
    <div className="mx-auto w-full max-w-[42rem] px-5 pt-10 pb-24 sm:px-8 sm:pt-20">
      <CreatePanel store={store} variant="page" />
    </div>
  );
}
