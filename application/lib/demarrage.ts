import { base } from "./base";

// Une configuration dangereuse ou une base illisible arrête l'application tout de suite, avec la raison.
try {
  base();
} catch (erreur) {
  console.error((erreur as Error).message);
  process.exit(1);
}
