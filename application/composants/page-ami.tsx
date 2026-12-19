import "@fontsource-variable/literata/wght.css";
import "./page-ami.css";

export const TITRE = "Une lettre pour toi";

/** Le cadre commun à tous les moments de l'ami : la fenêtre sur la nuit, puis la feuille de papier clair. */
export function PageAmi({ moment, children }: { moment?: "lecture" | "fin"; children: React.ReactNode }) {
  return (
    <main className="page-ami" data-moment={moment}>
      <Fenetre />
      {children}
    </main>
  );
}

/** Place et allure de chaque flocon : fixes, pour que le serveur et le navigateur dessinent la même neige. */
const FLOCONS = Array.from({ length: 22 }, (_, i) => ({
  cx: (i * 137) % 400,
  r: 1.2 + (i % 4) * 0.5,
  style: { animationDuration: `${14 + ((i * 5) % 11)}s`, animationDelay: `${-((i * 7) % 25)}s` },
}));

const sapin = (x: number, pied: number, taille: number) =>
  [0, 0.28, 0.56]
    .map((haut, i) => {
      const demi = taille * (0.17 + i * 0.08);
      const sommet = pied - taille * (1 - haut);
      return `M${x} ${sommet}l${demi} ${taille * 0.44}h${-2 * demi}z`;
    })
    .join("");

function Fenetre() {
  return (
    <div className="fenetre" aria-hidden="true">
      <svg viewBox="0 0 400 400" preserveAspectRatio="xMidYMax slice">
        <defs>
          <linearGradient id="nuit" x2="0" y2="1">
            <stop offset="0" stopColor="#0d1a33" />
            <stop offset="1" stopColor="#3f618f" />
          </linearGradient>
        </defs>
        <rect width="400" height="400" fill="url(#nuit)" />
        <path d="M0 300Q90 245 200 285T400 262V400H0z" fill="#8fa6c6" />
        <path d={sapin(62, 318, 96) + sapin(104, 322, 66) + sapin(338, 312, 112)} fill="#152a47" />
        <path d="M0 322Q130 288 250 318T400 308V400H0z" fill="#dfe7f2" />
        <path d="M196 272h64v48h-64z" fill="#24344f" />
        <path d="M186 275l42-34 42 34z" fill="#f2f5fa" />
        <path d="M206 286h14v15h-14zM236 286h14v15h-14z" fill="#ffd98a" />
        <path d="M0 356Q160 322 400 352V400H0z" fill="#f2f5fa" />
        <g className="neige" fill="#fff">
          {FLOCONS.map((flocon, i) => (
            <circle key={i} {...flocon} />
          ))}
        </g>
      </svg>
    </div>
  );
}
