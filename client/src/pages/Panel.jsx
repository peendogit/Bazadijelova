import Kontakt from '../components/Kontakt.jsx';
import { usePovratak } from '../povratak.js';
import Mjesto from "../components/Mjesto.jsx";
import { prikaziDatum } from '../datum.mjs';
import MojNalog from "./MojNalog.jsx";
import { lokacija } from "../mapa.js";
import { oznake as oznakeTocka, poljaTocka, vrste as vrsteTocka } from '../../../tockovi.mjs';
import Uparivanje from './Uparivanje.jsx';
import { nazivVozila } from '../../../model.mjs';
import { internetId } from '../../../internet-id.mjs';
import { specifikacije, euroNorme } from '../specifikacije.js';
// Panel otpada: pregled, dijelovi, narudžbe, upiti, uvoz zaliha, profil
import { useEffect, useLayoutEffect, useState, useCallback, useRef } from 'react';
import { useLocation, NavLink, Routes, Route, Link } from 'react-router-dom';
import { api, qs, prije } from '../api.js';
import { useApp } from '../store.jsx';
import { Modal, Ucitavanje } from '../components/Zajednicko.jsx';
import * as I from '../components/Ikone.jsx';

const STATUS_NAR = { nova: 'Nova', potvrdjena: 'Potvrđena', poslana: 'Poslana', zavrsena: 'Završena', otkazana: 'Otkazana' };

// Po povratku na telefon odmah provjeri nova stanja, bez čekanja na interval.
function useOsvjezavanje(ucitaj, ms) {
  useEffect(() => {
    const kontroler = new AbortController();
    const provjeri = () => {
      if (!document.hidden) ucitaj(kontroler.signal);
    };
    provjeri();
    const timer = setInterval(provjeri, ms);
    document.addEventListener('visibilitychange', provjeri);
    return () => {
      kontroler.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', provjeri);
    };
  }, [ucitaj, ms]);
}

export default function Panel({ brojevi, osvjeziBrojeve }) {
  const { korisnik } = useApp();
  const { pathname } = useLocation();
  const tabovi = useRef(null);
  const [profil, setProfil] = useState(null);
  const osvjezi = useCallback(() => api('/moj-otpad/profil').then(setProfil).catch(() => {}), []);
  useEffect(() => { osvjezi(); }, [osvjezi]);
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
        <NavLink to="/panel/zahtjevi">Tražim dio</NavLink>
        <NavLink to="/panel/potraznja">Potražnja</NavLink>
        <NavLink to="/panel/posta">Brza pošta</NavLink>
        <NavLink to="/panel/uvoz">Sinhronizacija</NavLink>
        <NavLink to="/panel/uparivanje">Uparivanje vozila</NavLink>
        <NavLink to="/panel/profil">Profil i dostava</NavLink>
      </nav>
      <Routes>
        <Route index element={<Pregled s={s} profil={profil} />} />
        <Route path="dijelovi" element={<PanelDijelovi onPromjena={osvjezi} />} />
        <Route path="zahtjevi" element={<PanelZahtjevi />} />
        <Route path="potraznja" element={<PanelPotraznja />} />
        <Route path="posta" element={<StranicaPosta />} />
        <Route path="narudzbe" element={<PanelNarudzbe onPromjena={nakonObrade} />} />
        {korisnik.provjera === "odobren" && <Route path="kupovine" element={<MojNalog panel />} />}
        <Route path="upiti" element={<PanelUpiti onPromjena={nakonObrade} />} />
        <Route path="uvoz" element={<PanelUvoz profil={profil} onPromjena={osvjezi} />} />
        <Route path="uparivanje" element={<Uparivanje />} />
        <Route path="profil" element={<PanelProfil profil={profil} onSnimljeno={osvjezi} />} />
      </Routes>
    </>
  );
}

