import {usePamtim} from '../pamcenje.js';
import AdresaOtpada from "../components/AdresaOtpada.jsx";
import { odobren, useCijene, CijenaServisa } from '../components/Servis.jsx';
import { oznake as oznakeTocka, poljaTocka, vrste as vrsteTocka } from '../../../tockovi.mjs';
import { MeniKontakt, pitanjeZaDijelove } from '../components/Kontakt.jsx';
import { nazivVozila, litre } from '../../../model.mjs';
import Galerija from '../components/Galerija.jsx';
import { internetId } from '../../../internet-id.mjs';
import { specifikacije } from '../specifikacije.js';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, km } from '../api.js';
import { useApp } from '../store.jsx';
import { DioKartica, Mrvice, Ucitavanje, Zvjezdice, Provjereno } from '../components/Zajednicko.jsx';
import * as I from '../components/Ikone.jsx';

function Postarina({ opcije, napomena, cijena }) {
  const iznosi = opcije.filter(p => p.cijena_km != null).map(p => Number(p.cijena_km));
  const iznos = iznosi.length
    ? (opcije.length > 1 ? 'od ' : '') + cijena(Math.min(...iznosi))
    : 'po dogovoru';
  const naslov = <><I.Kamion /><span>Poštarina{opcije.length===1 && ' · '+opcije[0].naziv}</span> <b>{iznos}</b></>;
  return <div className="dio-postarina">
    {opcije.length > 1 ? <details open>
      <summary>{naslov}</summary>
      {opcije.map(p => <div key={p.id} className="dio-kurir">
        <span>{p.naziv}</span>
        <b>{p.cijena_km == null ? 'po dogovoru' : cijena(p.cijena_km)}</b>
      </div>)}
    </details> : <div className="dio-dogovor">{naslov}</div>}
    {napomena && <div className="tiho malo">{napomena}</div>}
  </div>;
}

