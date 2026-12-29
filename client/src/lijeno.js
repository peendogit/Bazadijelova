import { lazy } from 'react';

// Dio aplikacije koji se preuzima tek kad zatreba.
// Ako je u međuvremenu objavljena nova verzija i stari dio više ne postoji, stranica se jednom osvježi.
export function lijeno(uvoz) {
  return lazy(() => uvoz().then((m) => {
    try { sessionStorage.removeItem('bd-osvjezeno'); } catch { /* nije dostupno */ }
    return m;
  }, (e) => {
    let vec = false;
    try { vec = sessionStorage.getItem('bd-osvjezeno') === '1'; sessionStorage.setItem('bd-osvjezeno', '1'); } catch { vec = true; }
    if (!vec) { location.reload(); return new Promise(() => {}); }
    throw e;
  }));
}
