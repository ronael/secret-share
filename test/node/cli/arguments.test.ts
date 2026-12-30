import { describe, expect, it } from "vitest";
import { parseCommandLine } from "../../../src/cli/arguments";
import { EXIT, Failure } from "../../../src/cli/exit";
import { messagesIn } from "../../../src/cli/messages";
import { createFormat } from "../../../src/client/i18n/format";
import { cliConfig } from "../../../src/project/config";

const texts = messagesIn("en", createFormat("en", "en-GB"));
const parse = (...args: string[]) => parseCommandLine(args, texts);

function refusal(...args: string[]): string {
  try {
    parse(...args);
  } catch (error) {
    if (error instanceof Failure && error.exit === EXIT.usage) return error.message;
    throw error;
  }
  throw new Error(`accepté : ${args.join(" ")}`);
}

describe("ligne de commande", () => {
  it("lit une commande, ce qu'elle prend et ses options, dans n'importe quel ordre", () => {
    const expected = { command: "send", args: ["a.pdf", "b.png"], options: { expires: "1h", passphrase: true } };
    expect(parse("send", "a.pdf", "b.png", "--expires", "1h", "--passphrase")).toEqual(expected);
    expect(parse("-p", "send", "-e1h", "a.pdf", "b.png")).toEqual(expected);
    expect(parse("send", "a.pdf", "--expires=1h", "-p", "--", "b.png")).toEqual(expected);
    expect(parse("open", "-o", "-")).toEqual({ command: "open", args: [], options: { output: "-" } });
    expect(parse()).toEqual({ command: null, args: [], options: {} });
  });

  it("donne l'aide même au milieu d'une commande mal écrite", () => {
    expect(parse("send", "--rien", "a", "b", "-h").options).toEqual({ help: true });
    expect(parse("--version").options).toEqual({ version: true });
  });

  it("dit ce qui ne va pas", () => {
    expect(refusal("send", "--expire", "1h")).toContain("Unknown option here: --expire.");
    expect(refusal("send", "-e")).toContain("A value is missing after -e.");
    expect(refusal("open", "-o", "--force")).toContain("A value is missing after -o.");
    expect(refusal("open", "--force=oui")).toContain("--force takes no value.");
  });

  it("refuse une phrase de passe collée à son option, en disant quoi faire", () => {
    // Un « h » y demanderait l'aide, un « e » une durée : la phrase serait dans l'historique, sans que personne le dise.
    for (const glued of ["--passphrase=hunter2", "-pmotdepasse", "-phunter2", "-p=hunter2", "-pevian", "-pforce"]) {
      expect(refusal("send", glued, "a.pdf"), glued).toBe(texts.passphrase.inArgument);
    }
    expect(texts.passphrase.inArgument).toContain(cliConfig.env.passphrase);
    // Deux options réunies, elles, se lisent toujours.
    for (const together of [["-pe1h"], ["-pe", "1h"]]) expect(parse("send", ...together).options).toEqual({ passphrase: true, expires: "1h" });
  });

  it("ne répète jamais ce qui pourrait être un secret", () => {
    for (const args of [["send", "--hunter2"], ["send", "--passphrase=hunter2"], ["open", "--force=hunter2"]]) {
      expect(refusal(...args), args.join(" ")).not.toContain("hunter2");
    }
    for (const secret of ["--cheval-agrafe-correct", "-motdepasse", "--Expire"]) expect(refusal("send", secret), secret).toBe(`Unknown option. ${texts.seeHelp}`);
  });
});
