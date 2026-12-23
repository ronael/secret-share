import { describe, expect, it } from "vitest";
import { parseCommandLine } from "../../../src/cli/arguments";
import { EXIT, Failure } from "../../../src/cli/exit";
import { messagesIn } from "../../../src/cli/messages";
import { createFormat } from "../../../src/client/i18n/format";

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
    const expected = { command: "send", argument: "a.pdf", options: { expires: "1h", passphrase: true } };
    expect(parse("send", "a.pdf", "--expires", "1h", "--passphrase")).toEqual(expected);
    expect(parse("-p", "send", "-e1h", "a.pdf")).toEqual(expected);
    expect(parse("send", "--expires=1h", "-p", "--", "a.pdf")).toEqual(expected);
    expect(parse("open", "-o", "-")).toEqual({ command: "open", argument: null, options: { output: "-" } });
    expect(parse()).toEqual({ command: null, argument: null, options: {} });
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
    expect(refusal("send", "a", "b")).toContain("Too many arguments");
  });

  it("refuse une phrase de passe en argument, sous toutes ses formes, en disant quoi faire", () => {
    expect(refusal("send", "--passphrase=hunter2")).toContain("READONCE_PASSPHRASE");
    expect(refusal("send", "-p", "hunter2", "a.pdf")).toContain("READONCE_PASSPHRASE");
  });

  it("ne répète jamais ce qui pourrait être un secret", () => {
    for (const args of [["send", "--hunter2"], ["send", "--passphrase=hunter2"], ["send", "-p", "hunter2", "a"], ["send", "hunter2", "b"], ["open", "--force=hunter2"]]) {
      expect(refusal(...args), args.join(" ")).not.toContain("hunter2");
    }
  });
});