function Pregled({ s, profil }) {
  const p = profil.paket;
  return (
    <>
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

// ---------- Dijelovi ----------

const PRAZAN = { tip_id: '', tezina_kg: '', naziv: '', oem: '', marka_id: '', generacija_id: '', kategorija_id: '', km: '', godiste: '', motor: '', gorivo: '', cijena_km: '', kolicina: 1, opis: '', slike: [], status: 'aktivan', vanjska_sifra: '' };

function FormaDijela({ dio, onZatvori, onSnimljeno }) {
  const { obavijest } = useApp();
  const [f, setF] = useState(() => ({ ...PRAZAN, ...dio?.spec, ...Object.fromEntries(Object.entries(dio || {}).map(([k, v]) => [k, v ?? ''])) }));
  const [marke, setMarke] = useState([]);
  const [modeli, setModeli] = useState([]);
  const [kategorije, setKategorije] = useState([]);
  const [tipovi, setTipovi] = useState([]);
  const [greska, setGreska] = useState('');
  const [salje, setSalje] = useState(false);
  const p = (k) => (e) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    api('/marke').then(setMarke).catch(() => {});
    api('/kategorije').then(setKategorije).catch(() => {});
    api('/moj-otpad/tezine').then((r) => setTipovi(r.tipovi.map((t) => ({ ...t, tezina_kg: t.moja_kg ?? t.standard_kg })))).catch(() => {});
  }, []);
  const tip = tipovi.find((t) => String(t.id) === String(f.tip_id));
  const tipoviPoGrupi = tipovi.reduce((a, t) => { (a[t.kategorija || 'Ostalo'] ||= []).push(t); return a; }, {});
  const izaberiTip = (e) => {
    const t = tipovi.find((x) => String(x.id) === e.target.value);
    setF({ ...f, tip_id: e.target.value, kategorija_id: t?.kategorija_id ?? f.kategorija_id });
  };
  const markaSlug = marke.find((m) => String(m.id) === String(f.marka_id))?.slug;
  useEffect(() => {
    setModeli([]);
    if (markaSlug) api(`/marke/${markaSlug}`).then((m) => setModeli(m.modeli)).catch(() => {});
  }, [markaSlug]);

  async function posaljiSlike(e) {
    const fajlovi = [...e.target.files];
    if (!fajlovi.length) return;
    const forma = new FormData();
    fajlovi.forEach((x) => forma.append('slike', x));
    try {
      const r = await api('/moj-otpad/slike', { metoda: 'POST', forma });
      setF((f) => ({ ...f, slike: [...f.slike, ...r.slike].slice(0, 10) }));
    } catch (err) { setGreska(err.message); }
    e.target.value = '';
  }

  async function snimi(e) {
    e.preventDefault(); setGreska(''); setSalje(true);
    try {
      if (dio?.id) await api(`/moj-otpad/dijelovi/${dio.id}`, { metoda: 'PUT', tijelo: f });
      else await api('/moj-otpad/dijelovi', { metoda: 'POST', tijelo: f });
      obavijest('Snimljeno');
      onSnimljeno();
    } catch (err) { setGreska(err.message); } finally { setSalje(false); }
  }

  return (
    <Modal naslov={dio?.id ? 'Uredi dio' : 'Novi dio'} onZatvori={onZatvori}>
      <form onSubmit={snimi}>
        <label className="oznaka">Naziv dijela</label>
        <input className="unos" value={f.naziv} onChange={p('naziv')} required placeholder="npr. Far lijevi xenon" />
        <div className="red-polja">
          <div><label className="oznaka">Tip dijela (za poštarinu)</label>
            <select className="unos" value={f.tip_id} onChange={izaberiTip}>
              <option value="">Prepoznaj iz naziva</option>
              {Object.entries(tipoviPoGrupi).map(([g, lista]) => (
                <optgroup key={g} label={g}>
                  {lista.map((t) => <option key={t.id} value={t.id}>{t.naziv} ({Number(t.tezina_kg)} kg)</option>)}
                </optgroup>
              ))}
            </select>
          </div>
          <div><label className="oznaka">Težina kg (prazno = po tipu)</label>
            <input className="unos" inputMode="decimal" value={f.tezina_kg} onChange={p('tezina_kg')} placeholder={tip ? `${Number(tip.tezina_kg)} kg` : 'po tipu'} />
          </div>
        </div>
        <div className="red-polja">
          <div><label className="oznaka">OEM broj</label><input className="unos" value={f.oem} onChange={p('oem')} placeholder="1K6 941 005" /></div>
          <div><label className="oznaka">Grupa</label>
            <select className="unos" value={f.kategorija_id} onChange={p('kategorija_id')}>
              <option value="">Izaberi</option>
              {kategorije.map((k) => <option key={k.id} value={k.id}>{k.naziv}</option>)}
            </select>
          </div>
        </div>
        <div className="red-polja">
          <div><label className="oznaka">Marka</label>
            <select className="unos" value={f.marka_id} onChange={(e) => setF({ ...f, marka_id: e.target.value, generacija_id: '' })}>
              <option value="">Izaberi</option>
              {marke.map((m) => <option key={m.id} value={m.id}>{m.naziv}</option>)}
            </select>
          </div>
          <div><label className="oznaka">Model / generacija</label>
            <select className="unos" value={f.generacija_id} onChange={p('generacija_id')} disabled={!modeli.length}>
              <option value="">Izaberi</option>
              {modeli.map((mo) => (
                <optgroup key={mo.id} label={mo.naziv}>
                  {mo.generacije.map((g) => <option key={g.id} value={g.id}>{g.naziv} ({g.od}–{g.do || ''})</option>)}
                </optgroup>
              ))}
            </select>
          </div>
        </div>
        <div className="red-polja">
          <div><label className="oznaka">Kilometraža vozila</label><input className="unos" inputMode="numeric" value={f.km} onChange={p('km')} /></div>
          <div><label className="oznaka">Godište</label><input className="unos" inputMode="numeric" value={f.godiste} onChange={p('godiste')} /></div>
        </div>
        <div className="red-polja">
          <div><label className="oznaka">Motor</label><input className="unos" value={f.motor} onChange={p('motor')} placeholder="1.9 TDI BXE" /></div>
          <div><label className="oznaka">Gorivo</label>
            <select className="unos" value={f.gorivo} onChange={p('gorivo')}>
              <option value="">—</option><option>Dizel</option><option>Benzin</option><option>Plin</option><option>Hibrid</option><option>Struja</option>
            </select>
          </div>
        </div>
        <div className="red-polja">
          <div><label className="oznaka">Cijena (KM, prazno = na upit)</label><input className="unos" inputMode="decimal" value={f.cijena_km} onChange={p('cijena_km')} /></div>
          <div><label className="oznaka">Količina</label><input className="unos" inputMode="numeric" value={f.kolicina} onChange={p('kolicina')} /></div>
          {dio?.id && (
            <div><label className="oznaka">Status</label>
              <select className="unos" value={f.status} onChange={p('status')}>
                <option value="aktivan">U prodaji</option><option value="prodan">Prodan</option>
              </select>
            </div>
          )}
        </div>
        {dio?.id && <p>Internet ID <b>{internetId(dio.id, dio.otpad_id)}</b></p>}
        <label className="oznaka">Točkovi<select className="unos" value={f.tocak||""} onChange={p("tocak")}><option value="">Ostali dijelovi</option>{Object.entries(vrsteTocka).map(([k,n])=><option key={k} value={k}>{n}</option>)}</select></label>
        {f.tocak && <div className="red-polja">{poljaTocka(f.tocak).map(k=><label key={k} className="oznaka">{oznakeTocka[k]}<input className="unos" value={f[k]||""} onChange={p(k)}/></label>)}</div>}
        <div className="red-polja">
          {specifikacije.map(([k, naziv, primjer]) => (
            <label className="oznaka" key={k}>{naziv}
              {k === 'euro_norma' ? (
                <select className="unos" value={f[k] ?? ''} onChange={p(k)}>
                  <option value="">Nije navedena</option>
                  {euroNorme.map(n => <option key={n}>{n}</option>)}
                </select>
              ) : <input className="unos" value={f[k] ?? ''} placeholder={primjer} onChange={p(k)} />}
            </label>
          ))}
        </div>
        <label className="oznaka">Opis</label>
        <textarea className="unos" rows="3" value={f.opis} onChange={p('opis')} />
        <label className="oznaka">Slike</label>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {f.slike.map((s) => (
            <div key={s} style={{ position: 'relative' }}>
              <img src={s} alt="" style={{ width: 72, height: 56, objectFit: 'cover', borderRadius: 8 }} />
              <button type="button" onClick={() => setF({ ...f, slike: f.slike.filter((x) => x !== s) })}
                style={{ position: 'absolute', top: -6, right: -6, width: 22, height: 22, borderRadius: 11, border: 0, background: '#e5486b', color: '#fff', cursor: 'pointer' }}>×</button>
            </div>
          ))}
          <label className="dugme obrub malo" style={{ height: 56 }}>
            <I.Upload />Dodaj<input type="file" accept="image/*" multiple hidden onChange={posaljiSlike} />
          </label>
        </div>
        {greska && <div className="greska">{greska}</div>}
        <button className="dugme puno" style={{ marginTop: 16 }} disabled={salje}>{salje ? 'Snimam…' : 'Snimi'}</button>
      </form>
    </Modal>
  );
}

