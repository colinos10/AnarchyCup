// ✏️ Liens et textes de la ligue affichés sur le site : à modifier librement.

export const COMMUNITY_LINKS = [
  { label: 'Discord', href: 'https://discord.gg/yjC7cuWFFK', icon: 'discord' as const },
  { label: 'Twitch', href: 'https://www.twitch.tv/unesombreanarchie', icon: 'twitch' as const }
];

export const DISCORD_INVITE = COMMUNITY_LINKS[0].href;

export const DISCLAIMER =
  'Anarchy Cup est un projet communautaire non officiel, sans lien avec Hi-Rez Studios ni Evil Mojo Games. Paladins est une marque de Hi-Rez Studios.';

// Hébergeur du site (obligatoire dans les mentions légales). Complète l'adresse et le téléphone
// avec ceux qu'ecloudserv indique dans ses propres mentions légales.
export const HOSTING = {
  name: 'ecloudserv',
  url: 'https://ecloudserv.fr',
  address: '',
  phone: ''
};
