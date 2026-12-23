import type { Command } from "./command";
import { erase, status } from "./follow";
import { open } from "./open";
import { send } from "./send";

export const COMMANDS: ReadonlyMap<string, Command> = new Map(Object.entries({ send, open, status, erase }));
