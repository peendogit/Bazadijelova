import {usePamtim} from '../../pamcenje.js';
import Potpis from '../../components/Potpis.jsx';
import { useStranica } from '../../useStranica.js';
import Stranice from '../../components/Stranice.jsx';
// Panel otpada: primljene narudžbe
import Kontakt from '../../components/Kontakt.jsx';
import { usePovratak } from '../../povratak.js';
import { prikaziDatum } from '../../datum.mjs';
import { useEffect, useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { useApp } from '../../store.jsx';
import { Ucitavanje } from '../../components/Zajednicko.jsx';
import * as I from '../../components/Ikone.jsx';

const STATUS_NAR = { nova: 'Nova', potvrdjena: 'Potvrđena', poslana: 'Poslana', zavrsena: 'Završena', otkazana: 'Otkazana' };


// ---------- Narudžbe ----------

function BrojPosiljke({ n, osvjezi }) {
  const [unos, postavi] = usePamtim('posiljka.'+n.id+'.unos',null);
  const [radi, cekaj] = useState(false);
  const [greska, prijavi] = useState('');
  if (n.posiljka) return <div className="info">Broj pošiljke <b>{n.posiljka}</b></div>;
  if (n.nacin !== 'dostava' || !['poslana', 'zavrsena'].includes(n.status)) return null;
  if (unos === null) return <button className="info" onClick={() => postavi('')}>Dodaj broj pošiljke</button>;
  async function snimi(e) {
    e.preventDefault();
    if (radi || !unos.trim()) return;
    cekaj(true);
    prijavi('');
    try {
      await api(`/moj-otpad/narudzbe/${n.id}`, { metoda: 'PUT',
        tijelo: { status: 'broj', prethodni: n.status, posiljka: unos.trim() } });
      await osvjezi();
    } catch (err) { prijavi(err.message); }
    finally { cekaj(false); }
  }
  return <form className="info upit-unos" onSubmit={snimi}>
    <label>Broj pošiljke<input className="unos" maxLength={100} value={unos}
      disabled={radi} onChange={e => postavi(e.target.value)} /></label>
    <button className="dugme malo" disabled={radi || !unos.trim()}>Sačuvaj</button>
    <button type="button" className="dugme obrub malo" disabled={radi}
      onClick={() => { postavi(null); prijavi(''); }}>Odustani</button>
    {greska && <span role="alert">{greska}</span>}
  </form>;
}


function PanelNarudzbe({ onPromjena }) {
  const { snimak, zapamti } = usePovratak();
  const [unos, setUnos] = usePamtim('nar.unos',()=>{const n=+new URLSearchParams(location.search).get('broj');return snimak?.pojam??(n?'#'+n:'');});
  const [pojam, setPojam] = useState(unos);
  const [stranica, setStranica] = usePamtim('nar.stranica',snimak?.stranica || 1);

  const [otvorene,otvoriRed]=usePamtim('nar.otvorene',()=>snimak?.otvorene||[]);
  const pretraga = useRef(null);
  useEffect(() => {
    if (unos.trim() === pojam) return;
    const timer = setTimeout(() => {
      setPojam(unos.trim());
      setStranica(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [unos, pojam]);
  function idiNa(broj) {
    setStranica(broj);
    pretraga.current.scrollIntoView({block:'center'});
  }
  function zapamtiStavku(e) {
    if (!e.target.closest('.naruceni-dio')) return;
    const otvorene = Array.from(e.currentTarget.querySelectorAll('details[data-narudzba][open]'), el => el.dataset.narudzba);
    zapamti({ otvorene, pojam, stranica, strArhive, poslate: !!e.currentTarget.querySelector('.nar-poslate[open]') })(e);
  }
  const { cijena, obavijest,korisnik } = useApp();
  const odluke=!korisnik.radnik||korisnik.prava.includes('odluke');
  async function kopirajSifru(sifra) {
    try {
      await navigator.clipboard.writeText(sifra);
      obavijest('Šifra kopirana');
    } catch {
      obavijest('Označite šifru i kopirajte je ručno.');
    }
  }
  const [arhiva, otvori] = usePamtim('nar.arhiva',!!snimak?.poslate);
  const [strArhive, idiArhiva] = usePamtim('nar.strArhive',snimak?.strArhive || 1);
  const ruta = '/moj-otpad/narudzbe';
  const {lista, jos, brojArhive, greska, ucitaj:aktivne} = useStranica(
    ruta + (pojam ? '?q=' + encodeURIComponent(pojam) : ''), stranica, 10000);
  const stare = useStranica(arhiva && !pojam ? ruta+'?arhiva=1' : null, strArhive);
  function ucitaj() {
    aktivne();
    if (arhiva) stare.ucitaj();
  }
  async function status(n, s) {
    const tijelo={status:s, prethodni:n.status};
    if(s==='otkazana'){
      tijelo.razlog=prompt('Razlog otkazivanja (obavezno)');
      if(!tijelo.razlog?.trim()) return;
    }
    if(s==='poslana' && n.nacin==='dostava'){
      tijelo.posiljka=prompt('Broj pošiljke (nije obavezno)','');
      if(tijelo.posiljka===null) return;
    }
    if(s==='postarina'){
      tijelo.postarina=prompt('Informativna poštarina u KM',n.naknadna_dostava??'');
      if(tijelo.postarina===null) return;
    }
    try { await api(`/moj-otpad/narudzbe/${n.id}`, { metoda: 'PUT', tijelo }); } catch (e) { alert(e.message); return; }
    ucitaj(); onPromjena();
  }
  const prikaziNarudzbu = n => (
    <details key={n.id} className="primljena-narudzba" data-status={n.status} data-narudzba={n.id}
      open={otvorene.includes(String(n.id))} onToggle={e=>{
        if(e.target!==e.currentTarget)return;
        const {open,dataset}=e.currentTarget;
        const id=dataset.narudzba;
        otvoriRed(stare=>stare.includes(id)===open?stare:open?[...stare,id]:stare.filter(x=>x!==id));
      }}>
      <summary>
        <span className="nar-red">
          <strong>#{n.id} · {n.ime}</strong>
          <span className={`status status-${n.status}`}>{STATUS_NAR[n.status]}</span>
        </span>
        <span className="nar-red">
          <span className="tiho malo">{prikaziDatum(n.kreiran, true)} · Stavke ({n.stavke?.length ?? 0})</span>
          <strong className="nar-cijena">{cijena(Number(n.ukupno_km) + Number(n.dostava_km || 0))}</strong>
        </span>
        {n.dostava_po_dogovoru && <span className="tiho malo nar-postarina">+ poštarina po dogovoru</span>}
      </summary>
      <div className="nar-sadrzaj"><Potpis osoba={n.potpis}/>
        <div className="nar-kontakt">
          <div className="nar-primalac">
            <span className="nar-adresa tiho malo">
              {n.nacin === 'licno' ? <><I.Lokacija />Lično preuzimanje</> : <><I.Kamion />Adresa za slanje</>}
            </span>
            <b>{n.naziv_primaoca || n.primalac || n.ime}</b>
            {n.nacin !== 'licno' && <>
              <span>{n.adresa}</span>
              <span>{[n.postanski_broj,n.grad].filter(Boolean).join(' ')}</span>
            </>}
            <span>{n.telefon}</span>
          </div>
          {n.telefon && <Kontakt ikonice telefon={n.telefon} grad={n.grad} viber={n.telefon} whatsapp={n.telefon} />}
        </div>
        {(n.stavke || []).map(s => (
          <div key={s.id} data-dio={`stavka-${s.id}`} className="primljena-stavka">
            {s.interna_sifra ? (
              <div className="sifra-narudzbe">
                <span className="tiho malo">Interna šifra</span>
                <strong>{s.interna_sifra}</strong>
                <button type="button" className="nar-kopiraj" title="Kopiraj šifru" onClick={() => kopirajSifru(s.interna_sifra)}
                  aria-label={`Kopiraj šifru ${s.interna_sifra}`}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <rect x="8" y="8" width="13" height="13" rx="2" />
                    <path d="M15 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v9a1 1 0 0 0 1 1h1" />
                  </svg>
                </button>
              </div>
            ) : <span className="tiho malo">Interna šifra nije dostupna</span>}
            <div className="malo">
              {s.dio_id ? <Link className="naruceni-dio" to={`/dio/${s.dio_id}`}>{s.naziv}</Link> : s.naziv}
              {s.oem && ` · OEM ${s.oem}`} · {cijena(s.cijena_km)}
            </div>
          </div>
        ))}
        {n.kurir && <div>{n.kurir} · {n.dostava_po_dogovoru?'po dogovoru':cijena(n.dostava_km)}</div>}
        {n.napomena && <div className="malo tiho">Napomena: {n.napomena}</div>}
        <div className="nar-akcije">
          {odluke&&n.status === 'nova' && <button className="dugme malo" onClick={() => status(n, 'potvrdjena')}>Potvrdi</button>}
          {n.status==='potvrdjena' && <button className="dugme malo" onClick={()=>status(n,'poslana')}>Označi kao poslato</button>}
          {odluke&&['nova','potvrdjena'].includes(n.status) && <button className="dugme opasno malo" onClick={()=>status(n,'otkazana')}>{n.status==='nova'?'Odbij':'Otkaži'}</button>}
          {odluke&&n.dostava_po_dogovoru && n.status!=='otkazana' && <button className="info" onClick={()=>status(n,'postarina')}>Poštarina {n.naknadna_dostava!=null && <b>{cijena(n.naknadna_dostava)}</b>}</button>}
          {n.razlog && <p>{n.razlog}</p>}
          <BrojPosiljke n={n} osvjezi={ucitaj} />
        </div>
      </div>
    </details>
  );
  return (
    <div className="kartica kartica-tijelo">
      <div className="traka">
        <h2>Primljene narudžbe</h2>
        <button className="dugme obrub malo" onClick={()=>ucitaj()}>Osvježi</button>
      </div>
      <input ref={pretraga} type="search" className="unos" value={unos} maxLength={100}
        aria-label="Pretraži primljene narudžbe" placeholder="Broj, kupac, telefon, dio ili šifra"
        style={{marginBottom: 12, fontSize: 16}} onChange={e => setUnos(e.target.value)} />
      {greska && <p role="alert" className="greska">Učitavanje narudžbi nije uspjelo. Pokušajte ponovo.</p>}
      {!greska && !lista && <Ucitavanje />}
      {!greska && lista && !lista.length && !brojArhive &&  <p className="tiho">{pojam ? 'Nema rezultata za ovu pretragu.' : 'Još nema narudžbi.'}</p>}
      <div className="primljene-narudzbe" onClickCapture={zapamtiStavku}>
        {lista?.map(prikaziNarudzbu)}
        <Stranice broj={stranica} jos={jos} idi={idiNa} naziv="Primljene narudžbe" />
        {brojArhive > 0 && (
          <details className="nar-poslate" open={arhiva} onToggle={e=>otvori(e.currentTarget.open)}>
            <summary>Poslate narudžbe starije od 7 dana ({brojArhive})</summary>
            {stare.greska && <button className="dugme obrub malo" onClick={stare.ucitaj}>Pokušaj ponovo</button>}
            {arhiva && !stare.greska && !stare.lista && <Ucitavanje />}
            <div className="primljene-narudzbe">{stare.lista?.map(prikaziNarudzbu)}</div>
            <Stranice broj={strArhive} jos={stare.jos} idi={idiArhiva} naziv="Arhiva" />
          </details>
        )}
      </div>
    </div>
  );
}

export default PanelNarudzbe;
