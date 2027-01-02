import {postaviSmjenu} from './api.js';
import { nazivVozila } from '../../model.mjs';
import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api, KURS_EUR, SRBIJA } from './api.js';

const Ctx = createContext(null);

function citaj(kljuc, def) {
  try { const v = localStorage.getItem(kljuc); return v ? JSON.parse(v) : def; } catch { return def; }
}
function pisi(kljuc, v) {
  try { localStorage.setItem(kljuc, JSON.stringify(v)); } catch { /* privatni režim */ }
}

export function Provider({ children }) {
  const [korisnik, setKorisnik] = useState(null);
  const [ucitan, setUcitan] = useState(false);
  // BiH: KM / EUR; Srbija (bazadelova.com): RSD / EUR
  const VALUTE = SRBIJA ? ['RSD', 'EUR'] : ['KM', 'EUR'];
  const [valuta, setValutaS] = useState(() => { const v = citaj('bd_valuta', VALUTE[0]); return VALUTE.includes(v) ? v : VALUTE[0]; });
  const setValuta = (v) => setValutaS(VALUTE.includes(v) ? v : VALUTE[0]);
  const sljedecaValuta = () => setValutaS((v) => VALUTE[(VALUTE.indexOf(v) + 1) % VALUTE.length]);
  const [postavke, setPostavke] = useState({ kurs_rsd_eur: 117.2, paketi: null, telegram: false });
  const kljucKorpe = !korisnik?.radnik&&korisnik?.provjera==='odobren' ? 'bd_korpa_'+korisnik.id : null;
  const [stanjeKorpe, postaviKorpu] = useState(null);
  const korpa = kljucKorpe ? (stanjeKorpe?.kljuc===kljucKorpe ? stanjeKorpe.lista : citaj(kljucKorpe,[])) : [];
  function setKorpa(fn) {
    if (!kljucKorpe) return;
    postaviKorpu(staro=>({kljuc:kljucKorpe, lista: typeof fn==='function' ?
      fn(staro?.kljuc===kljucKorpe ? staro.lista : korpa) : fn}));
  }
  const [sacuvano, setSacuvano] = useState(() => citaj('bd_sacuvano', [])); // isti oblik
  const [poruka, setPoruka] = useState(null);

  // Instalacija aplikacije: Android/Chrome daje događaj, iPhone traži ručno "Dodaj na početni ekran"
  const [instalacija, setInstalacija] = useState(null);
  const instalirana = typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true);
  const iphone = typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent);
  useEffect(() => {
    const uhvati = (e) => { e.preventDefault(); setInstalacija(e); };
    const gotovo = () => setInstalacija(null);
    window.addEventListener('beforeinstallprompt', uhvati);
    window.addEventListener('appinstalled', gotovo);
    return () => { window.removeEventListener('beforeinstallprompt', uhvati); window.removeEventListener('appinstalled', gotovo); };
  }, []);

  useEffect(() => pisi('bd_valuta', valuta), [valuta]);
  useEffect(() => { if(stanjeKorpe) pisi(stanjeKorpe.kljuc,stanjeKorpe.lista); }, [stanjeKorpe]);
  useEffect(() => pisi('bd_sacuvano', sacuvano), [sacuvano]);

  useEffect(() => { api('/postavke').then(setPostavke).catch(() => {}); }, []);

  useEffect(() => {
    try { localStorage.removeItem('bd_token'); } catch { /* privatni režim */ }
    let aktivno = true;
    const promjena=e=>{if(e.key==='bd_promjena_sesije')location.reload();};
    window.addEventListener('storage',promjena);
    const istek = () => {postaviSmjenu(null);setKorisnik(null);};
    window.addEventListener('bd-istek', istek);
    api('/auth/sesija').then(k => { if (aktivno){postaviSmjenu(k);setKorisnik(k);} })
      .catch(() => {}).finally(() => { if (aktivno) setUcitan(true); });
    return () => { aktivno = false; window.removeEventListener('storage',promjena);window.removeEventListener('bd-istek', istek); };
  }, []);

  useEffect(()=>{
    if(!korisnik?.radnik)return;
    let zadnje=Date.now(),slanje=0,odjava=false;
    const zakljucaj=()=>{
      if(odjava)return;
      odjava=true;
      setKorisnik(null);
      location.replace(korisnik.minuta?'/smjena':'/prijava');
    };
    function provjeri(e){
      const sad=Date.now();
      if(korisnik.minuta&&sad-zadnje>=korisnik.minuta*60000)return zakljucaj();
      if(e?.isTrusted&&e.type!=='visibilitychange')zadnje=sad;
      if(!document.hidden&&sad-zadnje<15000&&sad-slanje>10000){
        slanje=sad;
        api('/tim/aktivnost',{metoda:'POST'}).catch(e=>{if(e.status===401)zakljucaj();});
      }
    }
    const dogadjaji=['pointerdown','keydown','scroll','visibilitychange'];
    dogadjaji.forEach(d=>document.addEventListener(d,provjeri,true));
    provjeri();
    const t=setInterval(provjeri,1000);
    return ()=>{clearInterval(t);dogadjaji.forEach(d=>document.removeEventListener(d,provjeri,true));};
  },[korisnik]);
  const prijava = k => {postaviSmjenu(k);setKorisnik(k);};
  const odjava = async () => {
    try {
      postaviSmjenu(null);
      await api('/auth/odjava', { metoda: 'POST' });
      setKorisnik(null);
      return true;
    } catch { obavijest('Odjava nije uspjela. Pokušajte ponovo.'); return false; }
  };

  const obavijest = useCallback((tekst) => {
    setPoruka(tekst);
    setTimeout(() => setPoruka((p) => (p === tekst ? null : p)), 2600);
  }, []);

  const snimak = (d) => ({
    id: d.id, naziv: d.naziv, oem: d.oem, cijena_km: d.cijena_km, slika: d.slika || d.slike?.[0] || null,
    otpad_id: d.otpad_id ?? d.otpad_info?.id, otpad: d.otpad ?? d.otpad_info?.naziv, grad: d.grad ?? d.otpad_info?.grad,
    vozilo: nazivVozila(d),
  });

  const uKorpi = (id) => korpa.some((k) => k.id === id);
  const dodajUKorpu = (d) => {
    if (!kljucKorpe || uKorpi(d.id)) return;
    if (korpa.length>=200) return obavijest('U korpi može biti do 200 dijelova.');
    setKorpa((k) => [...k, snimak(d)]);
    obavijest('Dodano u korpu');
  };
  const izbaciIzKorpe = (id) => setKorpa((k) => k.filter((x) => x.id !== id));

  const jeSacuvan = (id) => sacuvano.some((k) => k.id === id);
  const prebaciSacuvano = (d) => {
    if (jeSacuvan(d.id)) setSacuvano((s) => s.filter((x) => x.id !== d.id));
    else { setSacuvano((s) => [{ ...snimak(d), slike: d.slike, interna_sifra: d.interna_sifra || d.spec?.interna_sifra }, ...s]); obavijest('Sačuvano'); }
  };

  // Koliko jedinica izabrane valute vrijedi 1 KM
  const faktor = valuta === 'EUR' ? 1 / KURS_EUR : valuta === 'RSD' ? postavke.kurs_rsd_eur / KURS_EUR : 1;
  const cijena = (iznosKm) => {
    if (iznosKm === null || iznosKm === undefined) return '';
    const n = iznosKm * faktor;
    const znak = { EUR: '€', RSD: 'din', KM: 'KM' }[valuta];
    return `${n.toLocaleString(SRBIJA ? 'sr-Latn-RS' : 'bs-BA', { minimumFractionDigits: 0, maximumFractionDigits: valuta === 'EUR' ? 2 : 0 })} ${znak}`;
  };
  // Cijena dijela: 0 znači "na upit"
  const cijenaDijela = (iznosKm) => (iznosKm > 0 ? cijena(iznosKm) : 'Cijena na upit');

  return (
    <Ctx.Provider value={{
      korisnik, ucitan, prijava, odjava,
      valuta, setValuta, sljedecaValuta, cijena, cijenaDijela, faktor, postavke,
      korpa, setKorpa, uKorpi, dodajUKorpu, izbaciIzKorpe,
      sacuvano, jeSacuvan, prebaciSacuvano,
      poruka, obavijest,
      instalacija, setInstalacija, instalirana, iphone,
    }}>
      {children}
    </Ctx.Provider>
  );
}

export const useApp = () => useContext(Ctx);
