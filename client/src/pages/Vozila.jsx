import SlikaRezultata from '../components/SlikaRezultata.jsx';
import Izbor, { lista, normalno } from '../components/Izbor.jsx';
import Galerija from '../components/Galerija.jsx';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams,useNavigate,useLocation } from 'react-router-dom';
import { api, qs } from '../api.js';
import { Auto } from '../components/Ikone.jsx';
import { Ucitavanje } from '../components/Zajednicko.jsx';
import { ListaDijelova } from './Dijelovi.jsx';

function Podaci({ v }) {
  return <>
    {v.podaci.slika ? <SlikaRezultata src={v.podaci.slika} alt="" /> : <Auto width="48" />}
    <div>
      <strong>{prikazModela(v.podaci.naziv)}</strong>
      <div>{v.podaci.opis}</div>
      <div className="tiho">{v.otpad} · {v.grad}</div>
      <b>Dostupni dijelovi ({v.broj})</b>
    </div>
  </>;
}

function ProfilVozila({ v }) {
  const p = v.podaci;
  const slike = p.slike?.length ? p.slike : p.slika ? [p.slika] : [];
  const polja = [
    ['Godište',p.godina], ['Kilometraža',p.km && Number(p.km).toLocaleString('bs-BA')+' km'],
    ['Gorivo',p.gorivo], ['Snaga',p.snaga && p.snaga+' kW'],
    ['Kubikaža',p.ccm && (p.ccm/1000).toFixed(1)+' L'], ['Kod motora',p.kod_motora],
    ['Mjenjač',p.mjenjac], ['Broj brzina',p.brzine], ['Kod mjenjača',p.kod_mjenjaca],
    ['Karoserija',p.karoserija], ['Pogon',p.pogon],
  ].filter(([,x])=>x);
  return <article className="kartica profil-vozila">
    <div>
      {slike.length ? <Galerija key={v.id} slike={slike} naziv={prikazModela(p.naziv)}/> :
        <div className="galerija-glavna"><Auto/><span>Bez fotografija</span></div>}
    </div>
    <div>
      <Link to={'/otpad/'+v.slug}>{v.otpad} · {v.grad}</Link>
      <h1>{prikazModela(p.naziv)}</h1>
      {polja.length ? <dl>{polja.map(([k,x])=><div key={k}><dt>{k}</dt><dd>{x}</dd></div>)}</dl> : <p>{p.opis}</p>}
      <a className="dugme obrub" href="#rezultati-pretrage">Pogledaj dijelove ({v.broj}) ↓</a>
    </div>
  </article>;
}

