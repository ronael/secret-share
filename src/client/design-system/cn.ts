export type ClassValue = string | false | null | undefined;

/** Assemble des classes ; les valeurs vides sont ignorées. */
export function cn(...values: ClassValue[]): string {
  return values.filter(Boolean).join(" ");
}
