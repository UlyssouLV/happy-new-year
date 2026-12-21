/** Une mise à jour automatique a échoué : l'ancienne version reste en ligne. */
export function AlerteMiseAJour({ version }: { version: string }) {
  return (
    <div className="avertissement" role="alert">
      <p>
        <strong>L’installation de la version {version} a échoué.</strong> L’ancienne version reste en ligne. Le serveur
        réessaie toutes les heures ; pour ne pas attendre, livre-la à la main avec <code>./scripts/livrer.sh</code>.
      </p>
    </div>
  );
}
