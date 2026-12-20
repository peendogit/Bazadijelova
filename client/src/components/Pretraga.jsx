import { specifikacije } from '../specifikacije.js';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, qs, STANJA } from '../api.js';
import { useApp } from '../store.jsx';
import { Lupa, Filter } from './Ikone.jsx';

export const polja = ['q','oem','model','sifra','internet_id',...specifikacije.slice(1).map(([k]) => k),'marka','generacija','kategorija','gorivo','motor','godiste','grad','stanje','min','max'];
const osnovna = polja.slice(0, 5);
const cijena = n => Math.round(n * 100) / 100;

export default function Pretraga({ pocetna = false }) {
  const [sp, postavi] = useSearchParams();
  const nav = useNavigate();
  const { valuta, faktor } = useApp();
  const [vozila, setVozila] = useState([]);
  const [tipovi, setTipovi] = useState([]);
  const [grupe, setGrupe] = useState([]);
  const [greska, setGreska] = useState('');
  const [f, setF] = useState(() => Object.fromEntries(polja.map(k => {
    const v = pocetna ? '' : sp.get(k) || '';
    return [k, v && ['min','max'].includes(k) ? String(cijena(Number(v) * faktor)) : v];
  })));
  useEffect(() => {
    api('/tipovi').then(setTipovi).catch(() => {});
    if (!pocetna) api('/kategorije').then(setGrupe).catch(() => setGreska('Grupe dijelova nisu učitane.'));
    api('/vozila').then(setVozila).catch(() => setGreska('Prijedlozi vozila nisu učitani. Model možete upisati ručno.'));
  }, [pocetna]);

  const modeli = vozila.filter(v => !f.marka || v.slug === f.marka);
  const generacije = modeli.filter(v => v.id && (!f.model || v.model.toLowerCase().includes(f.model.toLowerCase())));
  const promijeni = k => e => setF({ ...f, [k]: e.target.value,
    ...(['marka','model'].includes(k) ? { generacija: '' } : {}) });
  const unos = (k, naziv, primjer, props = {}) => (
    <label>{naziv}<input className="unos" type="search" placeholder={primjer} value={f[k]} onChange={promijeni(k)} {...props} /></label>
  );
  function trazi(detaljno = false) {
    const params = {};
    for (const k of pocetna ? osnovna : polja) {
      if (f[k].trim()) params[k] = f[k].trim();
    }
    if (pocetna) {
      nav('/dijelovi' + qs(params) + (detaljno ? '' : '#rezultati-pretrage'));
      return;
    }
    if (sp.get('sort')) params.sort = sp.get('sort');
    for (const k of ['min','max']) if (params[k]) {
      params[k] = Number(params[k]) === cijena(Number(sp.get(k)) * faktor) && sp.get(k)
        ? sp.get(k) : String(cijena(Number(params[k]) / faktor));
    }
    postavi(params);
    requestAnimationFrame(() => document.getElementById('rezultati-pretrage')?.scrollIntoView());
  }
  const stanja = f.stanje.split(',').filter(Boolean);
  return (
    <form className="kartica bd-pretraga" onSubmit={e => { e.preventDefault(); trazi(); }}>
      <h1>{pocetna ? 'Pronađite dio za svoje vozilo' : 'Dijelovi'}</h1>
      <div className="bd-polja bd-osnova">
        {unos('oem', 'Kataloški broj', 'npr. 5K1941005')}
        {unos('q', 'Naziv dijela', 'npr. lijevi far', { list: 'bd-tipovi', autoComplete: 'off' })}
        <datalist id="bd-tipovi">{tipovi.map(t => <option key={t.id} value={t.naziv} />)}</datalist>
        {unos('model', 'Model', 'npr. Golf', { list: 'bd-modeli' })}
        <datalist id="bd-modeli">{[...new Set(modeli.map(v => v.model).filter(Boolean))].map(m => <option key={m} value={m} />)}</datalist>
        {unos('sifra', 'Šifra u otpadu', 'npr. C4JG')}
        {unos('internet_id', 'Internet ID', 'npr. K7M2A', { pattern: '[A-Za-z0-9]{5,6}', title: 'Internet ID ima 5 ili 6 slova i cifara. Za kraće šifre koristite polje Šifra u otpadu.' })}
      </div>
      {!pocetna && <div id="detalji-pretrage">
        <div className="bd-polja bd-detalji">
          <label>Marka<select className="unos" value={f.marka} onChange={promijeni('marka')}>
            <option value="">Sve marke</option>
            {[...new Map(vozila.map(v => [v.slug, v.marka]))].map(([slug, naziv]) => <option key={slug} value={slug}>{naziv}</option>)}
          </select></label>
          <label>Generacija<select className="unos" value={f.generacija} onChange={promijeni('generacija')}>
            <option value="">Sve generacije</option>
            {generacije.map(v => <option key={v.id} value={v.id}>{v.marka} {v.naziv} {v.od && '(' + v.od + '–' + (v.do || '') + ')'}</option>)}
          </select></label>
          <label>Grupa dijelova<select className="unos" value={f.kategorija} onChange={promijeni('kategorija')}>
            <option value="">Sve grupe</option>
            {grupe.map(g => <option key={g.id} value={g.slug}>{g.naziv}</option>)}
          </select></label>
          {unos('godiste', 'Godište', 'npr. 2014', { type: 'number', min: 1886, max: new Date().getFullYear()+1 })}
          {unos('gorivo', 'Gorivo', 'npr. dizel')}
          {unos('motor', 'Motor', 'npr. 2.0 TDI')}
          {specifikacije.slice(1).map(([k, naziv, primjer]) => (
            <div key={k}>{unos(k, naziv, 'npr. ' + primjer)}</div>
          ))}
          {unos('grad', 'Grad', 'Lokacija otpada')}
          <div className="bd-cijene">
            {unos('min', 'Od (' + valuta + ')', '0', { type: 'number', min: 0, step: '0.01', max: f.max || undefined })}
            {unos('max', 'Do (' + valuta + ')', 'Bez limita', { type: 'number', min: f.min || 0, step: '0.01' })}
          </div>
        </div>
        <fieldset className="bd-stanja"><legend>Stanje dijela</legend>
          {Object.entries(STANJA).map(([s,{naziv}]) => <label key={s}><input type="checkbox" checked={stanja.includes(s)}
            onChange={e => setF({...f, stanje: (e.target.checked ? [...stanja,s] : stanja.filter(x => x !== s)).join(',')})} /> {naziv}</label>)}
        </fieldset>
      </div>}
      {greska && <div className="greska">{greska}</div>}
      <div className="bd-akcije">
        {pocetna && <button type="button" className="dugme sekundarno" onClick={() => trazi(true)}>
          <Filter />Detaljna pretraga
        </button>}
        <button type="button" className="bd-reset" onClick={() => {
          setF(Object.fromEntries(polja.map(k => [k,''])));
          if (!pocetna) postavi({});
        }}>Poništi sve</button>
        <button className="dugme" type="submit"><Lupa />Traži</button>
      </div>
    </form>
  );
}
