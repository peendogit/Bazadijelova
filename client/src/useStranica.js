import { useEffect, useReducer, useState } from 'react';
import { api } from './api.js';

export function useStranica(putanja, stranica, ms = 15000) {
  const url = putanja && putanja + (putanja.includes('?') ? '&' : '?') + 'stranica=' + stranica + '&izmjene=1';
  const [podaci, postavi] = useState({});
  const [rev, ucitaj] = useReducer(x => x + 1, 0);
  useEffect(() => {
    if (!url) return;
    const kontroler = new AbortController();
    let prethodno = new Map();
    let radi = false;
    async function provjeri() {
      if (radi || document.hidden) return;
      radi = true;
      try {
        const r = await api(url, {signal:kontroler.signal, potpisi:[...prethodno.keys()].join(',')});
        if (kontroler.signal.aborted) return;
        let i = 0;
        const novo = new Map(r.potpisi.map(k => [k, prethodno.get(k) ?? r.izmjene[i++]]));
        prethodno = novo;
        postavi({url, lista:[...novo.values()], jos:r.jos, brojArhive:r.broj});
      } catch {
        if (!kontroler.signal.aborted) postavi(staro => ({...(staro.url === url ? staro : {}), url, greska:true}));
      } finally { radi = false; }
    }
    provjeri();
    const timer = setInterval(provjeri, ms);
    document.addEventListener('visibilitychange', provjeri);
    return () => {
      kontroler.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', provjeri);
    };
  }, [url, ms, rev]);
  return { ...(url && podaci.url === url ? podaci : {}), ucitaj };
}
