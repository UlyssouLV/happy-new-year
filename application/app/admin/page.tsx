import { Deconnexion } from "@/composants/connexion";
import { EtatEnvoi, EtatLettre } from "@/composants/etat";
import { FicheAmi } from "@/composants/fiche-ami";
import { LiaisonWhatsApp } from "@/composants/liaison-whatsapp";
import { listerAmis } from "@/lib/amis";
import { heureCourte } from "@/lib/horloge";
import { lireVersion } from "@/lib/mises-a-jour";
import { exigerAdministrateur } from "@/lib/session";
import { lireWhatsApp } from "@/lib/whatsapp";

export default async function Tableau() {
  await exigerAdministrateur();
  const amis = listerAmis();
  const enLigne = lireVersion();
  return (
    <>
      <header>
        <h1>Les lettres</h1>
        <Deconnexion />
      </header>
      <LiaisonWhatsApp {...await lireWhatsApp()} />
      {amis.length === 0 ? (
        <p>Aucun ami pour l’instant.</p>
      ) : (
        <div className="defilement">
          <table>
            <thead>
              <tr>
                <th>Prénom</th>
                <th>Numéro</th>
                <th>Heure d’envoi, à Paris</th>
                <th>Envoi</th>
                <th>Lettre</th>
                <th>Première ouverture</th>
              </tr>
            </thead>
            <tbody>
              {amis.map((ami) => (
                <tr key={ami.id}>
                  <td>
                    <a href={`/admin/amis/${ami.id}`}>{ami.prenom}</a>
                  </td>
                  <td>{ami.numeroAffiche}</td>
                  <td>{heureCourte(new Date(ami.prevuLe))}</td>
                  <td>
                    <EtatEnvoi ami={ami} />
                  </td>
                  <td>
                    <EtatLettre etat={ami.etat} />
                  </td>
                  <td>{ami.ouverteLe ? heureCourte(new Date(ami.ouverteLe)) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h2>Ajouter un ami</h2>
      <FicheAmi />
      {enLigne && (
        <p>
          <small>
            Version en ligne : {enLigne.version}, mise à jour le {heureCourte(new Date(enLigne.installeeLe))}
          </small>
        </p>
      )}
    </>
  );
}
