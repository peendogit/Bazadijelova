// Panel otpada: dijelovi i forma za unos dijela
import { oznake as oznakeTocka, poljaTocka, vrste as vrsteTocka } from '../../../../tockovi.mjs';
import { nazivVozila } from '../../../../model.mjs';
import { internetId } from '../../../../internet-id.mjs';
import { specifikacije, euroNorme } from '../../specifikacije.js';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, qs } from '../../api.js';
import { useApp } from '../../store.jsx';
import { Modal, Ucitavanje } from '../../components/Zajednicko.jsx';
import * as I from '../../components/Ikone.jsx';


// ---------- Dijelovi ----------

const PRAZAN = { tip_id: '', tezina_kg: '', naziv: '', oem: '', marka_id: '', generacija_id: '', kategorija_id: '', km: '', godiste: '', motor: '', gorivo: '', cijena_km: '', kolicina: 1, opis: '', slike: [], status: 'aktivan', vanjska_sifra: '' };


export function FormaDijela({ dio, onZatvori, onSnimljeno }) {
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
      let novi;
      if (dio?.id) await api(`/moj-otpad/dijelovi/${dio.id}`, { metoda: 'PUT', tijelo: f });
      else novi=await api('/moj-otpad/dijelovi', { metoda: 'POST', tijelo: f });
      obavijest('Snimljeno');
      onSnimljeno(novi);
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

export default PanelDijelovi;
