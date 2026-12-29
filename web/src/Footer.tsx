import { Link } from 'react-router-dom';
import { COMMUNITY_LINKS, DISCLAIMER } from './site-config';

export default function Footer() {
  return (
    <footer className="footer">
      <div className="footer__inner">
        <div className="footer__brand">
          <Link to="/" className="footer__logo">
            <img src="/trophy.png" alt="" width={22} height={38} />
            <span>Anarchy <span className="gold">Cup</span></span>
          </Link>
          <p>Ligue Paladins communautaire. Les horaires sont à l'heure de Paris.</p>
        </div>
        <nav className="footer__col" aria-label="Pages du site">
          <h2>La ligue</h2>
          <ul>
            <li><Link to="/matchs">Matchs</Link></li>
            <li><Link to="/classement">Classement</Link></li>
            <li><Link to="/equipes">Équipes</Link></li>
            <li><Link to="/reglement">Règlement</Link></li>
          </ul>
        </nav>
        <nav className="footer__col" aria-label="Joueurs">
          <h2>Joueurs</h2>
          <ul>
            <li><Link to="/recrutement">Recrutement</Link></li>
            <li><Link to="/scrims">Scrims</Link></li>
            <li><Link to="/mon-equipe">Mon équipe</Link></li>
            <li><Link to="/contact">Contacter le staff</Link></li>
          </ul>
        </nav>
        <nav className="footer__col" aria-label="Communauté">
          <h2>Communauté</h2>
          <ul>
            {COMMUNITY_LINKS.map((l) => (
              <li key={l.href}><a href={l.href} target="_blank" rel="noopener noreferrer">{l.label}</a></li>
            ))}
            <li><Link to="/mentions-legales">Mentions légales</Link></li>
            <li><Link to="/confidentialite">Confidentialité</Link></li>
          </ul>
        </nav>
      </div>
      <p className="footer__disclaimer">{DISCLAIMER}</p>
    </footer>
  );
}
