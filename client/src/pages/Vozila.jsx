import Izbor, { lista, normalno } from '../components/Izbor.jsx';
import Galerija from '../components/Galerija.jsx';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api, qs } from '../api.js';
import { Auto } from '../components/Ikone.jsx';
import { Ucitavanje } from '../components/Zajednicko.jsx';
import { ListaDijelova } from './Dijelovi.jsx';

function Podaci({ v }) {
  return <>
    {v.podaci.slika ? <img src={v.podaci.slika} alt="" loading="lazy" /> : <Auto width="48" />}
    <div>
      <strong>{v.podaci.naziv}</strong>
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
      {slike.length ? <Galerija key={v.id} slike={slike} naziv={p.naziv}/> :
        <div className="galerija-glavna"><Auto/><span>Bez fotografija</span></div>}
    </div>
    <div>
      <Link to={'/otpad/'+v.slug}>{v.otpad} · {v.grad}</Link>
      <h1>{p.naziv}</h1>
      {polja.length ? <dl>{polja.map(([k,x])=><div key={k}><dt>{k}</dt><dd>{x}</dd></div>)}</dl> : <p>{p.opis}</p>}
      <a className="dugme obrub" href="#rezultati-pretrage">Pogledaj dijelove ({v.broj}) ↓</a>
    </div>
  </article>;
}

const generacije = ['i','ii','iii','iv','v','vi','vii','viii','ix','x'];
function oblikModela(tekst) {
  return normalno(tekst).replace(/ (i{1,3}|iv|vi{0,3}|ix|x)$/, (_, broj) =>
    ' ' + (generacije.indexOf(broj) + 1)).replace(/\s+/g, '');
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
  const modeli = lista(opcije.filter(x=>!marka || x.marka===marka)
    .flatMap(x=>[x.model,x.generacija]));
  const prijedlozi = modeli.filter(m => normalno(m).includes(normalno(unos)) ||
    oblikModela(m).includes(oblikModela(unos)));
  function trazi() {
    const tacan = modeli.find(m => normalno(m) === normalno(unos)) ||
      modeli.find(m => oblikModela(m) === oblikModela(unos));
    filtriraj(marka, tacan || unos);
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
      <Izbor naziv="Model" primjer="Kucaj model, npr. Golf" value={unos}
        izbor={prijedlozi} filtrirano ponistiv promjena={(tekst, izabran) => {
          upisi(tekst);
          if (izabran || !tekst) filtriraj(marka, tekst);
        }} />
      <button className="dugme">Traži</button>
    </form>
    {(marka || q || unos) && <Link onClick={()=>upisi('')} to="/vozila">× Poništi izbor</Link>}
  </section>;
}

export default function Vozila() {
  const { id } = useParams();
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
    <Link to="/vozila">← Sva vozila</Link>
    {!data ? stanje : <>
      <ProfilVozila v={data} />
      <h2>Dijelovi s ovog vozila</h2>
      <ListaDijelova fiksno={{ donor: data.id }} />
    </>}
  </>;
  return <>
    <Filteri marka={marka} q={q} postavi={postavi} ukupno={data?.ukupno}/>
    {!data ? stanje : <>
      <div className="donori">{data.vozila.map(v =>
        <Link className="kartica donor" key={v.id} to={'/vozila/' + v.id}><Podaci v={v} /></Link>)}</div>
      {!data.vozila.length && <p>{q || marka ? 'Nema vozila za ovu pretragu.' : 'Trenutno nema vozila s povezanim dijelovima.'}</p>}
      <div className="traka">
        {prije && <Link to={'/vozila'+qs({marka,q})}>Prva stranica</Link>}
        {data.dalje && <Link className="dugme" to={qs({ marka, q, prije:data.dalje })}>Dalje →</Link>}
      </div>
    </>}
  </>;
}
