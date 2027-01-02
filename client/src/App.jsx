import {useMemo} from 'react';
import {Memorija} from './pamcenje.js';
import PorukeNabavke from "./components/PorukeNabavke.jsx";
import ObavijestiOtpada, { useBrojeviOtpada } from "./components/ObavijestiOtpada.jsx";
const Smjena=lijeno('Smjena',()=>import('./pages/panel/Smjena.jsx'));
const Tockovi = lijeno('Tockovi', () => import('./pages/Tockovi.jsx'));
const Vozila = lijeno('Vozila', () => import('./pages/Vozila.jsx'));
import { usePolozaj } from "./povratak.js";
import { Routes, Route, Navigate, useLocation, Link } from 'react-router-dom';
import { useApp } from './store.jsx';
import Zaglavlje from './components/Zaglavlje.jsx';
import Pocetna from './pages/Pocetna.jsx';
const Marke = lijeno('Marke', () => import('./pages/Marke.jsx'));
const Marka = lijeno('Marka', () => import('./pages/Marka.jsx'));
const Generacija = lijeno('Generacija', () => import('./pages/Generacija.jsx'));
import Dijelovi from './pages/Dijelovi.jsx';
const Dio = lijeno('Dio', () => import('./pages/Dio.jsx'));
const Otpadi = lijeno('Otpadi', () => import('./pages/Otpadi.jsx').then(m=>({default:m.Otpadi})));
const Otpad = lijeno('Otpad', () => import('./pages/Otpadi.jsx').then(m=>({default:m.Otpad})));
const Korpa = lijeno('Korpa', () => import('./pages/Korpa.jsx'));
const Sacuvano = lijeno('Sacuvano', () => import('./pages/Sacuvano.jsx'));
const Prijava = lijeno('Prijava', () => import('./pages/Prijava.jsx').then(m=>({default:m.Prijava})));
const Registracija = lijeno('Registracija', () => import('./pages/Prijava.jsx').then(m=>({default:m.Registracija})));
const Trazim = lijeno('Trazim', () => import('./pages/Trazim.jsx').then(m=>({default:m.Trazim})));
const Zahtjev = lijeno('Zahtjev', () => import('./pages/Trazim.jsx').then(m=>({default:m.Zahtjev})));
const Ocjena = lijeno('Ocjena', () => import('./pages/Ocjena.jsx'));
const ZaOtpade = lijeno('ZaOtpade', () => import('./pages/ZaOtpade.jsx'));
import { SRBIJA } from './api.js';
import { Suspense } from 'react';
import { lijeno } from './lijeno.js';
import { Ucitavanje } from './components/Zajednicko.jsx';

// Panel otpada, admin i nalog učitavaju se tek kad se otvore, pa kupac ne preuzima njihov kod.
const MojNalog = lijeno('MojNalog', () => import('./pages/MojNalog.jsx'));
const Panel = lijeno('Panel', () => import('./pages/Panel.jsx'));
const Admin = lijeno('Admin', () => import('./pages/Admin.jsx'));

function Zasticeno({ uloge, children }) {
  const { korisnik, ucitan } = useApp();
  const loc = useLocation();
  if (!ucitan) return null;
  if (!korisnik) return <Navigate to={`/prijava?nazad=${encodeURIComponent(loc.pathname+loc.search)}`} replace />;
  if (uloge && !uloge.includes(korisnik.uloga)) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  const { poruka, korisnik } = useApp();
  const [brojevi, osvjeziBrojeve] = useBrojeviOtpada(korisnik);
  const { pathname } = useLocation();
  const memorija=useMemo(()=>new Map(),[korisnik]);
  usePolozaj(memorija);

  return (
    <Memorija.Provider value={memorija}>
    <PorukeNabavke korisnik={korisnik}>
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
          <Route path="/smjena" element={<Smjena/>}/>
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
    </PorukeNabavke>
    </Memorija.Provider>
  );
}
