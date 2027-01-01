/**
 * Le service répond-il, son dossier compris ? `node dist/server/main.mjs health` sort avec 0 si oui, avec
 * 1 sinon : pour Docker, qui le demande de lui-même.
 */
import { request } from "node:http";
import { projectConfig } from "../project/config/index";
import { apiPaths } from "../shared/protocol";
import { options } from "./options";

const WAIT_MS = 5000;

const { address, port, addressHeader } = options;
// Derrière un proxy, il ne répond qu'à l'adresse du site ; sans proxy, qu'à cette machine.
const headers = { Host: addressHeader === null ? "localhost" : projectConfig.domain };
const asking = request({ host: address, port, path: apiPaths.service, headers, signal: AbortSignal.timeout(WAIT_MS) }, ({ statusCode }) => process.exit(statusCode === 200 ? 0 : 1));
asking.on("error", () => process.exit(1)).end();
