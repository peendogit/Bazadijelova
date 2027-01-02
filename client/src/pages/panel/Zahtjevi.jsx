import {usePamtim} from '../../pamcenje.js';
import Potpis from '../../components/Potpis.jsx';
import {Pise} from './Pisanje.jsx';
// Panel otpada: Tražim dio
import { prikaziDatum } from '../../datum.mjs';
import { nazivVozila } from '../../../../model.mjs';
import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useApp } from '../../store.jsx';
import { Ucitavanje } from '../../components/Zajednicko.jsx';


// ---------- Zahtjevi kupaca ----------

function PanelZahtjevi() {
  const { cijena, obavijest } = useApp();
  const [lista, setLista] = useState(null);
  const [forme, setForme] = usePamtim('Zahtjevi.forme',{});
  const ucitaj = () => api('/moj-otpad/zahtjevi'+location.search).then(setLista).catch(() => setLista([]));
  useEffect(() => { ucitaj(); }, []);
  const f = (id) => forme[id] || {};
  const set = (id, k, v) => setForme({ ...forme, [id]: { ...f(id), [k]: v } });

  async function posalji(z) {
    try {
      await api(`/moj-otpad/zahtjevi/${z.id}/ponuda`, { metoda: 'POST', tijelo: f(z.id) });
      obavijest('Ponuda poslana'); ucitaj();
    } catch (e) { obavijest(e.message); }
  }

  if (!lista) return <Ucitavanje />;
  return (
    <div className="kartica kartica-tijelo">
      <p className="tiho" style={{ marginTop: 0 }}>Kupci objavljuju dijelove koje ne mogu naći. Pošaljite ponudu, a kupac vas vidi s telefonom i može nazvati.</p>
      {!lista.length && <p className="tiho">Trenutno nema otvorenih zahtjeva.</p>}
      <div className="lista-stavki">
        {lista.map((z) => (
          <div key={z.id} data-posao="zahtjevi" data-broj={z.id}>
            <Pise vrsta="zahtjevi" broj={z.id}/><Potpis osoba={z.potpis}/><div className="traka" style={{ marginBottom: 2 }}>
              <b>{z.naziv}</b>
              <span className="tiho malo">{prikaziDatum(z.kreiran)} · {z.broj_ponuda} ponuda</span>
            </div>
            <div className="malo">
              {nazivVozila(z)}{z.godiste ? `, ${z.godiste}` : ''}{z.motor ? `, ${z.motor}` : ''}{z.oem ? ` · OEM ${z.oem}` : ''}{z.grad ? ` · ${z.grad}` : ''}
            </div>
            {z.opis && <div className="malo tiho">{z.opis}</div>}
            {z.ponuda_id ? (
              <div className="uspjeh">Poslali ste ponudu{z.ponuda_cijena ? `: ${cijena(z.ponuda_cijena)}` : ''}. {z.ponuda_poruka}</div>
            ) : (
              <div style={{ marginTop: 8 }}>
                {z.moguci?.length > 0 && (
                  <select className="unos" style={{ marginBottom: 6 }} value={f(z.id).dio_id || ''}
                    onChange={(e) => { const d = z.moguci.find((x) => String(x.id) === e.target.value); setForme({ ...forme, [z.id]: { ...f(z.id), dio_id: e.target.value, cijena_km: d?.cijena_km || f(z.id).cijena_km } }); }}>
                    <option value="">Imate odgovarajući dio u ponudi? Izaberite ga</option>
                    {z.moguci.map((d) => <option key={d.id} value={d.id}>{d.naziv}{d.oem ? ` (${d.oem})` : ''} · {d.cijena_km} KM</option>)}
                  </select>
                )}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <input className="unos" style={{ width: 120 }} inputMode="decimal" placeholder="Cijena KM" value={f(z.id).cijena_km || ''} onChange={(e) => set(z.id, 'cijena_km', e.target.value)} />
                  <input className="unos" style={{ flex: 1, minWidth: 160 }} placeholder="Poruka kupcu" value={f(z.id).poruka || ''} onChange={(e) => set(z.id, 'poruka', e.target.value)} />
                  <button className="dugme malo" style={{ height: 'auto' }} onClick={() => posalji(z)}>Pošalji ponudu</button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export default PanelZahtjevi;
