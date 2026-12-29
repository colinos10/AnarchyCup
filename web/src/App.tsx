import { createContext, useContext, useEffect, useState } from 'react';
import { NavLink, Route, Routes, useLocation, Link } from 'react-router-dom';
import { api, type Me } from './api';
import Home from './pages/Home';
import Matches from './pages/Matches';
import Standings from './pages/Standings';
import Teams from './pages/Teams';
import TeamPage from './pages/TeamPage';
import Rules from './pages/Rules';
import Profile from './pages/Profile';
import MyTeam from './pages/MyTeam';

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
  const [unread, setUnread] = useState(0);
  useEffect(() => setOpen(false), [location.pathname]);
  // Notifications non lues (invitations, scores à confirmer) : rafraîchies à chaque changement de page
  useEffect(() => {
    if (!user) { setUnread(0); return; }
    if (location.pathname === '/mon-equipe') {
      api.readNotifications().then(() => setUnread(0)).catch(() => null);
      return;
    }
    api.notifications().then((list) => setUnread(list.filter((n) => !n.read).length)).catch(() => null);
  }, [user?.discordId, location.pathname]);

  return (
    <header className="topbar">
      <div className="topbar__inner">
        <Link to="/" className="wordmark" aria-label="Anarchy Cup, accueil">
          <span className="wordmark__a">Anarchy</span>
          <span className="wordmark__b">Cup</span>
        </Link>
        <button className="menu-toggle" aria-expanded={open} aria-controls="nav" onClick={() => setOpen(!open)}>
          Menu
        </button>
        <nav id="nav" className={`nav ${open ? 'is-open' : ''}`}>
          <NavLink to="/matchs">Matchs</NavLink>
          <NavLink to="/classement">Classement</NavLink>
          <NavLink to="/equipes">Équipes</NavLink>
          <NavLink to="/reglement">Règlement</NavLink>
          {user && (
            <NavLink to="/mon-equipe" className="nav__team">
              Mon équipe
              {unread > 0 && <span className="dot" aria-label={`${unread} notification${unread > 1 ? 's' : ''} non lue${unread > 1 ? 's' : ''}`}>{unread}</span>}
            </NavLink>
          )}
          {ready && (user ? (
            <NavLink to="/profil" className="nav__me">
              {user.avatarUrl ? <img src={user.avatarUrl} alt="" width={28} height={28} /> : null}
              <span>{user.username}</span>
            </NavLink>
          ) : (
            <a className="btn btn--discord" href={loginUrl(location.pathname)}>Se connecter avec Discord</a>
          ))}
        </nav>
      </div>
    </header>
  );
}

function NotFound() {
  return (
    <section className="page narrow">
      <h1 className="page-title">Page introuvable</h1>
      <p>Cette adresse ne mène nulle part. <Link to="/">Retour à l'accueil</Link></p>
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
      <a className="skip" href="#contenu">Aller au contenu</a>
      <Header />
      <main id="contenu">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/matchs" element={<Matches />} />
          <Route path="/classement" element={<Standings />} />
          <Route path="/equipes" element={<Teams />} />
          <Route path="/equipes/:tag" element={<TeamPage />} />
          <Route path="/reglement" element={<Rules />} />
          <Route path="/profil" element={<Profile />} />
          <Route path="/mon-equipe" element={<MyTeam />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <footer className="footer">
        <p>Anarchy Cup, ligue Paladins communautaire. Les horaires sont à l'heure de Paris.</p>
      </footer>
    </SessionContext.Provider>
  );
}
