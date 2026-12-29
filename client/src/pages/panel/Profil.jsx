// Panel otpada: profil, dostava i Telegram
import Mjesto from '../../components/Mjesto.jsx';
import { lokacija } from '../../mapa.js';
import { useState } from 'react';
import { api } from '../../api.js';
import { useApp } from '../../store.jsx';


function TelegramVeza({ telegram, onPromjena }) {
  const { obavijest } = useApp();
  const [link, setLink] = useState(null);
  if (!telegram.ukljucen) return (
    <div className="kartica kartica-tijelo" style={{ marginBottom: 12 }}>
      <h2>Obavještenja na Telegram</h2>
      <p className="tiho" style={{ margin: 0 }}>Administrator još nije podesio Telegram bota na serveru.</p>
    </div>
  );
  async function povezi() {
    try { const r = await api('/moj-otpad/telegram', { metoda: 'POST' }); setLink(r.link); window.open(r.link, '_blank'); }
    catch (e) { obavijest(e.message); }
  }
  return (
    <div className="kartica kartica-tijelo" style={{ marginBottom: 12 }}>
      <h2>Obavještenja na Telegram</h2>
      {telegram.povezan ? (
        <>
          <div className="uspjeh">Povezano. Narudžbe, upiti i zahtjevi kupaca stižu vam na Telegram.</div>
          <div className="akcije">
            <button className="dugme sekundarno" onClick={async () => { const r = await api('/moj-otpad/telegram/test', { metoda: 'POST' }); obavijest(r.ok ? 'Poslano, provjerite Telegram' : 'Slanje nije uspjelo'); }}>Pošalji test poruku</button>
            <button className="dugme opasno" onClick={async () => { await api('/moj-otpad/telegram', { metoda: 'DELETE' }); onPromjena(); }}>Isključi</button>
          </div>
        </>
      ) : (
        <>
          <p className="tiho" style={{ marginTop: 0 }}>Kliknite dugme, u Telegramu pritisnite <b>Start</b> i gotovo. Svaka nova narudžba i upit stižu vam odmah na telefon.</p>
          <button className="dugme" onClick={povezi}>Poveži Telegram</button>
          {link && <p className="malo">Ako se Telegram nije otvorio: <a href={link} target="_blank" rel="noreferrer">{link}</a>. Nakon klika na Start <button className="dugme obrub malo" onClick={onPromjena}>osvježi</button></p>}
        </>
      )}
    </div>
  );
}


function PanelProfil({ profil, onSnimljeno }) {
  const { obavijest } = useApp();
  const [f, setF] = useState(() => Object.fromEntries(
    ['naziv', 'grad', 'postanski_broj', 'adresa', 'telefon', 'viber','whatsapp','jib','ponuda_dana','email', 'mapa_link', 'opis', 'dostava_info'].map((k) => [k, k === "mapa_link" ? lokacija(profil) : profil[k] ?? ""])
  ));
  const [greska, setGreska] = useState('');
  const [snima, setSnima] = useState(false);
  const [snimljeno, setSnimljeno] = useState(false);
  const p = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function snimi(e) {
    e.preventDefault();
    if (snima) return;
    const forma = e.currentTarget;
    setSnima(true);
    setSnimljeno(false);
    setGreska('');
    const kontroler = new AbortController();
    const rok = setTimeout(() => kontroler.abort(), 15000);
    try {
      const odgovor = await api('/moj-otpad/profil', { metoda: 'PUT', tijelo: f, signal: kontroler.signal });
      if (!odgovor?.id) throw new Error('Server nije potvrdio snimanje. Provjerite profil.');
      if (!forma.isConnected) return;
      setSnimljeno(true);
      obavijest('Profil je snimljen.');
      window.scrollTo({top: 0, behavior: 'instant'});
      onSnimljeno();
    } catch (err) {
      setGreska(kontroler.signal.aborted
        ? 'Server nije na vrijeme potvrdio snimanje. Unos je sačuvan u obrascu. Provjerite profil prije ponovnog pokušaja.'
        : err.message);
    } finally {
      clearTimeout(rok);
      setSnima(false);
    }
  }

  return (
    <>
    {snimljeno && <p className="uspjeh" role="status">✓ Profil je snimljen.</p>}
    <TelegramVeza telegram={profil.telegram} onPromjena={onSnimljeno} />
    <form className="kartica kartica-tijelo" onSubmit={snimi} onChange={() => setSnimljeno(false)}>
      <fieldset disabled={snima} style={{border:0, padding:0, margin:0, minWidth:0}}>
      <label className="oznaka">Naziv otpada</label>
      <input className="unos" value={f.naziv} onChange={p('naziv')} required />
      <div className="red-polja">
        <Mjesto pocetno={f} promjena={v=>setF(staro=>({...staro,...v}))} />
        <div><label className="oznaka">Ulica i broj</label><input className="unos" value={f.adresa} onChange={p('adresa')} /></div>
      </div>
      <div className="red-polja">
        <label className="oznaka">JIB / PIB<input className="unos" inputMode="numeric" pattern="[0-9]{9}|[0-9]{13}" title="JIB ima 13 cifara, PIB ima 9" required={!!profil.jib} value={f.jib} onChange={p('jib')}/></label>
        <label className="oznaka" title="Važenje novih ponuda u danima">Rok ponude (dana)<input className="unos" type="number" required min="1" max="365" value={f.ponuda_dana} onChange={p("ponuda_dana")}/></label>
        {['viber','whatsapp'].map(k=><label className="oznaka" key={k}>{k==='viber'?'Viber':'WhatsApp'}<input className="unos" type="tel" placeholder="Broj s pozivnim" value={f[k]} onChange={p(k)}/></label>)}
        <div><label className="oznaka">Telefon</label><input className="unos" value={f.telefon} onChange={p('telefon')} /></div>
        <div><label className="oznaka">Email</label><input className="unos" value={f.email} onChange={p('email')} /></div>
      </div>
      <label className="oznaka" htmlFor="mapa-link">Lokacija na mapi</label>
      <input id="mapa-link" type="url" className="unos" value={f.mapa_link} onChange={p("mapa_link")} placeholder="https://maps.app.goo.gl/…" />
      <div className="tiho malo">Zalijepite link iz Google Maps, Apple Maps ili OpenStreetMap.</div>
      <label className="oznaka">O otpadu</label>
      <textarea className="unos" rows="3" value={f.opis} onChange={p('opis')} />
      <h3 style={{ marginTop: 20 }}>Dostava</h3>
      <label className="oznaka">Informacije o dostavi</label>
      <textarea className="unos" rows="2" value={f.dostava_info} onChange={p('dostava_info')} placeholder="npr. Šaljemo brzom poštom, isporuka 1-2 dana. Krupni dijelovi po dogovoru." />
      {greska && <div className="greska" role="alert">{greska}</div>}
      <button className="dugme" style={{ marginTop: 14 }}>{snima ? 'Snimam…' : 'Snimi profil'}</button>
      </fieldset>
    </form>
    </>
  );
}

export default PanelProfil;
