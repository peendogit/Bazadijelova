import { useState } from 'react';
import Mjesto from './Mjesto.jsx';
import { Modal } from './Zajednicko.jsx';
import { useApp } from '../store.jsx';

export default function AdminProfil({ zapis, otpad = false, api, osvjezi, zatvori }) {
  const [greska, prijavi] = useState('');
  const [snima, cekaj] = useState(false);
  const { obavijest } = useApp();
  const novi = !zapis.id;
  const p = otpad ? zapis : zapis.servis || {};
  const vrsta = otpad ? 'otpad' : 'servis';
  async function snimi(e) {
    e.preventDefault();
    if (snima) return;
    const podaci = Object.fromEntries(new FormData(e.currentTarget));
    if (novi && podaci.lozinka !== podaci.potvrda) return prijavi('Lozinke se ne podudaraju.');
    delete podaci.potvrda;
    cekaj(true);
    prijavi('');
    try {
      const putanja = '/admin/profili/' + (otpad ? 'otpadi' : 'servisi');
      await api(novi ? putanja : putanja + '/' + zapis.id, { metoda: novi ? 'POST' : 'PUT', tijelo: podaci });
      osvjezi();
      zatvori();
      obavijest(novi ? 'Profil je kreiran i odobren.' : 'Profil je snimljen.');
    } catch (err) { prijavi(err.message); }
    finally { cekaj(false); }
  }
  function polje(name, tekst, dodatno = {}) {
    return <label>{tekst}<input className="unos" name={name} defaultValue={p[name] ?? ''}
      maxLength={160} required {...dodatno}/></label>;
  }
  return <Modal koristiNazad={!otpad} naslov={novi ? 'Dodaj ' + vrsta : 'Uredi profil · ' + p.naziv} onZatvori={zatvori}>
    <form onSubmit={snimi} autoComplete="off">
      <fieldset disabled={snima} className="b2b-polja admin-profil">
        {polje('naziv', otpad ? 'Naziv otpada' : 'Naziv servisa')}
        {polje('jib','JIB / PIB',{inputMode:'numeric',pattern:'[0-9]{9}|[0-9]{13}',required:novi || !otpad || !!p.jib})}
        {!otpad && polje('ime','Kontakt osoba')}
        {polje('telefon','Telefon',{type:'tel',required:novi || !otpad})}
        {polje('email',otpad && !novi ? 'Kontakt e-mail' : 'E-mail za prijavu',{
          type:'email',defaultValue:zapis.email || '',required:novi || !otpad,maxLength:254
        })}
        <Mjesto pocetno={p} obavezno={novi || !!p.postanski_broj}/>
        {polje('adresa','Ulica i broj',{required:novi || !otpad})}
        {otpad && <>
          {polje('viber','Viber',{type:'tel',required:false})}
          {polje('whatsapp','WhatsApp',{type:'tel',required:false})}
          {polje('ponuda_dana','Rok ponude (dana)',{type:'number',min:1,max:365,defaultValue:p.ponuda_dana ?? 3})}
          {polje('mapa_link','Lokacija na mapi',{type:'url',maxLength:2048,required:false})}
          <label>O otpadu<textarea className="unos" name="opis" defaultValue={p.opis || ''}/></label>
          <label>Dostava<textarea className="unos" name="dostava_info" defaultValue={p.dostava_info || ''}/></label>
        </>}
        {novi && <>
          {polje('lozinka','Lozinka (najmanje 8 znakova)',{type:'password',autoComplete:'new-password',minLength:8})}
          {polje('potvrda','Ponovi lozinku',{type:'password',autoComplete:'new-password',minLength:8})}
        </>}
      </fieldset>
      <p className="tiho malo">{novi ? 'Novi nalog odmah dobija odobren pristup.' : otpad
        ? 'Promjena kontakt e-maila ne mijenja prijavu.' : 'Promjena e-maila odjavljuje servis sa svih uređaja.'}</p>
      {greska && <p className="greska" role="alert">{greska}</p>}
      <button className="dugme" disabled={snima}>{snima ? 'Snimam…' : novi ? 'Kreiraj i odobri' : 'Snimi profil'}</button>
    </form>
  </Modal>;
}
