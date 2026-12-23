import { answer } from "./answer";
import type { Command } from "./command";
import { erase, status } from "./follow";
import { open } from "./open";
import { request } from "./request";
import { send } from "./send";

export const COMMANDS: ReadonlyMap<string, Command> = new Map(Object.entries({ send, open, request, answer, status, erase }));
