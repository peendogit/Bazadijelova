export const vrste = { felne:'Felne', gume:'Gume', rezervni:'Rezervni točak' };
export const oznake = {
  vrsta_felne:'Vrsta', promjer:'Promjer (inča)', sirina_j:'Širina (J)', raspored:'Raspored šarafa',
  centar:'Centralna rupa (mm)', et:'ET', sirina_gume:'Širina (mm)', profil:'Profil', precnik:'Prečnik',
  sezona:'Sezona', marka_gume:'Marka gume', model_gume:'Model gume', dot:'DOT', sara:'Šara (mm)',
  indeks_gume:'Indeks nosivosti / brzine', komada:'Komada'
};
export function poljaTocka(vrsta) {
  if (vrsta==='gume') return ['sirina_gume','profil','precnik','sezona','marka_gume','model_gume','dot','sara','indeks_gume','komada'];
  if (vrsta==='felne' || vrsta==='rezervni') return [...(vrsta==='felne'?['vrsta_felne']:[]),'promjer','sirina_j','raspored','centar','et','komada'];
  return [];
}
export function mjera(k,v) {
  const x=String(v??'').trim().slice(0,100);
  if (k==='raspored') {
    const m=x.match(/^(\d{1,2})\s*[x×*/]\s*(\d{2,3}(?:[.,]\d+)?)$/i);
    return m ? Number(m[1])+'x'+Number(m[2].replace(',','.')) : '';
  }
  if (['vrsta_felne','marka_gume','model_gume','sezona','dot','indeks_gume'].includes(k)) return x;
  const n=x.replace(',','.').replace(/^(R|ET|CB)\s*/i,'').replace(/\s*(mm|J|")$/i,'');
  if (!/^-?\d{1,5}(\.\d{1,4})?$/.test(n) || (k!=='et' && +n<=0)) return '';
  return k==='precnik' ? 'R'+Number(n) : String(Number(n));
}
export function podaciTocka(r) {
  const tocak=r.tocak;
  if (typeof tocak!=='string' || !Object.hasOwn(vrste,tocak)) return {};
  const podaci={tocak};
  for (const k of poljaTocka(tocak)) {
    const v=mjera(k,r[k]);
    if (v) podaci[k]=v;
  }
  return podaci;
}
