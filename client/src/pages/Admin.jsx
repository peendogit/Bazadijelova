import { prikaziDatum, datumZaApi } from '../datum.mjs';
import Lozinka from '../components/Lozinka.jsx';
import AdminProfil from '../components/AdminProfil.jsx';
import { Postavke, Korisnik, Zatvori } from '../components/Ikone.jsx';
import { Servisi } from '../components/Servis.jsx';
import { Performanse, Duplikati } from './Nadzor.jsx';
import { normalno } from '../components/Izbor.jsx';
import Uparivanje from './Uparivanje.jsx';
import Dnevnik from './Dnevnik.jsx';
import Kontakt from '../components/Kontakt.jsx';
import JavniTipovi from './JavniTipovi.jsx';
import AdminUpiti from './AdminUpiti.jsx';
import AdminVozila from './AdminVozila.jsx';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { napraviAdminApi } from './adminApi.js';
import { prije } from '../api.js';
import { Ucitavanje, Modal } from '../components/Zajednicko.jsx';

const NAZIVI_TABOVA = ['Pregled', 'Upiti', 'Vozila', 'Tipovi dijelova', 'Brza pošta', 'Dnevnik', 'Uparivanje vozila', 'Performanse', 'Duplikati', 'Servisi'];

export default function Admin() {
  const [api] = useState(napraviAdminApi);
  const [sp, postavi] = useSearchParams();
  const tabovi = ['', 'upiti', 'vozila', 'tipovi', 'posta', 'dnevnik', 'uparivanje', 'performanse', 'duplikati', 'servisi'];
  const tab = sp.get('tab');
  const kartica = Math.max(0, tabovi.indexOf(['tezine','poste'].includes(tab) ? 'posta' : tab));
  const id = sp.get('marka') || '';
  const markaId = /^[1-9]\d*$/.test(id) ? id : '';
  function setKartica(i) {
    if (kartica !== i) postavi(i ? { tab: tabovi[i] } : {});
  }
  function setMarkaId(marka, replace = false) {
    postavi(marka ? { tab: 'vozila', marka } : { tab: 'vozila' }, { replace });
  }
  const [profil, setProfil] = useState(null);
  const [opcije, setOpcije] = useState(null);
  const [nalog, setNalog] = useState(null);
  const [trazi, setTrazi] = useState('');
  const [otpadi, setOtpadi] = useState(null);
  const [stat, setStat] = useState(null);
  const ucitaj = () => {
    api('/admin/otpadi').then(setOtpadi).catch(() => setOtpadi([]));
    api('/admin/statistika').then(setStat).catch(() => {});
  };
  useEffect(() => { ucitaj(); }, []);

  async function paket(o, p) {
    let paket_do = null;
    if (p === 'pro') {
      const d = prompt('Pro važi do (dd.mm.yyyy.), prazno = bez isteka', prikaziDatum(Date.now() + 31 * 864e5));
      if (d === null) return;
      if (d.trim()) {
        paket_do = datumZaApi(d);
        if (!paket_do) return alert('Unesite ispravan datum u obliku dd.mm.yyyy.');
      }
    }
    await api(`/admin/otpadi/${o.id}`, { metoda: 'PUT', tijelo: { paket: p, paket_do } });
    ucitaj();
  }

  async function odobri(o, da) {
    await api(`/admin/otpadi/${o.id}`, { metoda: 'PUT', tijelo: { odobren: da } });
    ucitaj();
  }


  const upit = normalno(trazi).replace(/\s/g, '');
  const prikazani = kartica !== 0 || !otpadi ? [] : upit ? otpadi.filter(o =>
    normalno([o.naziv, o.grad, o.email, o.telefon, o.jib, ...(o.nalozi || [])].join(' ')).replace(/\s/g, '').includes(upit)
  ) : otpadi;

  return (
    <>
      <h1>Administracija</h1>
      {profil && <AdminProfil otpad zapis={profil} api={api} osvjezi={ucitaj} zatvori={()=>setProfil(null)} />}
      {opcije && <Modal naslov={opcije.naziv} onZatvori={()=>setOpcije(null)}>
        <div className="ao-meni">
          <button onClick={()=>{setOpcije(null);setProfil(opcije);}}><Postavke/>Uredi profil</button>
          {opcije.nalozi && <button onClick={()=>{setOpcije(null);setNalog(opcije);}}>
            <Korisnik/>{opcije.nalozi.length ? 'Promijeni lozinku' : 'Kreiraj nalog'}
          </button>}
          {(opcije.odobren || opcije.ceka_odobrenje) && <button className="ao-blok" onClick={async ()=>{
            if (!confirm(`Blokirati pristup i sakriti otpad ${opcije.naziv}?`)) return;
            try { await odobri(opcije,false); setOpcije(null); } catch(e) { alert(e.message); }
          }}><Zatvori/>Blokiraj otpad</button>}
        </div>
      </Modal>}
      {nalog && <PristupOtpadu o={nalog} api={api} osvjezi={ucitaj} zatvori={()=>setNalog(null)} />}
      <div className="tabovi admin-tabovi">{NAZIVI_TABOVA.map((naziv, i) => (
        <button key={naziv} className={kartica === i ? 'tab aktivan' : 'tab'} aria-pressed={kartica === i} onClick={() => setKartica(i)}>{naziv}</button>
      ))}</div>
      {/* Na telefonu umjesto deset dugmadi: padajući izbor */}
      <label className="admin-tab-izbor">
        <span className="sr-only">Odjeljak administracije</span>
        <select className="unos" value={kartica} onChange={(e) => setKartica(Number(e.target.value))}>
          {NAZIVI_TABOVA.map((naziv, i) => <option key={naziv} value={i}>{naziv}</option>)}
        </select>
      </label>
      {kartica === 1 ? <AdminUpiti api={api} />
        : kartica === 2 ? <AdminVozila api={api} markaId={markaId} setMarkaId={setMarkaId} />
        : kartica === 3 ? <JavniTipovi api={api} />
        : kartica === 4 ? <div className="admin-posta"><BrzePoste api={api} /><TipoviDijelova api={api} /></div>
        : kartica === 5 ? <Dnevnik api={api} />
        : kartica === 9 ? <Servisi />
        : kartica === 7 ? <Performanse />
        : !otpadi ? <Ucitavanje />
        : kartica === 8 ? <Duplikati ucitaj={api} otpadi={otpadi} />
        : kartica === 6 ? <Uparivanje api={api} otpadi={otpadi} /> : <>
      {stat && (
        <div className="kartica kartica-tijelo" style={{ marginBottom: 12 }}>
          <div className="brojke">
            <div className="brojka"><b>{stat.aktivnih}</b><span>dijelova u prodaji</span></div>
            <div className="brojka"><b>{stat.otpada}</b><span>odobrenih otpada</span></div>
            <div className="brojka"><b>{stat.na_cekanju}</b><span>čeka odobrenje</span></div>
            <div className="brojka"><b>{stat.kupaca}</b><span>kupaca</span></div>
            <div className="brojka"><b>{stat.narudzbi_30d}</b><span>narudžbi (30 dana)</span></div>
            <div className="brojka"><b>{stat.upita_30d}</b><span>upita (30 dana)</span></div>
            <div className="brojka"><b>{stat.zahtjeva_30d}</b><span>„tražim dio” (30 dana)</span></div>
            <div className="brojka"><b>{stat.pro_otpada}</b><span>Pro otpada</span></div>
          </div>
        </div>
      )}
      <div className="kartica kartica-tijelo admin-otpadi">
        <div className="nar-red"><h2>Otpadi ({prikazani.length})</h2>
          <button className="dugme malo" onClick={()=>setProfil({})}>+ Dodaj otpad</button>
        </div>
        <input className="unos ao-pretraga" type="search" aria-label="Pretraži otpade"
          placeholder="Naziv, grad, telefon ili e-mail" value={trazi} onChange={e => setTrazi(e.target.value)} />
        {!prikazani.length && <p role="status">Nema otpada za prikaz.</p>}
        <div className="tabela-omot">
          <table className="tabela">
            <thead><tr><th>Otpad</th><th>Kontakt</th><th>Dijelova</th><th>Paket</th><th>Sinhronizacija</th><th></th></tr></thead>
            <tbody>
              {prikazani.map((o) => (
                <tr key={o.id}>
                  <td><b>{o.odobren ? <Link to={`/otpad/${o.slug}`}>{o.naziv}</Link> : o.naziv}</b><div className="tiho malo">{o.grad}</div><div className="malo">JIB / PIB {o.jib || '—'}</div></td>
                  <td className="malo ao-kontakt"><Kontakt telefon={o.telefon} grad={o.grad} />
                    <AdreseOtpada otpad={o} /></td>
                  <td className="ao-broj"><b>{Number(o.aktivnih).toLocaleString('bs-BA')}</b><span className="ao-oznaka">Dijelova</span></td>
                  <td className="ao-paket"><div>
                    {o.paket === 'pro' ? <b>Pro</b> : 'Besplatno'}
                    {o.paket === 'pro' && o.paket_do && <div className="tiho malo">do {prikaziDatum(o.paket_do)}</div>}
                    </div><div><button className="dugme obrub malo" onClick={() => paket(o, o.paket === 'pro' ? 'besplatno' : 'pro')}>{o.paket === 'pro' ? 'Ukini Pro' : 'Daj Pro'}</button></div>
                  </td>
                  <td className="malo ao-sync">
                    <span className="ao-oznaka">Sinhronizacija</span>
                    {o.stanje_potvrdjeno ? <span style={{ color: Date.now() - new Date(o.stanje_potvrdjeno) < 864e5 ? 'var(--zelena)' : 'var(--crvena)' }}>{prije(o.stanje_potvrdjeno)}</span> : <span className="tiho">nikad (skriven)</span>}
                    <div className="tiho">{[o.telegram && 'Telegram ✓', o.povezan_program && 'Program ✓'].filter(Boolean).join(' · ')}</div>
                    {o.izvor_greska && <div className="tiho" title={o.izvor_greska}>greška programa</div>}
                  </td>
                  <td className="ao-akcije">
                    {!o.odobren && <button className="dugme malo" onClick={() => odobri(o, true)}>{o.ceka_odobrenje ? 'Odobri' : 'Odblokiraj'}</button>}
                    <button type="button" className="dugme obrub malo ao-vise" aria-haspopup="dialog"
                      onClick={()=>setOpcije(o)}>Više opcija</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      </>}
    </>
  );
}

// Tipovi dijelova i njihove težine (za obračun poštarine)
function TipoviDijelova({ api }) {
  const [broj, prikazi] = useState(60);
  const [podaci, setPodaci] = useState(null);
  const [kategorije, setKategorije] = useState([]);
  const [filter, setFilter] = useState('');
  const [uredi, setUredi] = useState(null);   // {id?, naziv, tezina_kg, kategorija_id, kljucne}
  const [poruka, setPoruka] = useState(null);
  const [greska, setGreska] = useState('');
  async function ucitaj() {
    setGreska('');
    try {
      const odgovor = await api('/admin/tipovi');
      if (!Array.isArray(odgovor?.tipovi)) throw new Error('Neispravan odgovor servera.');
      setPodaci(odgovor);
    } catch (e) { setGreska(e.message); }
  }
  useEffect(() => { ucitaj(); api('/kategorije').then(setKategorije).catch(() => {}); }, []);
  if (greska) return <div role="alert" className="greska">
    Težine nisu učitane. {greska} <button className="dugme malo" onClick={ucitaj}>Pokušaj ponovo</button>
  </div>;
  if (!podaci) return <Ucitavanje />;

  async function snimi(e) {
    e.preventDefault(); setPoruka(null);
    try {
      const r = uredi.id
        ? await api(`/admin/tipovi/${uredi.id}`, { metoda: 'PUT', tijelo: uredi })
        : await api('/admin/tipovi', { metoda: 'POST', tijelo: uredi });
      setPoruka({ ok: true, t: `Snimljeno.${r.prepoznato ? ` Dijelova kojima je dodijeljen tip: ${r.prepoznato}.` : ''}` });
      setUredi(null); ucitaj();
    } catch (err) { setPoruka({ ok: false, t: err.message }); }
  }
  async function obrisi(t) {
    if (!confirm(`Obrisati tip "${t.naziv}"? Dijelovi ostaju, samo bez težine.`)) return;
    await api(`/admin/tipovi/${t.id}`, { metoda: 'DELETE' }); ucitaj();
  }
  async function prepoznaj() {
    const r = await api('/admin/tipovi/prepoznaj', { metoda: 'POST' });
    setPoruka({ ok: true, t: `Ponovo prepoznato: ${r.prepoznato} dijelova.` }); ucitaj();
  }

  const f = filter.toLowerCase();
  const lista = podaci.tipovi.filter((t) => !f || t.naziv.toLowerCase().includes(f) || (t.kategorija || '').toLowerCase().includes(f));
  return (
    <div className="kartica kartica-tijelo odjeljak">
      <div className="traka">
        <h2 style={{ margin: 0 }}>Težine za dostavu</h2>
        <button className="dugme malo" onClick={() => setUredi({ naziv: '', tezina_kg: '', kategorija_id: '', kljucne: '' })}>+ Novi tip</button>
      </div>
      <p className="tiho malo" style={{ marginTop: 0 }}>
        Težina tipa određuje poštarinu. Dio dobije tip sam, po nazivu i ključnim riječima.
        {podaci.bez_tipa > 0 && <> Dijelova u prodaji bez tipa: <b>{podaci.bez_tipa}</b>.</>}
      </p>
      <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
        <input className="unos" style={{ flex: 1, minWidth: 180 }} placeholder="Traži tip" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <button className="dugme obrub malo" style={{ height: 'auto' }} onClick={prepoznaj}>Ponovo prepoznaj sve dijelove</button>
      </div>
      {poruka && <div className={poruka.ok ? 'uspjeh' : 'greska'}>{poruka.t}</div>}
      <div className="tabela-omot">
        <table className="tabela">
          <thead><tr><th>Tip</th><th className="sakrij-mob">Grupa</th><th>Težina</th><th>Dijelova</th><th></th></tr></thead>
          <tbody>
            {!lista.length && <tr><td colSpan={5}>{filter ? 'Nema rezultata.' : 'Nema unesenih težina.'}</td></tr>}
            {lista.slice(0, broj).map((t) => (
              <tr key={t.id}>
                <td><b>{t.naziv}</b><div className="tiho malo">{(t.kljucne || []).join(', ')}</div></td>
                <td className="malo sakrij-mob">{t.kategorija || "—"}</td>
                <td style={{ whiteSpace: 'nowrap' }}><b>{Number(t.tezina_kg)} kg</b></td>
                <td>{t.dijelova}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button className="dugme obrub malo" onClick={() => setUredi({ ...t, kategorija_id: t.kategorija_id || '', kljucne: (t.kljucne || []).join(', ') })}>Uredi</button>{' '}
                  <button className="dugme opasno malo" onClick={() => obrisi(t)}>×</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {lista.length > broj && <button className="dugme obrub" onClick={() => prikazi(broj + 60)}>Prikaži još ({lista.length - broj})</button>}
      {uredi && (
        <Modal naslov={uredi.id ? 'Uredi tip' : 'Novi tip dijela'} onZatvori={() => setUredi(null)}>
          <form onSubmit={snimi}>
            <label className="oznaka">Naziv tipa</label>
            <input className="unos" value={uredi.naziv} onChange={(e) => setUredi({ ...uredi, naziv: e.target.value })} required placeholder="npr. Letva volana" />
            <div className="red-polja">
              <div><label className="oznaka">Težina (kg)</label>
                <input className="unos" inputMode="decimal" value={uredi.tezina_kg} onChange={(e) => setUredi({ ...uredi, tezina_kg: e.target.value })} required /></div>
              <div><label className="oznaka">Grupa</label>
                <select className="unos" value={uredi.kategorija_id} onChange={(e) => setUredi({ ...uredi, kategorija_id: e.target.value })}>
                  <option value="">—</option>
                  {kategorije.map((k) => <option key={k.id} value={k.id}>{k.naziv}</option>)}
                </select></div>
            </div>
            <label className="oznaka">Ključne riječi, odvojene zarezom (bez kvačica)</label>
            <input className="unos" value={uredi.kljucne} onChange={(e) => setUredi({ ...uredi, kljucne: e.target.value })} placeholder="npr. letva, volanska letva" />
            <div className="tiho malo">Dio dobije ovaj tip ako mu naziv sadrži riječ koja počinje ovako. Duža riječ ima prednost.</div>
            <button className="dugme puno" style={{ marginTop: 14 }}>Snimi</button>
          </form>
        </Modal>
      )}
    </div>
  );
}

function PristupOtpadu({ o, api, zatvori, osvjezi }) {
  const novi = o.nalozi.length === 0;
  const [saljem, setSaljem] = useState(false);
  const [greska, setGreska] = useState('');
  const [gotovo, setGotovo] = useState('');
  async function snimi(e) {
    e.preventDefault();
    if (saljem) return;
    const { email, lozinka, potvrda } = Object.fromEntries(new FormData(e.currentTarget));
    if (lozinka !== potvrda) return setGreska('Lozinke se ne podudaraju.');
    setSaljem(true);
    setGreska('');
    try {
      await api(`/admin/otpadi/${o.id}/${novi ? 'nalog' : 'lozinka'}`, {
        metoda:novi ? 'POST' : 'PUT', tijelo:{ email, lozinka }
      });
      if (novi) osvjezi();
      setGotovo(email);
    } catch (err) {
      setGreska(err.message);
    } finally {
      setSaljem(false);
    }
  }
  return <Modal naslov={novi ? 'Kreiraj nalog' : 'Promijeni lozinku'} onZatvori={()=>{ if (!saljem) zatvori(); }}>
    <strong>{o.naziv} · #{o.id} · {o.grad}</strong>
    {gotovo ? <>
      <p role="status" className="uspjeh">{novi ? `Nalog je kreiran za ${gotovo}.` : `Lozinka je promijenjena za ${gotovo}. Sve sesije tog naloga su završene.`}</p>
      <button className="dugme puno" onClick={zatvori}>U redu</button>
    </> : <form onSubmit={snimi}>
      <label className="oznaka">Nalog za prijavu
        {novi ? <input className="unos" type="email" name="email" autoComplete="off" required disabled={saljem}/>
          : <select name="email"  className="unos" required disabled={saljem} defaultValue={o.nalozi.length===1 ? o.nalozi[0] : ''}>
          {o.nalozi.length>1 && <option disabled value="">Izaberi nalog</option>}
          {o.nalozi.map(email=><option key={email}>{email}</option>)}
        </select>}
      </label>
      <Lozinka oznaka="Nova lozinka (najmanje 8 znakova)" name="lozinka" autoComplete="new-password" required minLength={8} disabled={saljem}/>
      <Lozinka oznaka="Ponovi novu lozinku" name="potvrda" autoComplete="new-password" required minLength={8} disabled={saljem}/>
      <p className="tiho">{novi ? 'Nalog dobija pristup ovom otpadu i njegovim oglasima. Provjerite adresu prije potvrde.' : 'Ovaj nalog će biti odjavljen na svim uređajima.'}</p>
      {greska && <p role="alert" className="greska">{greska}</p>}
      <button className="dugme puno" disabled={saljem}>{saljem ? 'Čuvamo…' : novi ? 'Kreiraj nalog' : 'Sačuvaj lozinku'}</button>
    </form>}
  </Modal>;
}

function BrzePoste({ api }) {
  const [poste, setPoste] = useState(null);
  const [naziv, setNaziv] = useState('');
  const [greska, setGreska] = useState('');
  const [snima, setSnima] = useState(false);
  useEffect(() => {
    api('/admin/poste').then(setPoste).catch(e => setGreska(e.message));
  }, [api]);

  async function snimi(p) {
    setSnima(true);
    setGreska('');
    try {
      const zapis = p
        ? await api('/admin/poste/' + p.id, { metoda: 'PUT', tijelo: { aktivna: !p.aktivna } })
        : await api('/admin/poste', { metoda: 'POST', tijelo: { naziv } });
      setPoste(lista => [...lista.filter(x => x.id !== zapis.id), zapis].sort((a,b) => a.naziv.localeCompare(b.naziv)));
      if (!p) setNaziv('');
    } catch (e) { setGreska(e.message); }
    finally { setSnima(false); }
  }
  return <section className="kartica kartica-tijelo">
    <h2>Brze pošte</h2>
    <p className="tiho malo">Otpadi biraju poštu sa ovog spiska i sami unose cijene. Skrivanje pošte ne mijenja postojeće cjenovnike.</p>
    <form className="upit-unos" onSubmit={e => { e.preventDefault(); snimi(); }}>
      <label>Naziv pošte<input className="unos" required maxLength={60} value={naziv} disabled={snima}
        onChange={e => setNaziv(e.target.value)} /></label>
      <button className="dugme" disabled={!poste || snima || !naziv.trim()}>Dodaj poštu</button>
    </form>
    {greska && <p className="greska" role="alert">{greska}</p>}
    <div className="lista-stavki">
      {poste?.map(p => <div key={p.id} className="nar-red">
        <b style={{overflowWrap:'anywhere'}}>{p.naziv}{!p.aktivna && ' · Skrivena'}</b>
        <button className="dugme obrub malo" disabled={snima} onClick={() => snimi(p)}>{p.aktivna ? 'Sakrij' : 'Prikaži'}</button>
      </div>)}
    </div>
  </section>;
}

function AdreseOtpada({ otpad }) {
  const nalozi = otpad.nalozi || [];
  const posebno = otpad.email && !nalozi.some(email => email.trim().toLowerCase() === otpad.email.trim().toLowerCase());
  return <>
    {posebno && <div>Kontakt · {otpad.email}</div>}
    <div>{nalozi.length ? (posebno ? 'Prijava · ' : '') + nalozi.join(', ') : 'Nema naloga'}</div>
  </>;
}
