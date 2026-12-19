// Rezervacija nazad u program otpada.
// Kad kupac naruči dio, dio se rezerviše i ovdje i u programu otpada, da ga niko ne proda na placu ili preko OLX-a.
// Kad otpad otkaže narudžbu, rezervacija se u programu oslobađa.
//
// Tri načina, zavisno kako je otpad povezan:
//  - program  (povezan preko shop-api):  POST <adresa>/shop-api/reserve   i   POST <adresa>/shop-api/release
//                                        header X-Api-Key: <SHOP_API_KEY>, tijelo { id, until, reference, note }
//  - webhook  (šalje stanje preko /api/uvoz i upisao je "Adresu za rezervacije"):
//                                        POST <adresa> sa { akcija, sifra, rezervisano_do, narudzba_id }, header X-Api-Key: <njegov API ključ>
//  - pull     (šalje preko /api/uvoz, bez adrese): program sam pita GET /api/uvoz/rezervacije i potvrdi POST /api/uvoz/rezervacije/potvrdi
// Odgovor 2xx = upisano. 404/405/501 = program to ne podržava (ne pokušava se ponovo). Ostalo se ponavlja do 10 puta.
import { q } from '../db/index.js';
import { posalji, obavijestiAdmina } from './telegram.js';

export const REZ_DANA = () => Math.max(1, parseInt(process.env.REZERVACIJA_DANA || '3', 10) || 3);
const MAX_POKUSAJA = 10;

// Kanal za otpad (null = otpad nema program, nema šta slati)
export function kanalZa(o) {
  if (o.izvor_url && o.izvor_kljuc) return 'program';
  if (o.rezervacija_url) return 'webhook';
  if (o.api_kljuc && o.stanje_potvrdjeno) return 'pull';
  return null;
}

// Zakaže rezervaciju ili oslobađanje za dijelove narudžbe. Poziva se unutar transakcije narudžbe.
export async function zakazi(db, narudzbaId, akcija) {
  const { rows } = await db.query(`
    SELECT n.otpad_id, s.dio_id, s.naziv, d.vanjska_sifra, o.izvor_url, o.izvor_kljuc, o.rezervacija_url, o.api_kljuc, o.stanje_potvrdjeno
    FROM narudzbe n JOIN narudzba_stavke s ON s.narudzba_id = n.id
    JOIN otpadi o ON o.id = n.otpad_id
    LEFT JOIN dijelovi d ON d.id = s.dio_id
    WHERE n.id = $1`, [narudzbaId]);
  let n = 0;
  for (const r of rows) {
    if (!r.vanjska_sifra) continue; // ručno uneseni dio, nije iz programa
    const kanal = kanalZa(r);
    if (!kanal) continue;
    if (akcija === 'oslobodi') {
      // rezervacija još nije stigla do programa → samo je poništi, nema šta oslobađati
      const { rowCount } = await db.query(
        `UPDATE rezervacije_sync SET status = 'otkazano'
         WHERE narudzba_id = $1 AND sifra = $2 AND akcija = 'rezervisi' AND status IN ('ceka','greska')`,
        [narudzbaId, r.vanjska_sifra]);
      if (rowCount) continue;
      const { rows: [bilo] } = await db.query(
        `SELECT 1 FROM rezervacije_sync WHERE narudzba_id = $1 AND sifra = $2 AND akcija = 'rezervisi' AND status IN ('poslano','preuzeto')`,
        [narudzbaId, r.vanjska_sifra]);
      if (!bilo) continue;
    } else {
      // ponovo otvorena narudžba: poništi oslobađanje koje još nije poslano
      await db.query(
        `UPDATE rezervacije_sync SET status = 'otkazano'
         WHERE narudzba_id = $1 AND sifra = $2 AND akcija = 'oslobodi' AND status IN ('ceka','greska')`,
        [narudzbaId, r.vanjska_sifra]);
    }
    await db.query(
      `INSERT INTO rezervacije_sync (otpad_id, narudzba_id, dio_id, sifra, naziv, akcija, kanal, rezervisano_do)
       VALUES ($1,$2,$3,$4,$5,$6::text,$7, CASE WHEN $6::text = 'rezervisi' THEN NOW() + make_interval(days => $8::int) END)`,
      [r.otpad_id, narudzbaId, r.dio_id, r.vanjska_sifra, r.naziv, akcija, kanal, REZ_DANA()]);
    n++;
  }
  return n;
}

