import { useRef, useState } from 'react';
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
  const pocetak = useRef(null);
  const povuceno = useRef(false);
  const n = slike.length;
  const i = indeks < n ? indeks : 0;
  const pomjeri = korak => postavi((i + korak + n) % n);

  function pritisni(e) {
    povuceno.current = false;
    if (n < 2 || !e.isPrimary || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pocetak.current = { x: e.clientX, y: e.clientY };
  }
  function pusti(e) {
    if (!e.isPrimary || !pocetak.current) return;
    const dx = e.clientX - pocetak.current.x;
    const dy = e.clientY - pocetak.current.y;
    pocetak.current = null;
    if (Math.abs(dx) < 30 || Math.abs(dx) <= Math.abs(dy)) return;
    povuceno.current = true;
    pomjeri(dx < 0 ? 1 : -1);
  }

  return <div className="dio-slika">
    <Link to={dioUrl(d)} className="pregled-slike" draggable={false}
      onPointerDown={pritisni} onPointerUp={pusti}
      onPointerCancel={() => { pocetak.current = null; }}
      onClick={e => { if (povuceno.current && e.detail) e.preventDefault(); }}>
      {n ? <img src={slike[i]} alt={d.naziv} draggable={false} loading="lazy" /> : <I.Dio />}
    </Link>
    {n > 1 && <>
      <span className="broj-slika" aria-live="polite">{i+1} / {n}</span>
      <button type="button" className="listaj prethodna" aria-label="Prethodna slika" onClick={() => pomjeri(-1)}>‹</button>
      <button type="button" className="listaj sljedeca" aria-label="Sljedeća slika" onClick={() => pomjeri(1)}>›</button>
    </>}
  </div>;
}

export function DioKartica({ d }) {
  const { cijenaDijela, jeSacuvan, prebaciSacuvano } = useApp();
  const sac = jeSacuvan(d.id);
  return (
    <div className="kartica dio-kartica">
      <SlikeKartice d={d} />
      <Link to={dioUrl(d)} style={{ color: 'inherit', display: 'contents' }}>
        <div className="dio-tijelo">
          {d.izdvojen && <span className="oznaka-stanja izdvojeno">★ Izdvojeno</span>}
          <div className="dio-naziv">{d.naziv}</div>
          <div className="dio-vozilo">{[[d.marka, d.generacija || d.model].filter(Boolean).join(' '), d.godiste].filter(Boolean).join(' · ')}</div>
          {d.interna_sifra && <div className="dio-id">Šifra {d.interna_sifra}</div>}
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

export function Modal({ naslov, onZatvori, children }) {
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
