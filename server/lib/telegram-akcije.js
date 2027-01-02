import {evidentiraj,ponudjeno} from './tim.js';
import { odgovori, obradiNarudzbu, odbij, prijedlog } from './servis.js';

const dugme = (text, akcija, id) => ({text,callback_data:akcija+':'+id});
export function dugmad({upit,narudzba,poslati}={}) {
  if (upit) return {inline_keyboard:[[dugme('Unesi cijenu','cijena',upit)]]};
  if (narudzba) return {inline_keyboard:[[dugme('Potvrdi','potvrdjena',narudzba),dugme('Odbij','otkazana',narudzba)]]};
  if (poslati) return {inline_keyboard:[[dugme('Poslato','poslana',poslati),dugme('Unesi broj pošiljke','broj',poslati)]]};
}

// Isključivo privatni razgovor trenutno povezan sa vlasnikom upita ili narudžbe.
export async function telegramAkcija(db,chat,akcija,id,tekst) {
  const tabela = akcija==='cijena' ? 'upiti' : 'narudzbe';
  const {rows:[o]}=await db.query(`SELECT o.id, x.status FROM otpadi o JOIN ${tabela} x ON x.otpad_id=o.id
    WHERE x.id=$1 AND o.telegram_chat_id=$2 AND o.odobren FOR SHARE OF o`,[id,chat]);
  if (!o) odbij('Nalog nije povezan s ovim otpadom.',403);
  const dopuna = akcija === 'broj' && ['poslana','zavrsena'].includes(o.status);
  const pitanja={cijena:'Cijena u KM',otkazana:'Razlog odbijanja',broj:'Broj pošiljke'};
  if (pitanja[akcija] && tekst===undefined) {
    const potreban={cijena:'novi',otkazana:'nova',broj:'potvrdjena'};
    if (!dopuna && o.status!==potreban[akcija]) odbij('Već obrađeno. Provjerite panel.');
    if (akcija==="cijena") {
      const {rows:[u]}=await db.query(`SELECT ${prijedlog} AS iznos FROM upiti u WHERE u.id=$1 AND u.otpad_id=$2`,[id,o.id]);
      if (u?.iznos) pitanja.cijena+=" (posljednja ponuda "+u.iznos+" KM)";
    }
    return {text:pitanja[akcija]+' · #'+id+'\nOdgovorite na ovu poruku.\n['+akcija+':'+id+']',reply_markup:{force_reply:true}};
  }
  if (akcija==='cijena') {
    await odgovori(db,id,o.id,tekst);
    const {rows:[u]}=await db.query('SELECT dio_id,korisnik_id,ponuda_km,vrijedi_do FROM upiti WHERE id=$1',[id]);
    await ponudjeno(db,{otpad_id:o.id},'upiti',id,u.korisnik_id,[{id:u.dio_id,km:u.ponuda_km}],u.vrijedi_do);
    await evidentiraj(db,{otpad_id:o.id},'upiti',id,'Odgovor','Zajednički Telegram · #'+u.dio_id+' · '+u.ponuda_km+' KM');
    return {text:'Cijena poslata servisu za upit #'+id+'.'};
  }
  if (!['potvrdjena','otkazana','poslana','broj'].includes(akcija)) odbij('Nepoznata radnja.');
  if (akcija==='otkazana' && o.status!=='nova') odbij('Narudžba je već obrađena.');
  if (dopuna) {
    await obradiNarudzbu(db,id,o.id,{status:'broj',posiljka:tekst});
    await evidentiraj(db,{otpad_id:o.id},'narudzbe',id,'Obrada','Zajednički Telegram · broj pošiljke');
    return {text:'Broj pošiljke je upisan za narudžbu #'+id+'.'};
  }
  const status=akcija==='broj'?'poslana':akcija;
  const n=await obradiNarudzbu(db,id,o.id,{status,razlog:tekst,posiljka:tekst},null,akcija==='otkazana'?'nova':undefined);
  await evidentiraj(db,{otpad_id:o.id},'narudzbe',id,'Obrada','Zajednički Telegram · '+o.status+' → '+status);
  const naziv={potvrdjena:'potvrđena',poslana:'poslata',otkazana:'odbijena'};
  return {text:'Narudžba #'+id+' je '+naziv[status]+'.',
    reply_markup:status==='potvrdjena'?dugmad({poslati:n.id}):undefined};
}
