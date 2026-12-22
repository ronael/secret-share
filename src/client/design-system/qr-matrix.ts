/**
 * La grille d'un QR code, calculée ici : une bibliothèque verrait passer les liens, donc les clés.
 *
 * Norme ISO/IEC 18004, réduite à ce que demande un lien : des octets, la correction d'erreur « M »
 * (le code se lit encore quand 15 % de sa surface manque) et les versions 1 à 9, de 21 à 53 cases
 * de côté. Un test compare chaque version à la grille que dessine un autre programme.
 */

/** Pour chaque version à partir de la première : octets de correction par bloc, nombre de blocs. */
const CORRECTION = [
  [10, 1],
  [16, 1],
  [26, 1],
  [18, 2],
  [24, 2],
  [16, 4],
  [18, 4],
  [22, 4],
  [22, 5],
] as const;

/** Les huit motifs qui peuvent inverser les données ; on garde celui qui se lit le mieux. */
const MASKS: readonly ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

interface Grid {
  size: number;
  /** 1 pour une case sombre. */
  dark: Uint8Array;
  /** 1 pour une case prise par un repère, que les données sautent. */
  taken: Uint8Array;
}

/**
 * Rangée par rangée, « 1 » pour une case sombre et « 0 » pour une claire, sans la marge de
 * quatre cases claires que demande la norme. Null si le texte dépasse 180 octets.
 */
export function qrMatrix(text: string): readonly string[] | null {
  const bytes = new TextEncoder().encode(text);
  for (const [index, [correction, blocks]] of CORRECTION.entries()) {
    const frame = drawFrame(index + 1);
    const cells = freeCells(frame);
    const room = Math.floor(cells.length / 8) - correction * blocks;
    // Un octet et demi d'en-tête, un demi-octet de fin.
    if (bytes.length + 2 > room) continue;
    const bits = protect(encode(bytes, room), correction, blocks)
      .map((byte) => byte.toString(2).padStart(8, "0"))
      .join("");
    const candidates = MASKS.map((_, mask) => fill(frame, cells, bits, mask)).map((rows) => ({ rows, cost: penalty(rows) }));
    return candidates.reduce((best, each) => (each.cost < best.cost ? each : best)).rows;
  }
  return null;
}

