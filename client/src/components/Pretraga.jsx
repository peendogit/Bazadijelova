import { specifikacije } from '../specifikacije.js';
import { useEffect, useState, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, qs, STANJA } from '../api.js';
import { useApp } from '../store.jsx';
import { Lupa, Filter } from './Ikone.jsx';
import Izbor, { normalno, lista } from './Izbor.jsx';
import { gradovi } from '../gradovi.js';

export const polja = ['q','model','oznaka',...specifikacije.slice(1).map(([k]) => k),'marka','generacija','kategorija','gorivo','motor','godiste_od','godiste_do','grad','stanje','min','max','km_od','km_do'];
const cijena = n => Math.round(n * 100) / 100;
const godine = Array.from({length:new Date().getFullYear()-1884}, (_,i) => new Date().getFullYear()+1-i);

export default function Pretraga({ pocetna = false, onPretraga }) {
  const [sp, postavi] = useSearchParams();
  const nav = useNavigate();
  const { valuta, faktor } = useApp();
  const [vozila, setVozila] = useState([]);
  const [tipovi, setTipovi] = useState([]);
  const [opcije, setOpcije] = useState({});
  const [greska, setGreska] = useState('');
  const timer = useRef();
  function izUrl() {
    return Object.fromEntries(polja.map(k => {
      const v = pocetna ? '' : sp.get(k) || (k.startsWith('godiste_') && sp.get('godiste')) ||
        (k === 'oznaka' && (sp.get('oem') || sp.get('sifra') || sp.get('internet_id'))) || '';
      return [k, v && ['min','max'].includes(k) ? String(cijena(Number(v) * faktor)) : v];
    }));
  }
  const [f, setF] = useState(izUrl);
  const vlastiti = useRef('');
  useEffect(() => {
    if (!pocetna && sp.toString() !== vlastiti.current) {
      clearTimeout(timer.current);
      setF(izUrl());
    }
    vlastiti.current = '';
  }, [sp]);
  useEffect(() => {
    api('/tipovi').then(setTipovi).catch(() => {});
    api('/filteri').then(setOpcije).catch(() => setGreska('Prijedlozi iz ponude nisu učitani.'));
    api('/vozila').then(setVozila).catch(() => setGreska('Model možete upisati ručno.'));
    return () => clearTimeout(timer.current);
  }, []);

  const vozilaMarke = vozila.filter(v => !f.marka || v.slug === f.marka);
  const modeli = lista([...vozilaMarke.map(v => v.model),
    ...(opcije.modeli || []).filter(([slug]) => !f.marka || slug === f.marka).map(([,m]) => m)]);
  const generacije = vozilaMarke.filter(v => v.id && normalno(v.model || '').includes(normalno(f.model)));
  const strane = lista((opcije.strane || []).filter(x => normalno(x.tip || '') === normalno(f.q)).map(x => x.strana));
  function parametri(red) {
    const params = {};
    for (const k of polja) if (red[k].trim()) params[k] = red[k].trim();
    if (!pocetna && sp.get('sort')) params.sort = sp.get('sort');
    for (const k of ['min','max']) if (params[k]) {
      params[k] = Number(params[k]) === cijena(Number(sp.get(k)) * faktor) && sp.get(k)
        ? sp.get(k) : String(cijena(Number(params[k]) / faktor));
    }
    return params;
  }
  function promijeni(k, v) {
    const red = {...f, [k]:v};
    if (k === 'q') { red.strana_dijela = ''; red.kategorija = ''; }
    if (k === 'marka' || k === 'model') red.generacija = '';
    if (k === 'marka' && v && f.marka !== v && !vozila.some(x => x.slug === v && normalno(x.model || '').includes(normalno(f.model)))
        && !(opcije.modeli || []).some(([slug,m]) => slug === v && normalno(m).includes(normalno(f.model)))) red.model = '';
    setF(red);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const p = parametri(red);
      if (pocetna) onPretraga(p);
      else {
        vlastiti.current = new URLSearchParams(p).toString();
        postavi(p, {replace:true});
      }
    }, 220);
  }
  function trazi(detaljno = false) {
    clearTimeout(timer.current);
    const p = parametri(f);
    if (pocetna) return nav('/dijelovi' + qs(p) + (detaljno ? '' : '#rezultati-pretrage'));
    postavi(p);
    requestAnimationFrame(() => document.getElementById('rezultati-pretrage')?.scrollIntoView());
  }
  const unos = (k, naziv, primjer, props = {}) => (
    <label key={k}>{naziv}<input className="unos" type="search" placeholder={primjer} value={f[k]} onChange={e => promijeni(k,e.target.value)} {...props} /></label>
  );
  const izbor = (k,naziv,primjer,values) => <Izbor key={k} naziv={naziv} primjer={primjer} value={f[k]} izbor={values} promjena={v => promijeni(k,v)} />;
  const meni = (k,naziv,values,sve='Sve') => <label key={k}>{naziv}
    <select className="unos" value={f[k]} onChange={e => promijeni(k,e.target.value)}>
      <option value="">{sve}</option>
      {values.map(x => <option key={x} value={x}>{x}</option>)}
    </select>
  </label>;
  const stanja = f.stanje.split(',').filter(Boolean);
  return (
    <form className="kartica bd-pretraga" onSubmit={e => { e.preventDefault(); trazi(); }}>
      <h1>{pocetna ? 'Pronađite dio za svoje vozilo' : 'Dijelovi'}</h1>
      <div className="bd-polja bd-osnova">
        {izbor('q','Tip dijela','npr. Far',lista([...tipovi.map(t => t.naziv),...(opcije.tipovi || [])]))}
        {izbor('model','Model','Upišite ili izaberite',modeli)}
        {unos('oznaka','Šifra ili OEM broj','Šifra, internet ID ili OEM')}
      </div>
      {!pocetna && <div id="detalji-pretrage">
        <div className="bd-polja bd-detalji">
          <label>Marka<select className="unos" value={f.marka} onChange={e => promijeni('marka',e.target.value)}>
            <option value="">Sve marke</option>
            {[...new Map(vozila.map(v => [v.slug, v.marka]))].map(([slug, naziv]) => <option key={slug} value={slug}>{naziv}</option>)}
          </select></label>
          <label>Generacija<select className="unos" value={f.generacija} onChange={e => promijeni('generacija',e.target.value)}>
            <option value="">Sve generacije</option>
            {generacije.map(v => <option key={v.id} value={v.id}>{v.marka} {v.naziv} {v.od && '(' + v.od + '–' + (v.do || '') + ')'}</option>)}
          </select></label>
          {meni('godiste_od','Godište od',godine.filter(g => !f.godiste_do || g <= +f.godiste_do),'Od')}
          {meni('godiste_do','Godište do',godine.filter(g => !f.godiste_od || g >= +f.godiste_od),'Do')}
          {strane.length > 0 && meni('strana_dijela','Strana',strane)}
          {izbor('gorivo','Gorivo','Sva goriva',lista(opcije.gorivo || []))}
          {specifikacije.slice(1).filter(([k]) => !['drugi_oem','strana_dijela'].includes(k)).map(([k,naziv,primjer]) =>
            k === 'kw' ? unos(k,naziv,'npr. 77',{inputMode:'numeric'}) :
            izbor(k,naziv,'npr. '+primjer,lista(opcije[k] || [])))}
          {unos('motor','Motor','npr. 2.0 TDI')}
          {izbor('grad','Grad','Upišite ili izaberite',lista([...gradovi,...(opcije.grad || [])]))}
          {unos('km_od','Kilometraža od','0',{type:'number',min:0})}
          {unos('km_do','Kilometraža do','Bez limita',{type:'number',min:0})}
          {unos('min','Cijena od ('+valuta+')','0',{type:'number',min:0,step:'0.01'})}
          {unos('max','Cijena do ('+valuta+')','Bez limita',{type:'number',min:0,step:'0.01'})}
        </div>
        <fieldset className="bd-stanja"><legend>Stanje dijela</legend>
          {Object.entries(STANJA).map(([s,{naziv}]) => <label key={s}><input type="checkbox" checked={stanja.includes(s)}
            onChange={e => promijeni('stanje',(e.target.checked ? [...stanja,s] : stanja.filter(x => x !== s)).join(','))} /> {naziv}</label>)}
        </fieldset>
      </div>}
      {greska && <div className="greska">{greska}</div>}
      <div className="bd-akcije">
        {pocetna && <button type="button" className="dugme sekundarno" onClick={() => trazi(true)}>
          <Filter />Detaljna pretraga
        </button>}
        <button type="button" className="bd-reset" onClick={() => {
          clearTimeout(timer.current);
          setF(Object.fromEntries(polja.map(k => [k,''])));
          if (pocetna) onPretraga({}); else postavi({});
        }}>Poništi sve</button>
        <button className="dugme" type="submit"><Lupa />Traži</button>
      </div>
    </form>
  );
}