async function posaljiJednu(z) {
  const { rows: [o] } = await q(
    `SELECT naziv, izvor_url, izvor_kljuc, rezervacija_url, api_kljuc, telegram_chat_id FROM otpadi WHERE id = $1`, [z.otpad_id]);
  if (!o) return;
  const { rows: [n] } = z.narudzba_id ? await q(`SELECT id, ime, telefon FROM narudzbe WHERE id = $1`, [z.narudzba_id]) : { rows: [] };
  let url, kljuc, tijelo;
  if (z.kanal === 'program') {
    if (!o.izvor_url || !o.izvor_kljuc) return zavrsi(z, 'greska', 'Program više nije povezan.', true);
    url = `${o.izvor_url.replace(/\/+$/, '')}/shop-api/${z.akcija === 'rezervisi' ? 'reserve' : 'release'}`;
    kljuc = o.izvor_kljuc;
    tijelo = {
      id: z.sifra,
      until: z.rezervisano_do,
      reference: `bazadijelova #${z.narudzba_id ?? ''}`,
      note: n ? `Narudžba bazadijelova #${n.id}: ${n.ime}, ${n.telefon}` : undefined,
    };
  } else if (z.kanal === 'webhook') {
    if (!o.rezervacija_url) return zavrsi(z, 'greska', 'Adresa za rezervacije je obrisana.', true);
    url = o.rezervacija_url;
    kljuc = o.api_kljuc || '';
    tijelo = { akcija: z.akcija, sifra: z.sifra, naziv: z.naziv, rezervisano_do: z.rezervisano_do, narudzba_id: z.narudzba_id,
      kupac: n ? { ime: n.ime, telefon: n.telefon } : null };
  } else return;

  try {
    const res = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Api-Key': kljuc },
      body: JSON.stringify(tijelo), signal: AbortSignal.timeout(20000),
    });
    if (res.ok) return zavrsi(z, 'poslano');
    if ([404, 405, 501].includes(res.status))
      return zavrsi(z, 'nepodrzano', `Program ne podržava ${z.akcija === 'rezervisi' ? 'rezervacije' : 'oslobađanje'} (${res.status}).`, true, o);
    let poruka = `Program je vratio ${res.status}`;
    try { const d = await res.json(); if (d?.error || d?.greska) poruka += `: ${d.error || d.greska}`; } catch { /* nije JSON */ }
    if (res.status === 409) return zavrsi(z, 'greska', `${poruka} (dio je u programu već prodan ili rezervisan).`, true, o);
    return zavrsi(z, 'greska', poruka, false, o);
  } catch (e) {
    return zavrsi(z, 'greska', e.name === 'TimeoutError' ? 'Program se ne javlja (20 s).' : e.message, false, o);
  }
}

async function zavrsi(z, status, greska = null, konacno = false, o = null) {
  const pokusaja = z.pokusaja + 1;
  const kraj = status !== 'greska' || konacno || pokusaja >= MAX_POKUSAJA;
  // ponavljanje: 1, 4, 9, 16... minuta
  await q(
    `UPDATE rezervacije_sync SET status = $2::text, greska = $3, pokusaja = $4::int,
       poslano = CASE WHEN $2::text = 'poslano' THEN NOW() ELSE poslano END,
       sljedeci = CASE WHEN $5::boolean THEN NULL ELSE NOW() + make_interval(mins => $4::int * $4::int) END
     WHERE id = $1`,
    [z.id, status, greska ? String(greska).slice(0, 300) : null, pokusaja, kraj]);
  // Ne uspijeva: javi otpadu da upiše ručno (jednom, kad odustanemo)
  if (status !== 'poslano' && kraj && o) {
    const sta = z.akcija === 'rezervisi' ? 'rezervaciju' : 'oslobađanje';
    const t = `⚠️ <b>Nije upisano u vaš program</b>\n${z.akcija === 'rezervisi' ? '🔒' : '🔓'} ${String(z.naziv || z.sifra).replace(/[<>&]/g, '')} (šifra ${String(z.sifra).replace(/[<>&]/g, '')})` +
      `${z.narudzba_id ? `, narudžba #${z.narudzba_id}` : ''}\n${String(greska || '').replace(/[<>&]/g, '')}\nUradite ${sta} ručno u programu.`;
    posalji(o.telegram_chat_id, t);
    if (status !== 'nepodrzano') obavijestiAdmina(`${t}\nOtpad: ${String(o.naziv).replace(/[<>&]/g, '')}`);
  }
}

let radi = false;
export async function obradiRed() {
  if (radi) return;
  radi = true;
  try {
    const { rows } = await q(`
      SELECT * FROM rezervacije_sync
      WHERE status IN ('ceka','greska') AND kanal IN ('program','webhook') AND sljedeci IS NOT NULL AND sljedeci <= NOW()
      ORDER BY id LIMIT 50`);
    for (const z of rows) await posaljiJednu(z).catch((e) => console.error('Rezervacija:', e.message));
  } finally { radi = false; }
}

export function pokreniRezervacije() {
  setTimeout(obradiRed, 15000);
  setInterval(obradiRed, 60000);
}

// Nakon narudžbe/otkaza ne čekaj minutu
export function odmah() { setTimeout(() => obradiRed().catch(() => {}), 500); }
