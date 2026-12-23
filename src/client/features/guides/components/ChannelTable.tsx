import { cn } from "../../../design-system/cn";
import type { GuidesMessages } from "../messages";
import { Source } from "./Guide";

/** Les phrases d'une ligne, dans l'ordre des colonnes ; les sources viennent après. */
const FACTS = ["where", "howLong", "erase"] as const;

/** La même grille pour l'en-tête et pour chaque ligne : les colonnes restent alignées. */
const COLUMNS = "lg:grid lg:grid-cols-[6.5rem_repeat(3,minmax(0,1fr))_11.5rem] lg:gap-x-6";

/** Ailleurs que sur grand écran, chaque case redit le nom de sa colonne : au-dessus sur un téléphone, à gauche sur une tablette. */
const CELL = "grid gap-x-6 gap-y-0.5 sm:grid-cols-[9rem_minmax(0,1fr)] lg:block";

/**
 * Ce que devient un message, service par service. Un tableau sur grand écran ; ailleurs, les services
 * se suivent, sans jamais défiler de côté.
 *
 * Les rôles redisent ce que les balises disent déjà : WebKit oublie qu'un tableau en est un dès que
 * ses lignes changent de mise en page. Les noms de colonne répétés dans les cases sont cachés à qui
 * écoute la page, à qui le tableau les donne déjà.
 */
export function ChannelTable({ caption, corner, columns, rows }: GuidesMessages["sentPassword"]["table"]) {
  const label = (name: string) => (
    <span aria-hidden="true" className="text-[0.8125rem] leading-6 text-muted-foreground lg:hidden">
      {name}
    </span>
  );
  return (
    <table role="table" className="mt-12 block rounded-window bg-card text-left text-[0.9375rem] leading-normal shadow-card lg:mt-16">
      <caption className="block border-b border-border px-5 py-4 text-left text-sm text-pretty text-muted-foreground sm:px-7">{caption}</caption>
      <thead role="rowgroup" className="sr-only lg:not-sr-only lg:block lg:border-b lg:border-border">
        <tr role="row" className={cn(COLUMNS, "lg:px-7 lg:py-3.5")}>
          {[corner, ...FACTS.map((fact) => columns[fact]), columns.sources].map((name) => (
            <th key={name} role="columnheader" scope="col" className="font-medium">
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup" className="block divide-y divide-border">
        {rows.map((row) => (
          <tr key={row.channel} role="row" className={cn("grid gap-y-3.5 px-5 py-6 sm:px-7 lg:py-5", COLUMNS)}>
            <th role="rowheader" scope="row" className="text-lg font-medium lg:text-[length:inherit]">
              {row.channel}
            </th>
            {FACTS.map((fact) => (
              <td key={fact} role="cell" className={CELL}>
                {label(columns[fact])}
                <span className="text-pretty">{row[fact]}</span>
              </td>
            ))}
            <td role="cell" className={cn(CELL, "text-sm text-muted-foreground")}>
              {label(columns.sources)}
              <div>
                <ul className="flex flex-wrap gap-x-4 lg:block">
                  {row.sources.map((source) => (
                    <li key={source.href} className="leading-6">
                      <Source {...source} />
                    </li>
                  ))}
                </ul>
                <p>{row.read}</p>
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
