import { lokacija } from '../mapa.js';
import { Lokacija } from './Ikone.jsx';

export default function AdresaOtpada({ otpad }) {
  const mapa = lokacija(otpad);
  const adresa = [otpad.adresa, otpad.grad].filter(Boolean).join(', ');
  if (!mapa) return adresa && <div className="red-info"><Lokacija />{adresa}</div>;
  return (
    <a className="profil-mapa" href={mapa} target="_blank" rel="noreferrer">
      <Lokacija />
      {adresa && <span>{adresa}</span>}
      <strong>Otvori mapu <span aria-hidden="true">↗</span></strong>
    </a>
  );
}
