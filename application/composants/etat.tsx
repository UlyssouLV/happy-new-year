import type { Etat } from "@/lib/amis";

const LIBELLES: Record<Etat, string> = {
  brouillon: "Brouillon, à valider",
  validee: "Validée",
  correction: "Correction en cours, à valider",
};

export function EtatLettre({ etat }: { etat: Etat }) {
  return (
    <span className="etat" data-etat={etat}>
      {LIBELLES[etat]}
    </span>
  );
}
