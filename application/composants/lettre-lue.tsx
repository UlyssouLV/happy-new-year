"use client";

import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { etablirChronologie } from "@/lib/chronologie";
import type { LettreLue as Lettre } from "@/lib/lettres";
import { Enveloppe } from "./enveloppe";
import { PageAmi, Photo, type Souvenir, TITRE } from "./page-ami";
import { useChargement } from "./use-chargement";
import { useChronologie } from "./use-chronologie";

type Moment = "accueil" | "lecture" | "fin";

/** Le plus grand côté d'une dernière image gardée, en pixels : assez pour l'écran, peu pour la mémoire du téléphone. */
const COTE_TOILE = 1280;

type Props = {
  lettre: Lettre;
  /** Le son, les images et les vidéos sont dessous. */
  adresse: string;
  /** Où noter la première ouverture. Absente de l'aperçu, qui ne compte pas. */
  ouverture?: string;
};

/** La lettre que l'on écoute. L'ami et l'aperçu ne diffèrent que par ces adresses. */
export function LettreLue({ lettre, adresse, ouverture }: Props) {
  const router = useRouter();
  const audio = useRef<HTMLAudioElement>(null);
  const lecteur = useRef<HTMLVideoElement>(null);
  const [moment, setMoment] = useState<Moment>("accueil");
  const chronologie = useMemo(() => etablirChronologie(lettre.mots, lettre.pauses, lettre.videos), [lettre]);
  const { voix, echec, arrives, ouvrable, rempli, recharger, refuserVoix } = useChargement(lettre, adresse, chronologie);
  const pret = ouvrable && voix !== undefined;
  // Absent, un souvenir se redemande au serveur à l'affichage.
  const souvenir = (genre: "image" | "video", dossier: string) => (ancre: { fichier: string; position: number }) => ({
    ...{ genre, fichier: ancre.fichier, position: ancre.position },
    source: arrives[ancre.fichier] ?? `${adresse}/${dossier}/${ancre.fichier}`,
  });
  const souvenirs: Souvenir[] = [
    ...lettre.images.map(souvenir("image", "images")),
    ...lettre.videos.map(souvenir("video", "videos")),
  ].sort((a, b) => a.position - b.position);

  // La dernière image de chaque vidéo jouée passe sur sa toile : le lecteur est alors libre de charger la suivante.
  const toiles = useRef(new Map<string, HTMLCanvasElement>());
  const [figees, setFigees] = useState<string[]>([]);
  const figer = useCallback((fichier: string, video: HTMLVideoElement) => {
    const toile = toiles.current.get(fichier);
    if (!toile || !video.videoWidth) return;
    const echelle = Math.min(1, COTE_TOILE / Math.max(video.videoWidth, video.videoHeight));
    toile.width = Math.round(video.videoWidth * echelle);
    toile.height = Math.round(video.videoHeight * echelle);
    toile.getContext("2d")!.drawImage(video, 0, 0, toile.width, toile.height);
    setFigees((deja) => [...deja, fichier]);
  }, []);
  const toile = useCallback((fichier: string, element: HTMLCanvasElement | null) => {
    if (element) toiles.current.set(fichier, element);
    else toiles.current.delete(fichier);
  }, []);

  // Le texte et le souvenir montré ne dépendent que de la position dans la chronologie.
  const { dits, passes, projetee, enAttente, suspendue, jouer, arreter, recommencer, ecouteurs, ecouteursVideo } = useChronologie({
    audio,
    lecteur,
    chronologie,
    arrives,
    enLecture: moment === "lecture",
    annoncer: useCallback((evenement) => setMoment(evenement === "depart" ? "lecture" : "fin"), []),
    figer,
  });

  useEcranAllume(moment === "lecture" && !suspendue);

  // Une seule fois par page : les écoutes suivantes ne laissent aucune trace. Un échec se rattrape au prochain toucher.
  const ouvertureNotee = useRef(false);
  function noterOuverture() {
    if (!ouverture || ouvertureNotee.current) return;
    ouvertureNotee.current = true;
    fetch(ouverture, { method: "POST", keepalive: true })
      .then(({ ok }) => (ouvertureNotee.current = ok))
      .catch(() => (ouvertureNotee.current = false));
  }

  function commencer() {
    noterOuverture();
    setFigees([]);
    recommencer();
    jouer(); // dans le toucher même : Safari l'exige
  }

  function reessayer() {
    recharger();
    router.refresh(); // la lettre a pu être corrigée depuis : sa voix a alors une autre adresse
  }

  // Le souvenir montré : le dernier dont le mot est dit. Une vidéo attend de se jouer, puis laisse sa dernière image.
  const dernierDit = lettre.mots[dits - 1]?.position ?? -1;
  const passees = chronologie.arrets.slice(0, passes).flatMap(({ video }) => video ?? []);
  const montre = souvenirs.findLast(
    ({ genre, fichier, position }) =>
      position <= dernierDit &&
      (genre === "image" || fichier === projetee || (passees.includes(fichier) && figees.includes(fichier))),
  )?.fichier;

  return (
    <PageAmi
      moment={moment}
      vue={moment === "lecture" ? { souvenirs, montre, projetee: projetee !== undefined, enAttente, toile } : undefined}
      lecteur={
        lettre.videos.length > 0 && (
          <video
            ref={lecteur}
            className={projetee ? "montree" : undefined}
            aria-hidden={!projetee}
            preload="auto"
            playsInline
            disablePictureInPicture
            {...ecouteursVideo}
          />
        )
      }
    >
      <audio
        ref={audio}
        src={voix}
        preload="auto"
        {...ecouteurs}
        onError={() => {
          refuserVoix();
          setMoment((actuel) => (actuel === "lecture" ? "accueil" : actuel));
        }}
      />

      {moment === "accueil" && (
        <div className="accueil">
          <h1>{TITRE}</h1>
          {echec ? (
            <>
              <p role="alert">La voix n’arrive pas. Vérifie ta connexion, puis réessaie.</p>
              <div className="gestes">
                <button type="button" onClick={reessayer}>
                  Réessayer
                </button>
                <button
                  type="button"
                  onClick={() => {
                    noterOuverture(); // lire la lettre, c'est l'ouvrir
                    setMoment("fin");
                  }}
                >
                  Lire le texte
                </button>
              </div>
            </>
          ) : (
            <>
              <Enveloppe rempli={rempli} ouvrir={pret ? commencer : undefined} />
              <p role="status">{pret ? "Mets le son, puis ouvre-la." : "Ta lettre arrive…"}</p>
            </>
          )}
        </div>
      )}

      {moment === "lecture" && (
        <>
          <Ecriture lettre={lettre} dits={dits} />
          <button
            type="button"
            className="suspendre"
            aria-label={suspendue ? "Reprendre" : "Mettre en pause"}
            onClick={() => (suspendue ? jouer() : arreter())}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d={suspendue ? "M4 1l10 7-10 7z" : "M3 1h3.5v14H3zM9.5 1H13v14H9.5z"} />
            </svg>
          </button>
        </>
      )}

      {moment === "fin" && (
        <>
          <TexteComplet texte={lettre.texte} souvenirs={souvenirs} />
          <div className="gestes">
            <button
              type="button"
              onClick={() => {
                if (pret) return commencer();
                setMoment("accueil");
                if (echec) reessayer();
              }}
            >
              {dits > 0 ? "Revoir depuis le début" : "Écouter la lettre"}
            </button>
          </div>
        </>
      )}
    </PageAmi>
  );
}

