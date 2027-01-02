// Iznosi su u feningima. Dostava je fiksna za jednu pošiljku otpada.
export function obracunPonude(p, izbor) {
  const sve=p.stavke.filter(Boolean).length===izbor.length;
  if (!izbor.length || (!sve && p.uslov==='komplet') || izbor.some(i=>!p.stavke[i])) return null;
  const popust=sve?p.popust:0;
  let preostalo=popust;
  const stavke=izbor.map(i=>{
    const s=p.stavke[i];
    const umanjenje=Math.min(preostalo,s.cijena-1);
    preostalo-=umanjenje;
    return {...s,i,neto:s.cijena-umanjenje};
  });
  if(preostalo) return null;
  const roba=stavke.reduce((n,x)=>n+x.neto,0);
  return {stavke,roba,popust,dostava:p.dostava,ukupno:roba+p.dostava};
}

export function zbirPonuda(ponude,izbor){
  const grupe=[];
  let ukupno=0;
  for(const t of ponude){
    const indeksi=izbor.flatMap((x,i)=>x===t.otpad?[i]:[]);
    if(!indeksi.length)continue;
    const p=obracunPonude(t.ponuda,indeksi);
    if(!p||p.stavke.some(x=>x.nedostupan))return null;
    grupe.push({...p,naziv:t.naziv});
    ukupno+=p.ukupno;
  }
  return {grupe,ukupno};
}

// Ograničen broj kombinacija da veliki spiskovi ne blokiraju telefon.
export function predlozi(ponude,stavke,zauzeto){
  const izbor=stavke.map(()=>null);
  const opcije=stavke.map((_,i)=>zauzeto.has(i)?[]:ponude.filter(t=>{
    const p=t.ponuda;
    return p.stavke[i]&&!p.stavke[i].nedostupan&&
      (p.uslov!=='komplet'||!p.stavke.some((s,j)=>s&&(s.nedostupan||zauzeto.has(j))));
  }).sort((a,b)=>a.ponuda.stavke[i].cijena-b.ponuda.stavke[i].cijena));
  let najbolji=null,budzet=10000;
  function probaj(i){
    if(--budzet<0)return;
    if(i===izbor.length){
      const skup=new Set(izbor.filter(Boolean));
      if(!skup.size)return;
      const z=zbirPonuda(ponude.filter(t=>skup.has(t.otpad)),izbor);
      const broj=izbor.filter(Boolean).length;
      if(z&&(!najbolji||broj>najbolji.broj||broj===najbolji.broj&&z.ukupno<najbolji.ukupno))
        najbolji={broj,ukupno:z.ukupno,izbor:[...izbor]};
      return;
    }
    if(izbor[i])return probaj(i+1);
    for(const t of opcije[i]){
      if(budzet<0)return;
      const ids=t.ponuda.uslov==='komplet'?t.ponuda.stavke.flatMap((s,j)=>s?[j]:[]):[i];
      if(ids.some(j=>j<i||izbor[j]))continue;
      ids.forEach(j=>izbor[j]=t.otpad);
      probaj(i+1);
      ids.forEach(j=>izbor[j]=null);
    }
    if(!opcije[i].length||opcije[i].every(t=>t.ponuda.uslov==='komplet'))probaj(i+1);
  }
  probaj(0);
  return najbolji;
}
