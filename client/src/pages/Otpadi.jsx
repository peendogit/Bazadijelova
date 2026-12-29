import { prikaziDatum } from '../datum.mjs';
import { lokacija } from "../mapa.js";
import Kontakt from '../components/Kontakt.jsx';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../store.jsx';
import { Mrvice, Modal, UpitForma, Ucitavanje, Zvjezdice, Provjereno } from '../components/Zajednicko.jsx';
import { ListaDijelova } from './Dijelovi.jsx';
import * as I from '../components/Ikone.jsx';

export function Otpadi() {
  const { korisnik } = useApp();
  const [lista, setLista] = useState(null);
  useEffect(() => { api('/otpadi').then(setLista).catch(() => setLista([])); }, []);
  if (!lista) return <Ucitavanje />;
  return (
    <>
      <div className="traka"><Mrvice stavke={[['Početna', '/'], ['Otpadi']]} /></div>
      <div className="kartica kartica-tijelo">
        <h1>Otpadi</h1>
        <div className="lista-stavki">
          {lista.map((o) => (
            <div key={o.id} className="spisak-otpad">
              <Link to={`/otpad/${o.slug}`} className="otpad-kartica" style={{ color: 'inherit', flex: 1 }}>
                <div className="otpad-ikona">{o.naziv[0]}</div>
                <div style={{ flex: 1 }}>
                  <b>{o.naziv}</b> <Zvjezdice ocjene={o.ocjene} malo />
                  <div className="tiho malo">{o.grad} · {o.broj.toLocaleString('bs-BA')} dijelova</div>
                  <Provjereno ts={o.stanje_potvrdjeno} />
                </div>
              </Link>
              <Kontakt viber={o.viber} whatsapp={o.whatsapp} telefon={o.telefon} grad={o.grad} />
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

export function Otpad() {
  const { slug } = useParams();
  const { korisnik } = useApp();
  const [o, setO] = useState(null);
  const [greska, setGreska] = useState('');
  const [upit, setUpit] = useState(false);
  useEffect(() => { api(`/otpadi/${slug}`).then(setO).catch((e) => setGreska(e.message)); }, [slug]);
  if (greska) return <div className="greska">{greska}</div>;
  if (!o) return <Ucitavanje />;
  const mapa = lokacija(o);
  const adresa = [o.adresa, o.grad].filter(Boolean).join(', ');
  return (
    <>
      <div className="traka"><Mrvice stavke={[['Početna', '/'], ['Otpadi', '/otpadi'], [o.naziv]]} /></div>
      <div className="kartica kartica-tijelo" style={{ marginBottom: 14 }}>
        <div className="otpad-kartica profil-otpada">
          <div className="otpad-ikona">{o.naziv[0]}</div>
          <div style={{ flex: 1 }}>
            <h1 style={{ marginBottom: 4 }}>{o.naziv}</h1>
            <Zvjezdice ocjene={o.ocjene} />
            {o.ziv && o.stanje_potvrdjeno && <div style={{ margin: '4px 0' }}><Provjereno ts={o.stanje_potvrdjeno} /></div>}
            {mapa ? (
              <a className="profil-mapa" href={mapa} target="_blank" rel="noreferrer">
                <I.Lokacija />
                {adresa && <span>{adresa}</span>}
                <strong>Otvori mapu <span aria-hidden="true">↗</span></strong>
              </a>
            ) : adresa && <div className="red-info"><I.Lokacija />{adresa}</div>}
            <Kontakt viber={o.viber} whatsapp={o.whatsapp} telefon={o.telefon} grad={o.grad} />
            <div className="red-info"><I.Kamion />Dostava prema cjenovniku ili po dogovoru</div>
            {o.opis && <p className="tiho" style={{ marginBottom: 0 }}>{o.opis}</p>}
          </div>
          {korisnik?.provjera==='odobren' && korisnik.otpad_id!==o.id && <button className="dugme sekundarno malo" onClick={() => setUpit(true)}><I.Poruka />Pošalji upit</button>}
        </div>
      </div>
      {o.ziv ? <ListaDijelova fiksno={{ otpad: o.slug }} /> : (
        <div className="info">Stanje ovog otpada trenutno nije provjereno, pa su dijelovi privremeno skriveni. Čim program otpada ponovo potvrdi stanje, dijelovi se vraćaju. Možete ih kontaktirati direktno.</div>
      )}
      {o.recenzije?.length > 0 && (
        <div className="kartica kartica-tijelo odjeljak">
          <h2>Ocjene kupaca</h2>
          <div className="lista-stavki">
            {o.recenzije.map((r, i) => (
              <div key={i}>
                <span className="zvjezdice"><span className="zv">{'★'.repeat(r.ocjena)}<span className="prazne">{'★'.repeat(5 - r.ocjena)}</span></span></span>
                <span className="tiho malo"> {r.ime} · {prikaziDatum(r.kreiran)}</span>
                {r.komentar && <p style={{ margin: '4px 0 0' }}>{r.komentar}</p>}
              </div>
            ))}
          </div>
        </div>
      )}
      {upit && <Modal naslov={`Upit: ${o.naziv}`} onZatvori={() => setUpit(false)}><UpitForma otpadId={o.id} onGotovo={() => setUpit(false)} /></Modal>}
    </>
  );
}
