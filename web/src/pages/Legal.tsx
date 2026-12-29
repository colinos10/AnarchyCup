import { Link } from 'react-router-dom';
import { DISCLAIMER, HOSTING, DISCORD_INVITE } from '../site-config';

// ✏️ Textes légaux : à relire et compléter (adresse de l'hébergeur dans site-config.ts).

export function LegalNotice() {
  return (
    <section className="page narrow prose">
      <h1 className="page-title">Mentions légales</h1>
      <h2>Éditeur</h2>
      <p>
        Anarchy Cup est un projet communautaire non commercial, géré bénévolement. Comme le permet la loi pour la confiance
        dans l'économie numérique (article 6, III, 2) pour un éditeur non professionnel, l'identité du responsable de la
        publication a été communiquée à l'hébergeur.
      </p>
      <p>Contact : <Link to="/contact">formulaire « Contacter le staff »</Link> ou <a href={DISCORD_INVITE} target="_blank" rel="noopener noreferrer">serveur Discord de la ligue</a>.</p>
      <h2>Hébergeur</h2>
      <p>
        <a href={HOSTING.url} target="_blank" rel="noopener noreferrer">{HOSTING.name}</a>
        {HOSTING.address && <><br />{HOSTING.address}</>}
        {HOSTING.phone && <><br />{HOSTING.phone}</>}
      </p>
      <h2>Marques</h2>
      <p>{DISCLAIMER}</p>
      <p>Les noms et logos des équipes appartiennent à leurs auteurs.</p>
    </section>
  );
}

export function Privacy() {
  return (
    <section className="page narrow prose">
      <h1 className="page-title">Confidentialité</h1>
      <p>Le site ne sert qu'à faire tourner la ligue. Pas de publicité, pas d'outil de mesure d'audience, aucune revente de données.</p>
      <h2>Ce qui est enregistré</h2>
      <ul>
        <li>Ton compte Discord, quand tu te connectes : identifiant, pseudo et avatar. Le site ne voit ni ton e-mail, ni tes serveurs, ni tes messages.</li>
        <li>Ce que tu remplis dans ton profil : pseudo et ID Paladins, région, rôle, chaîne Twitch.</li>
        <li>Ton activité dans la ligue : équipe, invitations, matchs, scores déclarés et captures d'écran, annonces de recrutement, scrims et demandes au staff.</li>
      </ul>
      <h2>Cookies</h2>
      <p>
        Deux cookies techniques, indispensables à la connexion : <code>ac_oauth</code> pendant la connexion avec Discord
        (quelques minutes), puis <code>ac_session</code> qui te garde connecté 30 jours. Aucun cookie publicitaire ou de mesure
        d'audience, c'est pourquoi le site ne te demande pas ton accord.
      </p>
      <h2>Qui y a accès</h2>
      <p>
        Le profil, les équipes, les matchs et les annonces sont publics sur le site. Les demandes au staff ne sont visibles que
        par toi et les admins. Les données sont hébergées chez {HOSTING.name}.
      </p>
      <h2>Tes droits</h2>
      <p>
        Tu peux consulter, corriger ou faire supprimer tes données à tout moment : modifie ton profil, ou demande la suppression
        de ton compte via le <Link to="/contact">formulaire « Contacter le staff »</Link>. Tu peux aussi saisir la CNIL (cnil.fr).
      </p>
    </section>
  );
}
