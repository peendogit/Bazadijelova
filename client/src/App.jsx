import ObavijestiOtpada, { useBrojeviOtpada } from "./components/ObavijestiOtpada.jsx";
import Tockovi from './pages/Tockovi.jsx';
import Vozila from './pages/Vozila.jsx';
import { usePolozaj } from "./povratak.js";
import { Routes, Route, Navigate, useLocation, Link } from 'react-router-dom';
import { useApp } from './store.jsx';
import Zaglavlje from './components/Zaglavlje.jsx';
import Pocetna from './pages/Pocetna.jsx';
import Marke from './pages/Marke.jsx';
import Marka from './pages/Marka.jsx';
import Generacija from './pages/Generacija.jsx';
import Dijelovi from './pages/Dijelovi.jsx';
import Dio from './pages/Dio.jsx';
import { Otpadi, Otpad } from './pages/Otpadi.jsx';
import Korpa from './pages/Korpa.jsx';
import Sacuvano from './pages/Sacuvano.jsx';
import { Prijava, Registracija } from './pages/Prijava.jsx';
import { Trazim, Zahtjev } from './pages/Trazim.jsx';
import Ocjena from './pages/Ocjena.jsx';
import ZaOtpade from './pages/ZaOtpade.jsx';
import { SRBIJA } from './api.js';
import { lazy, Suspense } from 'react';
import { Ucitavanje } from './components/Zajednicko.jsx';

// Panel otpada, admin i nalog učitavaju se tek kad se otvore, pa kupac ne preuzima njihov kod.
// Ako je u međuvremenu objavljena nova verzija i stari dio više ne postoji, stranica se jednom osvježi.
function lijeno(uvoz) {
  return lazy(() => uvoz().then((m) => {
    try { sessionStorage.removeItem('bd-osvjezeno'); } catch { /* nije dostupno */ }
    return m;
  }, (e) => {
    let vec = false;
    try { vec = sessionStorage.getItem('bd-osvjezeno') === '1'; sessionStorage.setItem('bd-osvjezeno', '1'); } catch { vec = true; }
    if (!vec) { location.reload(); return new Promise(() => {}); }
    throw e;
  }));
}
const MojNalog = lijeno(() => import('./pages/MojNalog.jsx'));
const Panel = lijeno(() => import('./pages/Panel.jsx'));
const Admin = lijeno(() => import('./pages/Admin.jsx'));

function Zasticeno({ uloge, children }) {
  const { korisnik, ucitan } = useApp();
  const loc = useLocation();
  if (!ucitan) return null;
  if (!korisnik) return <Navigate to={`/prijava?nazad=${encodeURIComponent(loc.pathname)}`} replace />;
  if (uloge && !uloge.includes(korisnik.uloga)) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  const { poruka, korisnik } = useApp();
  const [brojevi, osvjeziBrojeve] = useBrojeviOtpada(korisnik);
  const { pathname } = useLocation();
  usePolozaj();

  return (
    <>
      <Zaglavlje />
      <main className="sadrzaj">
        {(["/", "/dijelovi", "/vozila"].includes(pathname) || pathname.startsWith("/tockovi")) && <nav className="ponuda-tab" aria-label="Ponuda">
          <Link aria-current={(pathname === "/" || pathname === "/dijelovi") ? "page" : undefined} to="/dijelovi">Dijelovi</Link>
          <Link aria-current={pathname === "/vozila" ? "page" : undefined} to="/vozila">Vozila</Link>
          <Link aria-current={pathname.startsWith("/tockovi") ? "page" : undefined} to="/tockovi/felne">Točkovi</Link>
        </nav>}
        <Suspense fallback={<Ucitavanje />}>
        <Routes>
          <Route path="/tockovi/:vrsta?" element={<Tockovi />} />
          <Route path="/vozila" element={<Vozila />} />
          <Route path="/vozila/:id" element={<Vozila />} />
          <Route path="/" element={<Pocetna />} />
          <Route path="/marke" element={<Marke />} />
          <Route path="/marka/:slug" element={<Marka />} />
          <Route path="/generacija/:id" element={<Generacija />} />
          <Route path="/dijelovi" element={<Dijelovi />} />
          <Route path="/dio/:id" element={<Dio />} />
          <Route path="/otpadi" element={<Otpadi />} />
          <Route path="/otpad/:slug" element={<Otpad />} />
          <Route path="/korpa" element={<Korpa />} />
          <Route path="/sacuvano" element={<Sacuvano />} />
          <Route path="/trazim" element={<Trazim />} />
          <Route path="/zahtjev/:token" element={<Zahtjev />} />
          <Route path="/ocjena/:token" element={<Ocjena />} />
          <Route path="/za-otpade" element={<ZaOtpade />} />
          <Route path="/prijava" element={<Prijava />} />
          <Route path="/registracija" element={<Registracija />} />
          <Route path="/moj-nalog" element={<Zasticeno><MojNalog /></Zasticeno>} />
          <Route path="/panel/*" element={<Zasticeno uloge={['otpad']}><Panel key={korisnik?.id} brojevi={brojevi} osvjeziBrojeve={osvjeziBrojeve} /></Zasticeno>} />
          <Route path="/admin" element={<Zasticeno uloge={['admin']}><Admin /></Zasticeno>} />
          <Route path="*" element={<div className="kartica kartica-tijelo prazno-stanje"><h2>Stranica ne postoji</h2><Link to="/">Na početnu</Link></div>} />
        </Routes>
        </Suspense>
      </main>
      <footer className="podnozje">
        <div><Link to="/otpadi">Otpadi</Link><Link to="/trazim">Tražim dio</Link><Link to="/za-otpade">Prodajete dijelove?</Link></div>
        <div style={{ marginTop: 6 }}>
          © {new Date().getFullYear()} {SRBIJA ? <>bazadelova.com · <a href="https://bazadijelova.com">BiH</a></> : <>bazadijelova.com · <a href="https://bazadelova.com">Srbija</a></>}
        </div>
      </footer>
      <ObavijestiOtpada brojevi={brojevi} />
      {poruka && <div className="obavijest">{poruka}</div>}
    </>
  );
}
