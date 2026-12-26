import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

// Svaki unos u istoriji ima svoj ključ, čak i za dvije posjete istoj adresi.
const stranice = new Map();
const polozaji = new Map();

export function usePolozaj() {
  const { key, pathname, hash } = useLocation();
  const tip = useNavigationType();
  const prethodna = useRef(null);

  useLayoutEffect(() => {
    const staro = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    return () => { history.scrollRestoration = staro; };
  }, []);

  useLayoutEffect(() => {
    const put = pathname + hash;
    const cilj = tip === 'POP' ? polozaji.get(key) : undefined;
    let posmatrac, rok;
    const prekini = () => {
      posmatrac?.disconnect();
      posmatrac = null;
      clearTimeout(rok);
    };
    const snimi = () => {
      if (posmatrac) return;
      polozaji.set(key, window.scrollY);
      if (polozaji.size > 300) polozaji.delete(polozaji.keys().next().value);
    };

    if (cilj !== undefined) {
      // Rezultati i profil vozila mogu stići u odvojenim odgovorima.
      const vrati = () => {
        const zapis = stranice.get(key);
        const kartica = zapis?.y === cilj && document.querySelector('[data-dio="' + zapis.id + '"]');
        const y = kartica ? window.scrollY + kartica.getBoundingClientRect().top - zapis.vrh : cilj;
        window.scrollTo(0, y);
      };
      posmatrac = new ResizeObserver(vrati);
      posmatrac.observe(document.body);
      rok = setTimeout(prekini, 8000);
      vrati();
    } else if (prethodna.current !== put) {
      if (hash === '#rezultati-pretrage') document.getElementById('rezultati-pretrage')?.scrollIntoView();
      else window.scrollTo(0, 0);
    }
    prethodna.current = put;
    snimi();
    const unos = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
    unos.forEach(n => window.addEventListener(n, prekini, { passive: true }));
    window.addEventListener('scroll', snimi);
    document.addEventListener('click', snimi, true);
    return () => {
      prekini();
      unos.forEach(n => window.removeEventListener(n, prekini));
      window.removeEventListener('scroll', snimi);
      document.removeEventListener('click', snimi, true);
    };
  }, [key, pathname, hash]);
}

export function usePovratak() {
  const { key } = useLocation();
  const snimak = stranice.get(key);
  const mreza = useRef(null);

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
