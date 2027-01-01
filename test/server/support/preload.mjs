// À charger avant le service (--import), pour l'essayer de dehors. CRASH_AT : le tue net juste avant
// sa énième action sur le disque, comme le ferait `kill -9` à cet instant. CLOCK_SHIFT : avance son
// horloge, en millisecondes. En s'arrêtant, il dit combien d'octets ses tampons ont tenus au plus, et
// combien de connexions il a ouvertes vers quelqu'un.
import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { Socket } from "node:net";
import { StatementSync } from "node:sqlite";

const { CRASH_AT = "0", CLOCK_SHIFT = "0" } = process.env;

let steps = 0;

/** Remplace une fonction par la même, comptée comme une action sur le disque. */
function count(owner, name) {
  const real = owner[name];
  owner[name] = function (...args) {
    steps++;
    if (steps === Number(CRASH_AT)) process.kill(process.pid, "SIGKILL");
    return real.apply(this, args);
  };
}

for (const name of ["mkdir", "rename", "rm", "writeFile"]) count(fs, name);
syncBuiltinESMExports();
count(StatementSync.prototype, "run");

const { now } = Date;
Date.now = () => now() + Number(CLOCK_SHIFT);

// Le test est parti, réussi ou non : personne ne l'arrêtera plus.
process.stdin.on("end", () => process.kill(process.pid, "SIGKILL")).resume().unref();

// Les tampons seuls : la mémoire du processus entier dépend aussi du système et de la version de Node.
let held = 0;
setInterval(() => (held = Math.max(held, process.memoryUsage().arrayBuffers)), 20).unref();

let calls = 0;
const { connect } = Socket.prototype;
// `fetch`, `https` et le reste passent tous par là.
Socket.prototype.connect = function (...args) {
  calls++;
  return connect.apply(this, args);
};

process.on("exit", () => console.log(`tampons: ${held}\nappels: ${calls}`));
