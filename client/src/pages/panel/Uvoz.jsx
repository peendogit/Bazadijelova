// Panel otpada: sinhronizacija i uvoz zaliha
import { prikaziDatum } from '../../datum.mjs';
import { useEffect, useState } from 'react';
import { api } from '../../api.js';


// ---------- Uvoz zaliha ----------
function ProvjeraZaliha() {
  const [stanje, postavi] = useState(null);
  const [radi, cekaj] = useState(false);
  const [greska, prijavi] = useState(false);
  async function provjeri() {
    cekaj(true);
    prijavi(false);
    try { postavi(await api('/moj-otpad/provjera-zaliha')); }
    catch { postavi(null); prijavi(true); }
    finally { cekaj(false); }
  }
  const broj = n => n == null ? '—' : n.toLocaleString('bs-BA');
  return <section className="kartica kartica-tijelo" style={{ marginTop: 12 }}>
    <div className="traka">
      <h3>Provjera zaliha</h3>
      <button className="dugme obrub malo" disabled={radi} onClick={provjeri}>{radi ? 'Provjeravam…' : 'Uporedi stanje'}</button>
    </div>
    <p className="tiho malo">Poredi broj oglasa iz posljednjeg uvoza s trenutnom ponudom na Bazi. Provjera ne mijenja zalihe.</p>
    {greska && <p role="alert">Provjera nije uspjela. Pokušajte ponovo.</p>}
    {stanje && <div aria-live="polite">
      <p>{stanje.program?.brojevi ? 'Uvoz iz programa · ' + prikaziDatum(stanje.program.vrijeme, 'sekunde')
        : 'Brojevi iz programa biće dostupni nakon narednog potpunog uvoza.'}</p>
      {['dijelovi','tockovi'].map(k => {
        const izvor = stanje.program?.brojevi?.[k];
        const { aktivni=0, prodani=0, bez_sifre=0 } = stanje.grupe?.[k] || {};
        return <div key={k} className="primljena-stavka">
          <b>{k === 'dijelovi' ? 'Dijelovi bez točkova' : 'Felne, gume i rezervni točkovi'}</b>
          <div>Program <b>{broj(izvor)}</b> · Baza <b>{broj(aktivni)}</b></div>
          {izvor != null && <div>{aktivni === izvor ? 'Brojevi se poklapaju.' :
            'Na Bazi ' + broj(Math.abs(aktivni-izvor)) + (aktivni > izvor ? ' više' : ' manje')}</div>}
          {izvor == null && stanje.program?.brojevi && <div>Program nije poslao listu točkova.</div>}
          {bez_sifre > 0 && <div>Aktivni bez izvorne šifre · {broj(bez_sifre)}</div>}
          {prodani > 0 && <div>Prodani na Bazi uz pozitivnu količinu · {broj(prodani)}</div>}
        </div>;
      })}
      {stanje.stavke?.length > 0 && <details>
        <summary>Provjeri prodane artikle ({stanje.stavke.length} prikazano, najviše 50)</summary>
        <p className="tiho malo">Ovi artikli imaju količinu u evidenciji, ali su prodani na Bazi. Provjerite šifre u programu prije izmjene stanja.</p>
        {stanje.stavke.map(d => <div key={d.id} className="primljena-stavka"><b>{d.sifra || 'Bez interne šifre'}</b> · {d.naziv}</div>)}
      </details>}
    </div>}
  </section>;
}



