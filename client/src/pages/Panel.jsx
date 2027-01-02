import {Aktivnost} from './panel/Pisanje.jsx';
import NovePonude, { PregledNabavki } from './panel/NovePonude.jsx';
// Panel otpada: pregled, dijelovi, narudžbe, upiti, uvoz zaliha, profil
import { prikaziDatum } from '../datum.mjs';
import { Suspense, useEffect, useLayoutEffect, useState, useCallback, useRef } from 'react';
import { useLocation, NavLink, Routes, Route, Link } from 'react-router-dom';
import { api, prije } from '../api.js';
import { useApp } from '../store.jsx';
import { Ucitavanje } from '../components/Zajednicko.jsx';
import { lijeno } from '../lijeno.js';
import * as I from '../components/Ikone.jsx';

// Svaki tab panela je u svom fajlu (pages/panel/) i preuzima se tek kad se otvori.
const Radnici=lijeno('Radnici',()=>import('./panel/Radnici.jsx'));
const PanelDijelovi = lijeno('PanelDijelovi', () => import('./panel/Dijelovi.jsx'));
const PanelNarudzbe = lijeno('PanelNarudzbe', () => import('./panel/Narudzbe.jsx'));
const PanelUpiti = lijeno('PanelUpiti', () => import('./panel/Upiti.jsx'));
const PanelUvoz = lijeno('PanelUvoz', () => import('./panel/Uvoz.jsx'));
const PanelZahtjevi = lijeno('PanelZahtjevi', () => import('./panel/Zahtjevi.jsx'));
const StranicaPosta = lijeno('StranicaPosta', () => import('./panel/Posta.jsx'));
const PanelProfil = lijeno('PanelProfil', () => import('./panel/Profil.jsx'));
const Pametna = lijeno('Pametna', () => import('./panel/Pametna.jsx'));
const PanelPotraznja = lijeno('PanelPotraznja', () => import('./panel/Potraznja.jsx'));
const MojNalog = lijeno('MojNalog', () => import('./MojNalog.jsx'));
const Uparivanje = lijeno('Uparivanje', () => import('./Uparivanje.jsx'));

