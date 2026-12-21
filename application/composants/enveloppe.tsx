import type { CSSProperties } from "react";

type Props = {
  /** De 0 à 1 : la cire déjà versée dans le cachet. */
  rempli: number;
  /** Absent tant que la lettre arrive : le cachet n'est alors pas un bouton. */
  ouvrir?: () => void;
};

/** L'enveloppe fermée. Son cachet se remplit pendant le chargement, puis se touche pour ouvrir la lettre. */
export function Enveloppe({ rempli, ouvrir }: Props) {
  return (
    <div className="enveloppe">
      <svg viewBox="0 0 224 144" aria-hidden="true" stroke="#cfc6b3" strokeWidth="1.5" strokeLinejoin="round">
        <rect x="1" y="1" width="222" height="142" rx="6" fill="#fffdf7" />
        <path d="M2 140L88 68M222 140L136 68" fill="none" />
        <path d="M2 4L112 88L222 4" fill="#f1ebdd" />
      </svg>
      {ouvrir ? (
        <button type="button" className="cachet" onClick={ouvrir}>
          Ouvrir ma lettre
        </button>
      ) : (
        <span className="cachet" aria-hidden="true" style={{ "--rempli": rempli } as CSSProperties} />
      )}
    </div>
  );
}
