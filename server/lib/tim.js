export const pravo={upiti:'upiti',narudzbe:'narudzbe',nabavka:'nabavka',zahtjevi:'zahtjevi'};
export const potpis=autor=>`(SELECT json_build_object('ime',r.ime,'uloga',r.uloga,
  'foto',r.foto,'telefon',CASE WHEN r.aktivan THEN r.telefon END) FROM radnici r WHERE r.id=${autor}) potpis`;

export function dozvola(req,k){
  const put=req.originalUrl.split('?')[0];
  if(put==='/api/tim/zaliha')return k.prava.includes('zaliha');
  if(['/api/tim/izbor','/api/tim/prenesi'].includes(put))return k.prava.includes('raspored');
  if(put==='/api/moj-otpad/profil')return req.method==='GET';
  if(['/api/auth/sesija','/api/auth/ja','/api/tim/ja','/api/tim/aktivnost','/api/tim/telegram','/api/tim/pisem','/api/tim/poslovi','/api/tim/statistika'].includes(put))return true;
  const m=put.match(/^\/api\/moj-otpad\/(upiti|narudzbe|zahtjevi)(?:\/|$)/);
  if(m)return k.prava.includes(m[1])||put==='/api/moj-otpad/narudzbe/broj';
  return put.startsWith('/api/nabavka/')||put==='/api/nabavka'?k.prava.includes('nabavka'):false;
}

export async function evidentiraj(db,k,vrsta,broj,akcija,opis=''){
  const o=k.otpad_id,r=k.radnik||null;
  if(!o)return;
  if(r){
    const {rowCount}=await db.query('SELECT 1 FROM radnici WHERE id=$1 AND otpad=$2 AND aktivan AND $3=ANY(prava) FOR SHARE',[r,o,vrsta]);
    if(!rowCount)throw Object.assign(new Error('Pristup je ukinut.'),{status:403});
  }else if(!(await db.query('SELECT 1 FROM radnici WHERE otpad=$1 LIMIT 1',[o])).rowCount)return;
  await db.query(`INSERT INTO zaduzenja(otpad,vrsta,broj,radnik) VALUES($1,$2,$3,$4)
    ON CONFLICT(otpad,vrsta,broj) DO UPDATE SET radnik=$4,pise=null,do_kad=null`,[o,vrsta,broj,r]);
  await db.query('INSERT INTO rad_dnevnik(otpad,vrsta,broj,radnik,akcija,opis) VALUES($1,$2,$3,$4,$5,$6)',[o,vrsta,broj,r,akcija,opis]);
}

export async function ponudjeno(db,k,vrsta,broj,kupac,stavke,rok){
  await db.query('DELETE FROM rad_ponudjeno WHERE otpad=$1 AND vrsta=$2 AND broj=$3',[k.otpad_id,vrsta,broj]);
  const vezane=stavke.filter(s=>s?.id);
  if(!vezane.length)return;
  await db.query(`INSERT INTO rad_ponudjeno(otpad,vrsta,broj,dio,kupac,radnik,iznos,istice)
    SELECT $1,$2,$3,s.id,$4,$5,s.km,$6 FROM unnest($7::int[],$8::numeric[]) AS s(id,km)`,
    [k.otpad_id,vrsta,broj,kupac,k.radnik||null,rok,vezane.map(s=>s.id),vezane.map(s=>s.km)]);
}
export const upozorenje=(dio,kupac)=>`(SELECT json_build_object('ime',coalesce(r.ime,'Vlasnik'),'cijena',v.iznos,'vrijeme',v.vrijeme)
  FROM rad_ponudjeno v LEFT JOIN radnici r ON r.id=v.radnik WHERE v.otpad=$1 AND v.dio=${dio}
  AND v.kupac IS DISTINCT FROM ${kupac} AND v.istice>now() ORDER BY v.vrijeme DESC LIMIT 1) ponudjen`;
