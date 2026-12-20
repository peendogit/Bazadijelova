import { useLayoutEffect, useRef } from 'react';

let redniBroj = 0;

// Privremeni korak čuva adresu i ključ stranice (filtere i položaj rezultata).
export default function useNazad(otvoreno, zatvori) {
  const callback = useRef(zatvori);
  useLayoutEffect(() => { callback.current = zatvori; });

  useLayoutEffect(() => {
    if (!otvoreno) return;
    let aktivan = true;
    const id = ++redniBroj;
    const prethodni = history.state;
    function nazad(e) {
      // Kod prozora iznad menija zatvara se samo najviši sloj.
      if (e.state?.bdProzor !== prethodni?.bdProzor || e.state?.key !== prethodni?.key) return;
      callback.current();
    }
    // StrictMode u razvoju odmah poništava prvo montiranje.
    queueMicrotask(() => {
      if (!aktivan) return;
      history.pushState({ ...prethodni, idx: (prethodni?.idx ?? 0) + 1, bdProzor: id }, '');
      window.addEventListener('popstate', nazad);
    });
    return () => {
      aktivan = false;
      window.removeEventListener('popstate', nazad);
      // Zatvaranje na ×, pozadinu, Escape ili nakon snimanja.
      if (history.state?.bdProzor === id) history.back();
    };
  }, [otvoreno]);
}