function PanelUvoz({ profil, onPromjena }) {
  const [uvozi, setUvozi] = useState([]);
  const [kljuc, setKljuc] = useState(profil.api_kljuc);
  const ucitajUvoze = () => api('/moj-otpad/uvozi').then(setUvozi).catch(() => {});
  useEffect(() => { ucitajUvoze(); }, []);

  async function noviKljuc() {
    if (!confirm('Stari ključ prestaje raditi. Napraviti novi?')) return;
    const r = await api('/moj-otpad/api-kljuc', { metoda: 'POST' });
    setKljuc(r.api_kljuc);
  }

  return (
    <>
      <PoveziProgram izvor={profil.izvor} onPromjena={() => { ucitajUvoze(); onPromjena(); }} />
      <ProvjeraZaliha />
      <div className="kartica kartica-tijelo" style={{ marginTop: 12 }}>
        <h2>Automatska sinhronizacija (API)</h2>
        <p className="tiho malo" style={{ marginTop: 0 }}>
          Program otpada (npr. vaš sistem za dijelove) može sam slati stanje, recimo svakih sat vremena, na ovu adresu.
          Svaki poziv potvrđuje da je stanje živo. Ako program šalje samo promjene, neka bar jednom u {profil.zivo.sati} h pozove
          <code> POST /api/uvoz/potvrda</code> (isti ključ), inače se dijelovi sakriju.
        </p>
        <label className="oznaka">API ključ</label>
        <div style={{ display: 'flex', gap: 8 }}>
          <input className="unos" readOnly value={kljuc || ''} onFocus={(e) => e.target.select()} style={{ fontFamily: 'ui-monospace, monospace', fontSize: '.8rem' }} />
          <button className="dugme obrub malo" style={{ height: 'auto' }} onClick={noviKljuc}>Novi</button>
        </div>
        <pre className="kod" style={{ marginTop: 12 }}>{`POST ${window.location.origin}/api/uvoz
X-Api-Key: ${kljuc || '<ključ>'}
Content-Type: application/json

{
  "potpuno": true,
  "dijelovi": [
    { "sifra": "1001", "interna_sifra": "C4JG", "kod_boje": "C5F",
      "mjenjac": "Manuelni", "broj_brzina": 6, "kod_mjenjaca": "KRM",
      "karoserija": "Limuzina", "pogon": "Prednji", "euro_norma": "Euro 4", "naziv": "Far lijevi", "oem": "1K6941005",
      "marka": "Volkswagen", "model": "Golf", "godiste": 2007,
      "kategorija": "svjetla", "km": 185000,
      "cijena": 150, "kolicina": 1,
      "slike": ["https://.../slika.jpg"] }
  ]
}`}</pre>
      </div>

      {uvozi.length > 0 && (
        <div className="kartica kartica-tijelo" style={{ marginTop: 12 }}>
          <h3>Zadnji uvozi</h3>
          <div className="tabela-omot">
            <table className="tabela">
              <thead><tr><th>Vrijeme</th><th>Izvor</th><th>Novih</th><th>Ažurir.</th><th>Prodanih</th><th>Grešaka</th></tr></thead>
              <tbody>{uvozi.map((u) => (
                <tr key={u.id}><td>{prikaziDatum(u.kreiran, 'sekunde')}</td><td>{u.izvor.toUpperCase()}</td><td>{u.novih}</td><td>{u.azuriranih}</td><td>{u.prodanih}</td><td>{u.gresaka}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}


function PoveziProgram({ izvor, onPromjena }) {
  const [url, setUrl] = useState(izvor.url || '');
  const [kljuc, setKljuc] = useState('');
  const [radi, setRadi] = useState(false);
  const [poruka, setPoruka] = useState(null);
  const [stanje, setStanje] = useState(izvor);

  async function sacuvaj(e) {
    e.preventDefault(); setRadi(true); setPoruka(null);
    try {
      await api('/moj-otpad/izvor', { metoda: 'PUT', tijelo: { url, kljuc } });
      setStanje({ ...stanje, povezan: !!url, url });
      setKljuc('');
      if (url) await prati(); else setPoruka({ ok: true, t: 'Veza uklonjena.' });
      onPromjena();
    } catch (err) { setPoruka({ ok: false, t: err.message }); } finally { setRadi(false); }
  }
  async function prekini() {
    if (!confirm('Prekinuti vezu s programom? Već uvezeni dijelovi ostaju.')) return;
    await api('/moj-otpad/izvor', { metoda: 'PUT', tijelo: { url: '' } });
    setUrl(''); setStanje({ povezan: false }); setPoruka({ ok: true, t: 'Veza uklonjena.' });
  }
  async function sada() {
    setRadi(true); setPoruka(null);
    try {
      await api('/moj-otpad/izvor/sada', { metoda: 'POST' });
      await prati();
      onPromjena();
    } catch (err) { setPoruka({ ok: false, t: err.message }); } finally { setRadi(false); }
  }
  // Sinhronizacija radi na serveru; ovdje se samo prati napredak (stranica se smije i zatvoriti)
  async function prati() {
    const start = Date.now();
    for (;;) {
      const s = await api('/moj-otpad/izvor/stanje');
      if (s.u_toku) {
        const u = s.u_toku;
        setPoruka({ ok: true, t: u.faza === 'preuzimanje'
          ? `Preuzimam iz programa… ${u.uradjeno.toLocaleString('bs-BA')} dijelova`
          : `Upisujem… ${u.uradjeno.toLocaleString('bs-BA')} od ${u.ukupno.toLocaleString('bs-BA')}` });
      } else if (Date.now() - start > 2500 || s.greska) {
        setStanje((x) => ({ ...x, zadnje: s.zadnje, greska: s.greska }));
        const z = s.zadnji_uvoz;
        if (s.greska) setPoruka({ ok: false, t: s.greska });
        else setPoruka({ ok: true, t: z ? `Sinhronizovano. Novih: ${z.novih}, izmijenjenih: ${z.azuriranih}, prodanih: ${z.prodanih}.${z.greske?.[0] ? ' ' + z.greske[0] : ''}` : 'Sinhronizovano.' });
        return;
      }
      await new Promise((r) => setTimeout(r, 2500));
    }
  }

  return (
    <div className="kartica kartica-tijelo">
      <h2>Poveži svoj program za dijelove</h2>
      <p className="tiho malo" style={{ marginTop: 0 }}>
        Ako koristite Delić program za dijelove (isti koji puni webshop), unesite njegovu adresu i <code>SHOP_API_KEY</code> iz njegovog <code>.env</code>.
        Stanje se povlači svakih 15 minuta: novi dio se pojavi, prodan nestane.
      </p>
      {stanje.povezan && (
        <div className={stanje.greska ? 'greska' : 'uspjeh'}>
          {stanje.greska ? `Zadnji pokušaj: ${stanje.greska}` : `Povezano${stanje.zadnje ? `, zadnja sinhronizacija ${prikaziDatum(stanje.zadnje, 'sekunde')}` : ''}.`}
        </div>
      )}
      <form onSubmit={sacuvaj}>
        <label className="oznaka">Adresa programa</label>
        <input className="unos" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://delicdijelovi.duckdns.org" />
        <label className="oznaka">API ključ {stanje.povezan && <span className="tiho">(prazno = ostaje stari)</span>}</label>
        <input className="unos" value={kljuc} onChange={(e) => setKljuc(e.target.value)} autoComplete="off" />
        <div className="akcije">
          <button className="dugme" disabled={radi}>{radi ? 'Radim…' : stanje.povezan ? 'Sačuvaj' : 'Poveži'}</button>
          {stanje.povezan && <button type="button" className="dugme sekundarno" disabled={radi} onClick={sada}>Sinhronizuj sad</button>}
          {stanje.povezan && <button type="button" className="dugme opasno" disabled={radi} onClick={prekini}>Prekini vezu</button>}
        </div>
      </form>
      {poruka && <div className={poruka.ok ? 'uspjeh' : 'greska'}>{poruka.t}</div>}
    </div>
  );
}

export default PanelUvoz;
