// ✏️ Règlement de l'Anarchy Cup : ce texte est un point de départ, à adapter librement.
import { t } from '../i18n';
// Chaque section = un titre + des paragraphes ou des listes.

const SECTIONS: { title: string; body: (string | string[])[] }[] = [
  {
    title: 'Esprit de la ligue',
    body: [
      'L\'Anarchy Cup est une ligue Paladins communautaire. Fair-play et respect de tous, adversaires, coéquipiers, casters et admins, sont la base : un comportement toxique peut être sanctionné.',
      'Les admins tranchent les litiges. Leurs décisions sont définitives.'
    ]
  },
  {
    title: 'Équipes et joueurs',
    body: [[
      'Chaque joueur se connecte avec Discord et renseigne son pseudo et son ID Paladins dans son profil.',
      'Une équipe compte 5 titulaires et jusqu\'à 2 remplaçants, soit 7 joueurs au maximum.',
      'Un joueur ne peut être que dans une seule équipe par saison.',
      'Le capitaine représente l\'équipe : il fait le check-in et déclare les résultats.',
      'Rejoindre le serveur Discord de la ligue est obligatoire.'
    ]]
  },
  {
    title: 'Déroulement d\'une saison',
    body: [[
      'Matchs de placement en Bo1 pour répartir les nouvelles équipes dans les divisions.',
      'Phase de division : chaque équipe affronte une fois toutes les équipes de sa division, en Bo3.',
      'Playoffs : les 4 premiers de chaque division, demi-finales en Bo3 et finale en Bo5.',
      'Barrages et montées-descentes entre divisions, d\'après le classement de la phase de division.'
    ]]
  },
  {
    title: 'Classement',
    body: [
      'Une victoire rapporte 3 points, une défaite ou un forfait 0 (un forfait est enregistré 0-2 en Bo3).',
      'En cas d\'égalité de points, on départage dans cet ordre : confrontation directe, différence de manches, différence de points de capture, puis Bo1 d\'appui ou tirage au sort.'
    ]
  },
  {
    title: 'Jour de match',
    body: [[
      'La veille, le bot ouvre un fil privé pour le match sur Discord, avec les joueurs des deux équipes.',
      'Check-in : le capitaine clique sur « Je suis là » entre 30 et 15 minutes avant l\'heure du match. Une équipe absente au check-in peut être déclarée forfait par les admins.',
      'Avant chaque manche, un capitaine lance /tirage dans le fil : le bot tire une carte Siège (jamais deux fois la même dans une série), bannit 2 champions et désigne l\'équipe qui bannit en premier. En manche 1 c\'est au hasard, ensuite c\'est le perdant de la manche précédente.',
      'Après chaque manche, un capitaine clique sur l\'équipe gagnante et indique les points de capture du perdant : ils servent au départage du classement.',
      'Pas de stream ? Le bouton « Mon lien POV » du fil donne à chaque joueur un lien de partage d\'écran pour les casters.'
    ]]
  },
  {
    title: 'Déclarer un résultat',
    body: [
      'Après le match, le capitaine de l\'équipe gagnante déclare le score avec la commande /resultat sur Discord ou sur la page « Mon équipe » du site, avec une capture de l\'écran de fin de chaque manche.',
      'Le capitaine adverse confirme ou conteste. En cas de désaccord, les admins tranchent.',
      'Deux forfaits dans la saison entraînent l\'exclusion de l\'équipe.'
    ]
  }
];

export default function Rules() {
  return (
    <section className="page narrow prose">
      <h1 className="page-title">{t('Règlement')}</h1>
      {SECTIONS.map((s) => (
        <section key={s.title}>
          <h2>{t(s.title)}</h2>
          {s.body.map((b, i) => Array.isArray(b)
            ? <ul key={i}>{b.map((li) => <li key={li}>{t(li)}</li>)}</ul>
            : <p key={i}>{t(b)}</p>)}
        </section>
      ))}
    </section>
  );
}
