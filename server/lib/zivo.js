// Živa sinhronizacija: kupci vide samo otpade čiji je program nedavno potvrdio stanje.
// Potvrda = uspješno povlačenje iz programa (shop-api) ili bilo koji poziv na /api/uvoz (i /api/uvoz/potvrda).
// .env: SAMO_ZIVA_SINHRONIZACIJA=0 isključuje pravilo (npr. za demo), ZIVO_SATI=24 koliko sati važi potvrda.
import { q } from '../db/index.js';
import { posalji, obavijestiAdmina } from './telegram.js';

export const ZIVO_SATI = () => Math.max(1, parseInt(process.env.ZIVO_SATI || '24', 10) || 24);
export const SAMO_ZIVI = () => process.env.SAMO_ZIVA_SINHRONIZACIJA !== '0';

// SQL uslov: otpad je odobren i (ako je pravilo uključeno) stanje mu je potvrđeno u zadnjih ZIVO_SATI sati
export function VIDLJIV(a = 'o') {
  if (!SAMO_ZIVI()) return `${a}.odobren`;
  return `(${a}.odobren AND ${a}.stanje_potvrdjeno > NOW() - INTERVAL '${ZIVO_SATI()} hours')`;
}

// SQL izraz (boolean): stanje otpada je živo
export function ZIV(a = 'o') {
  return `(${a}.stanje_potvrdjeno IS NOT NULL AND ${a}.stanje_potvrdjeno > NOW() - INTERVAL '${ZIVO_SATI()} hours')`;
}

export async function potvrdiStanje(otpadId, db = { query: q }) {
  const { rows: [o] } = await db.query(
    `UPDATE otpadi SET stanje_potvrdjeno = NOW(), skriven_javljeno = FALSE WHERE id = $1
     RETURNING naziv, telegram_chat_id, skriven_javljeno`, [otpadId]);
  return o;
}

// Svakih 10 min: otpadima čije je stanje isteklo javi (jednom) da su skriveni
export function pokreniNadzor() {
  if (!SAMO_ZIVI()) return;
  const krug = async () => {
    try {
      const { rows } = await q(`
        UPDATE otpadi o SET skriven_javljeno = TRUE
        WHERE o.odobren AND NOT o.skriven_javljeno AND o.stanje_potvrdjeno IS NOT NULL AND NOT ${ZIV('o')}
        RETURNING o.id, o.naziv, o.telegram_chat_id, o.izvor_greska`);
      for (const o of rows) {
        const razlog = o.izvor_greska ? `\nZadnja greška: ${o.izvor_greska}` : '';
        posalji(o.telegram_chat_id,
          `⚠️ <b>Vaši dijelovi su skriveni sa bazadijelova</b>\nProgram nije potvrdio stanje više od ${ZIVO_SATI()} h.${razlog}\n` +
          'Čim se sinhronizacija vrati, dijelovi se sami ponovo prikažu.');
        obavijestiAdmina(`⚠️ Otpad <b>${String(o.naziv).replace(/[<>&]/g, '')}</b> skriven: nema sinhronizacije ${ZIVO_SATI()} h.${razlog}`);
      }
    } catch (e) { console.error('Nadzor sinhronizacije:', e.message); }
  };
  setTimeout(krug, 60000);
  setInterval(krug, 10 * 60000);
}
