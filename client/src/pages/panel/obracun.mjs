export const centi=v=>Math.round(Number(String(v||0).replace(',','.'))*100);
export const prikaz=(n,v)=>(n/100).toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2})+' '+v;

export function obracun(p) {
  const stavke=p.stavke.map(s=>{
    const jedinicna=centi(s.cijena);
    const prodajna=Math.round(jedinicna*(1+centi(p.marza)/10000));
    return {naziv:s.naziv,kom:s.kom,iznos:prodajna*s.kom,poznato:!!s.cijena};
  });
  const dijelovi=p.stavke.reduce((z,s)=>z+centi(s.cijena)*s.kom,0);
  const prodaja=stavke.reduce((z,s)=>z+s.iznos,0);
  const razlika=prodaja-dijelovi;
  const rad=centi(p.rad),ostalo=centi(p.ostalo),dostava=centi(p.dostava);
  const ukupno=prodaja+rad+ostalo+dostava;
  return {dijelovi,prodaja,razlika,stavke,rad,ostalo,dostava,ukupno};
}
