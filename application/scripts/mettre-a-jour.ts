// Ce que infra/mettre-a-jour.sh demande à l'application. Seul le résultat va sur la sortie ; le reste, au journal.
//   chercher            la version à installer maintenant, ou rien
//   attente             ce qui interdit de redémarrer l'envoi maintenant, ou rien
//   telecharger <tag>   le code de cette version, en tar.gz
//   rater <tag>         note que son installation a échoué, pour l'administration
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream } from "node:stream/web";
import { chercherMiseAJour, envoiProche, noterRatee, telechargerCode } from "../lib/mises-a-jour.ts";

const [action, version] = process.argv.slice(2);
if (action === "chercher") {
  const { version: trouvee, attente } = await chercherMiseAJour();
  if (attente) console.error(attente);
  if (trouvee) console.log(trouvee);
} else if (action === "attente") {
  if (envoiProche()) console.log("un envoi WhatsApp est en cours ou proche");
} else if (action === "telecharger" && version) {
  await pipeline(Readable.fromWeb((await telechargerCode(version)) as ReadableStream), process.stdout);
} else if (action === "rater" && version) {
  noterRatee(version);
} else {
  throw new Error("Usage : node scripts/mettre-a-jour.ts chercher | attente | telecharger <tag> | rater <tag>");
}