export default function Panel({ brojevi, osvjeziBrojeve }) {
  const { korisnik } = useApp();
  const { pathname } = useLocation();
  const tabovi = useRef(null);
  const [profil, setProfil] = useState(null);
  const osvjezi = useCallback(() => api('/moj-otpad/profil').then(setProfil).catch(() => {}), []);
  useEffect(() => { osvjezi(); }, [osvjezi]);
  useEffect(()=>{
    if(!korisnik.radnik)return;
    let zadnje='',vrijeme=0;
    function pisem(e){
      const posao=e.target.closest('[data-posao]')?.dataset;
      if(!posao)return;
      const kljuc=posao.posao+posao.broj;
      if(zadnje===kljuc&&Date.now()-vrijeme<12000)return;
      vrijeme=Date.now();zadnje=kljuc;
      api('/tim/pisem',{metoda:'POST',tijelo:{vrsta:posao.posao,broj:posao.broj}}).catch(()=>{});
    }
    document.addEventListener('input',pisem);
    return ()=>document.removeEventListener('input',pisem);
  },[korisnik]);
  const nakonObrade = () => { osvjeziBrojeve(); osvjezi(); };
  const s = { ...profil?.statistika, ...brojevi };
  useLayoutEffect(() => {
    const traka = tabovi.current;
    const tab = traka?.querySelector("a.active");
    if (!tab) return;
    const okvir = traka.getBoundingClientRect();
    const red = tab.getBoundingClientRect();
    if (red.left < okvir.left || red.right > okvir.right) {
      traka.scrollLeft += red.left - okvir.left - (okvir.width - red.width) / 2;
    }
  }, [pathname, !!profil, s.novih_narudzbi, s.novih_upita]);
  if (!profil) return <Ucitavanje />;
  const prati=/^\/panel\/(upiti|nabavka|zahtjevi)$/.test(pathname);
  if(korisnik.radnik){
    const smije=p=>korisnik.prava.includes(p);
    return <>
      <div className="traka"><strong>{profil.naziv} · {korisnik.ime} · {korisnik.funkcija}</strong>
        {korisnik.minuta&&<button className="dugme obrub malo" onClick={async()=>{
          await api('/auth/odjava',{metoda:'POST'});location.replace('/smjena');
        }}>Promijeni radnika</button>}</div>
      <nav className="panel-tabovi" ref={tabovi}>
        <NavLink to="/panel" end>Poslovi</NavLink>
        {smije('upiti')&&<NavLink to="/panel/upiti">Upiti ({s.novih_upita||0})</NavLink>}
        {smije('nabavka')&&<NavLink to="/panel/nabavka">Nabavka <NovePonude/></NavLink>}
        {smije('narudzbe')&&<NavLink to="/panel/narudzbe">Narudžbe ({s.novih_narudzbi||0})</NavLink>}
        {smije('zahtjevi')&&<NavLink to="/panel/zahtjevi">Tražim dio</NavLink>}
      </nav>
      <Aktivnost ukljuceno={prati}><Suspense fallback={<Ucitavanje/>}><Routes>
        {smije('upiti')&&<Route path="upiti" element={<PanelUpiti onPromjena={nakonObrade}/>}/>}
        {smije('narudzbe')&&<Route path="narudzbe" element={<PanelNarudzbe onPromjena={nakonObrade}/>}/>}
        {smije('nabavka')&&<Route path="nabavka" element={<Pametna prodavac/>}/>}
        {smije('zahtjevi')&&<Route path="zahtjevi" element={<PanelZahtjevi/>}/>}
        <Route path="*" element={<Radnici/>}/>
      </Routes></Suspense></Aktivnost>
    </>;
  }

  return (
    <>
      <div className="traka">
        <h1 style={{ margin: 0 }}>{profil.naziv}</h1>
        {profil.odobren && <Link to={`/otpad/${profil.slug}`} className="dugme obrub malo">Javna stranica →</Link>}
      </div>
      {!profil.odobren && <div className="info">Otpad čeka odobrenje. Dijelovi će kupcima biti vidljivi nakon odobrenja.</div>}
      {profil.odobren && <ZivoStanje zivo={profil.zivo} izvor={profil.izvor} />}
      <nav ref={tabovi} className="panel-tabovi">
        <NavLink to="/panel" end>Pregled</NavLink>
        <NavLink to="/panel/dijelovi">Dijelovi</NavLink>
        <NavLink to="/panel/narudzbe">Primljene narudžbe{s.novih_narudzbi ? ` (${s.novih_narudzbi})` : ''}</NavLink>
        {korisnik.provjera === "odobren" && <NavLink to="/panel/kupovine">Moje kupovine</NavLink>}
        <NavLink to="/panel/upiti">Upiti{s.novih_upita ? ` (${s.novih_upita})` : ''}</NavLink>
        {profil.odobren && <NavLink to="/panel/nabavka">Nabavka{pathname!=='/panel/nabavka'&&<NovePonude/>}</NavLink>}
        <NavLink to="/panel/zahtjevi">Tražim dio</NavLink>
        <NavLink to="/panel/potraznja">Potražnja</NavLink>
        <NavLink to="/panel/posta">Brza pošta</NavLink>
        <NavLink to="/panel/uvoz">Sinhronizacija</NavLink>
        <NavLink to="/panel/uparivanje">Uparivanje vozila</NavLink>
        {profil.odobren&&<NavLink to="/panel/radnici">Radnici</NavLink>}
        <NavLink to="/panel/profil">Profil i dostava</NavLink>
      </nav>
      <Suspense fallback={<Ucitavanje />}>
      <Aktivnost ukljuceno={prati&&profil.tim}><Routes>
        <Route index element={<Pregled s={s} profil={profil} />} />
        <Route path="dijelovi" element={<PanelDijelovi onPromjena={osvjezi} />} />
        {profil.odobren && <Route path="nabavka" element={<Pametna prodavac />} />}
        <Route path="zahtjevi" element={<PanelZahtjevi />} />
        <Route path="potraznja" element={<PanelPotraznja />} />
        <Route path="posta" element={<StranicaPosta />} />
        <Route path="narudzbe" element={<PanelNarudzbe onPromjena={nakonObrade} />} />
        {korisnik.provjera === "odobren" && <Route path="kupovine" element={<MojNalog panel />} />}
        <Route path="upiti" element={<PanelUpiti onPromjena={nakonObrade} />} />
        <Route path="uvoz" element={<PanelUvoz profil={profil} onPromjena={osvjezi} />} />
        <Route path="uparivanje" element={<Uparivanje />} />
        <Route path="radnici" element={<Radnici/>}/>
        <Route path="profil" element={<PanelProfil profil={profil} onSnimljeno={osvjezi} />} />
      </Routes></Aktivnost>
      </Suspense>
    </>
  );
}


