"use client";

import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { LettreLue as Lettre } from "@/lib/lettres";
import { PageAmi, TITRE } from "./page-ami";

type Moment = "accueil" | "preparation" | "lecture" | "fin";
/** Le son arrive en entier avant de jouer : une connexion lente fait attendre, elle ne hache pas la voix. */
type Son = { etat: "en-route" } | { etat: "pret"; adresse: string } | { etat: "echec" };

/** La lettre que l'on écoute. `voix` est l'adresse du son ; l'ami et l'aperçu ne diffèrent que par elle. */
export function LettreLue({ lettre, voix }: { lettre: Lettre; voix: string }) {
  const router = useRouter();
  const audio = useRef<HTMLAudioElement>(null);
  const [moment, setMoment] = useState<Moment>("accueil");
  const [enPause, setEnPause] = useState(false);
  const [dits, setDits] = useState(0);
  const [essai, setEssai] = useState(0);
  const [son, setSon] = useState<Son>({ etat: "en-route" });
  const source = `${voix}?fichier=${lettre.fichierVoix}`;

  useEffect(() => {
    const abandon = new AbortController();
    let adresse: string | undefined;
    setSon({ etat: "en-route" });
    (async () => {
      const reponse = await fetch(source, { signal: abandon.signal });
      if (!reponse.ok) throw new Error(`Voix : ${reponse.status}`);
      const contenu = await reponse.blob();
      if (abandon.signal.aborted) return;
      adresse = URL.createObjectURL(contenu);
      setSon({ etat: "pret", adresse });
    })().catch(() => {
      if (!abandon.signal.aborted) setSon({ etat: "echec" });
    });
    return () => {
      abandon.abort();
      if (adresse) URL.revokeObjectURL(adresse);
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
    if (moment === "preparation" && son.etat === "pret") jouer();
  }, [moment, son, jouer]);

  function commencer() {
    setMoment("preparation");
    if (son.etat === "pret") {
      audio.current!.currentTime = 0;
      jouer(); // dans le toucher même : Safari l'exige
    } else if (son.etat === "echec") {
      setEssai(essai + 1);
      router.refresh(); // la lettre a pu être corrigée depuis : sa voix a alors une autre adresse
    }
  }

  return (
    <PageAmi moment={moment === "lecture" || moment === "fin" ? moment : undefined}>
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
          <article>{lettre.texte}</article>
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
