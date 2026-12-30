import { readFileSync } from 'node:fs';
import { normTip } from './javni-tipovi.js';

// Javni katalog shop.delicauto.com/dijelovi i /api/stablo po grupi.
// Zadržavamo izvorne kategorije i veze, a grupišemo samo u prikazu modela.
const katalog=JSON.parse(readFileSync(new URL('../db/grupe-shop.json',import.meta.url),'utf8'));
export const grupe=katalog.map(({slug,naziv})=>({slug,naziv}));
const kljuc=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'dj');
const mapa={};
for(const {slug,tipovi} of katalog) {
  // Crijevo serva je u dvije grupe. Bez izvorne grupe uzmi prvu, češću.
  for(const tip of tipovi) mapa[kljuc(tip)]??=slug;
}
const json=JSON.stringify(mapa);

export function grupaSql(p) {
  const tip=normTip("COALESCE(NULLIF(d.spec->>'tip_izvora',''),d.naziv)");
  const param='$'+p.push(json);
  return `COALESCE(${param}::jsonb ->> (${tip}),
    CASE
      WHEN ${tip} ~ '(^| )vrata( |$)' THEN 'vrata'
      WHEN ${tip} ~ 'retrovizor' THEN 'retrovizori'
      WHEN ${tip} ~ '(^| )(far|hauba|prednji branik|blatobran)( |$)' THEN 'naprijed'
      WHEN ${tip} ~ 'zadnji branik|stop svjetlo|stop lampa' THEN 'nazad'
      WHEN k.slug IN ('karoserija','motor','gorivo','izduv','kocnice') THEN k.slug
      WHEN k.slug='mjenjac' THEN 'pogon'
      WHEN k.slug='unutrasnjost' THEN 'enterijer'
      WHEN k.slug='elektrika' THEN 'moduli'
      WHEN k.slug='hladjenje' THEN 'grijanje'
      WHEN k.slug='stakla' THEN 'prozori'
      WHEN k.slug='ovjes' THEN CASE WHEN ${tip} LIKE '%zadnj%' THEN 'zadnji' ELSE 'prednji' END
      ELSE 'ostalo' END)`;
}
