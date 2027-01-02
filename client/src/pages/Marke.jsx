import {usePamtim} from '../pamcenje.js';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { Mrvice, Ucitavanje } from '../components/Zajednicko.jsx';
import { normalno } from '../components/Izbor.jsx';
import * as I from '../components/Ikone.jsx';
import './marke.css';

const abeceda = new Intl.Collator(['bs-Latn', 'hr'], { numeric:true });

let zahtjev;
let vrijediDo = 0;

export function ucitajMarke() {
  if (Date.now() >= vrijediDo) {
    vrijediDo = Infinity;
    zahtjev = api('/marke?lista=1').then(lista => {
      vrijediDo = Date.now() + 300000;
      return lista.sort((a,b)=>abeceda.compare(a.naziv,b.naziv));
    }).catch(err => {
      vrijediDo = 0;
      throw err;
    });
  }
  return zahtjev;
}

function skoci(id) {
  const cilj = document.getElementById(id);
  cilj?.focus({preventScroll:true});
  cilj?.scrollIntoView({block:'start'});
}

function NaVrh() {
  const [vidljivo, prikazi] = useState(false);
  useEffect(() => {
    const provjeri = () => prikazi(window.scrollY > 240);
    provjeri();
    window.addEventListener('scroll', provjeri, {passive:true});
    return () => window.removeEventListener('scroll', provjeri);
  }, []);
  return vidljivo && <button className="vrh-marki" aria-label="Na vrh" onClick={()=>{
    document.getElementById('vrh-marki')?.focus({preventScroll:true});
    window.scrollTo(0,0);
  }}>
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 20V4m-7 7 7-7 7 7"/>
    </svg>
  </button>;
}

export default function Marke() {
  const [marke, setMarke] = useState(null);
  const [filter, setFilter] = usePamtim('Marke.filter','');
  const [greska, postaviGresku] = useState(false);
  useEffect(() => {
    ucitajMarke().then(setMarke)
      .catch(()=>postaviGresku(true));
  }, []);
  if (greska) return <p role="alert">Trenutno nije moguće učitati marke.</p>;
  if (!marke) return <Ucitavanje />;
  const pojam=normalno(filter);
  const grupe=new Map();
  for (const m of marke) {
    if (!normalno(m.naziv).includes(pojam) && !(m.slug==='volkswagen' && pojam==='vw')) continue;
    const slovo=m.naziv[0].toUpperCase();
    if (!grupe.has(slovo)) grupe.set(slovo,[]);
    grupe.get(slovo).push(m);
  }
  return (
    <>
      <div className="traka"><Mrvice stavke={[['Početna', '/'], ['Marke']]} /></div>
      <div className="kartica kartica-tijelo sve-marke-katalog">
        <h1 id="vrh-marki" tabIndex={-1}>Marke vozila</h1>
        <div className="polje-pretrage">
          <I.Lupa /><input type="search" aria-label="Traži marku" value={filter} onChange={e => setFilter(e.target.value)} placeholder="Traži marku" />
        </div>
        {grupe.size ? <nav className="slova-marki" aria-label="Početna slova marki">
          {[...grupe.keys()].map(slovo=><button key={slovo} onClick={()=>skoci('marke-'+slovo)}>{slovo}</button>)}
        </nav> : <p role="status">Nema marki za ovu pretragu.</p>}
        {[...grupe].map(([slovo,lista])=><section key={slovo} aria-labelledby={'marke-'+slovo}>
          <div className="slovo-marki">
            <h2 tabIndex={-1} id={'marke-'+slovo}>{slovo}</h2>
          </div>
          <div className="mreza-marki">
            {lista.map(m=><Link key={m.id} to={'/marka/'+m.slug} className="marka-plocica">{m.naziv}</Link>)}
          </div>
        </section>)}
      </div>
      <NaVrh/>
    </>
  );
}
