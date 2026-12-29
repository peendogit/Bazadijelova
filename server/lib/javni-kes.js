// Samo javne liste. Ključevi su fiksni ili iz provjerene liste vrsta točkova.
const aplikacije = new WeakMap();
export async function javnaLista(req, res, kljuc, sekunde, ucitaj) {
  let kes = aplikacije.get(req.app);
  if (!kes) aplikacije.set(req.app, kes = new Map());
  let zapis = kes.get(kljuc);
  if (!zapis || zapis.do <= Date.now()) {
    zapis = {do:Infinity, rezultat:Promise.resolve().then(ucitaj).then(podaci => {
      zapis.do = Date.now() + sekunde * 1000;
      return JSON.stringify(podaci);
    })};
    kes.set(kljuc,zapis);
  }
  try {
    const tekst = await zapis.rezultat;
    const rok = Math.max(0,Math.floor((zapis.do-Date.now())/1000));
    res.set('Cache-Control','public, max-age='+rok).type('json').send(tekst);
  } catch (err) {
    if (kes.get(kljuc) === zapis) kes.delete(kljuc);
    throw err;
  }
}
export function ponistiListe(app) { aplikacije.delete(app); }
