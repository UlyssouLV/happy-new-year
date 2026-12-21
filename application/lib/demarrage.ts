import { base } from "./base";
import { lancerConversions } from "./conversion";

// Une configuration dangereuse ou une base illisible arrête l'application tout de suite, avec la raison.
try {
  base();
} catch (erreur) {
  console.error((erreur as Error).message);
  process.exit(1);
}

// Un arrêt a pu interrompre une conversion : elle repart de l'original.
lancerConversions();