/** La feuille qui s'écrit : les `dits` premiers mots sont visibles, et le dernier reste à l'écran. */
function Ecriture({ lettre: { texte, mots }, dits }: { lettre: Lettre; dits: number }) {
  const feuille = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const suivre = () => {
      const { children, clientHeight } = feuille.current!;
      const dernier = children[Math.max(0, dits - 1)] as HTMLElement | undefined;
      if (!dernier) return;
      // Une ligne d'avance : la voix passe à la suivante avant que la feuille ait fini de glisser.
      feuille.current!.scrollTop = dernier.offsetTop + 2 * dernier.offsetHeight - clientHeight;
    };
    suivre();
    // L'écran tourne, ou la fenêtre grandit pour une vidéo.
    const observateur = new ResizeObserver(suivre);
    observateur.observe(feuille.current!);
    return () => observateur.disconnect();
  }, [dits]);

  return (
    <article ref={feuille}>
      {texte.slice(0, mots[0]?.position)}
      {mots.map((mot, rang) => (
        <Fragment key={mot.position}>
          <span className={rang < dits ? "dit" : undefined}>{mot.texte}</span>
          {texte.slice(mot.position + mot.texte.length, mots[rang + 1]?.position)}
        </Fragment>
      ))}
    </article>
  );
}

/** La lettre entière. Chaque souvenir suit la ligne de son mot, pour ne pas couper une phrase. */
function TexteComplet({ texte, souvenirs }: { texte: string; souvenirs: Souvenir[] }) {
  const finDeLigne = (position: number) => {
    const fin = texte.indexOf("\n", position);
    return fin < 0 ? texte.length : fin + 1;
  };
  return (
    <article>
      {souvenirs.map(({ genre, fichier, source, position }, rang) => (
        <Fragment key={fichier}>
          {texte.slice(rang ? finDeLigne(souvenirs[rang - 1].position) : 0, finDeLigne(position))}
          {genre === "image" ? <Photo source={source} /> : <Video source={source} />}
        </Fragment>
      ))}
      {texte.slice(souvenirs.length ? finDeLigne(souvenirs.at(-1)!.position) : 0)}
    </article>
  );
}

/** Une vidéo à relire quand on veut. En lancer une arrête les autres. */
function Video({ source: actuelle }: { source: string }) {
  const [source] = useState(actuelle); // une vidéo qui finit d'arriver ne coupe pas celle qu'on regarde
  return (
    <video
      src={`${source}#t=0.001`} // sans cet instant, l'iPhone laisse un cadre vide au lieu de la première image
      aria-label="Vidéo"
      controls
      playsInline
      preload="metadata"
      onPlay={({ currentTarget }) => {
        for (const autre of currentTarget.closest("article")!.querySelectorAll("video")) {
          if (autre !== currentTarget) autre.pause();
        }
      }}
    />
  );
}

/** Personne ne touche l'écran pendant l'écoute : sans cela, le téléphone l'éteint au milieu de la lettre. */
function useEcranAllume(actif: boolean) {
  useEffect(() => {
    if (!actif || !("wakeLock" in navigator)) return;
    let verrou: WakeLockSentinel | undefined;
    let fini = false;
    const demander = async () => {
      if (document.visibilityState !== "visible") return;
      const obtenu = await navigator.wakeLock.request("screen").catch(() => undefined);
      if (fini) obtenu?.release();
      else verrou = obtenu;
    };
    demander();
    // Le navigateur retire le verrou quand on change d'application.
    document.addEventListener("visibilitychange", demander);
    return () => {
      fini = true;
      document.removeEventListener("visibilitychange", demander);
      verrou?.release();
    };
  }, [actif]);
}
