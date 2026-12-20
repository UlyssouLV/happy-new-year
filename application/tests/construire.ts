import { execFileSync } from "node:child_process";
import path from "node:path";

const racine = path.resolve(import.meta.dirname, "..");

/** Les tests parlent à l'application telle qu'elle est livrée : on la construit une fois. */
export default function construire() {
  execFileSync(process.execPath, ["node_modules/next/dist/bin/next", "build"], {
    cwd: racine,
    stdio: ["ignore", "inherit", "inherit"],
    env: { ...process.env, NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1" },
  });
}
