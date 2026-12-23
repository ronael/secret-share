/** Le code d'une erreur du système (« ENOENT », « ECONNREFUSED »…) ; null si elle vient d'ailleurs. */
export function systemCode(error: unknown): string | null {
  return error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : null;
}