/** Le texte et sa longueur, en mode « octets », puis le remplissage prévu par la norme. */
function encode(bytes: Uint8Array, room: number): number[] {
  const hex = [bytes.length, ...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const words = (`4${hex}0`.match(/../g) ?? []).map((pair) => Number.parseInt(pair, 16));
  const padding = Array.from({ length: room - words.length }, (_, index) => (index % 2 === 0 ? 0xec : 0x11));
  return [...words, ...padding];
}

/** Découpe les données en blocs, les derniers plus longs d'un octet s'il le faut, et donne à chacun sa correction. */
function protect(words: number[], correction: number, blocks: number): number[] {
  const short = Math.floor(words.length / blocks);
  const shortBlocks = blocks - (words.length % blocks);
  const parts = Array.from({ length: blocks }, (_, index) => {
    const start = index * short + Math.max(index - shortBlocks, 0);
    return words.slice(start, start + short + (index < shortBlocks ? 0 : 1));
  });
  return [...braid(parts), ...braid(parts.map((part) => remainder(part, correction)))];
}

/** Le premier octet de chaque bloc, puis le deuxième… : une tache abîme un peu chaque bloc, jamais un seul en entier. */
function braid(parts: number[][]): number[] {
  const longest = Math.max(...parts.map((part) => part.length));
  return Array.from({ length: longest }, (_, index) => parts.flatMap((part) => part.slice(index, index + 1))).flat();
}

/** Reed-Solomon : les octets de correction sont le reste d'une division de polynômes. */
function remainder(block: number[], degree: number): number[] {
  // Le diviseur : (x + 1)(x + 2)(x + 4)…, sans son premier coefficient, qui vaut toujours 1.
  let product = [1];
  let root = 1;
  for (let count = 0; count < degree; count++) {
    const previous = product;
    const by = root;
    product = Array.from({ length: previous.length + 1 }, (_, index) => (previous[index] ?? 0) ^ multiply(previous[index - 1] ?? 0, by));
    root = multiply(root, 2);
  }
  const divisor = product.slice(1);
  return block.reduce<number[]>((rest, byte) => {
    const factor = byte ^ (rest[0] ?? 0);
    return divisor.map((coefficient, index) => (rest[index + 1] ?? 0) ^ multiply(coefficient, factor));
  }, []);
}

/** Le produit de deux octets dans le corps à 256 éléments de la norme. */
function multiply(a: number, b: number): number {
  let product = 0;
  for (let bit = 7; bit >= 0; bit--) {
    product = (product << 1) ^ ((product >> 7) * 0x11d);
    product ^= ((b >> bit) & 1) * a;
  }
  return product;
}

function mark(grid: Grid, x: number, y: number, dark: boolean): void {
  grid.dark[y * grid.size + x] = Number(dark);
  grid.taken[y * grid.size + x] = 1;
}

/** Un carré autour d'un centre, coupé au bord de la grille : `isDark` reçoit la distance au centre. */
function square(grid: Grid, [cx, cy]: readonly [number, number], radius: number, isDark: (distance: number) => boolean): void {
  const inside = (value: number) => value >= 0 && value < grid.size;
  for (let y = cy - radius; y <= cy + radius; y++) {
    for (let x = cx - radius; x <= cx + radius; x++) {
      if (inside(x) && inside(y)) mark(grid, x, y, isDark(Math.max(Math.abs(x - cx), Math.abs(y - cy))));
    }
  }
}

/** Tout ce qui ne dépend pas du texte : les repères, et la place du format. */
function drawFrame(version: number): Grid {
  const size = 17 + 4 * version;
  const grid: Grid = { size, dark: new Uint8Array(size * size), taken: new Uint8Array(size * size) };
  for (let index = 0; index < size; index++) {
    mark(grid, index, 6, index % 2 === 0);
    mark(grid, 6, index, index % 2 === 0);
  }
  for (const center of smallSquares(version, size)) square(grid, center, 2, (distance) => distance !== 1);
  // Les trois grands repères, chacun avec sa bordure claire.
  for (const center of [[3, 3], [size - 4, 3], [3, size - 4]] as const) square(grid, center, 4, (distance) => distance !== 2 && distance !== 4);
  drawFormat(grid, 0);
  if (version >= 7) drawVersion(grid, version);
  return grid;
}

/** Les petits repères : à chaque croisement, sauf dans les trois coins qui portent un grand repère. */
function smallSquares(version: number, size: number): [number, number][] {
  if (version === 1) return [];
  const last = size - 7;
  const places = version < 7 ? [6, last] : [6, (6 + last) / 2, last];
  const taken = new Set([`6,6`, `${last},6`, `6,${last}`]);
  return places.flatMap((y) => places.map((x): [number, number] => [x, y])).filter((center) => !taken.has(center.join()));
}

/** Le numéro et son code correcteur, à la suite. */
function withCheck(value: number, checkBits: number, divisor: number): number {
  let rest = value;
  for (let count = 0; count < checkBits; count++) rest = (rest << 1) ^ ((rest >> (checkBits - 1)) * divisor);
  return (value << checkBits) | rest;
}

/** Le format (correction « M », motif retenu), écrit deux fois : en haut à gauche, puis à cheval sur les deux autres coins. */
function drawFormat(grid: Grid, mask: number): void {
  const bits = withCheck(mask, 10, 0x537) ^ 0x5412;
  // La septième rangée et la septième colonne sont celles des pointillés.
  const skipDots = (index: number) => (index < 6 ? index : index + 1);
  for (let index = 0; index < 15; index++) {
    const dark = ((bits >> index) & 1) === 1;
    if (index < 8) {
      mark(grid, 8, skipDots(index), dark);
      mark(grid, grid.size - 1 - index, 8, dark);
    } else {
      mark(grid, skipDots(14 - index), 8, dark);
      mark(grid, 8, grid.size - 15 + index, dark);
    }
  }
  mark(grid, 8, grid.size - 8, true);
}

/** À partir de la version 7, son numéro, écrit deux fois. */
function drawVersion(grid: Grid, version: number): void {
  const bits = withCheck(version, 12, 0x1f25);
  for (let index = 0; index < 18; index++) {
    const dark = ((bits >> index) & 1) === 1;
    const along = grid.size - 11 + (index % 3);
    const across = Math.floor(index / 3);
    mark(grid, along, across, dark);
    mark(grid, across, along, dark);
  }
}

/** Les cases des données, dans l'ordre : par bandes de deux colonnes, de droite à gauche, en montant puis en descendant. */
function freeCells({ size, taken }: Grid): number[] {
  return Array.from({ length: (size - 1) / 2 }, (_, band) => {
    const right = size - 1 - 2 * band;
    // La colonne des pointillés décale les dernières bandes.
    const x = right > 6 ? right : right - 1;
    return Array.from({ length: size }, (_unused, step) => (band % 2 === 0 ? size - 1 - step : step) * size + x).flatMap((cell) => [cell, cell - 1]);
  })
    .flat()
    .filter((cell) => taken[cell] === 0);
}

/** La grille remplie, ses données inversées par un motif. */
function fill(frame: Grid, cells: readonly number[], bits: string, mask: number): string[] {
  const { size } = frame;
  const grid = { ...frame, dark: frame.dark.slice() };
  for (const [index, cell] of cells.entries()) {
    const inverted = MASKS[mask]?.(cell % size, Math.floor(cell / size)) ?? false;
    grid.dark[cell] = Number((bits[index] === "1") !== inverted);
  }
  drawFormat(grid, mask);
  return Array.from({ length: size }, (_, y) => grid.dark.subarray(y * size, (y + 1) * size).join(""));
}

/** Ce qui gêne un lecteur, d'après les quatre règles de la norme : longues traînées, faux repères, pavés, déséquilibre. */
function penalty(rows: readonly string[]): number {
  const columns = rows.map((_, x) => rows.map((row) => row.charAt(x)).join(""));
  let cost = 0;
  for (const line of [...rows, ...columns]) {
    for (const run of line.match(/0{5,}|1{5,}/g) ?? []) cost += run.length - 2;
    cost += 40 * (line.match(/(?<=0000)1011101|1011101(?=0000)/g) ?? []).length;
  }
  for (const [y, row] of rows.slice(1).entries()) {
    for (let x = 1; x < rows.length; x++) {
      if (/^(?:0000|1111)$/.test((rows[y] ?? "").slice(x - 1, x + 1) + row.slice(x - 1, x + 1))) cost += 3;
    }
  }
  const dark = rows.join("").replaceAll("0", "").length / rows.length ** 2;
  return cost + 10 * Math.floor(Math.abs(dark - 0.5) * 20);
}
