import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import type { Chronologie } from "@/lib/chronologie";

type Evenement = "depart" | "fin";

/** Où en est la lecture entre deux instants de la voix. Hors d'un arrêt, c'est la voix qui donne l'heure. */
type Position = {
  /** Combien d'arrêts sont passés. */
  passes: number;
  /**
   * L'arrêt en cours, silence ou vidéo : le temps déjà écoulé et, s'il court, le moment où il a repris (en
   * millisecondes). `visible` : la vidéo a commencé, sa première image est là. `asseche` : la suite n'arrive pas.
   */
  arret?: { ecoule: number; depuis?: number; visible?: boolean; asseche?: boolean };
  /** Où la page vient de placer la voix : ce déplacement n'est pas celui de l'ami. */
  calage?: number;
};

/**
 * Ce qui s'affiche : combien de mots sont dits, combien d'arrêts sont passés, la vidéo à l'écran, et si la lecture attend
 * une vidéo que la connexion n'a pas encore apportée.
 */
type Affichage = { dits: number; passes: number; projetee?: string; enAttente: boolean };

const ecouleDe = ({ ecoule, depuis }: NonNullable<Position["arret"]>) =>
  ecoule + (depuis === undefined ? 0 : (performance.now() - depuis) / 1000);

type Options = {
  audio: RefObject<HTMLAudioElement | null>;
  /** Le seul lecteur vidéo de la lettre. Absent si elle n'a pas de vidéo. */
  lecteur: RefObject<HTMLVideoElement | null>;
  chronologie: Chronologie;
  /** Où lire chaque vidéo arrivée. Tant qu'elle n'y est pas, la chronologie l'attend. */
  arrives: Record<string, string>;
  enLecture: boolean;
  annoncer: (evenement: Evenement) => void;
  /** Garde la dernière image d'une vidéo finie, juste avant que le lecteur ne charge la suivante. */
  figer: (fichier: string, lecteur: HTMLVideoElement) => void;
};

/**
 * Joue la voix, ses silences et ses vidéos comme une seule durée. Ce qui s'affiche se relit sur la voix, sur la vidéo
 * ou sur l'horloge du silence, jamais en comptant des tours de minuterie.
 */
