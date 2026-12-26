import { api } from '../api.js';

// Samo za otvorenu administraciju. Kartice dijele i zahtjeve koji još traju.
export function napraviAdminApi() {
  const zapisi = new Map();
  return async function adminApi(url, opcije = {}) {
    if (opcije.metoda && opcije.metoda !== 'GET') {
      const rezultat = await api(url, opcije);
      zapisi.clear();
      return rezultat;
    }
    if (url.startsWith('/admin/upiti/') || url.includes('izvor=')) return api(url, opcije);
    let zapis = zapisi.get(url);
    if (!zapis || zapis.do <= Date.now() || opcije.osvjezi) {
      zapis = { do: Infinity };
      // Odlazak s jedne kartice ne prekida zahtjev druge.
      zapis.odgovor = api(url).then(data => {
        zapis.do = Date.now() + 30000;
        return data;
      }).catch(e => {
        if (zapisi.get(url) === zapis) zapisi.delete(url);
        throw e;
      });
      zapisi.set(url, zapis);
      if (zapisi.size > 16) zapisi.delete(zapisi.keys().next().value);
    }
    const data = await zapis.odgovor;
    opcije.signal?.throwIfAborted();
    return data;
  };
}
