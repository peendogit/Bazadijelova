import { useLayoutEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

// Svaki unos u istoriji ima svoj ključ, čak i za dvije posjete istoj adresi.
const stranice = new Map();
export const imaPovratak = key => stranice.has(key);

export function usePovratak() {
  const { key } = useLocation();
  const snimak = stranice.get(key);
  const mreza = useRef(null);

  useLayoutEffect(() => {
    if (!snimak || !mreza.current) return;
    const vrati = () => {
      const kartica = mreza.current?.querySelector('[data-dio="' + snimak.id + '"]');
      window.scrollTo(0, kartica
        ? window.scrollY + kartica.getBoundingClientRect().top - snimak.vrh
        : snimak.y);
    };
    vrati();
    const okvir = requestAnimationFrame(vrati);
    return () => cancelAnimationFrame(okvir);
  }, [snimak]);

  function zapamti(podaci) {
    return e => {
      const kartica = e.target.closest('a[href^="/dio/"]')?.closest('[data-dio]');
      if (!kartica || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      stranice.delete(key);
      stranice.set(key, { ...podaci, id: kartica.dataset.dio, vrh: kartica.getBoundingClientRect().top,
        y: window.scrollY, vrijeme: Date.now() });
      if (stranice.size > 10) stranice.delete(stranice.keys().next().value);
    };
  }
  return { snimak, mreza, zapamti };
}
