export const KURS_EUR = 1.95583;
export const SRBIJA = typeof location !== 'undefined' && location.hostname.includes('bazadelova');
export const IME_SAJTA = SRBIJA ? 'bazadelova' : 'bazadijelova';

let smjena=null;
export function postaviSmjenu(k){smjena=k?.uloga==='otpad'?String(k.radnik||0):null;}
export async function api(putanja, { metoda = 'GET', tijelo, forma, signal, potpisi } = {}) {
  const headers = metoda === 'GET' ? {} : { 'X-BD-App': '1' };
  if(smjena&&/^\/(tim|nabavka|moj-otpad)(\/|\?|$)/.test(putanja))headers['X-BD-Radnik']=smjena;
  if (potpisi) headers['X-BD-Lista'] = potpisi;
  let body;
  if (forma) body = forma;
  else if (tijelo !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(tijelo); }
  const res = await fetch(`/api${putanja}`, { method: metoda, headers, body, signal });
  let data = null;
  try { data = await res.json(); } catch { /* prazan odgovor */ }
  if (!res.ok) {
    if (res.status === 401 && !putanja.startsWith('/auth/')) window.dispatchEvent(new Event('bd-istek'));
    const e = new Error(data?.greska || `Greška (${res.status})`);
    e.status = res.status;
    e.data = data;
    throw e;
  }
  if(['/auth/prijava','/auth/odjava','/tim/pin','/tim/uredjaj'].includes(putanja)&&!tijelo?.ukini){
    try{localStorage.setItem('bd_promjena_sesije',String(Date.now()));}catch{}
  }
  return data;
}

export function qs(obj) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(obj)) if (v !== undefined && v !== null && v !== '') p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
}


export const slug = (s) => String(s || '').toLowerCase()
  .replace(/[čć]/g, 'c').replace(/đ/g, 'dj').replace(/š/g, 's').replace(/ž/g, 'z')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
export const dioUrl = (d) => `/dio/${d.id}-${slug([d.naziv, d.marka, d.generacija].filter(Boolean).join(' '))}`;

// "prije 5 min", "prije 3 h", "prije 2 dana"
export function prije(ts) {
  if (!ts) return null;
  const min = Math.max(0, Math.round((Date.now() - new Date(ts).getTime()) / 60000));
  if (min < 1) return 'upravo';
  if (min < 60) return `prije ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `prije ${h} h`;
  const d = Math.round(h / 24);
  return `prije ${d} ${d === 1 ? 'dan' : 'dana'}`;
}

export function km(n) {
  if (n === null || n === undefined) return null;
  return `${Number(n).toLocaleString('bs-BA')} km`;
}
