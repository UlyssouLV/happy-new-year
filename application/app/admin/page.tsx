import { Deconnexion } from "@/composants/connexion";
import { EtatLettre } from "@/composants/etat";
import { FicheAmi } from "@/composants/fiche-ami";
import { listerAmis } from "@/lib/amis";
import { exigerAdministrateur } from "@/lib/session";

export default async function Tableau() {
  await exigerAdministrateur();
  const amis = listerAmis();
  return (
    <>
      <header>
        <h1>Les lettres</h1>
        <Deconnexion />
      </header>
      {amis.length === 0 ? (
        <p>Aucun ami pour l’instant.</p>
      ) : (
        <div className="defilement">
          <table>
            <thead>
              <tr>
                <th>Prénom</th>
                <th>Numéro</th>
                <th>Lettre</th>
              </tr>
            </thead>
            <tbody>
              {amis.map((ami) => (
                <tr key={ami.id}>
                  <td>
                    <a href={`/admin/amis/${ami.id}`}>{ami.prenom}</a>
                  </td>
                  <td>{ami.numeroAffiche}</td>
                  <td>
                    <EtatLettre etat={ami.etat} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h2>Ajouter un ami</h2>
      <FicheAmi />
    </>
  );
}
