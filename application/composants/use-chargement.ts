import { useCallback, useEffect, useState } from "react";
import { resteAvantOuverture } from "@/lib/chargement";
import type { Chronologie } from "@/lib/chronologie";
import type { LettreLue } from "@/lib/lettres";
import { garderEnMemoire, garderSurDisque, nettoyerDisque } from "./telechargement";

/** Le temps d'insister sans rien recevoir : l'ami peut ensuite relancer la voix lui-même. */
const PATIENCE_VOIX = 3_000;
/** Un souvenir ne se relance pas : la lettre attend le réseau, et ne s'ouvre sans lui que si le serveur ne peut pas le donner. */
const INSISTANCE_SOUVENIR = { patience: 30_000, attendreReseau: true };
/** Le débit se mesure sur les dernières secondes, et ne vaut rien avant les premières. */
const FENETRE_DEBIT = 10_000;
const MESURE_MINIMALE = 2_000;
/** Dans le cachet, la part de la voix et des images quand la lettre a aussi des vidéos. */
const PART_SOCLE = 0.3;

type Chargement = {
  /** L'adresse locale de la voix, une fois entière. */
  voix?: string;
  echec: boolean;
  /** Où lire chaque image et chaque vidéo arrivée, par nom de fichier. */
  arrives: Record<string, string>;
  /** La lecture est garantie sans coupure. Une fois acquis, ne se reprend pas. */
  ouvrable: boolean;
  /** De 0 à 1 : ce qui est fait de ce qu'il faut avant d'ouvrir. */
  rempli: number;
};
const RIEN: Chargement = { echec: false, arrives: {}, ouvrable: false, rempli: 0 };

/**
 * Charge la lettre dès l'arrivée sur la page : la voix et les images en entier, puis les vidéos une à une, dans l'ordre
 * où elles se jouent. Les vidéos continuent d'arriver pendant la lecture.
 */
export function useChargement(lettre: LettreLue, adresse: string, chronologie: Chronologie) {
  const [chargement, setChargement] = useState(RIEN);
  const [essai, setEssai] = useState(0);
  const contenu = JSON.stringify(lettre); // relue du serveur, une lettre identique ne se recharge pas

  useEffect(() => {
    const abandon = new AbortController();
    const { signal } = abandon;
    const locales: string[] = [];
    let mesure: ReturnType<typeof setInterval> | undefined;

    const noter = (changer: (actuel: Chargement) => Partial<Chargement>) => {
      if (!signal.aborted) setChargement((actuel) => ({ ...actuel, ...changer(actuel) }));
    };
    const remplir = (part: number) =>
      noter(({ rempli }) => ({ rempli: Math.max(rempli, Math.round(part * 100) / 100) }));
    /** Garde une adresse locale jusqu'au départ de la page. */
    const retenir = (locale: string) => {
      if (locale.startsWith("blob:")) locales.push(locale);
      if (signal.aborted) liberer();
      return locale;
    };
    const liberer = () => locales.splice(0).forEach((locale) => URL.revokeObjectURL(locale));

    async function chargerSocle() {
      const parts = new Array<number>(1 + lettre.images.length).fill(0);
      const avancer = (rang: number, part: number) => {
        parts[rang] = part;
        const socle = parts.reduce((somme, une) => somme + une, 0) / parts.length;
        remplir(socle * (lettre.videos.length ? PART_SOCLE : 1));
      };
      const images = lettre.images.map(async ({ fichier }, rang) => {
        try {
          const source = `${adresse}/images/${fichier}`;
          const locale = retenir(
            await garderEnMemoire(source, { abandon: signal, ...INSISTANCE_SOUVENIR, parPlages: false }),
          );
          await Object.assign(new Image(), { src: locale }).decode();
          noter(({ arrives }) => ({ arrives: { ...arrives, [fichier]: locale } }));
        } catch {
          // Le serveur ne l'a pas, ou elle est illisible : elle ne retient pas la lettre.
        }
        avancer(1 + rang, 1);
      });
      const voix = retenir(
        await garderEnMemoire(`${adresse}/voix?fichier=${lettre.fichierVoix}`, {
          ...{ abandon: signal, patience: PATIENCE_VOIX, parPlages: true },
          avancer: (part) => avancer(0, part),
        }),
      );
      noter(() => ({ voix }));
      avancer(0, 1);
      await Promise.all(images);
    }

    async function chargerVideos() {
      if (signal.aborted) return;
      const recus = new Map<string, number>();
      const tailles = new Map(lettre.videos.map(({ fichier, taille }) => [fichier, taille]));
      const debut = performance.now();
      let arrivages: { quand: number; octets: number }[] = [];
      const debit = () => {
        const maintenant = performance.now();
        const depuis = Math.max(debut, maintenant - FENETRE_DEBIT);
        arrivages = arrivages.filter(({ quand }) => quand >= depuis);
        if (maintenant - debut < MESURE_MINIMALE) return 0;
        return arrivages.reduce((somme, { octets }) => somme + octets, 0) / ((maintenant - depuis) / 1000);
      };
      const juger = () => {
        const manque = resteAvantOuverture(
          chronologie,
          (fichier) => Math.max(0, tailles.get(fichier)! - (recus.get(fichier) ?? 0)),
          debit(),
        );
        if (manque === 0) return ouvrir();
        const recu = [...recus.values()].reduce((somme, octets) => somme + octets, 0);
        remplir(PART_SOCLE + (1 - PART_SOCLE) * (recu / (recu + manque)));
      };
      const ouvrir = () => {
        clearInterval(mesure);
        noter(() => ({ ouvrable: true, rempli: 1 }));
      };
      mesure = setInterval(juger, 250);

      await nettoyerDisque(lettre.videos.map(({ fichier }) => fichier)).catch(() => {});
      for (const video of lettre.videos) {
        const { fichier } = video;
        const source = `${adresse}/videos/${fichier}`;
        // Une vidéo que le serveur ne peut pas donner ne retient pas la lettre : le lecteur la redemandera à son heure.
        const locale = await garderSurDisque(source, video, {
          ...{ abandon: signal, ...INSISTANCE_SOUVENIR },
          avancer: (recu, reseau) => {
            recus.set(fichier, recu);
            if (reseau) arrivages.push({ quand: performance.now(), octets: reseau });
          },
        }).catch(() => source);
        if (signal.aborted) return void (locale !== source && URL.revokeObjectURL(locale));
        recus.set(fichier, tailles.get(fichier)!);
        retenir(locale);
        noter(({ arrives }) => ({ arrives: { ...arrives, [fichier]: locale } }));
      }
      ouvrir();
    }

    setChargement(RIEN);
    chargerSocle().then(chargerVideos, () => noter(() => ({ echec: true })));
    return () => {
      abandon.abort();
      clearInterval(mesure);
      liberer();
    };
    // `contenu` dit tout de la lettre et de sa chronologie.
  }, [contenu, adresse, essai]);

  return {
    ...chargement,
    recharger: useCallback(() => {
      setChargement(RIEN); // dès le toucher : l'échec d'avant ne se revoit pas
      setEssai((actuel) => actuel + 1);
    }, []),
    /** Le navigateur n'a pas su lire le son reçu. */
    refuserVoix: useCallback(
      () => setChargement((actuel) => ({ ...actuel, voix: undefined, echec: true, ouvrable: false })),
      [],
    ),
  };
}
