"use client";

import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { LettreLue as Lettre } from "@/lib/lettres";
import { PageAmi, Photo, TITRE } from "./page-ami";

type Moment = "accueil" | "preparation" | "lecture" | "fin";
/** Le son arrive en entier avant de jouer : une connexion lente fait attendre, elle ne hache pas la voix. */
type Son = { etat: "en-route" } | { etat: "pret"; adresse: string } | { etat: "echec" };

type ImageLue = { fichier: string; position: number; source: string };

/** Passé ce délai, la voix n'attend plus les images : elles apparaîtront si elles arrivent. */
const PATIENCE_IMAGES = 30_000;

type Props = {
  lettre: Lettre;
  /** Le son et les images sont dessous. */
  adresse: string;
  /** Où noter la première ouverture. Absente de l'aperçu, qui ne compte pas. */
  ouverture?: string;
};

/** La lettre que l'on écoute. L'ami et l'aperçu ne diffèrent que par ces adresses. */
export function LettreLue({ lettre, adresse, ouverture }: Props) {
  const router = useRouter();
  const audio = useRef<HTMLAudioElement>(null);
  const [moment, setMoment] = useState<Moment>("accueil");
  const [enPause, setEnPause] = useState(false);
  const [dits, setDits] = useState(0);
  const [essai, setEssai] = useState(0);
  const [son, setSon] = useState<Son>({ etat: "en-route" });
  const source = `${adresse}/voix?fichier=${lettre.fichierVoix}`;
  const { pretes, locales } = useImagesChargees(lettre.images.map(({ fichier }) => `${adresse}/images/${fichier}`));
  const images: ImageLue[] = lettre.images.map(({ fichier, position }) => {
    const distante = `${adresse}/images/${fichier}`;
    return { fichier, position, source: locales[distante] ?? distante }; // absente, elle se redemande à l'affichage
  });
  const pret = son.etat === "pret" && pretes;

  useEffect(() => {
    const abandon = new AbortController();
    let local: string | undefined;
    setSon({ etat: "en-route" });
    (async () => {
      const adresse = await telecharger(source, abandon.signal);
      if (abandon.signal.aborted) return URL.revokeObjectURL(adresse);
      local = adresse;
      setSon({ etat: "pret", adresse });
    })().catch(() => {
      if (!abandon.signal.aborted) setSon({ etat: "echec" });
    });
    return () => {
      abandon.abort();
      if (local) URL.revokeObjectURL(local);
    };
  }, [source, essai]);

  /** Le seul endroit qui décide du texte affiché : il ne connaît que la position de la voix. */
  const caler = useCallback(() => {
    const { currentTime } = audio.current!;
    setDits(lettre.mots.filter(({ debut }) => debut <= currentTime).length);
  }, [lettre]);

  // L'audio annonce sa position quatre fois par seconde : entre deux, on la relit à chaque dessin.
  const avance = moment === "lecture" && !enPause;
  useEffect(() => {
    if (!avance) return;
    let dessin = requestAnimationFrame(function suivre() {
      caler();
      dessin = requestAnimationFrame(suivre);
    });
    return () => cancelAnimationFrame(dessin);
  }, [avance, caler]);

  useEcranAllume(avance);

  const jouer = useCallback(() => {
    audio.current!.play().catch((erreur: DOMException) => {
      // Après une longue attente, le navigateur peut exiger un nouveau toucher : le bouton revient.
      if (erreur.name === "NotAllowedError") setMoment((actuel) => (actuel === "preparation" ? "accueil" : actuel));
    });
  }, []);

  useEffect(() => {
    if (moment === "preparation" && pret) jouer();
  }, [moment, pret, jouer]);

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
    setMoment("preparation");
    if (pret) {
      audio.current!.currentTime = 0;
      jouer(); // dans le toucher même : Safari l'exige
    } else if (son.etat === "echec") {
      setEssai(essai + 1);
      router.refresh(); // la lettre a pu être corrigée depuis : sa voix a alors une autre adresse
    }
  }

  // Comme le texte, l'image ne dépend que de la position de la voix : la dernière dont le mot est dit.
  const dernierDit = lettre.mots[dits - 1]?.position ?? -1;
  const montree = images.filter(({ position }) => position <= dernierDit).at(-1)?.fichier;

  return (
    <PageAmi
      moment={moment === "lecture" || moment === "fin" ? moment : undefined}
      vue={moment === "lecture" ? { images, montree } : undefined}
    >
      <audio
        ref={audio}
        src={son.etat === "pret" ? son.adresse : undefined}
        preload="auto"
        onPlay={() => {
          setEnPause(false);
          setMoment("lecture");
          caler();
        }}
        onPause={() => setEnPause(true)}
        onTimeUpdate={caler}
        onSeeked={caler}
        onEnded={() => setMoment("fin")}
        onError={() => {
          setSon({ etat: "echec" });
          setMoment((actuel) => (actuel === "lecture" ? "preparation" : actuel));
        }}
      />

      {moment === "accueil" && (
        <>
          <h1>{TITRE}</h1>
          <p>Mets le son, puis ouvre-la.</p>
          <div className="gestes">
            <button type="button" onClick={commencer}>
              Ouvrir ma lettre
            </button>
          </div>
        </>
      )}

      {moment === "preparation" && (
        <>
          <h1>{TITRE}</h1>
          {son.etat === "echec" ? (
            <p role="alert">La voix n’arrive pas. Vérifie ta connexion, puis réessaie.</p>
          ) : (
            <p role="status">Ta lettre se prépare…</p>
          )}
          <div className="gestes">
            {son.etat === "echec" && (
              <button type="button" onClick={commencer}>
                Réessayer
              </button>
            )}
            <button type="button" onClick={() => setMoment("fin")}>
              Lire le texte
            </button>
          </div>
        </>
      )}

      {moment === "lecture" && (
        <>
          <Ecriture lettre={lettre} dits={dits} />
          <button
            type="button"
            className="pause"
            aria-label={enPause ? "Reprendre" : "Mettre en pause"}
            onClick={() => (enPause ? jouer() : audio.current!.pause())}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d={enPause ? "M4 1l10 7-10 7z" : "M3 1h3.5v14H3zM9.5 1H13v14H9.5z"} />
            </svg>
          </button>
        </>
      )}

      {moment === "fin" && (
        <>
          <TexteComplet texte={lettre.texte} images={images} />
          <div className="gestes">
            <button type="button" onClick={commencer}>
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
    window.addEventListener("resize", suivre);
    return () => window.removeEventListener("resize", suivre);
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

/** La lettre entière. Chaque image suit la ligne de son mot, pour ne pas couper une phrase. */
function TexteComplet({ texte, images }: { texte: string; images: ImageLue[] }) {
  const finDeLigne = (position: number) => {
    const fin = texte.indexOf("\n", position);
    return fin < 0 ? texte.length : fin + 1;
  };
  return (
    <article>
      {images.map(({ fichier, source, position }, rang) => (
        <Fragment key={fichier}>
          {texte.slice(rang ? finDeLigne(images[rang - 1].position) : 0, finDeLigne(position))}
          <Photo source={source} />
        </Fragment>
      ))}
      {texte.slice(images.length ? finDeLigne(images.at(-1)!.position) : 0)}
    </article>
  );
}

/** Télécharge un fichier en entier et rend son adresse locale : le réseau ne sert plus ensuite. */
async function telecharger(adresse: string, abandon: AbortSignal): Promise<string> {
  const reponse = await fetch(adresse, { signal: abandon });
  if (!reponse.ok) throw new Error(`${adresse} : ${reponse.status}`);
  return URL.createObjectURL(await reponse.blob());
}

/** Charge et décode les images d'avance. `pretes` : elles sont là, ou il ne sert plus à rien de les attendre. */
function useImagesChargees(sources: string[]) {
  const [pretes, setPretes] = useState(false);
  const [locales, setLocales] = useState<Record<string, string>>({});
  const liste = sources.join("\n");

  useEffect(() => {
    const abandon = new AbortController();
    const adresses: string[] = [];
    const finir = () => {
      if (!abandon.signal.aborted) setPretes(true);
    };
    const charger = async (source: string) => {
      const locale = await telecharger(source, abandon.signal);
      adresses.push(locale);
      await Object.assign(new Image(), { src: locale }).decode();
      if (!abandon.signal.aborted) setLocales((deja) => ({ ...deja, [source]: locale }));
    };
    setPretes(false);
    setLocales({});
    Promise.allSettled(liste.split("\n").filter(Boolean).map(charger)).then(finir);
    const delai = setTimeout(finir, PATIENCE_IMAGES);
    return () => {
      abandon.abort();
      clearTimeout(delai);
      adresses.forEach((adresse) => URL.revokeObjectURL(adresse));
    };
  }, [liste]);

  return { pretes, locales };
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
