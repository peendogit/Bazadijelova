import { useEffect, useRef, useState } from 'react';
import { Telefon, Poruka } from './Ikone.jsx';
import { gradovi } from '../gradovi.js';
import { SRBIJA } from '../api.js';

const bih = new Set(gradovi.map(g => g.toLowerCase()));

function brojZaPoruku(telefon, grad) {
  let broj = String(telefon).trim().replace(/^((?:\+|00)38\d)\s*\(0\)/, '$1').replace(/[\s()./-]/g, '');
  if (/^0[1-9]\d{7,8}$/.test(broj)) {
    const rs = SRBIJA && !bih.has(String(grad).trim().toLowerCase());
    broj = (rs ? '381' : '387') + broj.slice(1);
  }
  broj = broj.replace(/^(?:\+|00)/, '');
  return /^[1-9]\d{7,14}$/.test(broj) ? broj : '';
}

export default function Kontakt({ telefon, grad, poruka, viber, whatsapp, kratko, ikonice }) {
  const broj = brojZaPoruku(telefon, grad);
  // Stariji profili imaju samo javni mobilni broj.
  const mobilni = kratko && !viber && !whatsapp && /^38[17]6\d{7,8}$/.test(broj) ? broj : '';
  const vb = brojZaPoruku(viber, grad) || mobilni;
  const wa = brojZaPoruku(whatsapp, grad) || mobilni;
  if (!telefon && !vb && !wa) return null;
  return (
    <span className="kontakt-otpada">
      {telefon && <a className="pozovi" aria-label={ikonice ? 'Pozovi' : undefined} title={ikonice ? 'Pozovi' : undefined} href={'tel:' + (broj ? '+' + broj : telefon)}>
        <Telefon width="17" height="17" />{ikonice ? null : kratko ? "Telefon" : <span>Pozovi <b>{telefon}</b></span>}
      </a>}
      {vb &&
        <a className="kontakt-viber" aria-label="Viber" title="Viber" href={'viber://chat?number=%2B' + vb + (poruka ? '&draft='+encodeURIComponent(poruka) : '')}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 17.8C3.6 17 2 15 2 10.8 2 4 5.4 2 12 2s10 2 10 8.8c0 6.4-3.1 8.5-10 8.5h-1.5L6 22.5Z"/>
            <path d="M7.2 7.2c-2 2 4.7 9.7 8 8.1l1.1-1.2-3-2-1.1 1C11 12.6 9.4 11 9 9.9l1-1.2-1.9-2.4Z" fill="currentColor" strokeWidth="1"/>
            <path d="M12.3 5.6a5.7 5.7 0 0 1 5.8 5.6m-5.7-3.3a3.4 3.4 0 0 1 3.4 3.2" strokeWidth="1.4"/>
          </svg>{kratko && !ikonice && "Viber"}
        </a>}
      {wa && <a className="kontakt-wa" aria-label="WhatsApp" title="WhatsApp" target="_blank" rel="noopener noreferrer"
          href={'https://wa.me/' + wa + (poruka ? '?text=' + encodeURIComponent(poruka) : '')}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3.5 17A10 10 0 1 1 7 20.6L2 22Z"/>
            <path fill="currentColor" stroke="none" d="M7 7c.5-.6 1.9-.6 2.2.1l1.1 2.6c.2.5-.3.9-1 1.7.8 1.6 2.2 2.8 3.9 3.4l1.3-1.6c.4-.4 3.4 1.1 3.6 1.5.2 2.2-1.7 3.4-4 2.8-4.5-1.2-10-7.2-7.1-10.5Z"/>
          </svg>{kratko && !ikonice && "WhatsApp"}
        </a>}
    </span>
  );
}

export function pitanjeZaDijelove(ids) {
  const linkovi = [...new Set(ids)].map(id => window.location.origin + '/dio/' + id);
  return (linkovi.length === 1 ? 'Pozdrav, imam pitanje za artikal.' : 'Pozdrav, imam pitanje za ove artikle.') +
    '\n' + linkovi.join('\n');
}

export function MeniKontakt({ o, poruka, kratko, samoIkona }) {
  const [otvoren, postavi] = useState(false);
  const meni = useRef(null);
  useEffect(() => {
    if (!otvoren) return;
    const vani = e => {
      if (!meni.current?.contains(e.target)) postavi(false);
    };
    const izlaz = e => {
      if (e.key === 'Escape') {
        postavi(false);
        meni.current?.querySelector('button').focus();
      }
    };
    document.addEventListener('pointerdown', vani);
    document.addEventListener('focusin', vani);
    document.addEventListener('keydown', izlaz);
    return () => {
      document.removeEventListener('pointerdown', vani);
      document.removeEventListener('focusin', vani);
      document.removeEventListener('keydown', izlaz);
    };
  }, [otvoren]);
  return <div ref={meni} className={samoIkona ? 'meni-kontakt kontakt-naloga' : 'meni-kontakt'}>
    <button type="button" className="dugme" aria-label={samoIkona ? 'Kontaktiraj otpad' : undefined} aria-expanded={otvoren} onClick={()=>postavi(!otvoren)}>
      <Poruka/>{samoIkona ? null : kratko ? "Kontakt" : "Kontaktiraj otpad"}
    </button>
    <div className="kanali" aria-hidden={!otvoren} onClick={()=>postavi(false)}>
      <Kontakt kratko telefon={o.telefon} viber={o.viber} whatsapp={o.whatsapp} grad={o.grad} poruka={poruka}/>
    </div>
  </div>;
}
