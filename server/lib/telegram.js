// Telegram obavještenja.
// Podešavanje: u .env TELEGRAM_BOT_TOKEN i TELEGRAM_BOT_IME (bez @). Bot se pravi kod @BotFather.
// Otpad se poveže tako što u panelu klikne link t.me/<bot>?start=<kod>; bot upamti chat id.
// Koristi "long polling", pa ne treba webhook ni posebno podešavanje na serveru.
// Važno: za ovaj sajt napravi poseban bot (ne isti kao za webshop), jer jedan bot ne može imati dva pollera.
import crypto from 'crypto';
import { internetId } from '../../internet-id.mjs';
import { dugmad, telegramAkcija } from './telegram-akcije.js';
import { q, transakcija } from '../db/index.js';

const TOKEN = () => process.env.TELEGRAM_BOT_TOKEN || '';
export const BOT_IME = () => process.env.TELEGRAM_BOT_IME || '';
export const ukljucen = () => !!TOKEN();

const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

async function tg(metoda, tijelo) {
  const res = await fetch(`https://api.telegram.org/bot${TOKEN()}/${metoda}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(tijelo),
  });
  return res.json();
}

export async function posalji(chatId, html, reply_markup) {
  if (!ukljucen() || !chatId) return false;
  try {
    const r = await tg('sendMessage', { chat_id: chatId, text: html, parse_mode: 'HTML', reply_markup, disable_web_page_preview: true });
    return r.ok;
  } catch (e) {
    console.error('Telegram:', e.message);
    return false;
  }
}

export async function javiTimu(otpad,vrsta,broj,tekst){
  if(!ukljucen())return;
  const {rows}=await q(`SELECT DISTINCT r.telegram FROM radnici r WHERE r.otpad=$1 AND r.aktivan AND $2=ANY(r.prava)
    AND r.telegram IS NOT NULL AND NOT EXISTS(SELECT 1 FROM zaduzenja z JOIN radnici a ON a.id=z.radnik
      WHERE z.otpad=$1 AND z.vrsta=$2 AND z.broj=$3 AND a.id<>r.id AND a.aktivan AND $2=ANY(a.prava)
      AND a.zadnje>now()-interval '2 minutes' AND a.telegram IS NOT NULL)`,[otpad,vrsta,broj]);
  const url=SAJT()+'/panel/'+vrsta+(broj?'?'+(vrsta==='nabavka'?'zahtjev':'broj')+'='+broj:'');
  for(const r of rows)await posalji(r.telegram,tekst+' · <a href="'+url+'">Otvori u panelu</a>');
}
export async function obavijestiOtpad(otpadId, html, akcije) {
  const { rows: [o] } = await q(`SELECT telegram_chat_id FROM otpadi WHERE id = $1`, [otpadId]);
  if(akcije?.narudzba||akcije?.upit||akcije?.opsti)void javiTimu(otpadId,akcije.narudzba?'narudzbe':'upiti',
    akcije.narudzba||akcije.upit||akcije.opsti,akcije.narudzba?'Nova narudžba':'Novi upit').catch(()=>{});
  return posalji(o?.telegram_chat_id, html, dugmad(akcije));
}

export async function obavijestiAdmina(html) {
  return posalji(process.env.TELEGRAM_ADMIN_CHAT_ID, html);
}

export function noviKod() {
  return crypto.randomBytes(9).toString('base64url');
}

// ---------- Poruke ----------

const SAJT = () => (process.env.SITE_URL || 'https://bazadijelova.com').replace(/\/$/, '');

export const poruke = {
  narudzba: (n, stavke) =>
    `🛒 <b>Nova narudžba #${n.id}</b>\n` +
    stavke.map((s) => `• ${internetId(s.id,n.otpad_id)} ${esc(s.naziv)}${s.oem ? ` (${esc(s.oem)})` : ''} — ${s.cijena_km} KM`).join('\n') +
    `\n\n👤 ${esc(n.ime)}, 📞 ${esc(n.telefon)}\n` +
    (n.nacin === 'licno' ? '🏁 Lično preuzimanje' : `🚚 ${n.kurir ? `${esc(n.kurir)}: ` : 'Dostava: '}\n${esc(n.primalac || n.ime)}\n${esc(n.adresa)}\n${esc(n.postanski_broj || "")} ${esc(n.grad)}` +
      (n.tezina_kg ? ` (${n.tezina_kg} kg, ${n.dostava_po_dogovoru ? 'poštarina po dogovoru' : `${n.dostava_km} KM`})` : n.dostava_po_dogovoru ? ' (poštarina po dogovoru)' : '')) +
    (n.napomena ? `\n📝 ${esc(n.napomena)}` : '') +
    `\n\n<a href="${SAJT()}/panel/narudzbe">Otvori narudžbe</a>`,
  upit: (u, dio) =>
    `💬 <b>Novi upit</b>${dio ? ` za: ${esc(dio.naziv)}` : ''}\n\n${esc(u.poruka)}\n\n👤 ${esc(u.ime)}` +
    (u.telefon ? `, 📞 ${esc(u.telefon)}` : '') + (u.email ? `, ✉️ ${esc(u.email)}` : '') +
    `\n\n<a href="${SAJT()}/panel/upiti">Otvori upite</a>`,
  zahtjev: (z, vozilo) =>
    `🔎 <b>Kupac traži dio</b>\n${esc(z.naziv)}${vozilo ? `\n🚗 ${esc(vozilo)}` : ''}${z.godiste ? `, ${z.godiste}` : ''}` +
    (z.oem ? `\nOEM: ${esc(z.oem)}` : '') + (z.opis ? `\n📝 ${esc(z.opis)}` : '') + (z.grad ? `\n📍 ${esc(z.grad)}` : '') +
    `\n\n<a href="${SAJT()}/panel/zahtjevi">Pošalji ponudu</a>`,
  ponuda: (p, otpad, z) =>
    `✅ <b>Nova ponuda za: ${esc(z.naziv)}</b>\n${esc(otpad)}${p.cijena_km ? ` — ${p.cijena_km} KM` : ''}` +
    (p.poruka ? `\n${esc(p.poruka)}` : '') + `\n\n<a href="${SAJT()}/zahtjev/${z.token}">Pogledaj ponude</a>`,
  ocjena: (o) => `⭐ <b>Nova ocjena: ${'★'.repeat(o.ocjena)}${'☆'.repeat(5 - o.ocjena)}</b>${o.komentar ? `\n${esc(o.komentar)}` : ''}`,
};

// ---------- Povezivanje (long polling) ----------

let pomak = 0;
let radi = false;

async function obradi(upd) {
  const cb = upd.callback_query;
  const m = cb?.message || upd.message;
  if (cb) await tg('answerCallbackQuery',{callback_query_id:cb.id}).catch(()=>{});
  const odgovor = m?.reply_to_message;
  const oznaka = cb?.data?.match(/^(cijena|otkazana|potvrdjena|poslana|broj):(\d+)$/)
    || (m?.text && String(odgovor?.from?.id)===TOKEN().split(':')[0] &&
      odgovor?.text?.match(/\[(cijena|otkazana|broj):(\d+)\]$/));
  if (oznaka) {
    if (m?.chat?.type!=='private' || m.chat.id!==(cb?.from || m.from)?.id) return;
    const chat_id=String(m.chat.id);
    let poruka;
    try {
      poruka=await transakcija(db=>telegramAkcija(db,chat_id,oznaka[1],Number(oznaka[2]),cb?undefined:m.text));
    } catch(e) {
      return posalji(chat_id,e.status?esc(e.message):'Radnja nije uspjela. Provjerite panel.');
    }
    return tg('sendMessage',{chat_id,...poruka});
  }
  if (cb) return;
  if (!m?.text) return;
  const chatId = String(m.chat.id);
  const [komanda, kod] = m.text.trim().split(/\s+/);
  if (komanda === '/start' && kod) {
    if (m.chat.type !== 'private') return posalji(chatId,'Za povezivanje otvorite privatni razgovor s botom.');
    if(/^r[a-f0-9]{48}$/.test(kod)){
      const {rowCount}=await q('UPDATE radnici SET telegram=$2,kod=null WHERE kod=$1 AND kod_rok>now() AND aktivan',[kod,chatId]);
      return posalji(chatId,rowCount?'Radnik je povezan.':'Poziv je istekao.');
    }
    if(kod.startsWith('nab_')){
      const {rows}=await q(`WITH veza AS (DELETE FROM nab_povezivanje WHERE kod=$1 AND istice>now() RETURNING servis)
        UPDATE korisnici SET telegram_chat_id=$2 WHERE id IN (SELECT servis FROM veza) AND provjera='odobren' RETURNING id`,[kod,chatId]);
      return posalji(chatId,rows.length?'Servis povezan za obavještenja o nabavci.':'Link je istekao. Pokušajte ponovo iz Nabavke.');
    }
    const { rows: [o] } = await q(
      `UPDATE otpadi SET telegram_chat_id = $2, telegram_kod = NULL WHERE telegram_kod = $1 RETURNING naziv`, [kod, chatId]);
    if (o) return posalji(chatId, `✅ Povezano s otpadom <b>${esc(o.naziv)}</b>.\nOvdje stižu nove narudžbe, upiti i zahtjevi kupaca.`);
    const { rows: [k] } = await q(
      `UPDATE korisnici SET telegram_chat_id = $2 WHERE id = (SELECT korisnik_id FROM zahtjevi WHERE token = $1 LIMIT 1) RETURNING ime`, [kod, chatId]);
    if (k) return posalji(chatId, '✅ Povezano. Ovdje ćete dobijati ponude otpada.');
    return posalji(chatId, 'Link nije važeći ili je već iskorišten. Otvorite panel otpada i kliknite „Poveži Telegram” ponovo.');
  }
  if (komanda === '/start') return posalji(chatId, 'Zdravo! Za povezivanje otvorite panel otpada na sajtu i kliknite „Poveži Telegram”.');
  if (komanda === '/id') return posalji(chatId, `Vaš chat id: <code>${chatId}</code>`);
}

export function pokreniPolling() {
  if (!ukljucen() || radi) return;
  radi = true;
  const krug = async () => {
    try {
      const r = await tg('getUpdates', { offset: pomak, timeout: 50, allowed_updates: ['message','callback_query'] });
      if (r.ok) {
        for (const u of r.result) {
          pomak = u.update_id + 1;
          await obradi(u).catch((e) => console.error('Telegram obrada:', e.message));
        }
      } else if (r.error_code === 409) {
        console.error('Telegram: bot već koristi drugi program (webhook ili drugi poller). Napravite poseban bot.');
        await new Promise((s) => setTimeout(s, 60000));
      }
    } catch (e) {
      await new Promise((s) => setTimeout(s, 10000));
    }
    setImmediate(krug);
  };
  krug();
  console.log('Telegram bot uključen');
}
