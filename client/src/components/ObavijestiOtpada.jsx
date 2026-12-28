import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';

export function useBrojeviOtpada(korisnik) {
  const id = korisnik?.uloga === 'otpad' ? korisnik.id : null;
  const [stanje, postavi] = useState(null);
  const zahtjev = useRef(null);
  const osvjezi = useCallback(async () => {
    if (id == null || document.hidden) return;
    zahtjev.current?.abort();
    const c = new AbortController();
    zahtjev.current = c;
    try {
      const podaci = await api('/moj-otpad/narudzbe/broj', { signal: c.signal });
      if (!c.signal.aborted) postavi(staro => staro?.id === id &&
        ['novih_narudzbi','novih_upita','novih_za_cijenu'].every(k => staro.podaci[k] === podaci[k])
        ? staro : { id, podaci });
    } catch { /* Zadrži posljednje stanje dok se veza ne obnovi. */ }
  }, [id]);

  useEffect(() => {
    if (id == null) { postavi(null); return; }
    osvjezi();
    const timer = setInterval(osvjezi, 10000);
    document.addEventListener('visibilitychange', osvjezi);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', osvjezi);
      zahtjev.current?.abort();
    };
  }, [id, osvjezi]);
  return [stanje?.id === id ? stanje?.podaci : null, osvjezi];
}

export default function ObavijestiOtpada({ brojevi }) {
  const narudzbe = brojevi?.novih_narudzbi || 0;
  const upiti = brojevi?.novih_za_cijenu || 0;
  if (!narudzbe && !upiti) return null;
  return (
    <div className="otpad-razmak">
      <nav className="otpad-novo" aria-label="Novo za otpad" aria-live="polite">
        {narudzbe > 0 && <Link to="/panel/narudzbe"><b>{narudzbe}</b> Narudžbe</Link>}
        {upiti > 0 && <Link to="/panel/upiti"><b>{upiti}</b> Upiti za cijenu</Link>}
      </nav>
    </div>
  );
}
