/** Ce que le tableau demande sur la santé du site, sans savoir qui répond. */

/** `status` null : rien n'est arrivé. */
export interface SiteAnswer {
  readonly answers: boolean;
  readonly status: number | null;
}

export interface SiteProbe {
  /** Demande la page d'accueil du site, comme un visiteur. */
  probe(): Promise<SiteAnswer>;
}

/** Un passage terminé d'une tâche automatique de GitHub. */
export interface Run {
  readonly at: number;
  readonly passed: boolean;
  readonly url: string;
}

export interface Deployment {
  readonly at: number;
  /** Le commit en ligne, en entier. */
  readonly commit: string;
  /** Combien de commits de `main` ne sont pas encore en ligne. */
  readonly waiting: number;
  /** Où les lire. */
  readonly compareUrl: string;
}

export interface RepositoryState {
  /** La dernière mise en ligne ; null s'il n'y en a jamais eu. */
  readonly deployment: Deployment | null;
  /** La toute première. */
  readonly onlineSince: number | null;
  /** Les contrôles du site en ligne, du plus récent au plus ancien. */
  readonly checks: readonly Run[];
  /** Le dernier passage des tests sur `main` ; null s'ils n'ont jamais tourné. */
  readonly tests: Run | null;
}

export interface RepositoryReader {
  read(): Promise<RepositoryState>;
}
