import "@fontsource-variable/literata/wght.css";
import "./page-ami.css";

export const TITRE = "Une lettre pour toi";

/** Une image ou une vidéo ancrée, et l'adresse où la lire. */
export type Souvenir = { genre: "image" | "video"; fichier: string; position: number; source: string };

type Props = {
  moment?: "accueil" | "lecture" | "fin";
  /**
   * Les souvenirs qui peuvent prendre la place de la nuit, dans l'ordre, et celui qu'on voit. Une vidéo est dans le
   * lecteur tant qu'elle se joue (`projetee`), puis sur sa toile, qui garde sa dernière image. `enAttente` : la lecture
   * est arrêtée parce que la suivante n'est pas arrivée.
   */
  vue?: {
    souvenirs: Souvenir[];
    montre?: string;
    projetee: boolean;
    enAttente: boolean;
    toile: (fichier: string, toile: HTMLCanvasElement | null) => void;
  };
  /** Le lecteur vidéo : le même du premier toucher à la fin, sans quoi le téléphone lui refuserait le son. */
  lecteur?: React.ReactNode;
  children: React.ReactNode;
};

/** Le cadre commun à tous les moments de l'ami : la fenêtre sur la nuit, puis la feuille de papier clair. */
export function PageAmi({ moment, vue, lecteur, children }: Props) {
  const montre = vue?.souvenirs.find(({ fichier }) => fichier === vue.montre);
  return (
    <main
      className="page-ami"
      data-moment={moment}
      data-illustree={vue?.souvenirs.length ? "" : undefined}
      data-video={montre?.genre === "video" ? "" : undefined}
    >
      <Fenetre vue={vue} lecteur={lecteur} />
      {children}
    </main>
  );
}

/** Une image ancrée. Si elle n'arrive pas, rien ne s'affiche : mieux vaut la nuit qu'une image cassée. */
export function Photo({ source, ...reste }: { source: string } & React.ComponentProps<"img">) {
  return (
    <img
      {...reste}
      src={source}
      alt="Photo"
      onLoad={({ currentTarget }) => (currentTarget.hidden = false)}
      onError={({ currentTarget }) => (currentTarget.hidden = true)}
    />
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

function Fenetre({ vue, lecteur }: Pick<Props, "vue" | "lecteur">) {
  return (
    <div className="fenetre">
      <div className="vitre" data-image={vue?.montre && ""}>
        <svg aria-hidden="true" viewBox="0 0 400 400" preserveAspectRatio="xMidYMax slice">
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
        {lecteur}
        {vue?.souvenirs.map(({ genre, fichier, source }) => {
          const montre = fichier === vue.montre && !vue.projetee;
          const etat = { "aria-hidden": !montre, className: montre ? "montree" : undefined };
          return genre === "image" ? (
            <Photo key={fichier} source={source} {...etat} />
          ) : (
            <canvas key={fichier} ref={(toile) => vue.toile(fichier, toile)} {...etat} />
          );
        })}
        {vue?.enAttente && (
          <p role="status" className="attente">
            Ta lettre se prépare…
          </p>
        )}
      </div>
    </div>
  );
}
