import { odobren, useCijene, CijenaServisa } from '../components/Servis.jsx';
import { oznake as oznakeTocka, poljaTocka, vrste as vrsteTocka } from '../../../tockovi.mjs';
import Kontakt from '../components/Kontakt.jsx';
import { nazivVozila, litre } from '../../../model.mjs';
import Galerija from '../components/Galerija.jsx';
import { internetId } from '../../../internet-id.mjs';
import { specifikacije } from '../specifikacije.js';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, km } from '../api.js';
import { useApp } from '../store.jsx';
import { DioKartica, Mrvice, Ucitavanje, Zvjezdice, Provjereno } from '../components/Zajednicko.jsx';
import * as I from '../components/Ikone.jsx';

function mapaUrl(lat, lng) {
  const d = 0.01;
  return `https://www.openstreetmap.org/export/embed.html?bbox=${lng - d},${lat - d},${lng + d},${lat + d}&layer=mapnik&marker=${lat},${lng}`;
}

export default function Dio() {
  const { id } = useParams();
  const { korisnik, cijena, cijenaDijela, uKorpi, dodajUKorpu, jeSacuvan, prebaciSacuvano } = useApp();
  const [d, setD] = useState(null);
  const [greska, setGreska] = useState('');

  useEffect(() => {
    setD(null);
    api(`/dijelovi/${id}`).then(setD).catch((e) => setGreska(e.message));
  }, [id]);

  const vlastiti = korisnik?.uloga==='otpad' && korisnik.otpad_id===d?.otpad_id;
  const servis=odobren(korisnik) && !vlastiti;
  const [rez,osvjezi]=useCijene(d && servis && !(d.cijena_km>0) ? [d.id] : []);
  if (greska) return <div className="greska">{greska}</div>;
  if (!d) return <Ucitavanje />;
  const o = d.otpad_info;
  const poruka = `Pozdrav, zanima me ${d.naziv} (ID ${internetId(d.id, d.otpad_id)}). ${window.location.origin}/dio/${d.id}`;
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
            <div className="tiho" style={{ textAlign: "right" }}>Internet ID <b style={{ color: "var(--plava-tamna)" }}>{internetId(d.id, d.otpad_id)}</b></div>
            <h1 style={{ marginTop: 8, marginBottom: 2 }}>{d.naziv}</h1>
            <div className="tiho">{[vozilo, d.godiste].filter(Boolean).join(' · ')}</div>
            <div className={`velika-cijena ${d.cijena_km>0?'':'na-upit'}`} style={{marginTop:12}}>
              {servis && dostupan && !(d.cijena_km>0) ? <CijenaServisa id={d.id} rez={rez} osvjezi={osvjezi}/> : cijenaDijela(d.cijena_km)}
            </div>
            {!dostupan && <div className="greska">Dio nije dostupan.</div>}
            <div className="akcije">
              {vlastiti ? <Link className="dugme" to="/panel">Panel otpada</Link> : servis ? uKorpi(d.id) ? <Link className="dugme" to="/korpa">Otvori korpu</Link> :
                <button className="dugme" disabled={!dostupan} onClick={()=>dodajUKorpu(d)}><I.Korpa/>Dodaj u korpu</button>
                : o.telefon || o.whatsapp || o.viber ? <MeniKontakt key={d.id} o={o} poruka={poruka}/> : <span>Kontakt nije dostupan</span>}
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
              <div style={{ flex: 1 }}>
                <Link to={`/otpad/${o.slug}`}><h3 style={{ margin: 0 }}>{o.naziv}</h3></Link>
                <Zvjezdice ocjene={o.ocjene} malo />
                {o.stanje_potvrdjeno && <div style={{ margin: '4px 0' }}><Provjereno ts={o.stanje_potvrdjeno} /></div>}
                <div className="red-info"><I.Lokacija />{[o.adresa, o.grad].filter(Boolean).join(', ')}</div>

                {d.dostava_na_upit ? (
                  <div className="red-info"><I.Kamion /><span>Dostava po dogovoru.{o.licno_preuzimanje ? ' Moguće lično preuzimanje.' : ''}</span></div>
                ) : d.postarina?.length > 0 ? (
                  <div className="red-info" style={{ alignItems: 'flex-start' }}><I.Kamion />
                    <div style={{ flex: 1 }}>
                      <div>Poštarina{o.licno_preuzimanje ? ' · moguće lično preuzimanje' : ''}</div>
                      {d.postarina.map((pp) => (
                        <div key={pp.id} className="traka malo" style={{ margin: 0 }}>
                          <span>{pp.naziv}</span><b>{pp.cijena_km === null ? 'po dogovoru' : cijena(pp.cijena_km)}</b>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="red-info"><I.Kamion />
                    <span>Dostava {cijena(o.dostava_cijena_km)}{o.licno_preuzimanje ? ' · moguće lično preuzimanje' : ''}</span>
                  </div>
                )}
                {o.dostava_info && <div className="tiho malo">{o.dostava_info}</div>}
              </div>
            </div>
            {o.lat && o.lng && (
              <>
                <iframe className="mapa" title={`Lokacija: ${o.naziv}`} src={mapaUrl(Number(o.lat), Number(o.lng))} loading="lazy" />
                <a className="malo" href={`https://www.google.com/maps/dir/?api=1&destination=${o.lat},${o.lng}`} target="_blank" rel="noreferrer">Upute do otpada →</a>
              </>
            )}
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
  const [q,upisi]=useState('');
  const s=dio.spec;
  const vozila=(dio.mjere_vozila||[]).filter(v=>(v.marka+' '+v.naziv).toLowerCase().includes(q.toLowerCase()));
  return <div style={{marginTop:14}}>
    {s.promjer && <Link to={'/tockovi/gume?precnik=R'+s.promjer}>Gume R{s.promjer} →</Link>}
    {!!dio.mjere_vozila?.length && <details className="felne-modeli">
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

function MeniKontakt({ o, poruka }) {
  const [otvoren, postavi] = useState(false);
  const meni = useRef(null);
  useEffect(() => {
    if (!otvoren) return;
    const vani = e => {
      if (!meni.current?.contains(e.target)) postavi(false);
    };
    const izlaz = e => {
      if (e.key === 'Escape') {
        postavi(false);
        meni.current?.querySelector('button').focus();
      }
    };
    document.addEventListener('pointerdown', vani);
    document.addEventListener('focusin', vani);
    document.addEventListener('keydown', izlaz);
    return () => {
      document.removeEventListener('pointerdown', vani);
      document.removeEventListener('focusin', vani);
      document.removeEventListener('keydown', izlaz);
    };
  }, [otvoren]);
  return <div ref={meni} className="meni-kontakt">
    <button className="dugme" aria-expanded={otvoren} onClick={()=>postavi(!otvoren)}>
      <I.Poruka/>Kontaktiraj otpad
    </button>
    <div className="kanali" aria-hidden={!otvoren} onClick={()=>postavi(false)}>
      <Kontakt kratko telefon={o.telefon} viber={o.viber} whatsapp={o.whatsapp} grad={o.grad} poruka={poruka}/>
    </div>
  </div>;
}
