import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

// Svaki unos u istoriji ima svoj ključ, čak i za dvije posjete istoj adresi.
const stranice = new Map();
const polozaji = new Map();

export function usePolozaj(memorija) {
  const { key, pathname, hash, state, search } = useLocation();
  const tip = useNavigationType();
  const prethodna = useRef(null);

  useLayoutEffect(()=>{
    stranice.clear();
    polozaji.clear();
  },[memorija]);

  useLayoutEffect(() => {
    const staro = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    return () => { history.scrollRestoration = staro; };
  }, []);

  useLayoutEffect(() => {
    const put = pathname + hash + (state?.korak||'') +
      (pathname.startsWith('/panel')||pathname==='/moj-nalog'?search:'');
    const povratak=tip==='POP'?polozaji.get(key):null;
    const cilj=povratak?.y;
    let posmatrac, rok;
    const prekini = () => {
      posmatrac?.disconnect();
      posmatrac = null;
      clearTimeout(rok);
    };
    const snimi = e => {
      if (posmatrac) return;
      const red=e?.type==='click'&&e.target.closest?.('[data-povratak]');
      polozaji.set(key,{y:window.scrollY,id:red?.dataset?.povratak,vrh:red?.getBoundingClientRect?.().top});
      if (polozaji.size > 300) polozaji.delete(polozaji.keys().next().value);
    };

    if (cilj !== undefined) {
      // Rezultati i profil vozila mogu stići u odvojenim odgovorima.
      const vrati = () => {
        const red=povratak.id&&document.querySelector('[data-povratak="'+CSS.escape(povratak.id)+'"]');
        if(red){
          window.scrollTo(0,window.scrollY+red.getBoundingClientRect().top-povratak.vrh);
          return;
        }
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
  }, [key, pathname, hash, search, state?.korak]);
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
