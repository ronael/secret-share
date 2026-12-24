/** Un terminal de papier : il garde ce que l'outil écrit, et répond ce qu'on a prévu. */
import type { Terminal } from "../../../src/cli/ports";

export class PaperTerminal implements Terminal {
  /** La sortie standard, octet pour octet. */
  output = "";
  /** La sortie d'erreur : ce qui s'y lit toujours, et ce qui n'aide que quelqu'un devant l'écran. */
  readonly said: string[] = [];
  readonly noted: string[] = [];
  /** Les questions posées ; les réponses viennent dans cet ordre, puis plus personne n'est là. */
  readonly asked: string[] = [];
  /** Parmi elles, celles dont la réponse ne s'affiche pas. */
  readonly askedHidden: string[] = [];
  private readonly progressed: string[] = [];

  constructor(
    private readonly answers: string[] = [],
    /** Ce qu'envoie un tube ; null si l'entrée est le clavier. */
    private readonly piped: string | Uint8Array | null = null,
    readonly showsResult = false,
  ) {}

  /** Tout ce qui a pu se lire à l'écran, en dehors de la sortie standard. */
  get shown(): string {
    return [...this.said, ...this.noted, ...this.asked, ...this.progressed].join("\n");
  }

  async result(content: string | Blob): Promise<void> {
    this.output += typeof content === "string" ? content : await content.text();
  }

  say(text: string): void {
    this.said.push(text);
  }

  note(text: string): void {
    this.noted.push(text);
  }

  progress(line: string | null): void {
    if (line !== null) this.progressed.push(line);
  }

  async input(maxBytes: number): Promise<Uint8Array | null> {
    if (this.piped === null) return null;
    return (typeof this.piped === "string" ? new TextEncoder().encode(this.piped) : this.piped).subarray(0, maxBytes);
  }

  async ask(question: string): Promise<string | null> {
    this.asked.push(question);
    return this.answers.shift() ?? null;
  }

  askHidden(question: string): Promise<string | null> {
    this.askedHidden.push(question);
    return this.ask(question);
  }
}
