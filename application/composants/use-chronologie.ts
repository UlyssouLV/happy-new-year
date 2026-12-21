import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import type { Chronologie } from "@/lib/chronologie";

/** `refus` : le navigateur exige un toucher avant de jouer. */
type Evenement = "depart" | "fin" | "refus";

/** Où en est la lecture entre deux instants de la voix. Hors d'un silence, c'est la voix qui donne l'heure. */
type Position = {
  /** Combien de silences sont passés. */
  passes: number;
  /** Le silence en cours : le temps déjà écoulé et, s'il court, le moment où il a repris (en millisecondes). */
  silence?: { ecoule: number; depuis?: number };
  /** Où la page vient de placer la voix : ce déplacement n'est pas celui de l'ami. */
  calage?: number;
};

const ecouleDe = ({ ecoule, depuis }: NonNullable<Position["silence"]>) =>
  ecoule + (depuis === undefined ? 0 : (performance.now() - depuis) / 1000);

/**
 * Joue la voix et ses silences comme une seule durée. `instant` est la position dans la chronologie, en secondes :
 * elle se relit sur la voix ou sur l'horloge du silence, jamais en comptant des tours de minuterie.
 */
export function useChronologie(
  audio: RefObject<HTMLAudioElement | null>,
  { silences }: Chronologie,
  enLecture: boolean,
  annoncer: (evenement: Evenement) => void,
) {
  const position = useRef<Position>({ passes: 0 });
  const [instant, setInstant] = useState(-1); // rien n’est encore dit, pas même le premier mot
  const [enPause, setEnPause] = useState(false);

  const gestes = useMemo(() => {
    const placerVoix = (voulu: number) => {
      position.current.calage = voulu;
      audio.current!.currentTime = voulu;
    };

    const lancerVoix = () => {
      audio.current!.play().catch((erreur: DOMException) => {
        if (erreur.name !== "NotAllowedError") return;
        setEnPause(true);
        annoncer("refus");
      });
    };

    const entrerEnSilence = () => {
      const { voix } = silences[position.current.passes];
      position.current.silence = { ecoule: 0, depuis: performance.now() };
      audio.current!.pause();
      // La page s'en aperçoit toujours un peu tard : la voix reprendra exactement à la fin du mot.
      if (audio.current!.currentTime > voix) placerVoix(voix);
      setEnPause(false); // à la toute fin du son, le navigateur s'est arrêté de lui-même
    };

    const quitterSilence = () => {
      position.current.silence = undefined;
      const suivant = silences[++position.current.passes];
      const { ended, currentTime } = audio.current!;
      if (suivant && (ended || currentTime >= suivant.voix)) entrerEnSilence();
      else if (ended) annoncer("fin");
      else lancerVoix();
    };

    /** Le seul endroit qui fait avancer la lecture et dit où elle en est. */
    const caler = () => {
      const { paused, seeking, currentTime } = audio.current!;
      const actuel = position.current;
      if (actuel.silence) {
        const { debut, fin } = silences[actuel.passes];
        if (ecouleDe(actuel.silence) >= fin - debut) quitterSilence();
      } else if (!seeking && !paused && currentTime >= silences[actuel.passes]?.voix) {
        entrerEnSilence();
      }
      // Relu : le silence a pu commencer ou finir à l'instant.
      const { silence, passes } = position.current;
      const prochain = silences[passes];
      if (silence) return setInstant(Math.min(prochain.debut + ecouleDe(silence), prochain.fin));
      const passe = silences[passes - 1];
      const voix = audio.current!.currentTime + (passe ? passe.fin - passe.voix : 0);
      setInstant(Math.min(voix, prochain?.debut ?? Infinity));
    };

    const jouer = () => {
      const { silence } = position.current;
      if (!silence) return lancerVoix();
      silence.depuis ??= performance.now();
      setEnPause(false);
    };

    const arreter = () => {
      const { silence } = position.current;
      if (!silence) return audio.current!.pause();
      position.current.silence = { ecoule: ecouleDe(silence) };
      setEnPause(true);
    };

    const recommencer = () => {
      position.current = { passes: 0 };
      placerVoix(0);
    };

    const ecouteurs = {
      onPlay: () => {
        if (position.current.silence) {
          // Le bouton d'un casque ou de l'écran verrouillé : il reprend le silence, pas la voix.
          audio.current!.pause();
          return jouer();
        }
        setEnPause(false);
        annoncer("depart");
        caler();
      },
      onPause: () => {
        if (!position.current.silence) setEnPause(true);
      },
      onTimeUpdate: caler,
      onSeeked: () => {
        const { calage, silence } = position.current;
        const { currentTime } = audio.current!;
        position.current.calage = undefined;
        if (calage === undefined || Math.abs(currentTime - calage) > 0.25) {
          // La voix a été déplacée de l'extérieur : les silences d'avant sont passés, ceux d'après sont à venir.
          position.current = { passes: silences.filter(({ voix }) => voix < currentTime).length };
          if (silence?.depuis !== undefined) lancerVoix();
        }
        caler();
      },
      onEnded: () => {
        if (position.current.silence) return;
        if (silences[position.current.passes]) entrerEnSilence();
        else annoncer("fin");
      },
    };
    return { caler, jouer, arreter, recommencer, ecouteurs };
  }, [audio, silences, annoncer]);

  // La voix annonce sa position quatre fois par seconde, un silence n'annonce rien : on relit à chaque dessin.
  const { caler } = gestes;
  const avance = enLecture && !enPause;
  useEffect(() => {
    if (!avance) return;
    let dessin = requestAnimationFrame(function suivre() {
      caler();
      dessin = requestAnimationFrame(suivre);
    });
    // Une page en arrière-plan ne dessine plus : le silence doit pourtant finir.
    const relecture = setInterval(caler, 250);
    return () => {
      cancelAnimationFrame(dessin);
      clearInterval(relecture);
    };
  }, [avance, caler]);

  return { instant, enPause, ...gestes };
}
