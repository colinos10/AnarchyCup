import { Link } from 'react-router-dom';
import { COMMUNITY_LINKS, DISCLAIMER } from './site-config';
import { t } from './i18n';

export default function Footer() {
  return (
    <footer className="footer">
      <div className="footer__inner">
        <div className="footer__brand">
          <Link to="/" className="footer__logo">
            <img src="/trophy.png" alt="" width={22} height={38} />
            <span>Anarchy <span className="gold">Cup</span></span>
          </Link>
          <p>{t('Ligue Paladins communautaire. Les horaires sont à l\'heure de Paris.')}</p>
        </div>
        <nav className="footer__col" aria-label={t('Pages du site')}>
          <h2>{t('La ligue')}</h2>
          <ul>
            <li><Link to="/matchs">{t('Matchs')}</Link></li>
            <li><Link to="/classement">{t('Classement')}</Link></li>
            <li><Link to="/equipes">{t('Équipes')}</Link></li>
            <li><Link to="/reglement">{t('Règlement')}</Link></li>
          </ul>
        </nav>
        <nav className="footer__col" aria-label={t('Joueurs')}>
          <h2>{t('Joueurs')}</h2>
          <ul>
            <li><Link to="/recrutement">{t('Recrutement')}</Link></li>
            <li><Link to="/scrims">{t('Scrims')}</Link></li>
            <li><Link to="/mon-equipe">{t('Mon équipe')}</Link></li>
            <li><Link to="/contact">{t('Contacter le staff')}</Link></li>
          </ul>
        </nav>
        <nav className="footer__col" aria-label={t('Communauté')}>
          <h2>{t('Communauté')}</h2>
          <ul>
            {COMMUNITY_LINKS.map((l) => (
              <li key={l.href}><a href={l.href} target="_blank" rel="noopener noreferrer">{l.label}</a></li>
            ))}
            <li><Link to="/mentions-legales">{t('Mentions légales')}</Link></li>
            <li><Link to="/confidentialite">{t('Confidentialité')}</Link></li>
          </ul>
        </nav>
      </div>
      <p className="footer__disclaimer">{t(DISCLAIMER)}</p>
    </footer>
  );
}
