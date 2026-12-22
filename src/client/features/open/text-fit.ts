/** Largeur d'un caractère de la police à chasse fixe, en part de sa taille. */
const ADVANCE = 0.602;
/** Au-delà, un texte ne tient plus sur une ligne de téléphone sans devenir trop petit. */
const PHONE_COLUMNS = 39;
/** La plus longue ligne des clés et des certificats, qu'on ne veut pas voir coupée en deux. */
const WIDE_COLUMNS = 76;

export interface TextFit {
  /** Taille de police CSS, selon la largeur du conteneur (`@container`). */
  size: string;
  /** « any » : vaut à toute largeur ; « wide » : seulement si le conteneur est large (30rem). */
  where: "any" | "wide";
}

/** Colonnes occupées par une ligne : idéogrammes et émojis en prennent deux, une tabulation quatre. */
function columnsOf(line: string): number {
  let columns = 0;
  for (const char of line) columns += charColumns(char);
  return columns;
}

function charColumns(char: string): number {
  if (char === "\t") return 4;
  return (char.codePointAt(0) ?? 0) >= 0x1100 ? 2 : 1;
}

/**
 * À quelle taille montrer un secret : un code se lit de loin, une clé garde ses lignes
 * entières, une longue lettre reste à la taille d'un texte. null : la taille courante.
 */
export function fitText(text: string): TextFit | null {
  const lines = text.trimEnd().split("\n");
  const columns = Math.max(1, ...lines.map(columnsOf));
  const full = `calc(100cqi / ${(columns * ADVANCE).toFixed(2)})`;
  if (columns <= PHONE_COLUMNS) {
    // Moins il y a de lignes, plus elles peuvent être grandes : de 28 px à 15 px.
    const largest = Math.max(15, Math.min(28, 34 - 2 * lines.length));
    return { size: `clamp(0.8125rem, ${full}, ${largest / 16}rem)`, where: "any" };
  }
  if (columns <= WIDE_COLUMNS) {
    const largest = lines.length <= 3 ? 20 : 15;
    return { size: `clamp(0.75rem, ${full}, ${largest / 16}rem)`, where: "wide" };
  }
  return null;
}
