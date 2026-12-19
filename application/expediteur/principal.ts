// Le processus d'envoi. Usage : node expediteur/principal.ts, avec la même configuration que l'application.
import { Baileys } from "./baileys.ts";
import { lancer } from "./boucle.ts";

await lancer(new Baileys());
