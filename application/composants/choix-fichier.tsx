export const PHOTOS = "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif";
export const VIDEOS = "video/*,.mov,.mp4,.m4v,.webm,.mkv";

type Props = { libelle: string; formats: string; occupe: boolean; choisir: (fichier: File) => void };

export function ChoixFichier({ libelle, formats, occupe, choisir }: Props) {
  return (
    <label>
      {libelle}
      <input
        type="file"
        accept={formats}
        disabled={occupe}
        onChange={({ target }) => {
          const fichier = target.files?.[0];
          if (fichier) choisir(fichier);
          target.value = ""; // pour pouvoir redonner le même fichier après un échec
        }}
      />
    </label>
  );
}
