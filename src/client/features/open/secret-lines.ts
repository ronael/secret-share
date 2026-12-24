/** Seize codes de secours : la plus longue liste où l'on n'en veut qu'un. Au-delà, c'est un fichier ou un texte qu'on lit. */
const MAX_LINES = 16;
/** En moyenne : une phrase d'accompagnement n'y change rien, des paragraphes si. */
const MAX_WORDS_PER_LINE = 10;
/** Le début d'une clé, d'un certificat ou d'un message chiffré : une ligne n'y vaut rien sans les autres. */
const KEY_BLOCK = /^(?:-{4,5} ?BEGIN |PuTTY-User-Key-File)/m;

/** Une puce, un numéro ou un émoji devant l'étiquette. */
const BULLET = /^[^\p{L}\s]{1,8}\s+/u;
/** Une étiquette est courte, faite de lettres, de chiffres et d'un peu de ponctuation. */
const LABEL = /^[\p{L}\p{M}\p{N}\p{Pd}\s'’°.,&#()/_]{1,40}$/u;
/** Elle a au moins un mot sans chiffre, ce qui écarte les heures et la plupart des mots de passe. */
const isPlainWord = (word: string) => /\p{L}/u.test(word) && !/\p{N}/u.test(word);
/** « Rendez-vous à 18 : 30 » */
const TIME = /\s\d{1,2}\s*:\s+\d\d(?!\d)/;
const RIGHT_TO_LEFT = /^\P{L}*(?=\p{L})[\p{Script=Arabic}\p{Script=Hebrew}]/u;

/** Une ligne, en trois morceaux qui la redonnent mis bout à bout. */
export interface SecretLine {
  /** Ce qui ne se copie pas : l'étiquette et sa ponctuation. */
  before: string;
  /** Ce qui se copie, sans espace autour. Vide sur une ligne vide. */
  value: string;
  after: string;
  /** L'étiquette seule ; null quand la ligne se copie entière. */
  label: string | null;
  /** Son premier mot est arabe ou hébreu. */
  rightToLeft: boolean;
}

/** L'étiquette, et où commence la valeur ; null au moindre doute. */
function labelOf(line: string): { label: string; start: number } | null {
  const colon = line.indexOf(":");
  const label = line.slice(0, Math.max(colon, 0)).trim().replace(BULLET, "");
  if (!LABEL.test(label) || !label.split(/\s+/).some(isPlainWord) || TIME.test(line)) return null;
  const rest = line.slice(colon + 1);
  const value = rest.trimStart();
  // Sans espace après « : », c'est une adresse ou un mot de passe ; avec un second, on ne sait pas où finit la valeur.
  if (value === "" || value === rest || /:\s/.test(value.trimEnd())) return null;
  return { label, start: line.length - value.length };
}

function readLine(line: string): SecretLine {
  const labeled = labelOf(line);
  const start = labeled?.start ?? line.length - line.trimStart().length;
  const value = line.slice(start).trimEnd();
  return {
    before: line.slice(0, start),
    value,
    after: line.slice(start + value.length),
    label: labeled?.label ?? null,
    rightToLeft: RIGHT_TO_LEFT.test(line),
  };
}

/**
 * Les lignes d'un secret dont on peut n'en vouloir qu'une : une adresse, un identifiant, un mot
 * de passe. D'une ligne « Étiquette : valeur », seule la valeur se copie ; de toute autre, la
 * ligne entière. null : le texte se copie d'un bloc.
 */
export function secretLines(text: string): SecretLine[] | null {
  const lines = text.split("\n");
  const written = lines.filter((line) => line.trim() !== "").length;
  if (written < 2 || written > MAX_LINES || KEY_BLOCK.test(text)) return null;
  if (text.trim().split(/\s+/).length > written * MAX_WORDS_PER_LINE) return null;
  const read = lines.map(readLine);
  // Une ligne en retrait, sans étiquette : du code, ou la suite d'un paragraphe.
  const indented = read.some(({ before, value, label }) => label === null && value !== "" && before !== "");
  return indented ? null : read;
}