export function useChronologie({
  audio,
  lecteur,
  chronologie: { mots, arrets },
  arrives,
  enLecture,
  annoncer,
  figer,
}: Options) {
  const position = useRef<Position>({ passes: 0 });
  const [affichage, setAffichage] = useState<Affichage>({ dits: 0, passes: 0, enAttente: false });
  const sources = useRef(arrives);
  const [suspendue, setSuspendue] = useState(false);

  const gestes = useMemo(() => {
    /** La vidéo de l'arrêt en cours. */
    const videoEnCours = () => (position.current.arret ? arrets[position.current.passes].video : undefined);

    const placerVoix = (voulu: number) => {
      position.current.calage = voulu;
      audio.current!.currentTime = voulu;
    };

    const lancer = (media: HTMLMediaElement) => {
      media.play().catch((erreur: DOMException) => {
        if (erreur.name !== "NotAllowedError") return;
        if (position.current.arret) position.current.arret.depuis = undefined;
        setSuspendue(true);
      });
    };

    /** Met la prochaine vidéo dans le lecteur, si elle est arrivée. Un chargement raté est retenté. */
    const chargerProchaine = () => {
      const prochaine = arrets.slice(position.current.passes).find(({ video }) => video)?.video;
      const source = prochaine && sources.current[prochaine];
      if (!source) return;
      const video = lecteur.current!;
      if (video.getAttribute("src") !== source || video.error) video.src = source;
    };

    /** Joue la vidéo de l'arrêt en cours, dès qu'elle est arrivée. */
    const projeter = () => {
      if (!sources.current[videoEnCours()!]) return;
      chargerProchaine();
      if (!position.current.arret!.visible && lecteur.current!.currentTime > 0) lecteur.current!.currentTime = 0;
      lancer(lecteur.current!);
    };

    /** Une vidéo vient d'arriver : elle passe dans le lecteur, et se joue si la chronologie l'attendait. */
    const approvisionner = () => {
      const { arret } = position.current;
      if (!videoEnCours() || arret!.visible) return chargerProchaine();
      if (arret!.depuis !== undefined && lecteur.current!.paused) projeter();
    };

    const entrerEnArret = () => {
      const { voix, video } = arrets[position.current.passes];
      position.current.arret = { ecoule: 0, depuis: performance.now() };
      audio.current!.pause();
      // La page s'en aperçoit toujours un peu tard : la voix reprendra exactement à la fin du mot.
      if (audio.current!.currentTime > voix) placerVoix(voix);
      setSuspendue(false); // à la toute fin du son, le navigateur s'est arrêté de lui-même
      if (video) projeter();
    };

    const quitterArret = () => {
      const { voix, video } = arrets[position.current.passes];
      position.current.arret = undefined;
      const suivant = arrets[++position.current.passes];
      if (video) {
        if (lecteur.current!.ended) figer(video, lecteur.current!);
        chargerProchaine();
      }
      const { ended, currentTime } = audio.current!;
      if (suivant && (ended || Math.max(voix, currentTime) >= suivant.voix)) entrerEnArret();
      else if (ended) annoncer("fin");
      else lancer(audio.current!);
    };

    /** Le seul endroit qui fait avancer la lecture et dit où elle en est. */
    const caler = () => {
      const { paused, seeking, currentTime } = audio.current!;
      const actuel = position.current;
      const prevu = arrets[actuel.passes];
      if (actuel.arret) {
        // Une vidéo annonce elle-même sa fin.
        if (prevu.video === undefined && ecouleDe(actuel.arret) >= prevu.duree) quitterArret();
      } else if (!seeking && !paused && currentTime >= prevu?.voix) {
        entrerEnArret();
      }
      // Relu : l'arrêt a pu commencer ou finir à l'instant.
      const { arret, passes } = position.current;
      const entendus = mots.filter(({ debut }) => debut <= audio.current!.currentTime).length;
      // Un arrêt fixe les mots dits avant lui, même si la voix enchaîne le suivant ou s'est tue un cheveu trop tôt.
      const avant = arrets[passes - 1]?.rang ?? 0;
      const apres = arrets[passes]?.rang ?? Infinity;
      const dits = arret ? apres : Math.min(Math.max(entendus, avant), apres);
      const video = videoEnCours();
      const projetee = arret?.visible ? video : undefined;
      const enAttente = video !== undefined && (arret!.asseche || !sources.current[video]);
      setAffichage((actuel) =>
        actuel.dits === dits &&
        actuel.passes === passes &&
        actuel.projetee === projetee &&
        actuel.enAttente === enAttente
          ? actuel
          : { dits, passes, projetee, enAttente },
      );
    };

    const jouer = () => {
      const { arret } = position.current;
      if (!arret) return lancer(audio.current!);
      arret.depuis ??= performance.now();
      setSuspendue(false);
      const video = videoEnCours();
      if (!video) return;
      if (sources.current[video] && lecteur.current!.error) quitterArret();
      else projeter();
    };

    /** L'arrêt en cours attend l'ami. */
    const suspendre = (arret: NonNullable<Position["arret"]>) => {
      position.current.arret = { ...arret, ecoule: ecouleDe(arret), depuis: undefined };
      setSuspendue(true);
    };

    const arreter = () => {
      const { arret } = position.current;
      if (!arret) return audio.current!.pause();
      suspendre(arret);
      if (videoEnCours()) lecteur.current!.pause();
    };

    /** Revient au début. Toujours dans un toucher : c'est lui qui donne au lecteur le droit de jouer avec son son. */
    const recommencer = () => {
      position.current = { passes: 0 };
      placerVoix(0);
      if (!lecteur.current) return;
      chargerProchaine();
      lecteur.current.play().catch(() => {}); // interrompu aussitôt : rien ne se voit ni ne s'entend
      lecteur.current.pause();
    };

    const ecouteurs = {
      onPlay: () => {
        if (position.current.arret) {
          // Le bouton d'un casque ou de l'écran verrouillé : il reprend l'arrêt, pas la voix.
          audio.current!.pause();
          return jouer();
        }
        setSuspendue(false);
        annoncer("depart");
        caler();
      },
      onPause: () => {
        if (!position.current.arret) setSuspendue(true);
      },
      onTimeUpdate: caler,
      onSeeked: () => {
        const { calage, arret } = position.current;
        const { currentTime } = audio.current!;
        position.current.calage = undefined;
        if (calage === undefined || Math.abs(currentTime - calage) > 0.25) {
          // La voix a été déplacée de l'extérieur : les arrêts d'avant sont passés, ceux d'après sont à venir.
          if (videoEnCours()) lecteur.current!.pause();
          position.current = { passes: arrets.filter(({ voix }) => voix < currentTime).length };
          chargerProchaine();
          if (arret?.depuis !== undefined) lancer(audio.current!);
        }
        caler();
      },
      onEnded: () => {
        if (position.current.arret) return;
        if (arrets[position.current.passes]) entrerEnArret();
        else annoncer("fin");
      },
    };

    const ecouteursVideo = {
      onPlay: () => {
        const { arret } = position.current;
        if (!arret || !videoEnCours() || lecteur.current!.paused) return;
        arret.depuis ??= performance.now(); // l'écran verrouillé peut l'avoir relancée
        setSuspendue(false);
      },
      onPlaying: () => {
        if (!videoEnCours()) return;
        Object.assign(position.current.arret!, { visible: true, asseche: false });
        caler();
      },
      onWaiting: () => {
        // Seulement si elle se joue depuis le serveur : la vidéo est l'heure de l'arrêt, tout attend avec elle.
        if (!videoEnCours() || !sources.current[videoEnCours()!]) return;
        position.current.arret!.asseche = true;
        caler();
      },
      onPause: () => {
        const { paused, ended } = lecteur.current!;
        // Un appel ou un changement d'application : le téléphone l'arrête sans passer par la page.
        if (videoEnCours() && paused && !ended) suspendre(position.current.arret!);
      },
      onEnded: () => {
        if (!videoEnCours() || !lecteur.current!.ended) return;
        quitterArret();
        caler();
      },
      onError: () => {
        // Une vidéo qui n'arrive pas ne retient pas la lettre.
        if (!videoEnCours() || position.current.arret!.depuis === undefined) return;
        quitterArret();
        caler();
      },
    };
    return { caler, approvisionner, jouer, arreter, recommencer, ecouteurs, ecouteursVideo };
  }, [audio, lecteur, mots, arrets, annoncer, figer]);

  const { caler, approvisionner } = gestes;
  useEffect(() => {
    sources.current = arrives;
    approvisionner();
  }, [arrives, approvisionner]);

  // La voix annonce sa position quatre fois par seconde, un silence n'annonce rien : on relit à chaque dessin.
  const avance = enLecture && !suspendue;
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

  return { ...affichage, suspendue, ...gestes };
}
