/** Avant chaque test du Worker (vitest.worker.config.ts). */
import { beforeEach, vi } from "vitest";
import { DailyCalls } from "../../src/worker/calls";

/**
 * Une requête sur 250, tirée au sort, s'écrit au compteur du jour : un test qui regarde tout ce qui est écrit y
 * trouverait de temps en temps un nombre de plus. Ici, aucune ne l'est, sauf là où calls.test.ts le décide.
 */
beforeEach(() => void vi.spyOn(DailyCalls.prototype, "isDrawn").mockReturnValue(false));