function Pregled({ s, profil }) {
  const p = profil.paket;
  return (
    <>
    {profil.odobren && <PregledNabavki />}
    {!profil.telegram.povezan && profil.telegram.ukljucen && (
      <div className="info">Povežite Telegram da vam narudžbe i upiti stižu odmah na telefon. <Link to="/panel/profil">Poveži →</Link></div>
    )}
    <div className="kartica kartica-tijelo">
      <div className="traka">
        <span>Paket: <b>{p.pro ? 'Pro' : 'Besplatno'}</b>{p.pro && p.paket_do ? ` do ${prikaziDatum(p.paket_do)}` : ''}
          {!p.pro && <span className="tiho"> · {p.aktivnih} / {p.limit} dijelova</span>}
        </span>
        {!p.pro && <Link to="/za-otpade" className="dugme sekundarno malo">Pređi na Pro</Link>}
      </div>
      <div className="brojke">
        <div className="brojka"><b>{s.aktivnih}</b><span>dijelova u prodaji</span></div>
        <div className="brojka"><b>{s.prodanih}</b><span>prodano</span></div>
        <Link to="/panel/narudzbe" className="brojka"><b>{s.novih_narudzbi}</b><span>novih narudžbi</span></Link>
        <Link to="/panel/upiti" className="brojka"><b>{s.novih_upita}</b><span>novih upita</span></Link>
      </div>
      <div className="akcije">
        <Link to="/panel/uvoz" className="dugme sekundarno"><I.Upload />Sinhronizacija</Link>
        <Link to="/panel/zahtjevi" className="dugme obrub"><I.Poruka />Kupci traže</Link>
      </div>
    </div>
    </>
  );
}


// ---------- Živa sinhronizacija ----------

function ZivoStanje({ zivo, izvor }) {
  if (!zivo.pravilo) return null;
  if (!zivo.potvrdjeno) return (
    <div className="upozorenje">
      <b>Vaši dijelovi se ne prikazuju kupcima.</b> Na sajtu su samo otpadi čiji program automatski potvrđuje stanje (najmanje jednom u {zivo.sati} h).
      {' '}<Link to="/panel/uvoz">Povežite program →</Link>
    </div>
  );
  if (!zivo.vidljiv) return (
    <div className="greska">
      <b>Dijelovi su skriveni:</b> program nije potvrdio stanje od {prikaziDatum(zivo.potvrdjeno, 'sekunde')} (više od {zivo.sati} h).
      {izvor?.greska ? ` Greška: ${izvor.greska}.` : ''} Čim se sinhronizacija vrati, dijelovi se sami prikažu. <Link to="/panel/uvoz">Provjeri vezu →</Link>
    </div>
  );
  return <div className="uspjeh">Stanje provjereno {prije(zivo.potvrdjeno)}. Dijelovi su vidljivi kupcima.</div>;
}
