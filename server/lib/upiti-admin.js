// Upiti po otpadu za admina: koliko je upita stiglo i koliko brzo otpad odgovara.
// Odgovor je prva reakcija otpada u panelu (odgovor ili zatvaranje upita), kolona upiti.odgovoreno.

// Prosjek preko ovoliko sati ili neodgovoren upit stariji od toga = spor otpad.
export const SPORO_SATI = Number(process.env.UPITI_SPORO_SATI) || 24;
// Neodgovoren upit stariji od ovoliko sati i odgovorena manje od polovine = ne javlja se.
export const NE_JAVLJA_SATI = Number(process.env.UPITI_NE_JAVLJA_SATI) || 72;

// Ocjena otpada iz brojki jednog reda (kao iz upitaPoOtpadu). sad je za testove.
export function ocjenaOdgovora(r, sad = Date.now()) {
  const upita = r.upita_30d || 0;
  const neodg = r.neodgovorenih || 0;
  if (!upita && !neodg) return 'nema';
  const cekaSati = r.najstariji_neodgovoren ? (sad - new Date(r.najstariji_neodgovoren).getTime()) / 36e5 : 0;
  const udio = upita ? (r.odgovorenih_30d || 0) / upita : 0;
  if (neodg && cekaSati >= NE_JAVLJA_SATI && udio < 0.5) return 'ne_javlja';
  if ((r.prosjek_min != null && r.prosjek_min > SPORO_SATI * 60) || (neodg && cekaSati >= SPORO_SATI)) return 'sporo';
  return 'dobro';
}

const REDOSLIJED = { ne_javlja: 0, sporo: 1, dobro: 2, nema: 3 };

// Najlošiji prvi, pa oni s više upita.
export function poredaj(redovi) {
  return [...redovi].sort((a, b) => REDOSLIJED[a.ocjena] - REDOSLIJED[b.ocjena]
    || (b.neodgovorenih || 0) - (a.neodgovorenih || 0)
    || (b.upita_30d || 0) - (a.upita_30d || 0)
    || String(a.naziv).localeCompare(String(b.naziv), 'bs'));
}

export async function upitaPoOtpadu(db, sad = Date.now()) {
  const { rows } = await db.query(`
    WITH mjesec AS (
      SELECT otpad_id,
        COUNT(*) FILTER (WHERE kreiran > NOW() - INTERVAL '7 days')::int upita_7d,
        COUNT(*)::int upita_30d,
        COUNT(*) FILTER (WHERE status <> 'novi')::int odgovorenih_30d,
        ROUND(AVG(EXTRACT(EPOCH FROM (odgovoreno - kreiran)) / 60) FILTER (WHERE odgovoreno IS NOT NULL))::int prosjek_min,
        ROUND((percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (odgovoreno - kreiran)) / 60)
          FILTER (WHERE odgovoreno IS NOT NULL))::numeric)::int medijan_min,
        COUNT(*) FILTER (WHERE odgovoreno IS NOT NULL AND odgovoreno - kreiran <= INTERVAL '2 hours')::int brzih,
        MAX(kreiran) zadnji_upit
      FROM upiti WHERE kreiran > NOW() - INTERVAL '30 days' GROUP BY otpad_id
    ), otvoreni AS (
      SELECT otpad_id, COUNT(*)::int neodgovorenih, MIN(kreiran) najstariji_neodgovoren
      FROM upiti WHERE status = 'novi' GROUP BY otpad_id
    )
    SELECT o.id, o.naziv, o.slug, o.grad, o.telefon, o.odobren, (o.telegram_chat_id IS NOT NULL) telegram,
      COALESCE(m.upita_7d, 0) upita_7d, COALESCE(m.upita_30d, 0) upita_30d,
      COALESCE(m.odgovorenih_30d, 0) odgovorenih_30d, m.prosjek_min, m.medijan_min, COALESCE(m.brzih, 0) brzih,
      m.zadnji_upit, COALESCE(x.neodgovorenih, 0) neodgovorenih, x.najstariji_neodgovoren
    FROM otpadi o
    LEFT JOIN mjesec m ON m.otpad_id = o.id
    LEFT JOIN otvoreni x ON x.otpad_id = o.id`);
  const redovi = poredaj(rows.map((r) => ({ ...r, ocjena: ocjenaOdgovora(r, sad) })));
  const zbir = redovi.reduce((z, r) => {
    z.upita_7d += r.upita_7d; z.upita_30d += r.upita_30d; z.neodgovorenih += r.neodgovorenih;
    if (r.ocjena === 'sporo' || r.ocjena === 'ne_javlja') z.sporih++;
    return z;
  }, { upita_7d: 0, upita_30d: 0, neodgovorenih: 0, sporih: 0 });
  return { otpadi: redovi, zbir, pragovi: { sporo_sati: SPORO_SATI, ne_javlja_sati: NE_JAVLJA_SATI } };
}

// Zadnji upiti jednog otpada, da admin vidi šta čeka i koliko je trajalo.
export async function upitiOtpada(db, otpadId) {
  const { rows } = await db.query(`
    SELECT u.id, u.kreiran, u.status, u.odgovoreno, u.ime, u.telefon, u.email,
      left(u.poruka, 300) poruka, d.naziv dio,
      CASE WHEN u.odgovoreno IS NOT NULL THEN ROUND(EXTRACT(EPOCH FROM (u.odgovoreno - u.kreiran)) / 60)::int END minuta
    FROM upiti u LEFT JOIN dijelovi d ON d.id = u.dio_id
    WHERE u.otpad_id = $1
    ORDER BY (u.status = 'novi') DESC, u.kreiran DESC LIMIT 50`, [otpadId]);
  return rows;
}
