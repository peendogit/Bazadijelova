import { lazy } from "react";
import Nedostupno from "./components/Nedostupno.jsx";

// Učitavanje roditeljskog panela ne smije poništiti zaštitu za njegov tab.
export function lijeno(naziv, uvoz) {
  const kljuc = 'bd-osvjezeno:' + naziv;
  return lazy(async () => {
    try {
      const modul = await uvoz();
      try { sessionStorage.removeItem(kljuc); } catch { /* pohrana nije dostupna */ }
      return modul;
    } catch {
      try {
        if (!sessionStorage.getItem(kljuc) && navigator.onLine) {
          sessionStorage.setItem(kljuc, '1');
          location.reload();
          return new Promise(() => {});
        }
      } catch { /* bez pohrane samo ručni pokušaj */ }
      return { default: Nedostupno };
    }
  });
}