function PanelDijelovi({ onPromjena }) {
  const { cijena, obavijest } = useApp();
  const [podaci, setPodaci] = useState(null);
  const [status, setStatus] = useState('aktivan');
  const [q, setQ] = useState('');
  const [trazi, setTrazi] = useState('');
  const [strana, setStrana] = useState(1);
  const [uredi, setUredi] = useState(null);
  const [greska, setGreska] = useState(false);
  const [verzija, osvjezi] = useState(0);
  const ucitaj = () => osvjezi(v => v + 1);

  useEffect(() => {
    if (q.trim() === trazi) return;
    const timer = setTimeout(() => {
      setTrazi(q.trim());
      setStrana(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [q, trazi]);

  useEffect(() => {
    const c = new AbortController();
    setGreska(false);
    setPodaci(null);
    api(`/moj-otpad/dijelovi${qs({ status, q: trazi, strana })}`, { signal: c.signal })
      .then(data => { if (!c.signal.aborted) setPodaci(data); })
      .catch(() => { if (!c.signal.aborted) setGreska(true); });
    return () => c.abort();
  }, [status, trazi, strana, verzija]);

  async function obrisi(d) {
    if (!confirm(`Obrisati "${d.naziv}"?`)) return;
    await api(`/moj-otpad/dijelovi/${d.id}`, { metoda: 'DELETE' });
    ucitaj(); onPromjena();
  }

  return (
    <div className="kartica kartica-tijelo">
      <form className="panel-filter" onSubmit={e => { e.preventDefault(); setStrana(1); setTrazi(q.trim()); }}>
        <input type="search" className="unos" value={q} onChange={e => setQ(e.target.value)}
          aria-label="Pretraži dijelove" placeholder="Naziv, OEM, šifra ili ID" />
        <select className="unos" aria-label="Status dijelova" value={status}
          onChange={e => { setStatus(e.target.value); setTrazi(q.trim()); setStrana(1); }}>
          <option value="aktivan">U prodaji</option><option value="prodan">Prodani</option><option value="">Svi</option>
        </select>
      </form>
      {greska ? <div role="alert">Učitavanje nije uspjelo. <button className="dugme obrub malo" onClick={ucitaj}>Pokušaj ponovo</button></div>
        : !podaci ? <Ucitavanje /> : (
        <>
          <div className="tiho malo" style={{ marginBottom: 6 }}>{podaci.ukupno} dijelova</div>
          <div className="tabela-omot">
            <table className="tabela panel-dijelovi">
              <thead><tr><th>Dio</th><th>Vozilo</th><th>Cijena</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {podaci.dijelovi.map((d) => (
                  <tr key={d.id}>
                    <td><Link className="naruceni-dio" to={`/dio/${d.id}`}><b>{d.naziv}</b></Link><div className="tiho malo">{d.oem} · ID {internetId(d.id, d.otpad_id)}{d.spec?.interna_sifra && ` · šifra ${d.spec.interna_sifra}`}{d.tezina != null ? ` · ${Number(d.tezina)} kg` : ' · težina nepoznata'}</div></td>
                    <td className="malo">{nazivVozila(d) || <span className="tiho">nije povezano</span>}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{d.cijena_km > 0 ? cijena(d.cijena_km) : <span className="tiho">na upit</span>}</td>
                    <td><span className={`status status-${d.status}`}>{d.status}</span></td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <button className="dugme obrub malo" onClick={() => setUredi(d)}>Uredi</button>{' '}
                      <button className="dugme opasno malo" onClick={() => obrisi(d)}>Obriši</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {podaci.ukupno > 50 && (
            <div className="stranice">
              <button className="dugme obrub malo" disabled={strana <= 1} onClick={() => setStrana(strana - 1)}>←</button>
              <span className="tiho">{strana} / {Math.ceil(podaci.ukupno / 50)}</span>
              <button className="dugme obrub malo" disabled={strana >= Math.ceil(podaci.ukupno / 50)} onClick={() => setStrana(strana + 1)}>→</button>
            </div>
          )}
        </>
      )}
      {uredi && <FormaDijela dio={uredi} onZatvori={() => setUredi(null)} onSnimljeno={() => { setUredi(null); ucitaj(); onPromjena(); }} />}
    </div>
  );
}

// ---------- Narudžbe ----------

function BrojPosiljke({ n, osvjezi }) {
  const [unos, postavi] = useState(null);
  const [radi, cekaj] = useState(false);
  const [greska, prijavi] = useState('');
  if (n.posiljka) return <div className="info">Broj pošiljke <b>{n.posiljka}</b></div>;
  if (n.nacin !== 'dostava' || !['poslana', 'zavrsena'].includes(n.status)) return null;
  if (unos === null) return <button className="info" onClick={() => postavi('')}>Dodaj broj pošiljke</button>;
  async function snimi(e) {
    e.preventDefault();
    if (radi || !unos.trim()) return;
    cekaj(true);
    prijavi('');
    try {
      await api(`/moj-otpad/narudzbe/${n.id}`, { metoda: 'PUT',
        tijelo: { status: 'broj', prethodni: n.status, posiljka: unos.trim() } });
      await osvjezi();
    } catch (err) { prijavi(err.message); }
    finally { cekaj(false); }
  }
  return <form className="info upit-unos" onSubmit={snimi}>
    <label>Broj pošiljke<input className="unos" autoFocus maxLength={100} value={unos}
      disabled={radi} onChange={e => postavi(e.target.value)} /></label>
    <button className="dugme malo" disabled={radi || !unos.trim()}>Sačuvaj</button>
    <button type="button" className="dugme obrub malo" disabled={radi}
      onClick={() => { postavi(null); prijavi(''); }}>Odustani</button>
    {greska && <span role="alert">{greska}</span>}
  </form>;
}

function PanelNarudzbe({ onPromjena }) {
  const { snimak, zapamti } = usePovratak();
  const [unos, setUnos] = useState(snimak?.pojam || '');
  const [pojam, setPojam] = useState(unos);
  const [stranica, setStranica] = useState(snimak?.stranica || 1);
  const [jos, setJos] = useState(false);
  const pretraga = useRef(null);
  useEffect(() => {
    if (unos.trim() === pojam) return;
    const timer = setTimeout(() => {
      setPojam(unos.trim());
      setStranica(1);
      setLista(null);
      setJos(false);
    }, 300);
    return () => clearTimeout(timer);
  }, [unos, pojam]);
  function idiNa(broj) {
    setLista(null);
    setJos(false);
    setStranica(broj);
    pretraga.current.scrollIntoView({block:'center'});
  }
  function zapamtiStavku(e) {
    if (!e.target.closest('.naruceni-dio')) return;
    const otvorene = Array.from(e.currentTarget.querySelectorAll('details[data-narudzba][open]'), el => el.dataset.narudzba);
    zapamti({ otvorene, pojam, stranica, poslate: !!e.currentTarget.querySelector('.nar-poslate[open]') })(e);
  }
  const { cijena, obavijest } = useApp();
  async function kopirajSifru(sifra) {
    try {
      await navigator.clipboard.writeText(sifra);
      obavijest('Šifra kopirana');
    } catch {
      obavijest('Označite šifru i kopirajte je ručno.');
    }
  }
  const [lista, setLista] = useState(null);
  const [greska, setGreska] = useState(false);
  const zahtjev = useRef(0);
  const ucitaj = useCallback(async signal => {
    const id = ++zahtjev.current;
    try {
      const podaci = await api('/moj-otpad/narudzbe' + (pojam ? '?' + new URLSearchParams({q: pojam, stranica}) : ''), {signal});
      if (!Array.isArray(podaci)) throw new Error();
      if (id !== zahtjev.current || signal?.aborted) return;
      setJos(!!pojam && podaci.length > 20);
      setLista(pojam ? podaci.slice(0, 20) : podaci);
      setGreska(false);
    } catch {
      if (id === zahtjev.current && !signal?.aborted) setGreska(true);
    }
  }, [pojam, stranica]);
  useOsvjezavanje(ucitaj, 10000);
  async function status(n, s) {
    const tijelo={status:s, prethodni:n.status};
    if(s==='otkazana'){
      tijelo.razlog=prompt('Razlog otkazivanja (obavezno)');
      if(!tijelo.razlog?.trim()) return;
    }
    if(s==='poslana' && n.nacin==='dostava'){
      tijelo.posiljka=prompt('Broj pošiljke (nije obavezno)','');
      if(tijelo.posiljka===null) return;
    }
    if(s==='postarina'){
      tijelo.postarina=prompt('Informativna poštarina u KM',n.naknadna_dostava??'');
      if(tijelo.postarina===null) return;
    }
    try { await api(`/moj-otpad/narudzbe/${n.id}`, { metoda: 'PUT', tijelo }); } catch (e) { alert(e.message); return; }
    ucitaj(); onPromjena();
  }
  const granica = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const zaArhivu = n => !pojam && n.status === 'poslana' && Date.parse(n.kreiran) < granica;
  const poslate = lista?.filter(zaArhivu) ?? [];
  const prikaziNarudzbu = n => (
    <details key={n.id} className="primljena-narudzba" data-status={n.status} data-narudzba={n.id}
      open={snimak?.otvorene?.includes(String(n.id))}>
      <summary>
        <span className="nar-red">
          <strong>#{n.id} · {n.ime}</strong>
          <span className={`status status-${n.status}`}>{STATUS_NAR[n.status]}</span>
        </span>
        <span className="nar-red">
          <span className="tiho malo">{prikaziDatum(n.kreiran, true)} · Stavke ({n.stavke?.length ?? 0})</span>
          <strong className="nar-cijena">{cijena(Number(n.ukupno_km) + Number(n.dostava_km || 0))}</strong>
        </span>
        {n.dostava_po_dogovoru && <span className="tiho malo nar-postarina">+ poštarina po dogovoru</span>}
      </summary>
      <div className="nar-sadrzaj">
        <div className="nar-kontakt">
          <div className="nar-primalac">
            <span className="nar-adresa tiho malo">
              {n.nacin === 'licno' ? <><I.Lokacija />Lično preuzimanje</> : <><I.Kamion />Adresa za slanje</>}
            </span>
            <b>{n.naziv_primaoca || n.primalac || n.ime}</b>
            {n.nacin !== 'licno' && <>
              <span>{n.adresa}</span>
              <span>{[n.postanski_broj,n.grad].filter(Boolean).join(' ')}</span>
            </>}
            <span>{n.telefon}</span>
          </div>
          {n.telefon && <Kontakt ikonice telefon={n.telefon} grad={n.grad} viber={n.telefon} whatsapp={n.telefon} />}
        </div>
        {(n.stavke || []).map(s => (
          <div key={s.id} data-dio={`stavka-${s.id}`} className="primljena-stavka">
            {s.interna_sifra ? (
              <div className="sifra-narudzbe">
                <span className="tiho malo">Interna šifra</span>
                <strong>{s.interna_sifra}</strong>
                <button type="button" className="nar-kopiraj" title="Kopiraj šifru" onClick={() => kopirajSifru(s.interna_sifra)}
                  aria-label={`Kopiraj šifru ${s.interna_sifra}`}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <rect x="8" y="8" width="13" height="13" rx="2" />
                    <path d="M15 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v9a1 1 0 0 0 1 1h1" />
                  </svg>
                </button>
              </div>
            ) : <span className="tiho malo">Interna šifra nije dostupna</span>}
            <div className="malo">
              {s.dio_id ? <Link className="naruceni-dio" to={`/dio/${s.dio_id}`}>{s.naziv}</Link> : s.naziv}
              {s.oem && ` · OEM ${s.oem}`} · {cijena(s.cijena_km)}
            </div>
          </div>
        ))}
        {n.kurir && <div>{n.kurir} · {n.dostava_po_dogovoru?'po dogovoru':cijena(n.dostava_km)}</div>}
        {n.napomena && <div className="malo tiho">Napomena: {n.napomena}</div>}
        <div className="nar-akcije">
          {n.status === 'nova' && <button className="dugme malo" onClick={() => status(n, 'potvrdjena')}>Potvrdi</button>}
          {n.status==='potvrdjena' && <button className="dugme malo" onClick={()=>status(n,'poslana')}>Označi kao poslato</button>}
          {['nova','potvrdjena'].includes(n.status) && <button className="dugme opasno malo" onClick={()=>status(n,'otkazana')}>{n.status==='nova'?'Odbij':'Otkaži'}</button>}
          {n.dostava_po_dogovoru && n.status!=='otkazana' && <button className="info" onClick={()=>status(n,'postarina')}>Poštarina {n.naknadna_dostava!=null && <b>{cijena(n.naknadna_dostava)}</b>}</button>}
          {n.razlog && <p>{n.razlog}</p>}
          <BrojPosiljke n={n} osvjezi={ucitaj} />
        </div>
      </div>
    </details>
  );
  return (
    <div className="kartica kartica-tijelo">
      <div className="traka">
        <h2>Primljene narudžbe</h2>
        <button className="dugme obrub malo" onClick={()=>ucitaj()}>Osvježi</button>
      </div>
      <input ref={pretraga} type="search" className="unos" value={unos} maxLength={100}
        aria-label="Pretraži primljene narudžbe" placeholder="Broj, kupac, telefon, dio ili šifra"
        style={{marginBottom: 12, fontSize: 16}} onChange={e => setUnos(e.target.value)} />
      {greska && <p role="alert" className="greska">Učitavanje narudžbi nije uspjelo. Pokušajte ponovo.</p>}
      {!greska && !lista && <Ucitavanje />}
      {!greska && lista && !lista.length && <p className="tiho">{pojam ? 'Nema rezultata za ovu pretragu.' : 'Još nema narudžbi.'}</p>}
      <div className="primljene-narudzbe" onClickCapture={zapamtiStavku}>
        {lista?.filter(n => !zaArhivu(n)).map(prikaziNarudzbu)}
        {poslate.length > 0 && (
          <details className="nar-poslate" open={snimak?.poslate}>
            <summary>Poslate narudžbe starije od 7 dana ({poslate.length})</summary>
            <div className="primljene-narudzbe">{poslate.map(prikaziNarudzbu)}</div>
          </details>
        )}
        {pojam && (jos || stranica > 1) && <nav className="nar-red" aria-label="Rezultati pretrage narudžbi">
          <button className="dugme obrub malo" disabled={stranica === 1} onClick={() => idiNa(stranica-1)}>← Nazad</button>
          <b>{stranica}</b>
          <button className="dugme obrub malo" disabled={!jos} onClick={() => idiNa(stranica+1)}>Dalje →</button>
        </nav>}
      </div>
    </div>
  );
}

// ---------- Upiti ----------

function PanelUpiti({ onPromjena }) {
  const [lista, setLista] = useState(null);
  const [odgovori, setOdgovori] = useState({});
  const ucitaj = () => api('/moj-otpad/upiti').then(setLista).catch(() => setLista([]));
  useEffect(() => { ucitaj(); const t=setInterval(ucitaj,15000);return ()=>clearInterval(t); }, []);
  async function snimi(u, status) {
    try {await api(`/moj-otpad/upiti/${u.id}`, { metoda: 'PUT', tijelo: u.za_cijenu ? {cijena:odgovori[u.id]} : { odgovor: odgovori[u.id] || null, status } });} catch(e){alert(e.message);}
    ucitaj(); onPromjena();
  }
  if (!lista) return <Ucitavanje />;
  return (
    <div className="kartica kartica-tijelo">
      <h2>Upiti</h2>
      {!lista.length && <p className="tiho">Još nema upita.</p>}
      <div className="panel-upiti">
        {lista.map((u) => (
          <article key={u.id}>
            <div className="nar-red">
              <strong>{u.dio && u.dio_id ? <Link className="naruceni-dio" to={`/dio/${u.dio_id}`}>{u.dio}</Link> : u.dio || 'Opšti upit'}</strong>
              <span className={`status status-${u.status}`}>{{novi:'Novi', odgovoren:'Odgovoreno', zatvoren:'Zatvoreno'}[u.status]}</span>
            </div>
            <div className="nar-red malo">
              <span>{u.ime}{u.telefon && <> · <a href={`tel:${u.telefon}`}>{u.telefon}</a></>}</span>
              <span className="tiho">{prikaziDatum(u.kreiran, true)}</span>
            </div>
            {u.poruka && <p>{u.poruka}</p>}
            {u.odgovor && <div className="info upit-odgovor"><b>Vaš odgovor</b><div>{u.odgovor}</div></div>}
            {u.ponuda_km != null && <div className="info upit-odgovor nar-red">
              <strong>{u.ponuda_km} KM</strong>
              <span>{Date.parse(u.vrijedi_do) > Date.now() ? 'Važi do ' + prikaziDatum(u.vrijedi_do, true) : 'Ponuda je istekla'}</span>
            </div>}
            {u.za_cijenu && u.status==='novi' && <div className="info upit-unos">
              {u.prijedlog && <button className="dugme obrub malo" onClick={()=>setOdgovori({...odgovori,[u.id]:u.prijedlog})}>Predloži cijenu · {u.prijedlog} KM</button>}
              <input aria-label="Cijena u KM" className="unos" inputMode="decimal" placeholder="Cijena u KM" value={odgovori[u.id]||''} onChange={e=>setOdgovori({...odgovori,[u.id]:e.target.value})}/>
              <button className="dugme malo" disabled={!odgovori[u.id]} onClick={()=>snimi(u)}>Pošalji cijenu</button>
            </div>}
            {!u.za_cijenu && u.status === 'novi' && (
              <div className="info upit-unos">
                <textarea className="unos" rows="2" placeholder="Napišite odgovor kupcu"
                  value={odgovori[u.id] || ''} onChange={(e) => setOdgovori({ ...odgovori, [u.id]: e.target.value })} />
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button className="dugme malo" disabled={!odgovori[u.id]} onClick={() => snimi(u, 'odgovoren')}>Odgovori</button>
                  <button className="dugme obrub malo" onClick={() => snimi(u, 'zatvoren')}>Riješeno telefonom</button>
                </div>
              </div>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}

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

// ---------- Zahtjevi kupaca ----------

function PanelZahtjevi() {
  const { cijena, obavijest } = useApp();
  const [lista, setLista] = useState(null);
  const [forme, setForme] = useState({});
  const ucitaj = () => api('/moj-otpad/zahtjevi').then(setLista).catch(() => setLista([]));
  useEffect(() => { ucitaj(); }, []);
  const f = (id) => forme[id] || {};
  const set = (id, k, v) => setForme({ ...forme, [id]: { ...f(id), [k]: v } });

  async function posalji(z) {
    try {
      await api(`/moj-otpad/zahtjevi/${z.id}/ponuda`, { metoda: 'POST', tijelo: f(z.id) });
      obavijest('Ponuda poslana'); ucitaj();
    } catch (e) { obavijest(e.message); }
  }

  if (!lista) return <Ucitavanje />;
  return (
    <div className="kartica kartica-tijelo">
      <p className="tiho" style={{ marginTop: 0 }}>Kupci objavljuju dijelove koje ne mogu naći. Pošaljite ponudu, a kupac vas vidi s telefonom i može nazvati.</p>
      {!lista.length && <p className="tiho">Trenutno nema otvorenih zahtjeva.</p>}
      <div className="lista-stavki">
        {lista.map((z) => (
          <div key={z.id}>
            <div className="traka" style={{ marginBottom: 2 }}>
              <b>{z.naziv}</b>
              <span className="tiho malo">{prikaziDatum(z.kreiran)} · {z.broj_ponuda} ponuda</span>
            </div>
            <div className="malo">
              {nazivVozila(z)}{z.godiste ? `, ${z.godiste}` : ''}{z.motor ? `, ${z.motor}` : ''}{z.oem ? ` · OEM ${z.oem}` : ''}{z.grad ? ` · ${z.grad}` : ''}
            </div>
            {z.opis && <div className="malo tiho">{z.opis}</div>}
            {z.ponuda_id ? (
              <div className="uspjeh">Poslali ste ponudu{z.ponuda_cijena ? `: ${cijena(z.ponuda_cijena)}` : ''}. {z.ponuda_poruka}</div>
            ) : (
              <div style={{ marginTop: 8 }}>
                {z.moguci?.length > 0 && (
                  <select className="unos" style={{ marginBottom: 6 }} value={f(z.id).dio_id || ''}
                    onChange={(e) => { const d = z.moguci.find((x) => String(x.id) === e.target.value); setForme({ ...forme, [z.id]: { ...f(z.id), dio_id: e.target.value, cijena_km: d?.cijena_km || f(z.id).cijena_km } }); }}>
                    <option value="">Imate odgovarajući dio u ponudi? Izaberite ga</option>
                    {z.moguci.map((d) => <option key={d.id} value={d.id}>{d.naziv}{d.oem ? ` (${d.oem})` : ''} · {d.cijena_km} KM</option>)}
                  </select>
                )}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <input className="unos" style={{ width: 120 }} inputMode="decimal" placeholder="Cijena KM" value={f(z.id).cijena_km || ''} onChange={(e) => set(z.id, 'cijena_km', e.target.value)} />
                  <input className="unos" style={{ flex: 1, minWidth: 160 }} placeholder="Poruka kupcu" value={f(z.id).poruka || ''} onChange={(e) => set(z.id, 'poruka', e.target.value)} />
                  <button className="dugme malo" style={{ height: 'auto' }} onClick={() => posalji(z)}>Pošalji ponudu</button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- Profil ----------

// Cjenovnik brze pošte: pošta → razredi "do X kg = Y KM"
const preporuceniRazredi = [1, 2, 5, 10, 20, 30, 50];
const noviRazred = () => ({ do_kg: '', cijena_km: '' });
const novaPosta = () => ({ naziv: '', razredi: [noviRazred()] });

function CjenovnikPoste() {
  const { obavijest } = useApp();
  const [sluzbe, setSluzbe] = useState(null);
  const [greska, setGreska] = useState('');
  const [izmjena, setIzmjena] = useState(false);

  const [poste, setPoste] = useState([]);
  useEffect(() => {
    Promise.all([api('/moj-otpad/postarina'), api('/moj-otpad/poste')]).then(([s, lista]) => {
      setPoste(lista);
      setSluzbe(s.length ? s.map(x => ({ naziv:x.naziv, razredi:x.razredi.map(r => ({
        do_kg:String(r.do_kg), cijena_km:String(r.cijena_km)
      })) })) : [novaPosta()]);
    }).catch(() => setGreska('Učitavanje cjenovnika nije uspjelo. Osvježite stranicu.'));
  }, []);
  if (!sluzbe) return greska ? <div role="alert" className="greska">{greska}</div> : <Ucitavanje />;
  const slobodne = poste.filter(naziv => !sluzbe.some(s => s.naziv === naziv));

  const mijenjaj = (fn) => { setSluzbe((s) => fn(structuredClone(s))); setIzmjena(true); };
  const setPolje = (i, j, k, v) => mijenjaj((s) => { s[i].razredi[j][k] = v; return s; });

  async function snimi() {
    setGreska('');
    try {
      const r = await api('/moj-otpad/postarina', { metoda: 'PUT', tijelo: { sluzbe } });
      setSluzbe(r.length ? r.map((x) => ({ naziv: x.naziv, razredi: x.razredi.map((y) => ({ do_kg: String(y.do_kg), cijena_km: String(y.cijena_km) })) })) : [novaPosta()]);
      setIzmjena(false);
      obavijest('Cjenovnik snimljen');
    } catch (e) { setGreska(e.message); }
  }

  return (
    <div className="kartica kartica-tijelo" style={{ marginBottom: 12 }}>
      <h2>Brza pošta</h2>
      <p className="tiho malo" style={{ marginTop: 0 }}>
        Izaberite pošte s kojima šaljete i cijenu za svaki razred težine. Sajt sabere težinu dijelova u paketu i kupcu pokaže tačnu poštarinu.
      </p>
      {sluzbe.map((s, i) => (
        <div key={i} className="posta-blok">
          <div className="posta-zaglavlje">
            <select className="unos" style={{minWidth:0}} aria-label={`Brza pošta ${i + 1}`} value={s.naziv}
              onChange={e => { const naziv = e.target.value; mijenjaj(x => { x[i].naziv = naziv; return x; }); }}>
              <option value="" disabled>{poste.length ? 'Izaberite poštu' : 'Nema dostupnih pošta'}</option>
              {s.naziv && !poste.includes(s.naziv) && <option value={s.naziv}>{s.naziv} (postojeća)</option>}
              {poste.filter(n => n === s.naziv || slobodne.includes(n)).map(n => <option key={n}>{n}</option>)}
            </select>
            <button type="button" className="ikona-dugme" aria-label="Obriši poštu" title="Obriši poštu"
              onClick={() => mijenjaj((x) => { x.splice(i, 1); return x.length ? x : [novaPosta()]; })}><I.Zatvori /></button>
          </div>
          {s.razredi.every(r => !r.do_kg.trim() && !r.cijena_km.trim()) &&
            <button type="button" className="dugme obrub malo" onClick={() => mijenjaj(x => {
              x[i].razredi = preporuceniRazredi.map(kg => ({ do_kg: String(kg), cijena_km: '' }));
              return x;
            })}>Unesi preporučene razrede</button>}
          {s.razredi.map((r, j) => (
            <div key={j} className="razred">
              <span className="tiho">do</span>
              <input className="unos" inputMode="decimal" value={r.do_kg} onChange={(e) => setPolje(i, j, 'do_kg', e.target.value)} aria-label="do kg" />
              <span className="tiho">kg</span>
              <input className="unos" inputMode="decimal" value={r.cijena_km} onChange={(e) => setPolje(i, j, 'cijena_km', e.target.value)} aria-label="cijena KM" />
              <span className="tiho">KM</span>
              <button type="button" className="ikona-dugme malo-x" aria-label="Obriši red"
                onClick={() => mijenjaj((x) => { x[i].razredi.splice(j, 1); if (!x[i].razredi.length) x[i].razredi.push(noviRazred()); return x; })}><I.Zatvori /></button>
            </div>
          ))}
          <button type="button" className="dugme obrub malo" onClick={() => mijenjaj((x) => { x[i].razredi.push(noviRazred()); return x; })}>+ Dodaj težinu</button>
        </div>
      ))}
      <div className="akcije">
        <button type="button" className="dugme sekundarno" onClick={() => mijenjaj((x) => [...x, novaPosta()])} disabled={!slobodne.length || sluzbe.some(s => !s.naziv)}>+ Dodaj poštu</button>
        <button type="button" className="dugme" onClick={snimi} disabled={!izmjena}>Snimi cjenovnik</button>
      </div>
      {greska && <div className="greska">{greska}</div>}
    </div>
  );
}

// ---------- Stranica: Brza pošta ----------

function StranicaPosta() {
  return (
    <>
      <CjenovnikPoste />
      <TezineTipova />
      <div className="info">
        Bez poznate težine ili odgovarajuće tarife dostava je po dogovoru. Poštarinu možete naknadno upisati na narudžbi.
      </div>
    </>
  );
}

function TezineTipova() {
  const { obavijest } = useApp();
  const [snima, setSnima] = useState(false);
  const [snimljeno, setSnimljeno] = useState(false);
  const traka = useRef(null);
  const [podaci, setPodaci] = useState(null);
  const [izmjene, setIzmjene] = useState({});
  const [filter, setFilter] = useState('');
  const [samoMoji, setSamoMoji] = useState(false);
  const [greska, setGreska] = useState('');
  const ucitaj = () => api('/moj-otpad/tezine').then((r) => { setPodaci(r); setIzmjene({}); }).catch(() => {});
  useEffect(() => { ucitaj(); }, []);
  if (!podaci) return null;

  if (snimljeno) return (
    <div className="kartica kartica-tijelo nar-red" style={{ marginTop: 12 }}>
      <strong role="status">✓ Težine su snimljene.</strong>
      <button className="dugme obrub malo" disabled={snima} onClick={() => setSnimljeno(false)}>Uredi težine</button>
    </div>
  );

  const vrijednost = (t) => (t.id in izmjene ? izmjene[t.id] : t.moja_kg != null ? String(Number(t.moja_kg)) : '');
  const broj = Object.keys(izmjene).length;
  async function snimi() {
    if (snima || !broj) return;
    setSnima(true);
    setGreska('');
    try {
      // Server prihvata do 500 izmjena po zahtjevu.
      const unosi = Object.entries(izmjene);
      for (let i = 0; i < unosi.length; i += 500) {
        const tezine = Object.fromEntries(unosi.slice(i, i + 500));
        await api('/moj-otpad/tezine', { metoda: 'PUT', tijelo: { tezine } });
      }
      if (!traka.current) return;
      setSnimljeno(true);
      setFilter('');
      setSamoMoji(false);
      obavijest('Težine su snimljene.');
      window.scrollTo({ top: 0, behavior: 'instant' });
      await ucitaj();
    } catch (e) { setGreska(e.message); }
    finally { setSnima(false); }
  }

  const f = filter.trim().toLowerCase();
  const lista = podaci.tipovi.filter((t) =>
    (!f || t.naziv.toLowerCase().includes(f) || (t.kategorija || '').toLowerCase().includes(f)) &&
    (!samoMoji || t.dijelova > 0 || t.moja_kg != null));
  const preporuke = lista.filter(t => vrijednost(t).trim() === '' && Number(t.standard_kg) > 0);
  function unesiPreporuceno() {
    const nove = { ...izmjene };
    for (const t of preporuke) nove[t.id] = String(Number(t.standard_kg));
    setIzmjene(nove);
  }
  const grupe = lista.reduce((a, t) => { (a[t.kategorija || 'Ostalo'] ||= []).push(t); return a; }, {});

  return (
    <div className="kartica kartica-tijelo" style={{ marginTop: 12 }}>
      <h2>Težine tipova dijelova</h2>
      <p className="tiho malo" style={{ marginTop: 0 }}>
        Po težini se bira razred u cjenovniku pošte. Upišite koliko kod vas teži spakovan dio. Prazno polje znači da važi standardna težina (siva).
        {podaci.bez_tezine > 0 && <> Dijelova bez tipa i težine: <b>{podaci.bez_tezine}</b>.</>}
      </p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
        <input className="unos" style={{ flex: 1, minWidth: 160 }} placeholder="Traži tip, npr. letva" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <label className="cekiranje"><input type="checkbox" checked={samoMoji} onChange={(e) => setSamoMoji(e.target.checked)} />Samo tipovi koje imam</label>
      </div>
      <button type="button" className="dugme obrub malo" onClick={unesiPreporuceno}
        disabled={snima || !preporuke.length}>Unesi preporučeno ({preporuke.length})</button>
      <p className="tiho malo">Popunjava samo prazna polja prikazanih tipova.</p>
      {Object.entries(grupe).map(([g, tipovi]) => (
        <div key={g} className="grupa-tezina">
          <div className="grupa-tezina-naslov">{g}</div>
          {tipovi.map((t) => {
            const v = vrijednost(t);
            return (
              <div key={t.id} className={`tezina-red ${v !== '' ? 'moja' : ''}`}>
                <span className="tezina-naziv">{t.naziv}{t.dijelova > 0 && <small> · {t.dijelova} kom</small>}</span>
                <input className="unos" inputMode="decimal" disabled={snima} value={v} placeholder={String(Number(t.standard_kg))}
                  aria-label={`Težina: ${t.naziv}`}
                  onChange={(e) => setIzmjene({ ...izmjene, [t.id]: e.target.value })} />
                <span className="tiho">kg</span>
              </div>
            );
          })}
        </div>
      ))}
      {!lista.length && <p className="tiho">Nema tipova za ovu pretragu.</p>}
      <div ref={traka} className="snimi-traka" style={{ flexWrap: 'wrap' }}>
        {greska && <div role="alert" className="greska" style={{width:'100%'}}>{greska}</div>}
        <button className="dugme" onClick={snimi} disabled={snima || !broj}>{snima ? 'Snimam…' : broj ? `Snimi težine (${broj})` : 'Snimi težine'}</button>
        {broj > 0 && <button className="dugme obrub" disabled={snima} onClick={() => setIzmjene({})}>Poništi</button>}
      </div>
    </div>
  );
}

function TelegramVeza({ telegram, onPromjena }) {
  const { obavijest } = useApp();
  const [link, setLink] = useState(null);
  if (!telegram.ukljucen) return (
    <div className="kartica kartica-tijelo" style={{ marginBottom: 12 }}>
      <h2>Obavještenja na Telegram</h2>
      <p className="tiho" style={{ margin: 0 }}>Administrator još nije podesio Telegram bota na serveru.</p>
    </div>
  );
  async function povezi() {
    try { const r = await api('/moj-otpad/telegram', { metoda: 'POST' }); setLink(r.link); window.open(r.link, '_blank'); }
    catch (e) { obavijest(e.message); }
  }
  return (
    <div className="kartica kartica-tijelo" style={{ marginBottom: 12 }}>
      <h2>Obavještenja na Telegram</h2>
      {telegram.povezan ? (
        <>
          <div className="uspjeh">Povezano. Narudžbe, upiti i zahtjevi kupaca stižu vam na Telegram.</div>
          <div className="akcije">
            <button className="dugme sekundarno" onClick={async () => { const r = await api('/moj-otpad/telegram/test', { metoda: 'POST' }); obavijest(r.ok ? 'Poslano, provjerite Telegram' : 'Slanje nije uspjelo'); }}>Pošalji test poruku</button>
            <button className="dugme opasno" onClick={async () => { await api('/moj-otpad/telegram', { metoda: 'DELETE' }); onPromjena(); }}>Isključi</button>
          </div>
        </>
      ) : (
        <>
          <p className="tiho" style={{ marginTop: 0 }}>Kliknite dugme, u Telegramu pritisnite <b>Start</b> i gotovo. Svaka nova narudžba i upit stižu vam odmah na telefon.</p>
          <button className="dugme" onClick={povezi}>Poveži Telegram</button>
          {link && <p className="malo">Ako se Telegram nije otvorio: <a href={link} target="_blank" rel="noreferrer">{link}</a>. Nakon klika na Start <button className="dugme obrub malo" onClick={onPromjena}>osvježi</button></p>}
        </>
      )}
    </div>
  );
}

function PanelProfil({ profil, onSnimljeno }) {
  const { obavijest } = useApp();
  const [f, setF] = useState(() => Object.fromEntries(
    ['naziv', 'grad', 'postanski_broj', 'adresa', 'telefon', 'viber','whatsapp','jib','ponuda_dana','email', 'mapa_link', 'opis', 'dostava_info'].map((k) => [k, k === "mapa_link" ? lokacija(profil) : profil[k] ?? ""])
  ));
  const [greska, setGreska] = useState('');
  const [snima, setSnima] = useState(false);
  const [snimljeno, setSnimljeno] = useState(false);
  const p = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function snimi(e) {
    e.preventDefault();
    if (snima) return;
    const forma = e.currentTarget;
    setSnima(true);
    setSnimljeno(false);
    setGreska('');
    const kontroler = new AbortController();
    const rok = setTimeout(() => kontroler.abort(), 15000);
    try {
      const odgovor = await api('/moj-otpad/profil', { metoda: 'PUT', tijelo: f, signal: kontroler.signal });
      if (!odgovor?.id) throw new Error('Server nije potvrdio snimanje. Provjerite profil.');
      if (!forma.isConnected) return;
      setSnimljeno(true);
      obavijest('Profil je snimljen.');
      window.scrollTo({top: 0, behavior: 'instant'});
      onSnimljeno();
    } catch (err) {
      setGreska(kontroler.signal.aborted
        ? 'Server nije na vrijeme potvrdio snimanje. Unos je sačuvan u obrascu. Provjerite profil prije ponovnog pokušaja.'
        : err.message);
    } finally {
      clearTimeout(rok);
      setSnima(false);
    }
  }

  return (
    <>
    {snimljeno && <p className="uspjeh" role="status">✓ Profil je snimljen.</p>}
    <TelegramVeza telegram={profil.telegram} onPromjena={onSnimljeno} />
    <form className="kartica kartica-tijelo" onSubmit={snimi} onChange={() => setSnimljeno(false)}>
      <fieldset disabled={snima} style={{border:0, padding:0, margin:0, minWidth:0}}>
      <label className="oznaka">Naziv otpada</label>
      <input className="unos" value={f.naziv} onChange={p('naziv')} required />
      <div className="red-polja">
        <Mjesto pocetno={f} promjena={v=>setF(staro=>({...staro,...v}))} />
        <div><label className="oznaka">Ulica i broj</label><input className="unos" value={f.adresa} onChange={p('adresa')} /></div>
      </div>
      <div className="red-polja">
        <label className="oznaka">JIB / PIB<input className="unos" inputMode="numeric" pattern="[0-9]{9}|[0-9]{13}" title="JIB ima 13 cifara, PIB ima 9" required={!!profil.jib} value={f.jib} onChange={p('jib')}/></label>
        <label className="oznaka" title="Važenje novih ponuda u danima">Rok ponude (dana)<input className="unos" type="number" required min="1" max="365" value={f.ponuda_dana} onChange={p("ponuda_dana")}/></label>
        {['viber','whatsapp'].map(k=><label className="oznaka" key={k}>{k==='viber'?'Viber':'WhatsApp'}<input className="unos" type="tel" placeholder="Broj s pozivnim" value={f[k]} onChange={p(k)}/></label>)}
        <div><label className="oznaka">Telefon</label><input className="unos" value={f.telefon} onChange={p('telefon')} /></div>
        <div><label className="oznaka">Email</label><input className="unos" value={f.email} onChange={p('email')} /></div>
      </div>
      <label className="oznaka" htmlFor="mapa-link">Lokacija na mapi</label>
      <input id="mapa-link" type="url" className="unos" value={f.mapa_link} onChange={p("mapa_link")} placeholder="https://maps.app.goo.gl/…" />
      <div className="tiho malo">Zalijepite link iz Google Maps, Apple Maps ili OpenStreetMap.</div>
      <label className="oznaka">O otpadu</label>
      <textarea className="unos" rows="3" value={f.opis} onChange={p('opis')} />
      <h3 style={{ marginTop: 20 }}>Dostava</h3>
      <label className="oznaka">Informacije o dostavi</label>
      <textarea className="unos" rows="2" value={f.dostava_info} onChange={p('dostava_info')} placeholder="npr. Šaljemo brzom poštom, isporuka 1-2 dana. Krupni dijelovi po dogovoru." />
      {greska && <div className="greska" role="alert">{greska}</div>}
      <button className="dugme" style={{ marginTop: 14 }}>{snima ? 'Snimam…' : 'Snimi profil'}</button>
      </fieldset>
    </form>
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

// ---------- Potražnja ----------

function Red({ naziv, pod, vrijednost, max, oznaka, brojevi }) {
  return (
    <div className="potr-red">
      <div><div className="potr-naziv">{naziv}</div>{pod && <div className="tiho malo">{pod}</div>}</div>
      {oznaka}
      <div className="potr-traka"><span style={{ width: `${Math.max(3, (vrijednost / (max || 1)) * 100)}%` }} /></div>
      {brojevi && <div className="potr-brojevi">{brojevi}</div>}
    </div>
  );
}

function OznakaZalihe({ kodMene, naTrzistu }) {
  if (kodMene > 0) return <span className="potr-oznaka imam">imate {kodMene}</span>;
  if (naTrzistu === 0) return <span className="potr-oznaka nema">niko nema</span>;
  return <span className="potr-oznaka prilika">nemate</span>;
}

function Skraceno({ lista, n = 8, children }) {
  const [sve, setSve] = useState(false);
  return (
    <>
      {(sve ? lista : lista.slice(0, n)).map(children)}
      {lista.length > n && (
        <button className="dugme obrub malo" style={{ marginTop: 8 }} onClick={() => setSve(!sve)}>
          {sve ? 'Prikaži manje' : `Prikaži sve (${lista.length})`}
        </button>
      )}
    </>
  );
}

function PanelPotraznja() {
  const { cijena } = useApp();
  const [dana, setDana] = useState(30);
  const [d, setD] = useState(null);
  const [greska, setGreska] = useState('');
  useEffect(() => { setD(null); api(`/moj-otpad/potraznja?dana=${dana}`).then(setD).catch((e) => setGreska(e.message)); }, [dana]);
  if (greska) return <div className="greska">{greska}</div>;
  const t = d?.trziste;
  const maxV = d ? Math.max(...d.vozila.map((v) => v.kupaca), 1) : 1;
  const maxT = d ? Math.max(...d.tipovi.map((v) => v.kupaca), 1) : 1;
  const maxN = d ? Math.max(...d.nema.map((v) => v.kupaca), 1) : 1;
  const maxD = d ? Math.max(...d.moji.dnevno.map((x) => x.n), 1) : 1;
  return (
    <>
      <div className="kartica kartica-tijelo">
        <div className="traka">
          <h2 style={{ margin: 0 }}>Šta kupci traže</h2>
          <div className="izbor-perioda">
            {[[7, '7 dana'], [30, '30 dana'], [90, '3 mjeseca'], [365, 'godina']].map(([n, l]) => (
              <button key={n} className={dana === n ? 'aktivan' : ''} onClick={() => setDana(n)}>{l}</button>
            ))}
          </div>
        </div>
        <p className="tiho malo" style={{ marginTop: 6 }}>
          Pretrage, pregledi i upiti kupaca na cijelom sajtu (svi otpadi). Kupci su anonimni. Pomaže da znate koja vozila da kupujete i koje dijelove da prvo skinete i unesete.
        </p>
        {!d ? <Ucitavanje /> : (
          <div className="brojke">
            <div className="brojka"><b>{t.kupaca.toLocaleString('bs-BA')}</b><span>kupaca (dnevno različitih)</span></div>
            <div className="brojka"><b>{t.pretraga.toLocaleString('bs-BA')}</b><span>pretraga</span></div>
            <div className="brojka"><b>{t.pregleda.toLocaleString('bs-BA')}</b><span>pregleda dijelova</span></div>
            <div className="brojka"><b>{t.upita + t.zahtjeva}</b><span>upita i „tražim dio”</span></div>
            <div className="brojka"><b>{t.narudzbi}</b><span>naručenih dijelova</span></div>
          </div>
        )}
      </div>
      {d && (
        <div className="potr-mreza">
          <div className="kartica kartica-tijelo">
            <h3 style={{ marginTop: 0 }}>Najtraženija vozila</h3>
            {!d.vozila.length && <p className="tiho malo">Još nema podataka za ovaj period.</p>}
            <Skraceno lista={d.vozila}>{(v) => (
              <Red key={v.generacija_id} naziv={nazivVozila(v)}
                vrijednost={v.kupaca} max={maxV} oznaka={<OznakaZalihe kodMene={v.kod_mene} naTrzistu={v.na_trzistu} />}
                brojevi={<><span>{v.kupaca} kupaca</span><span>{v.pretraga} pretraga</span><span>{v.pregleda} pregleda</span>{v.upita > 0 && <span>{v.upita} upita</span>}{v.narudzbi > 0 && <span>{v.narudzbi} naručeno</span>}<span>na sajtu {v.na_trzistu} dijelova</span></>} />
            )}</Skraceno>
          </div>
          <div className="kartica kartica-tijelo">
            <h3 style={{ marginTop: 0 }}>Najtraženiji dijelovi</h3>
            {!d.tipovi.length && <p className="tiho malo">Još nema podataka za ovaj period.</p>}
            <Skraceno lista={d.tipovi}>{(v) => (
              <Red key={v.tip_id} naziv={v.naziv} vrijednost={v.kupaca} max={maxT}
                oznaka={<OznakaZalihe kodMene={v.kod_mene} naTrzistu={v.na_trzistu} />}
                brojevi={<><span>{v.kupaca} kupaca</span>{v.ozbiljnih > 0 && <span>{v.ozbiljnih} upita/narudžbi</span>}<span>na sajtu {v.na_trzistu}</span></>} />
            )}</Skraceno>
          </div>
          <div className="kartica kartica-tijelo">
            <h3 style={{ marginTop: 0 }}>Traže, a niko nema</h3>
            <p className="tiho malo" style={{ marginTop: 0 }}>Pretrage bez ijednog rezultata i „Tražim dio” zahtjevi. Ako imate ovo na placu, unesite ga.</p>
            {!d.nema.length && <p className="tiho malo">Nema neispunjenih traženja u ovom periodu.</p>}
            <Skraceno lista={d.nema}>{(v) => (
              <Red key={v.pojam} naziv={v.je_oem ? <code>{v.pojam}</code> : v.pojam} vrijednost={v.kupaca} max={maxN}
                oznaka={v.zahtjev ? <span className="potr-oznaka prilika">tražim dio</span> : null}
                brojevi={<><span>{v.kupaca} kupaca</span><span>{v.puta} puta</span><span>zadnje {prije(v.zadnje)}</span></>} />
            )}</Skraceno>
          </div>
          <div className="kartica kartica-tijelo">
            <h3 style={{ marginTop: 0 }}>Vaši dijelovi</h3>
            <div className="brojke">
              <div className="brojka"><b>{d.moji.pregleda}</b><span>pregleda</span></div>
              <div className="brojka"><b>{d.moji.upita}</b><span>upita</span></div>
              <div className="brojka"><b>{d.moji.narudzbi}</b><span>naručeno</span></div>
            </div>
            <div className="potr-dani" title="Pregledi vaših dijelova po danima">
              {d.moji.dnevno.map((x) => <span key={x.dan} title={`${prikaziDatum(x.dan)}: ${x.n}`} style={{ height: `${(x.n / maxD) * 100}%` }} />)}
            </div>
            <h4 style={{ margin: '14px 0 4px' }}>Najgledaniji</h4>
            {!d.moji.dijelovi.length && <p className="tiho malo">Još niko nije gledao vaše dijelove u ovom periodu.</p>}
            <Skraceno lista={d.moji.dijelovi}>{(x) => (
              <div key={x.id} className="potr-red">
                <div><Link to={`/dio/${x.id}`} className="potr-naziv">{x.naziv}</Link>
                  <div className="tiho malo">{nazivVozila(x)}{x.oem ? ` · ${x.oem}` : ''} · {x.cijena_km > 0 ? cijena(x.cijena_km) : 'na upit'}{x.status !== 'aktivan' ? ` · ${x.status}` : ''}</div></div>
                <div className="malo" style={{ textAlign: 'right' }}><b>{x.pregleda}</b> pregleda{x.upita ? <div className="tiho">{x.upita} upita</div> : null}</div>
              </div>
            )}</Skraceno>
            {d.moji.dijelovi.some((x) => x.pregleda >= 5 && !x.upita && !x.narudzbi) && (
              <p className="tiho malo">Dio s puno pregleda a bez upita često ima previsoku cijenu ili loše slike.</p>
            )}
          </div>
        </div>
      )}
    </>
  );
}
