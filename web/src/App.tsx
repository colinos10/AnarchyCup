import { createContext, useContext, useEffect, useState } from 'react';
import { NavLink, Route, Routes, useLocation, Link } from 'react-router-dom';
import Home from './pages/Home';
import Matches from './pages/Matches';
import Standings from './pages/Standings';
import Teams from './pages/Teams';
import TeamPage from './pages/TeamPage';
import PlayerPage from './pages/PlayerPage';
import Rules from './pages/Rules';
import Profile from './pages/Profile';
import MyTeam from './pages/MyTeam';
import Recruitment from './pages/Recruitment';
import Scrims from './pages/Scrims';
import Contact from './pages/Contact';
import Admin from './pages/Admin';
import { LegalNotice, Privacy } from './pages/Legal';
import Footer from './Footer';
import { api, type Me, type NotifScope } from './api';
import { t, tn, LanguageMenu } from './i18n';

interface Session { user: Me | null; ready: boolean; setUser: (u: Me | null) => void }
const SessionContext = createContext<Session>({ user: null, ready: false, setUser: () => {} });
export const useSession = () => useContext(SessionContext);

export function loginUrl(next: string) {
  return `/auth/discord?next=${encodeURIComponent(next)}`;
}

function Header() {
  const { user, ready } = useSession();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState<Record<NotifScope, number>>({ equipe: 0, recrutement: 0, scrims: 0, contact: 0, profil: 0 });
  useEffect(() => setOpen(false), [location.pathname]);
  // Notifications non lues (invitations, scores à confirmer) : rafraîchies à chaque changement de page
  useEffect(() => {
    if (!user) { setUnread({ equipe: 0, recrutement: 0, scrims: 0, contact: 0, profil: 0 }); return; }
    const pages: Record<string, NotifScope> = { '/mon-equipe': 'equipe', '/recrutement': 'recrutement', '/scrims': 'scrims', '/contact': 'contact', '/profil': 'profil' };
    const here = pages[location.pathname] ?? null;
    api.notifications().then(async (list) => {
      const unreadList = list.filter((n) => !n.read);
      const scopeOf = (type: string): NotifScope => (type === 'contact' ? 'recrutement' : type === 'scrim' ? 'scrims' : type === 'ticket' ? 'contact' : type === 'rang' ? 'profil' : 'equipe');
      const counts: Record<NotifScope, number> = { equipe: 0, recrutement: 0, scrims: 0, contact: 0, profil: 0 };
      for (const n of unreadList) counts[scopeOf(n.type)]++;
      if (here && counts[here] > 0) {
        await api.readNotifications(here).catch(() => null);
        counts[here] = 0;
      }
      setUnread(counts);
    }).catch(() => null);
  }, [user?.discordId, location.pathname]);

  return (
    <header className="topbar">
      <div className="topbar__inner">
        <Link to="/" className="wordmark" aria-label={t('Anarchy Cup, accueil')}>
          <img className="wordmark__logo" src="/trophy.png" alt="" width={26} height={45} />
          <span className="wordmark__a">Anarchy</span>
          <span className="wordmark__b">Cup</span>
        </Link>
        <button className="menu-toggle" aria-expanded={open} aria-controls="nav" onClick={() => setOpen(!open)}>
          {t('Menu')}
        </button>
        <LanguageMenu />
        <nav id="nav" className={`nav ${open ? 'is-open' : ''}`}>
          <NavLink to="/matchs">{t('Matchs')}</NavLink>
          <NavLink to="/classement">{t('Classement')}</NavLink>
          <NavLink to="/equipes">{t('Équipes')}</NavLink>
          <NavLink to="/recrutement" className="nav__team">
            {t('Recrutement')}
            {unread.recrutement > 0 && <span className="dot" aria-label={tn(unread.recrutement, '{n} réponse à tes annonces', '{n} réponses à tes annonces')}>{unread.recrutement}</span>}
          </NavLink>
          <NavLink to="/scrims" className="nav__team">
            {t('Scrims')}
            {unread.scrims > 0 && <span className="dot" aria-label={tn(unread.scrims, '{n} nouvelle sur tes scrims', '{n} nouvelles sur tes scrims')}>{unread.scrims}</span>}
          </NavLink>
          <NavLink to="/reglement">{t('Règlement')}</NavLink>
          {user && (
            <NavLink to="/mon-equipe" className="nav__team">
              {t('Mon équipe')}
              {unread.equipe > 0 && <span className="dot" aria-label={tn(unread.equipe, '{n} notification non lue', '{n} notifications non lues')}>{unread.equipe}</span>}
            </NavLink>
          )}
          {user?.isAdmin && <NavLink to="/admin" className="nav__admin">{t('Admin')}</NavLink>}
          {ready && (user ? (
            <NavLink to="/profil" className="nav__me">
              {user.avatarUrl ? <img src={user.avatarUrl} alt="" width={28} height={28} /> : null}
              <span>{user.username}</span>
              {unread.contact + unread.profil > 0 && <span className="dot" aria-label={t('Réponse du staff à ta demande')}>{unread.contact + unread.profil}</span>}
            </NavLink>
          ) : (
            <a className="btn btn--discord" href={loginUrl(location.pathname)}>{t('Se connecter avec Discord')}</a>
          ))}
        </nav>
      </div>
    </header>
  );
}

function NotFound() {
  return (
    <section className="page narrow">
      <h1 className="page-title">{t('Page introuvable')}</h1>
      <p>{t('Cette adresse ne mène nulle part.')} <Link to="/">{t('Retour à l\'accueil')}</Link></p>
    </section>
  );
}

export default function App() {
  const [user, setUser] = useState<Me | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    api.me().then((r) => setUser(r.user)).catch(() => setUser(null)).finally(() => setReady(true));
  }, []);

  return (
    <SessionContext.Provider value={{ user, ready, setUser }}>
      <a className="skip" href="#contenu">{t('Aller au contenu')}</a>
      <Header />
      <main id="contenu">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/matchs" element={<Matches />} />
          <Route path="/classement" element={<Standings />} />
          <Route path="/equipes" element={<Teams />} />
          <Route path="/equipes/:tag" element={<TeamPage />} />
          <Route path="/joueurs/:id" element={<PlayerPage />} />
          <Route path="/reglement" element={<Rules />} />
          <Route path="/profil" element={<Profile />} />
          <Route path="/mon-equipe" element={<MyTeam />} />
          <Route path="/recrutement" element={<Recruitment />} />
          <Route path="/scrims" element={<Scrims />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/mentions-legales" element={<LegalNotice />} />
          <Route path="/confidentialite" element={<Privacy />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <Footer />
    </SessionContext.Provider>
  );
}
