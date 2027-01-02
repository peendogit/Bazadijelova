import Mjesto from "../components/Mjesto.jsx";
import Lozinka from '../components/Lozinka.jsx';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../store.jsx';

const pocetnaZa = (k) => (k.uloga === 'admin' ? '/admin' : k.uloga === 'otpad' ? '/panel' : '/moj-nalog');

// Povratak nakon prijave vodi samo na zaštićene stranice ove aplikacije.
function povratakZa(k, nazad) {
  const put=nazad?.split('?')[0];
  if (put === '/moj-nalog'&&!k.radnik) return nazad;
  if (k.uloga === 'otpad' && /^\/panel(?:\/[a-z-]+)?$/.test(put)) return nazad;
  return pocetnaZa(k);
}

export function Prijava() {
  const { prijava } = useApp();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [email, setEmail] = useState('');
  const [lozinka, setLozinka] = useState('');
  const [greska, setGreska] = useState('');

  async function posalji(e) {
    e.preventDefault(); setGreska('');
    try {
      const r = await api('/auth/prijava', { metoda: 'POST', tijelo: { email, lozinka } });
      prijava(r.korisnik);
      nav(povratakZa(r.korisnik, sp.get('nazad')), { replace: true });
    } catch (err) { setGreska(err.message); }
  }

  return (
    <div className="kartica kartica-tijelo" style={{ maxWidth: 440, margin: '20px auto' }}>
      <h1>Prijava</h1><Link to="/smjena">Radnik · Prijava PIN-om</Link>
      <form onSubmit={posalji}>
        <label className="oznaka">Email</label>
        <input className="unos" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        <Lozinka oznaka="Lozinka" value={lozinka} onChange={(e) => setLozinka(e.target.value)} required autoComplete="current-password" />
        {greska && <div className="greska">{greska}</div>}
        <button className="dugme puno" style={{ marginTop: 16 }}>Prijavi se</button>
      </form>
      <p className="tiho" style={{ textAlign: 'center', marginBottom: 0 }}>
        Nemate nalog? <Link to="/registracija">Registrujte se</Link>
      </p>
    </div>
  );
}

export function Registracija() {
  const { prijava } = useApp();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [tip, setTip] = useState(sp.get('tip') === 'otpad' ? 'otpad' : 'servis');
  const [f, setF] = useState({ ime: '', email: '', telefon: '', lozinka: '', naziv: '', grad: '', adresa: '' });
  const [greska, setGreska] = useState('');
  const [saljem, setSaljem] = useState(false);
  const p = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function posalji(e) {
    e.preventDefault(); setGreska('');
    if (saljem) return;
    setSaljem(true);
    try {
      const r = await api('/auth/registracija', {
        metoda: 'POST',
        tijelo: { ...f, tip, otpad: tip === 'otpad' ? { naziv: f.naziv, grad: f.grad, postanski_broj: f.postanski_broj, adresa: f.adresa } : undefined },
      });
      prijava(r.korisnik);
      nav(pocetnaZa(r.korisnik));
    } catch (err) { setGreska(err.message); setSaljem(false); }
  }

  return (
    <div className="kartica kartica-tijelo" style={{ maxWidth: 520, margin: '20px auto' }}>
      <h1>Registracija</h1>
      <div className="tabovi">
        <button className={`tab ${tip === 'servis' ? 'aktivan' : ''}`} disabled={saljem} onClick={() => setTip('servis')}>Imam servis</button>
        <button className={`tab ${tip === 'otpad' ? 'aktivan' : ''}`} disabled={saljem} onClick={() => setTip('otpad')}>Imam otpad</button>
      </div>
      <form onSubmit={posalji}>
        {tip === 'servis' &&
          <p className="info">Administrator provjerava servis prije pristupa cijenama i naručivanju.</p>}
          <label>JIB / PIB<input className="unos" required inputMode="numeric" pattern="[0-9]{9}|[0-9]{13}" title="JIB ima 13 cifara, PIB ima 9" value={f.jib||''} onChange={p('jib')}/></label>
            <label className="oznaka">{tip==='otpad'?'Naziv otpada':'Naziv servisa'}</label>
            <input className="unos" value={f.naziv} onChange={p('naziv')} required />
            <div className="red-polja">
              <Mjesto pocetno={f} promjena={v=>setF(staro=>({...staro,...v}))} />
              <div><label className="oznaka">Ulica i broj</label><input className="unos" value={f.adresa} onChange={p('adresa')} required={tip==='servis'} /></div>
            </div>
        <label className="oznaka">Kontakt osoba</label>
        <input className="unos" value={f.ime} onChange={p('ime')} required />
        <div className="red-polja">
          <div><label className="oznaka">Email</label><input className="unos" type="email" value={f.email} onChange={p('email')} required /></div>
          <div><label className="oznaka">Telefon</label><input className="unos" type="tel" value={f.telefon} onChange={p('telefon')} required /></div>
        </div>
        <Lozinka oznaka="Lozinka (najmanje 6 znakova)" value={f.lozinka} onChange={p('lozinka')} required minLength={6} autoComplete="new-password" />
        {tip === 'otpad' && <div className="info">Nakon registracije možete odmah unositi dijelove. Javno se prikazuju kad administrator odobri otpad.</div>}
        {greska && <div className="greska">{greska}</div>}
        <button className="dugme puno" style={{ marginTop: 16 }} disabled={saljem} aria-busy={saljem}>
          <span role="status">{saljem ? 'Kreiramo nalog…' : 'Napravi nalog'}</span>
        </button>
      </form>
    </div>
  );
}
