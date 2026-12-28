import { prikaziDatum } from '../datum.mjs';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { prije } from '../api.js';
import Kontakt from '../components/Kontakt.jsx';
import { Modal, Ucitavanje } from '../components/Zajednicko.jsx';

// 45 → "45 min", 300 → "5 h", 2880 → "2 dana"
export function trajanje(min) {
  if (min === null || min === undefined) return '—';
  if (min < 60) return `${Math.max(1, Math.round(min))} min`;
  const h = min / 60;
  if (h < 48) return `${Math.round(h)} h`;
  const d = Math.round(h / 24);
  return `${d} ${d === 1 ? 'dan' : 'dana'}`;
}

const OCJENE = {
  ne_javlja: { tekst: 'Ne javlja se', boja: '#fdecef', slova: '#b4234a' },
  sporo: { tekst: 'Sporo', boja: '#fff4e0', slova: '#9a5b00' },
  dobro: { tekst: 'Dobro', boja: '#e6f6ef', slova: '#12704a' },
  nema: { tekst: 'Bez upita', boja: 'var(--polje)', slova: 'var(--siva)' },
};

function Ocjena({ o }) {
  const x = OCJENE[o] || OCJENE.nema;
  return <span className="oznaka-stanja" style={{ background: x.boja, color: x.slova }}>{x.tekst}</span>;
}

const STATUS = { novi: 'Čeka odgovor', odgovoren: 'Odgovoren', zatvoren: 'Zatvoren' };

export default function AdminUpiti({ api }) {
  const [podaci, setPodaci] = useState(null);
  const [greska, setGreska] = useState('');
  const [samoLosi, setSamoLosi] = useState(false);
  const [otvoren, setOtvoren] = useState(null);   // otpad čiji se upiti gledaju
  const [upiti, setUpiti] = useState(null);

  async function ucitaj() {
    setGreska('');
    try { setPodaci(await api('/admin/upiti')); } catch (e) { setGreska(e.message); }
  }
  useEffect(() => { ucitaj(); }, []);
  useEffect(() => {
    if (!otvoren) return;
    setUpiti(null);
    api(`/admin/upiti/${otvoren.id}`).then(setUpiti).catch(() => setUpiti([]));
  }, [otvoren]);

  if (greska) return <div role="alert" className="greska">Upiti nisu učitani. {greska} <button className="dugme malo" onClick={ucitaj}>Pokušaj ponovo</button></div>;
  if (!podaci) return <Ucitavanje />;
  const { zbir, pragovi } = podaci;
  const lista = podaci.otpadi.filter((o) => !samoLosi || o.ocjena === 'sporo' || o.ocjena === 'ne_javlja');

  return (
    <>
      <div className="kartica kartica-tijelo" style={{ marginBottom: 12 }}>
        <div className="brojke">
          <div className="brojka"><b>{zbir.upita_7d}</b><span>upita (7 dana)</span></div>
          <div className="brojka"><b>{zbir.upita_30d}</b><span>upita (30 dana)</span></div>
          <div className="brojka"><b>{zbir.neodgovorenih}</b><span>čeka odgovor</span></div>
          <div className="brojka"><b style={zbir.sporih ? { color: 'var(--crvena)' } : undefined}>{zbir.sporih}</b><span>sporih otpada</span></div>
        </div>
      </div>
      <div className="kartica kartica-tijelo admin-otpadi admin-upiti">
        <div className="traka">
          <h2 style={{ margin: 0 }}>Upiti po otpadu</h2>
          <label className="malo" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input type="checkbox" checked={samoLosi} onChange={(e) => setSamoLosi(e.target.checked)} /> Samo spori i oni koji se ne javljaju
          </label>
        </div>
        <p className="tiho malo" style={{ marginTop: 0 }}>
          Brzina je vrijeme od upita do prvog odgovora otpada u panelu, za zadnjih 30 dana.
          Sporo je prosjek preko {pragovi.sporo_sati} h ili upit koji čeka duže od toga.
          Ne javlja se je upit koji čeka preko {pragovi.ne_javlja_sati} h, a otpad je odgovorio na manje od pola upita.
        </p>
        <div className="tabela-omot">
          <table className="tabela">
            <thead><tr><th>Otpad</th><th>Upiti 7 / 30 dana</th><th>Odgovoreno</th><th>Brzina</th><th>Čeka</th><th></th></tr></thead>
            <tbody>
              {!lista.length && <tr><td colSpan={6}>{samoLosi ? 'Nema sporih otpada.' : 'Nema otpada.'}</td></tr>}
              {lista.map((o) => (
                <tr key={o.id}>
                  <td>
                    <b>{o.odobren ? <Link to={`/otpad/${o.slug}`}>{o.naziv}</Link> : o.naziv}</b>
                    <div className="tiho malo">{o.grad}{!o.telegram && ' · bez Telegrama'}</div>
                    <div style={{ marginTop: 4 }}><Ocjena o={o.ocjena} /></div>
                  </td>
                  <td data-naslov="Upiti 7 / 30 dana">{o.upita_7d} / {o.upita_30d}<div className="tiho malo">{o.zadnji_upit ? `zadnji ${prije(o.zadnji_upit)}` : ''}</div></td>
                  <td data-naslov="Odgovoreno">{o.upita_30d ? <>{o.odgovorenih_30d} od {o.upita_30d}<div className="tiho malo">{Math.round(100 * o.odgovorenih_30d / o.upita_30d)}%</div></> : '—'}</td>
                  <td data-naslov="Brzina odgovora">
                    {o.prosjek_min != null ? <>prosjek {trajanje(o.prosjek_min)}<div className="tiho malo">pola za {trajanje(o.medijan_min)} · do 2 h: {o.brzih}</div></> : '—'}
                  </td>
                  <td data-naslov="Čeka odgovor">
                    {o.neodgovorenih ? <b style={{ color: 'var(--crvena)' }}>{o.neodgovorenih}</b> : 0}
                    {o.najstariji_neodgovoren && <div className="tiho malo">najstariji {prije(o.najstariji_neodgovoren)}</div>}
                  </td>
                  <td className="malo au-kontakt">
                    <Kontakt telefon={o.telefon} grad={o.grad} />
                    {(o.upita_30d > 0 || o.neodgovorenih > 0) && <div><button className="dugme obrub malo" style={{ marginTop: 4 }} onClick={() => setOtvoren(o)}>Upiti</button></div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {otvoren && (
        <Modal naslov={`Upiti: ${otvoren.naziv}`} onZatvori={() => setOtvoren(null)}>
          {!upiti ? <Ucitavanje /> : !upiti.length ? <p>Nema upita.</p> : upiti.map((u) => (
            <div key={u.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--linija)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <b style={u.status === 'novi' ? { color: 'var(--crvena)' } : undefined}>{STATUS[u.status] || u.status}</b>
                <span className="tiho malo">{prikaziDatum(u.kreiran, 'sekunde')}</span>
              </div>
              <div className="malo">
                {u.dio && <>{u.dio} · </>}{u.ime}{u.telefon ? `, ${u.telefon}` : ''}{u.email ? `, ${u.email}` : ''}
              </div>
              <div className="tiho malo" style={{ overflowWrap: 'anywhere' }}>{u.poruka}</div>
              <div className="malo">
                {u.status === 'novi' ? `Čeka ${prije(u.kreiran)?.replace('prije ', '')}` : u.minuta != null ? `Odgovoreno za ${trajanje(u.minuta)}` : 'Odgovoreno (vrijeme nije zabilježeno)'}
              </div>
            </div>
          ))}
        </Modal>
      )}
    </>
  );
}
