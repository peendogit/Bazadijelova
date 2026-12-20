import { upitModela } from '../../../model.mjs';
import { normOem } from './useOem.js';
import { specifikacije, euroNorme } from '../specifikacije.js';
import { useEffect, useState, useRef, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, qs } from '../api.js';
import { Lupa, Filter } from './Ikone.jsx';
import Izbor, { normalno, lista } from './Izbor.jsx';
import { gradovi } from '../gradovi.js';

export const polja = ['q','model','oznaka',...specifikacije.slice(1).map(([k]) => k),'marka','generacija','kategorija','gorivo','grad'];
const kubikaze = Array.from({ length: 59 }, (_, i) => String(700 + i * 100));

export default function Pretraga({ pocetna = false, onPretraga }) {
  const [sp, postavi] = useSearchParams();
  const nav = useNavigate();
  const [vozila, setVozila] = useState([]);
  const [tipovi, setTipovi] = useState([]);
  const [opcije, setOpcije] = useState({});
  const [greska, setGreska] = useState('');
  const timer = useRef();
  function izUrl() {
    return Object.fromEntries(polja.map(k => {
      const v = pocetna ? '' : sp.get(k) ||
        (k === 'oznaka' && (sp.get('oem') || sp.get('sifra') || sp.get('internet_id'))) || '';
      return [k, v];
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

  const upit = upitModela(f.model);
  const { marke, modeli, generacije, odgovaraMarka } = useMemo(() => {
    const marke = new Map(vozila.map(v => [v.slug, v.marka]));
    const ponuda = (opcije.modeli || []).map(([slug, model, izvor]) => {
      if (!slug && izvor) {
        slug = 'izvor:' + izvor;
        marke.set(slug, izvor);
      }
      return { slug, model, marka: marke.get(slug) || izvor || '' };
    });
    const nazivModela = ({ marka, model }) => {
      if (!model || !marka || upitModela(model).startsWith(upitModela(marka) + ' ')) return model;
      return marka + ' ' + model;
    };
    const svi = [...ponuda, ...vozila];
    const odgovara = v => {
      const [prva, ...ostatak] = upit.split(' ');
      return upitModela(nazivModela(v) || '').includes(upit) ||
        (upitModela(v.marka || '').includes(prva) && upitModela(v.model || '').includes(ostatak.join(' ')));
    };
    const modeli = lista(svi.filter(v => (!f.marka || v.slug === f.marka) && odgovara(v)).map(nazivModela));
    const generacije = vozila.filter(v => v.id && (!f.marka || v.slug === f.marka) &&
      (odgovara(v) || odgovara({...v, model:v.naziv})));
    const odgovaraMarka = slug => svi.some(x => x.slug === slug && odgovara(x));
    return { marke, modeli, generacije, odgovaraMarka };
  }, [vozila, opcije.modeli, f.marka, upit]);
  const strane = lista((opcije.strane || []).filter(x => normalno(x.tip || '') === normalno(f.q)).map(x => x.strana));
  function parametri(red) {
    const params = {};
    for (const k of polja) if (red[k].trim()) params[k] = red[k].trim();
    if (!pocetna && sp.get('sort')) params.sort = sp.get('sort');
    return params;
  }
  function promijeni(k, v, izabrano = false) {
    const red = {...f, [k]:v};
    if (k === 'q') { red.strana_dijela = ''; red.kategorija = ''; }
    if (k === 'marka' || k === 'model') red.generacija = '';
    if (k === 'marka' && v && !odgovaraMarka(v)) red.model = '';
    setF(red);
    clearTimeout(timer.current);
    const unosiBroj = k === 'oznaka' && v.trim() && !izabrano;
    function prikazi(p) {
      if (pocetna) onPretraga(p);
      else {
        vlastiti.current = new URLSearchParams(p).toString();
        postavi(p, {replace:true});
      }
    }
    if (unosiBroj && normOem(v).length < 4) {
      if (normOem(f.oznaka).length >= 4) prikazi(parametri({...red, oznaka: ''}));
      return;
    }
    timer.current = setTimeout(() => prikazi(parametri(red)), unosiBroj ? 550 : 220);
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
      {values.map(x => <option key={x} value={x}>{k === 'ccm' ? (Number(x) / 1000).toFixed(1) : x}</option>)}
    </select>
  </label>;
  return (
    <form className="kartica bd-pretraga" onSubmit={e => { e.preventDefault(); trazi(); }}>
      <h1>{pocetna ? 'Pronađite dio za svoje vozilo' : 'Dijelovi'}</h1>
      <div className="bd-polja bd-osnova">
        {izbor('q','Tip dijela','npr. Far',lista([...tipovi.map(t => t.naziv),...(opcije.tipovi || [])]))}
        <Izbor filtrirano naziv="Model" primjer="npr. VW Golf 6" value={f.model} izbor={modeli} promjena={v => promijeni('model',v)} />
        <Izbor oem naziv="Šifra ili OEM broj" primjer="Šifra, internet ID ili OEM" value={f.oznaka}
          promjena={(v, izabrano) => promijeni('oznaka', v, izabrano)} />
      </div>
      {!pocetna && <div id="detalji-pretrage">
        <div className="bd-polja bd-detalji">
          <Izbor naziv="Marka" primjer="Sve marke" samoIzbor normalizuj={upitModela}
            value={marke.get(f.marka) || ''} izbor={['Sve marke', ...lista([...marke.values()])]}
            promjena={naziv => promijeni('marka', [...marke].find(([, ime]) => ime === naziv)?.[0] || '')} />
          <label>Generacija<select className="unos" value={f.generacija} onChange={e => promijeni('generacija',e.target.value)}>
            <option value="">Sve generacije</option>
            {generacije.map(v => <option key={v.id} value={v.id}>{v.marka} {v.naziv} {v.od && '(' + v.od + '–' + (v.do || '') + ')'}</option>)}
          </select></label>
          {strane.length > 0 && meni('strana_dijela','Strana',strane)}
          {izbor('gorivo','Gorivo','Sva goriva',lista(opcije.gorivo || []))}
          {specifikacije.slice(1).filter(([k]) => !['drugi_oem','strana_dijela'].includes(k)).map(([k,naziv,primjer]) =>
            k === 'kw' ? unos(k,naziv,'npr. 77',{inputMode:'numeric'}) :
            k === 'ccm' ? meni(k,'Kubikaža (L)',kubikaze) :
            k === 'euro_norma' ? meni(k,naziv,euroNorme) :
            izbor(k,naziv,'npr. '+primjer,lista(opcije[k] || [])))}
          {izbor('grad','Grad','Upišite ili izaberite',lista([...gradovi,...(opcije.grad || [])]))}
        </div>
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