export default function Dio({ artikal, nazad }) {
  const { id: ruta } = useParams();
  const id = artikal ?? ruta;
  const { korisnik, cijena, cijenaDijela, uKorpi, dodajUKorpu, jeSacuvan, prebaciSacuvano } = useApp();
  const [d, setD] = useState(null);
  const [greska, setGreska] = useState('');

  useEffect(() => {
    const c=new AbortController();
    setD(null);setGreska('');
    api(`/dijelovi/${id}`,{signal:c.signal})
      .then(x=>{if(!c.signal.aborted)setD(x);})
      .catch(e=>{if(!c.signal.aborted)setGreska(e.message);});
    return ()=>c.abort();
  }, [id]);

  const vlastiti = korisnik?.uloga==='otpad' && korisnik.otpad_id===d?.otpad_id;
  const servis=odobren(korisnik) && !vlastiti;
  const [rez,osvjezi]=useCijene(d && servis && !(d.cijena_km>0) ? [d.id] : []);
  if (greska) return <div className="greska">{greska}</div>;
  if (!d) return <Ucitavanje />;
  const o = d.otpad_info;
  const poruka = pitanjeZaDijelove([d.id]);
  const kontakt = (o.telefon || o.whatsapp || o.viber)
    ? <MeniKontakt kratko={servis} key={d.id} o={o} poruka={poruka}/> : null;
  const dostupan = d.status === 'aktivan' && d.kolicina > 0;
  const vozilo = nazivVozila(d);

  return (
    <>
      <div className="traka">
        <Mrvice stavke={[
          ['Početna', '/'],
          ...(d.marka ? [[d.marka, `/marka/${d.marka_slug}`]] : []),
          ...(d.generacija_id ? [[nazivVozila({ ...d, marka: null }), `/generacija/${d.generacija_id}`]] : []),
          [d.naziv],
        ]} />
      </div>

      <div className="detalj">
        <div className="kartica kartica-tijelo">
          {d.slike?.length ? <Galerija slike={d.slike} naziv={d.naziv}/> : <div className="galerija-glavna"><I.Dio /></div>}
          {d.opis && <><h3 style={{ marginTop: 18 }}>Opis</h3><p style={{ whiteSpace: 'pre-line', margin: 0 }}>{d.opis}</p></>}
        </div>

        <div>
          <div className="kartica kartica-tijelo">
            <div className="naslov-artikla">
              <h1>{d.naziv}</h1>
              <span className="tiho">Internet ID <b>{internetId(d.id, d.otpad_id)}</b></span>
            </div>
            <div className="tiho">{[vozilo, d.godiste].filter(Boolean).join(' · ')}</div>
            <div className={`velika-cijena ${d.cijena_km>0?'':'na-upit'}`} style={{marginTop:12}}>
              {servis && dostupan && !(d.cijena_km>0) ? <CijenaServisa id={d.id} rez={rez} osvjezi={osvjezi}/> : cijenaDijela(d.cijena_km)}
            </div>
            <Postarina key={d.id} opcije={d.postarina || []} napomena={o.dostava_info} cijena={cijena} />
            {!dostupan && <div className="greska">Dio nije dostupan.</div>}
            <div className={servis && kontakt ? "akcije akcije-kupovina" : "akcije"}>
              {vlastiti && nazad ? <button className="dugme" onClick={nazad}>Nazad na ponudu</button> : vlastiti ? <Link className="dugme" to="/panel">Panel otpada</Link> : servis ? uKorpi(d.id) ? <Link className="dugme" to="/korpa">Otvori korpu</Link> :
                <button className="dugme" disabled={!dostupan} onClick={()=>dodajUKorpu(d)}><I.Korpa/>Dodaj u korpu</button>
                : kontakt || <span>Kontakt nije dostupan</span>}
              {servis && kontakt}
              <button className="dugme obrub ikona-samo" onClick={() => prebaciSacuvano(d)} aria-label="Sačuvaj">
                {jeSacuvan(d.id) ? <I.ZastavicaPuna style={{ color: 'var(--narandzasta)' }} /> : <I.Zastavica />}
              </button>
            </div>
            <table className="tabela-podataka">
              <tbody>
                {d.spec?.interna_sifra && <tr><td>Šifra u otpadu</td><td><b>{d.spec.interna_sifra}</b></td></tr>}
                {d.spec?.tocak && <tr><td>Točkovi</td><td><Link to={"/tockovi/"+(d.spec.tocak==='rezervni'?'rezervni-tocak':d.spec.tocak)}>{vrsteTocka[d.spec.tocak]}</Link></td></tr>}
                {poljaTocka(d.spec?.tocak).map(k=>d.spec[k] ? <tr key={k}><td>{oznakeTocka[k]}</td><td>{d.spec[k]}</td></tr> : null)}
                {d.oem && <tr><td>OEM broj</td><td><b style={{ fontFamily: 'ui-monospace, monospace' }}>{d.oem}</b></td></tr>}
                {d.km ? <tr><td>Kilometraža vozila</td><td>{km(d.km)}</td></tr> : null}
                {vozilo && <tr><td>Vozilo</td><td>{vozilo}</td></tr>}
                {d.donor_id && <tr><td>Skinuto sa</td><td><Link to={`/vozila/${d.donor_id}`}>Pogledaj vozilo i sve dijelove →</Link></td></tr>}
                {d.godiste && <tr><td>Godište vozila</td><td>{d.godiste}</td></tr>}
                {d.motor && !d.spec?.ccm && !d.spec?.kod_motora && <tr><td>Motor</td><td>{d.motor}</td></tr>}
                {d.gorivo && <tr><td>Gorivo</td><td>{d.gorivo}</td></tr>}
                {specifikacije.filter(([k]) => k !== "interna_sifra").map(([k, naziv]) => d.spec?.[k] && (
                  <tr key={k}><td>{k === 'ccm' ? 'Kubikaža' : naziv}</td><td>{k === 'ccm' && litre(d.spec[k]) ? litre(d.spec[k]) + ' L' : d.spec[k]}</td></tr>
                ))}
              </tbody>
            </table>
            {d.spec?.tocak && <MjereVozila dio={d}/>}
          </div>

          <div className="kartica kartica-tijelo" style={{ marginTop: 12 }}>
            <div className="otpad-kartica">
              <div className="otpad-ikona"><I.Lokacija /></div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <Link to={`/otpad/${o.slug}`}><h3 style={{ margin: 0 }}>{o.naziv}</h3></Link>
                <Zvjezdice ocjene={o.ocjene} malo />
                {o.stanje_potvrdjeno && <div style={{ margin: '4px 0' }}><Provjereno ts={o.stanje_potvrdjeno} /></div>}
                <AdresaOtpada otpad={o} />
              </div>
            </div>
          </div>
        </div>
      </div>

      {d.isti_oem?.length > 0 && (
        <div className="odjeljak">
          <h2 style={{ padding: '0 4px' }}>Isti OEM broj kod drugih otpada</h2>
          <div className="mreza-dijelova">{d.isti_oem.map((x) => <DioKartica key={x.id} d={x} />)}</div>
        </div>
      )}

    </>
  );
}

function MjereVozila({dio}) {
  const [q,upisi]=usePamtim('mjere.'+dio.id,'');
  const [otvoren,O]=usePamtim('modeli.'+dio.id,false);
  const s=dio.spec;
  const vozila=(dio.mjere_vozila||[]).filter(v=>(v.marka+' '+v.naziv).toLowerCase().includes(q.toLowerCase()));
  return <div style={{marginTop:14}}>
    {s.promjer && <Link to={'/tockovi/gume?precnik=R'+s.promjer}>Gume R{s.promjer} →</Link>}
    {!!dio.mjere_vozila?.length && <details className="felne-modeli" open={otvoren} onToggle={e=>O(e.currentTarget.open)}>
      <summary>Vozila po mjerama ({dio.mjere_vozila.length})</summary>
      <p>Provjerite i širinu, promjer, ET, nosivost i prostor za kočnice prije montaže.</p>
      <input type="search" className="unos" placeholder="Marka ili model" aria-label="Marka ili model" value={q} onChange={e=>upisi(e.target.value)}/>
      {!vozila.length && <p>Nema rezultata.</p>}
      {['','Iste mjere šarafa i centralne rupe','Provjeriti centrirni prsten','Provjeriti centralnu rupu'].map((naslov,i)=>{
        const lista=vozila.filter(v=>v.rang===i);
        return lista.length ? <div key={i}><h3>{naslov}</h3>{lista.map(v=>
          <Link key={v.id} to={'/tockovi/'+(s.tocak==='rezervni'?'rezervni-tocak':'felne')+'?vozilo='+v.id}>
            {v.marka} {v.naziv} ({v.od}–{v.kraj})</Link>)}</div> : null;
      })}
    </details>}
  </div>;
}
