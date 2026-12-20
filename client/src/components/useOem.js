import { useEffect, useState } from 'react';

export const normOem = s => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
const memorija = new Map();

export default function useOem(unos) {
  const q = normOem(unos);
  const [rezultat, postavi] = useState(null);
  useEffect(() => {
    if (q.length < 4 || q.length > 64) return;
    const izMemorije = memorija.get(q);
    if (izMemorije?.do > Date.now()) {
      postavi(izMemorije);
      return;
    }
    const kontroler = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch('/api/oem-prijedlozi?q=' + q, { signal: kontroler.signal });
        if (!res.ok) return;
        const brojevi = await res.json();
        if (kontroler.signal.aborted || !Array.isArray(brojevi)) return;
        const red = { q, brojevi, do: Date.now() + 60000 };
        if (memorija.size >= 64) memorija.delete(memorija.keys().next().value);
        memorija.set(q, red);
        postavi(red);
      } catch { /* Ručni unos radi i bez prijedloga. */ }
    }, 180);
    return () => {
      clearTimeout(timer);
      kontroler.abort();
    };
  }, [q]);
  return rezultat?.q === q && rezultat.do > Date.now() ? rezultat.brojevi : [];
}
