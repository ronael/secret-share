import type { ReactNode } from "react";
import { cn } from "./cn";

/** Au-delà, les réponses à une question prennent deux lignes, et chacune garde le nom de sa colonne. */
const PER_LINE = 5;

/** La même grille pour l'en-tête et pour chaque question : les colonnes restent alignées d'une ligne à l'autre. */
const COLUMNS = "xl:grid-cols-[minmax(0,1.35fr)_repeat(5,minmax(0,1fr))]";

/** Le fond de la première colonne : un voile d'encre, qui se voit autant sur le papier clair que sur le sombre. */
const OWN = "bg-foreground/5";

/** Une question ne passe jamais à la ligne sur un trait d'union : « existe- / t-il » se lirait mal. La police n'a pas de trait d'union insécable. */
const unbroken = (question: string) => question.replaceAll("-", "-\u2060");

export interface AnswerTableProps {
  caption: ReactNode;
  /** Le titre de la colonne des questions. */
  corner: string;
  /** Le nom des autres colonnes. La première est posée sur un fond à peine différent. */
  columns: readonly string[];
  /** Une question, et une réponse par colonne, dans le même ordre. */
  rows: readonly { question: string; answers: readonly ReactNode[] }[];
}

/**
 * Un tableau dont les cases sont des phrases, et qui ne défile jamais de côté. Sur grand écran, la
 * question est à gauche et ses réponses à droite. Sur un téléphone, les questions se suivent, et
 * chacune reste en vue tant qu'on lit ses réponses ; le nom de la colonne passe au-dessus de la
 * réponse quand elle n'aurait plus la place d'être lue à côté.
 *
 * Les rôles redisent ce que les balises disent déjà : WebKit oublie qu'un tableau en est un dès que
 * ses lignes changent de mise en page.
 */
export function AnswerTable({ caption, corner, columns, rows }: AnswerTableProps) {
  const oneLine = columns.length <= PER_LINE;
  return (
    <table role="table" className="block rounded-window bg-card text-left shadow-card">
      <caption className="block border-b border-border px-5 py-4 text-left text-sm text-muted-foreground sm:px-7">{caption}</caption>
      <thead role="rowgroup" className={cn("sr-only", oneLine && "xl:not-sr-only xl:block")}>
        <tr role="row" className={cn("xl:grid xl:border-b xl:border-border xl:px-4", COLUMNS)}>
          <th role="columnheader" scope="col">
            <span className="sr-only">{corner}</span>
          </th>
          {columns.map((name, index) => (
            <th key={name} role="columnheader" scope="col" className={cn("px-3 py-4 text-[0.9375rem] font-medium", index === 0 && OWN)}>
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup" className="block">
        {rows.map(({ question, answers }) => (
          <tr
            key={question}
            role="row"
            className={cn(
              "block border-b border-border px-2 py-3 last:border-b-0 sm:grid sm:grid-cols-2 sm:px-4 lg:grid-cols-5",
              COLUMNS,
              // Sur une seule ligne, les cases occupent toute la hauteur : la première colonne fait une bande continue.
              oneLine ? "xl:py-0" : "xl:py-4",
            )}
          >
            <th
              role="rowheader"
              scope="row"
              className={cn(
                "sticky top-0 z-10 block self-start bg-card px-3 py-3 leading-snug font-medium text-balance sm:col-span-full xl:col-span-1 xl:bg-transparent xl:pr-6",
                oneLine ? "xl:py-7" : "xl:row-span-2",
              )}
            >
              {unbroken(question)}
            </th>
            {answers.map((answer, index) => (
              <td
                key={columns[index]}
                role="cell"
                className={cn(
                  "flex flex-wrap gap-x-4 rounded-field px-3 py-2.5 text-[0.9375rem] leading-snug sm:block",
                  oneLine ? "xl:rounded-none xl:py-7" : "xl:py-3",
                  // Au clavier, un lien qu'on rejoint en remontant ne se cache pas sous la question.
                  "[&_a]:scroll-mt-28",
                  index === 0 && OWN,
                )}
              >
                {/* Qui entend le tableau a déjà le nom de la colonne avec chaque case. */}
                <span aria-hidden="true" className={cn("block basis-[6.75rem] pt-px pb-0.5 text-[0.8125rem] text-muted-foreground sm:pb-1", oneLine && "xl:hidden")}>
                  {columns[index]}
                </span>
                <span className="block grow basis-[9.5rem] text-pretty">{answer}</span>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