const generacije = ['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII'];
function prikazModela(tekst) {
  // X je dio imena modela kao što su Grandland X i Model X.
  return tekst.replace(/ (XII|XI|IX|VIII|VII|VI|IV|III|II|I|V|X)(?=$|\s|\()/g,
    (dio, broj, i) => broj === 'X' && /(?:Grandland|Crossland|Mokka|Model|Space Star)$/i.test(tekst.slice(0,i))
      ? dio : ' ' + (generacije.indexOf(broj) + 1));
}

function oblikModela(tekst) {
  return normalno(prikazModela(tekst)).replace(/\s+/g, '');
}

function oznakeModela(opcije) {
  const oznake = new Map();
  const kratka = godina => String(godina).slice(-2);
  for (const x of opcije) {
    for (const naziv of [x.model, x.generacija]) {
      if (!naziv) continue;
      const raspon = x.od_god && !/\(\d{2,4}\s*[-–]/.test(naziv)
        ? ` (${kratka(x.od_god)}-${x.do_god ? kratka(x.do_god) : ''})` : '';
      const oznaka = prikazModela(naziv) + raspon;
      // Zajedničkom nazivu više generacija ne pripisuj godine jedne od njih.
      oznake.set(naziv, oznake.has(naziv) && oznake.get(naziv) !== oznaka ? prikazModela(naziv) : oznaka);
    }
  }
  return oznake;
}

function Filteri({ marka, q, postavi, ukupno }) {
  const [opcije,setOpcije] = useState([]);
  const [unos,upisi] = useState(q);
  useEffect(()=>{
    api('/donori/opcije').then(setOpcije).catch(()=>setOpcije([]));
  },[]);
  useEffect(()=>{upisi(q);},[q,marka]);
  function filtriraj(m,tekst) {
    const p = new URLSearchParams();
    if (m) p.set('marka',m);
    if (tekst.trim()) p.set('q',tekst.trim());
    postavi(p);
  }
  const marke = [...new Set(opcije.map(x=>x.marka).filter(Boolean))];
  const oznake = oznakeModela(opcije.filter(x=>!marka || x.marka===marka));
  const modeli = [...oznake.keys()];
  const nazivi = new Map(modeli.map(m => [oznake.get(m), m]));
  const prijedlozi = modeli.filter(m => normalno(m).includes(normalno(unos)) || normalno(oznake.get(m)).includes(normalno(unos)) ||
    oblikModela(m).includes(oblikModela(unos)));
  function trazi() {
    const tacan = modeli.find(m => normalno(m) === normalno(unos)) ||
      modeli.find(m => oblikModela(m) === oblikModela(unos));
    filtriraj(marka, nazivi.get(unos) || tacan || unos);
  }
  return <section className="kartica kartica-tijelo">
    <div className="traka"><h1>Vozila za dijelove</h1>
      <strong aria-live="polite">{ukupno != null && 'Vozila ('+ukupno.toLocaleString('bs-BA')+')'}</strong>
    </div>
    <form className="vozila-pretraga" onSubmit={e=>{e.preventDefault();trazi();}}>
      <label>Marka<select className="unos" value={marka} onChange={e=>{upisi('');filtriraj(e.target.value,'');}}>
        <option value="">Sve marke</option>
        {marke.map(m=><option key={m}>{m}</option>)}
      </select></label>
      <Izbor naziv="Model" primjer="Kucaj model, npr. Golf" value={unos === q ? oznake.get(q) || unos : unos}
        izbor={lista(prijedlozi.map(m=>oznake.get(m)))} filtrirano ponistiv promjena={(tekst, izabran) => {
          const naziv = izabran ? nazivi.get(tekst) || tekst : tekst;
          upisi(naziv);
          if (izabran || !tekst) filtriraj(marka, naziv);
        }} />
      <button className="dugme">Traži</button>
    </form>
    {(marka || q || unos) && <Link onClick={()=>upisi('')} to="/vozila">× Poništi izbor</Link>}
  </section>;
}

export default function Vozila() {
  const { id } = useParams();
  const nav=useNavigate();
  const {state}=useLocation();
  const [sp, postavi] = useSearchParams();
  const q = sp.get('q') || '';
  const marka = sp.get('marka') || '';
  const prije = sp.get('prije');
  const url = id ? '/donori/' + encodeURIComponent(id) : '/donori' + qs({ marka, q, prije });
  const [rez, setRez] = useState({});
  useEffect(() => {
    const c = new AbortController();
    api(url, { signal: c.signal }).then(data => setRez({ url, data }))
      .catch(e => { if (!c.signal.aborted) setRez({ url, greska: e.message }); });
    return () => c.abort();
  }, [url]);
  const data = rez.url === url && rez.data;
  const stanje = rez.url === url && rez.greska ? <p role="alert">{rez.greska}</p> : <Ucitavanje />;
  if (id) return <>
    <Link to="/vozila" onClick={e=>{
      if(state?.izVozila&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();nav(-1);}
    }}>← Sva vozila</Link>
    {!data ? stanje : <>
      <ProfilVozila v={data} />
      <h2>Dijelovi s ovog vozila</h2>
      <ListaDijelova nazivDonora={prikazModela(data.podaci.naziv)} fiksno={{ donor: data.id }} />
    </>}
  </>;
  return <>
    <Filteri marka={marka} q={q} postavi={postavi} ukupno={data?.ukupno}/>
    {!data ? stanje : <>
      <div className="donori">{data.vozila.map(v =>
        <Link className="kartica donor" state={{izVozila:true}} data-povratak={v.id} key={v.id} to={'/vozila/' + v.id}><Podaci v={v} /></Link>)}</div>
      {!data.vozila.length && <p>{q || marka ? 'Nema vozila za ovu pretragu.' : 'Trenutno nema vozila s povezanim dijelovima.'}</p>}
      <div className="traka">
        {prije && <Link to={'/vozila'+qs({marka,q})}>Prva stranica</Link>}
        {data.dalje && <Link className="dugme" to={qs({ marka, q, prije:data.dalje })}>Dalje →</Link>}
      </div>
    </>}
  </>;
}
