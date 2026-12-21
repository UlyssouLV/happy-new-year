/**
 * Un travailleur à part, qui écrit un fichier sur le disque réservé au site. Safari n'a longtemps permis d'y écrire que
 * d'ici : la page elle-même ne le peut que depuis iOS 26. Chaque message reçoit une réponse, vide si tout va bien.
 */
export type Ordre =
  | { faire: "ouvrir"; fichier: string }
  | { faire: "ecrire"; morceau: Uint8Array<ArrayBuffer>; debut: number }
  | { faire: "fermer" };

type Acces = {
  write(morceau: Uint8Array<ArrayBuffer>, options: { at: number }): number;
  truncate(taille: number): void | Promise<void>;
  flush(): void | Promise<void>;
  close(): void | Promise<void>;
};

let acces: Acces;

async function obeir(ordre: Ordre) {
  if (ordre.faire === "ouvrir") {
    const disque = await navigator.storage.getDirectory();
    const fichier = await disque.getFileHandle(ordre.fichier, { create: true });
    acces = await (fichier as unknown as { createSyncAccessHandle(): Promise<Acces> }).createSyncAccessHandle();
    await acces.truncate(0);
  } else if (ordre.faire === "ecrire") {
    const { morceau, debut } = ordre;
    if (acces.write(morceau, { at: debut }) !== morceau.length) throw new Error("Le disque est plein.");
  } else {
    await acces.flush();
    await acces.close();
  }
}

self.onmessage = async ({ data }: MessageEvent<Ordre>) => {
  const erreur = await obeir(data).then(
    () => "",
    (raison) => String(raison) || "échec",
  );
  self.postMessage(erreur);
};
