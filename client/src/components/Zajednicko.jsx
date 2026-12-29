import SlikaRezultata from './SlikaRezultata.jsx';
import { nazivVozila } from '../../../model.mjs';
import useNazad from './useNazad.js';
import useListanje from './useListanje.js';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../store.jsx';
import { api, km, dioUrl, prije } from '../api.js';
import * as I from './Ikone.jsx';

export function Mrvice({ stavke }) {
  return (
    <nav className="mrvice" aria-label="Putanja">
      {stavke.map(([tekst, link], i) => (
        <span key={i} style={{ display: 'contents' }}>
          {i > 0 && <span className="sep" />}
          {link ? <Link to={link}>{tekst}</Link> : <span className="trenutno">{tekst}</span>}
        </span>
      ))}
    </nav>
  );
}

// Zelena oznaka: program otpada je nedavno potvrdio stanje
export function Provjereno({ ts, kratko }) {
  if (!ts) return null;
  return (
    <span className="provjereno" title="Stanje je automatski provjereno u programu otpada">
      <span className="tacka" />{kratko ? prije(ts) : `Stanje provjereno ${prije(ts)}`}
    </span>
  );
}


function SlikeKartice({ d }) {
  const slike = d.slike?.length ? d.slike : d.slika ? [d.slika] : [];
  const [indeks, postavi] = useState(0);
  const n = slike.length;
  const i = indeks < n ? indeks : 0;
  const pomjeri = korak => postavi((i + korak + n) % n);

  const listanje = useListanje(n, pomjeri);
  return <div className="dio-slika">
    <Link to={dioUrl(d)} className="pregled-slike" draggable={false}
      {...listanje}>
      {n ? <SlikaRezultata src={slike[i]} alt={d.naziv} draggable={false} /> : <I.Dio />}
    </Link>
    {d.interna_sifra && <span className="sifra-slike">{d.interna_sifra}</span>}
    {n > 1 && <>
      <button type="button" className="listaj prethodna" aria-label="Prethodna slika" onClick={() => pomjeri(-1)}>‹</button>
      <button type="button" className="listaj sljedeca" aria-label="Sljedeća slika" onClick={() => pomjeri(1)}>›</button>
      <span className="broj-slika" aria-live="polite">{i+1} / {n}</span>
    </>}
  </div>;
}

export function DioKartica({ d, nazivDonora }) {
  const { cijenaDijela, jeSacuvan, prebaciSacuvano } = useApp();
  const sac = jeSacuvan(d.id);
  return (
    <div className="kartica dio-kartica" data-dio={d.id}>
      <SlikeKartice d={d} />
      <Link to={dioUrl(d)} style={{ color: 'inherit', display: 'contents' }}>
        <div className="dio-tijelo">
          <div className="dio-naziv">{d.naziv}</div>
          {d.rang != null && <div className="dio-vozilo">{[d.sirina_j && d.sirina_j+"J",d.et && "ET "+d.et,d.centar && "CB "+d.centar,d.dot && "DOT "+d.dot,d.sara && d.sara+" mm",d.komada && d.komada+" kom"].filter(Boolean).join(" · ")}</div>}
          <div className="dio-vozilo">{[nazivDonora || nazivVozila(d), d.godiste].filter(Boolean).join(' · ')}</div>
          {d.oem && <div className="dio-oem">{d.oem}</div>}
          {d.km ? <div className="dio-vozilo">{km(d.km)}</div> : null}
          <div className="dio-dno">
            <span className={`cijena ${d.cijena_km > 0 ? '' : 'na-upit'}`}>{cijenaDijela(d.cijena_km)}</span>
            <span className="grad">{d.otpad}<br />{d.grad}{d.stanje_potvrdjeno && <><br /><Provjereno ts={d.stanje_potvrdjeno} kratko /></>}</span>
          </div>
        </div>
      </Link>
      <button className={`sacuvaj-dugme ${sac ? 'da' : ''}`} onClick={() => prebaciSacuvano(d)} aria-label={sac ? 'Ukloni iz sačuvanih' : 'Sačuvaj'}>
        {sac ? <I.ZastavicaPuna /> : <I.Zastavica />}
      </button>
    </div>
  );
}

export function Modal({ naslov, onZatvori, children, koristiNazad = true }) {
  useNazad(koristiNazad, onZatvori);
  return (
    <div className="modal-pozadina" onMouseDown={(e) => e.target === e.currentTarget && onZatvori()}>
      <div className="modal" role="dialog" aria-modal="true">
        <div className="modal-zaglavlje">
          <h2>{naslov}</h2>
          <button className="ikona-dugme" onClick={onZatvori} aria-label="Zatvori"><I.Zatvori /></button>
        </div>
        <div className="modal-tijelo">{children}</div>
      </div>
    </div>
  );
}

// Forma za pitanje otpadu (feature: upit direktno otpadu)
export function UpitForma({ dio, otpadId, onGotovo }) {
  const { korisnik } = useApp();
  const [f, setF] = useState({
    ime: korisnik?.ime || '', telefon: korisnik?.telefon || '', email: korisnik?.email || '',
    poruka: dio ? `Zdravo, da li je dio "${dio.naziv}"${dio.oem ? ` (OEM ${dio.oem})` : ''} još dostupan? ` : '',
  });
  const [greska, setGreska] = useState('');
  const [salje, setSalje] = useState(false);
  const [poslano, setPoslano] = useState(false);
  const p = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function posalji(e) {
    e.preventDefault();
    setGreska(''); setSalje(true);
    try {
      await api('/upiti', { metoda: 'POST', tijelo: { ...f, dio_id: dio?.id, otpad_id: otpadId } });
      setPoslano(true);
    } catch (err) { setGreska(err.message); } finally { setSalje(false); }
  }

  if (poslano) return (
    <div>
      <div className="uspjeh">Upit je poslan. Otpad će vas kontaktirati na telefon ili email koji ste ostavili.</div>
      {onGotovo && <button className="dugme puno" onClick={onGotovo}>U redu</button>}
    </div>
  );
  return (
    <form onSubmit={posalji}>
      <label className="oznaka">Ime i prezime</label>
      <input className="unos" value={f.ime} onChange={p('ime')} required />
      <div className="red-polja">
        <div><label className="oznaka">Telefon</label><input className="unos" type="tel" value={f.telefon} onChange={p('telefon')} /></div>
        <div><label className="oznaka">Email</label><input className="unos" type="email" value={f.email} onChange={p('email')} /></div>
      </div>
      <label className="oznaka">Poruka</label>
      <textarea className="unos" rows="4" value={f.poruka} onChange={p('poruka')} required />
      {greska && <div className="greska">{greska}</div>}
      <button className="dugme puno" style={{ marginTop: 14 }} disabled={salje}>{salje ? 'Šaljem…' : 'Pošalji upit'}</button>
    </form>
  );
}

export function Zvjezdice({ ocjene, malo }) {
  if (!ocjene?.broj) return null;
  const p = Number(ocjene.prosjek);
  return (
    <span className={`zvjezdice ${malo ? 'malo' : ''}`} title={`${p} od 5`}>
      <span className="zv">{'★'.repeat(Math.round(p))}<span className="prazne">{'★'.repeat(5 - Math.round(p))}</span></span>
      {p.toFixed(1)} ({ocjene.broj})
    </span>
  );
}

export function Ucitavanje() {
  return <div className="ucitavanje">Učitavam…</div>;
}

export function Prazno({ children }) {
  return <div className="prazno-stanje"><I.Dio />{children}</div>;
}
