import useNazad from '../../components/useNazad.js';
import { prikaziDatum, datumZaApi } from '../../datum.mjs';
import Lozinka from '../../components/Lozinka.jsx';
import AdminProfil from '../../components/AdminProfil.jsx';
import { Postavke, Korisnik, Zatvori, Lista } from '../../components/Ikone.jsx';
import { normalno } from '../../components/Izbor.jsx';
import Kontakt from '../../components/Kontakt.jsx';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { prije } from '../../api.js';
import { Ucitavanje, Modal } from '../../components/Zajednicko.jsx';

export default function Pregled({ api, trazi, setTrazi }) {
  const [profil, setProfil] = useState(null);
  const [opcije, setOpcije] = useState(null);
  const [nalog, setNalog] = useState(null);
  // Meni i obrasci dijele jedan unos u istoriji dok mijenjamo sadržaj prozora.
  const [saljem, setSaljem] = useState(false);
  useNazad(!!(opcije || profil || nalog), () => {
    if (nalog && saljem) return;
    setOpcije(null);
    setProfil(null);
    setNalog(null);
  });
  const [otpadi, setOtpadi] = useState(null);
  const [stat, setStat] = useState(null);
  const ucitaj = () => {
    api('/admin/otpadi').then(setOtpadi).catch(() => setOtpadi([]));
    api('/admin/statistika').then(setStat).catch(() => {});
  };
  useEffect(() => { ucitaj(); }, [api]);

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
    setOpcije(null);
    ucitaj();
  }

  async function odobri(o, da) {
    await api(`/admin/otpadi/${o.id}`, { metoda: 'PUT', tijelo: { odobren: da } });
    ucitaj();
  }


  if (!otpadi) return <Ucitavanje />;
  const upit = normalno(trazi).replace(/\s/g, '');
  const prikazani = upit ? otpadi.filter(o =>
    normalno([o.naziv, o.grad, o.email, o.telefon, o.jib, ...(o.nalozi || [])].join(' ')).replace(/\s/g, '').includes(upit)
  ) : otpadi;

  return (
    <>
      {profil && <AdminProfil otpad zapis={profil} api={api} osvjezi={ucitaj} zatvori={()=>setProfil(null)} />}
      {opcije && <Modal koristiNazad={false} naslov={opcije.naziv} onZatvori={()=>setOpcije(null)}>
        <div className="ao-meni">
          <button onClick={()=>{setOpcije(null);setProfil(opcije);}}><Postavke/>Uredi profil</button>
          {opcije.nalozi && <button onClick={()=>{setOpcije(null);setNalog(opcije);}}>
            <Korisnik/>{opcije.nalozi.length ? 'Promijeni lozinku' : 'Kreiraj nalog'}
          </button>}
          <button onClick={() => paket(opcije, opcije.paket === 'pro' ? 'besplatno' : 'pro').catch(e => alert(e.message))}>
            <Lista/>{opcije.paket === 'pro' ? 'Ukini Pro' : 'Daj Pro'}
          </button>
          {(opcije.odobren || opcije.ceka_odobrenje) && <button className="ao-blok" onClick={async ()=>{
            if (!confirm(`Blokirati pristup i sakriti otpad ${opcije.naziv}?`)) return;
            try { await odobri(opcije,false); setOpcije(null); } catch(e) { alert(e.message); }
          }}><Zatvori/>Blokiraj otpad</button>}
        </div>
      </Modal>}
      {nalog && <PristupOtpadu saljem={saljem} setSaljem={setSaljem} o={nalog} api={api} osvjezi={ucitaj} zatvori={()=>setNalog(null)} />}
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
                  <td><b>{o.odobren ? <Link to={`/otpad/${o.slug}`}>{o.naziv}</Link> : o.naziv}</b><div className="tiho malo">{o.grad}</div></td>
                  <td className="malo ao-kontakt"><Kontakt telefon={o.telefon} grad={o.grad} />
                    <AdreseOtpada otpad={o} /></td>
                  <td className="ao-broj"><b>{Number(o.aktivnih).toLocaleString('bs-BA')}</b><span className="ao-oznaka">Dijelova</span></td>
                  <td className="ao-paket"><div>
                    {o.paket === 'pro' ? <b>Pro</b> : 'Besplatno'}
                    {o.paket === 'pro' && o.paket_do && <div className="tiho malo">do {prikaziDatum(o.paket_do)}</div>}
                    </div>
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
    </>
  );
}

function PristupOtpadu({ o, api, zatvori, osvjezi, saljem, setSaljem }) {
  const novi = o.nalozi.length === 0;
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
  return <Modal koristiNazad={false} naslov={novi ? 'Kreiraj nalog' : 'Promijeni lozinku'} onZatvori={()=>{ if (!saljem) zatvori(); }}>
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

function AdreseOtpada({ otpad }) {
  const nalozi = otpad.nalozi || [];
  const posebno = otpad.email && !nalozi.some(email => email.trim().toLowerCase() === otpad.email.trim().toLowerCase());
  return <>
    {posebno && <div>Kontakt · {otpad.email}</div>}
    <div>{nalozi.length ? (posebno ? 'Prijava · ' : '') + nalozi.join(', ') : 'Nema naloga'}</div>
  </>;
}
