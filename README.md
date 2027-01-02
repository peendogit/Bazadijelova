# bazadijelova.com

Tržište polovnih auto dijelova iz više otpada (BiH i region). Raspored po uzoru na velike evropske platforme: marka → model → generacija, sa oznakom šta ima na stanju.

**Stack:** Node.js + Express + PostgreSQL (backend), React 18, React Router 7 i Vite (frontend), JWT prijava, PM2, Nginx. Port **3004**.

## Funkcije

- **Marka → model → generacija → grupa dijelova**, plavo „ima na stanju”, crveno „nema”.
- **Pretraga po OEM broju** (s razmacima i bez njih) i nazivu, filteri po vozilu i specifikacijama. Na dijelu piše „isti OEM kod drugih otpada”.
- Kilometraža vozila, dio bez cijene = „cijena na upit”.
- **Otpad uz svaki dio:** grad, adresa, telefon, mapa, cijena dostave, lično preuzimanje, **ocjene kupaca**.
- **Kontaktiraj otpad** posjetiocu prikazuje unesene kanale. Ako oba polja za aplikacije ostanu prazna, meni na dijelu koristi javni mobilni broj za Viber i WhatsApp.
- **Odobreni otpadi** kupuju od drugih otpada s istog naloga. U panelu „Moje kupovine” prate poslane upite i narudžbe, a u panelu vode prodaju. Podaci za dostavu dolaze iz profila otpada.
- **Servisi** se prijavljuju preko „Imam servis” ili iz postojećeg naloga preko „Moj nalog”. Centralni administrator provjerava podatke i JIB odnosno PIB u Admin → Servisi.
- **Privatna ponuda** podrazumijevano važi 72 sata od odgovora otpada. Otpad u profilu bira rok od 1 do 365 dana za nove ponude. Panel i Telegram prikazuju posljednju ponudu istog otpada za isti dio kao prijedlog. Nakon isteka servis može ponovo tražiti cijenu. Odobreni servis ima zasebnu korpu za svaki otpad i može poručiti tek kada sve stavke imaju važeću cijenu.
- **Dostava po dogovoru** omogućava narudžbu i kada nedostaje težina ili odgovarajuća tarifa. Otpad naknadno upisuje informativni trošak bez nove potvrde servisa.
- **Panel i privatni Telegram razgovor** koriste isti status narudžbe. Otpad može potvrditi, odbiti uz razlog ili označiti kao poslato. Broj pošiljke je opcioni. Za izmjenu stavki servis otkazuje narudžbu uz razlog prije otpreme i šalje novu.
- Nova narudžba ne mijenja dostupnost. Potvrda prodaje skida dio iz ponude. Otkazivanje nepotvrđene narudžbe ne mijenja zalihe.
- **Tražim dio:** kupac objavi šta traži, otpadi šalju ponude, kupac ih vidi na svom linku.
- **Telegram obavještenja** otpadima za narudžbe, upite i zahtjeve; adminu za nove otpade.
- **Uvoz zaliha:** API (`POST /api/uvoz`), ili **automatsko povezivanje s Delić programom** (`/shop-api`, svakih 15 min).
- **Paketi:** besplatno do 100 dijelova, Pro bez ograničenja. Admin uključuje Pro ručno.
- **Srbija:** na bazadelova.com sav tekst ide u ekavicu, cijene u dinarima (kurs `KURS_RSD_EUR`).
- **Brza pošta:** svaki otpad u Panel → **Brza pošta** upiše svoje pošte i razrede („do 10 kg = 15 KM”). Sajt sabere težinu dijelova u paketu i pokaže tačnu poštarinu na dijelu i u korpi, a kupac bira poštu.
- **Težine dijelova:** admin u /admin uređuje tipove dijelova i njihove težine (npr. Letva volana 15 kg). Dio dobije tip sam po nazivu. Otpad na stranici Brza pošta može za sebe promijeniti težinu svakog tipa, a na dijelu upisati tačnu težinu (redoslijed: težina dijela → težina otpada → standardna).
- **Aplikacija na telefonu:** dugme „Instaliraj aplikaciju” u meniju i na početnoj (Android), uputstvo za iPhone. Radi samo preko https.
- **SEO:** svaka stranica ima svoj naslov, opis i Google podatke o proizvodu; `sitemap.xml` i `robots.txt` za oba domena.

## Živa sinhronizacija (samo otpadi s programom)

Kupci vide samo otpade čiji program **automatski potvrdi stanje** najmanje jednom u 24 h (`ZIVO_SATI`).
Potvrda je uspješno povlačenje iz programa (shop-api, svakih 15 min), svaki poziv `POST /api/uvoz`, ili `POST /api/uvoz/potvrda` (za programe koji šalju samo promjene).
Na dijelu i otpadu piše „Stanje provjereno prije X min”. Ako potvrda kasni 24 h, otpad se sakrije, a otpad i admin dobiju Telegram poruku; čim se veza vrati, dijelovi se sami prikažu.
Isključenje (npr. demo): `SAMO_ZIVA_SINHRONIZACIJA=0`.

## Potražnja (Panel → Potražnja)

Bilježe se pretrage, pregledi dijelova, upiti, „Tražim dio” i narudžbe, anonimno (dnevni otisak posjetioca, bez IP adrese; botovi, otpadi i admin se ne broje). Otpad vidi samo preglede, upite, narudžbe i najgledanije dijelove svog otpada. Administracija → Potražnja prikazuje opštu statistiku sajta, najtraženija vozila i dijelove i pretrage bez rezultata. Oba pregleda podržavaju 7, 30, 90 i 365 dana. Zapisi stariji od 400 dana se brišu.

## Telegram bot

1. U Telegramu otvori **@BotFather**, pošalji `/newbot`, daj ime (npr. „Baza dijelova”) i korisničko ime (npr. `bazadijelova_bot`).
2. Token i korisničko ime upiši u `server/.env`: `TELEGRAM_BOT_TOKEN=...` i `TELEGRAM_BOT_IME=bazadijelova_bot`.
3. `pm2 restart bazadijelova`, pa botu pošalji `/id` i dobijeni broj upiši u `TELEGRAM_ADMIN_CHAT_ID`.
4. Otpadi se povezuju sami: Panel → Profil i dostava → „Poveži Telegram”.

Napravi **novi** bot, ne koristi onaj od webshopa: jedan bot može slušati samo jedan program.

## Povezivanje Delić programa

**Delić webshop (shop.delicauto.com)** daje isto stanje na `/shop-api/parts` kad mu je u `.env` upisan `BAZA_KEY`. Panel otpada → Uvoz zaliha → „Poveži svoj program”: adresa `http://localhost:3010`, ključ = `BAZA_KEY`. Slike dolaze kao pune adrese sa shopa. Delić nalog mora biti Pro (besplatno je 100 dijelova).


Panel otpada → Uvoz zaliha → „Poveži svoj program”. Adresa: ako je program na istom serveru, `http://localhost:3020`. Ključ: `SHOP_API_KEY` iz `.env` Delić programa.

## Instalacija na serveru (Termius)

Za instalaciju i build klijenta koristi Node.js 20 ili noviji.

```bash
cd /var/www && git clone https://github.com/peendogit/bazadijelova.git && cd bazadijelova
cp server/.env.example server/.env && nano server/.env
cd server && npm install --omit=dev && npm run seed && cd ..
bash deploy.sh --force
```

### Lista vozila (generacije i faceliftovi)

Lista je u `server/db/katalog-generacije.json`. Lista (2.327 generacija, 60 marki) primjenjuje se automatski pri pokretanju servera. Izvedbe iste generacije su spojene u jednu, a dijelovi s njih prelaze na spojenu generaciju. Nakon izmjene liste pokreni jednom:

```bash
cd /var/www/bazadijelova/server && npm run seed
```

Seed ništa ne briše. Postojeće generacije zadržavaju id i link, a dijelovi ostaju na njima. Kolona `nazivi` su nazivi iz programa otpada (npr. „Golf 7”), a uvoz po njima i po godinama iz naziva vozila („Golf 7 (17-20)”) bira generaciju ili facelift. Red s `provjeriti` ima godine koje izvori ne potvrđuju jednako.

### Automatski deploy

```bash
crontab -e
# dodaj red:
*/5 * * * * cd /var/www/bazadijelova && bash deploy.sh >> /var/log/bazadijelova-deploy.log 2>&1
```

Svakih 5 minuta provjerava GitHub i, ako ima novog koda, gradi i restartuje aplikaciju.

## Nalozi

- **Admin** se kreira prilikom prvog pokretanja `npm run seed` uz `ADMIN_EMAIL` i `ADMIN_LOZINKA`. Za promjenu lozinke postojećeg administratora iz direktorija `server` pokreni `bash scripts/admin-lozinka.sh`. Skripta traži skriveni unos, odjavljuje administratorske sesije, uklanja početnu lozinku iz `.env` i isključuje demo prijavu.
- **Otpadi** se registruju sami na `/registracija?tip=otpad`, a admin ih odobrava u `/admin`.
- Demo prijava je u produkciji isključena. U razvojnom okruženju uz `DEMO_PRIJAVA=1` vlasnik iz `ADMIN_EMAIL` može preći na demo nalog iz menija na najviše jedan sat.
- Produkcija zahtijeva `JWT_SECRET`. Sesija traje do 8 sati za administratora, 24 sata za otpad i 7 dana za kupca. U panelu je dostupan dnevnik administracije.

## Uvoz iz drugog programa (API)

```
POST https://bazadijelova.com/api/uvoz
X-Api-Key: <ključ iz Panel → Uvoz zaliha>
Content-Type: application/json

{ "potpuno": true,
  "dijelovi": [ { "sifra": "1001", "naziv": "Far lijevi", "oem": "1K6941005",
                  "marka": "Volkswagen", "model": "Golf", "godiste": 2007,
                  "kategorija": "svjetla", "km": 185000,
                  "cijena": 150, "kolicina": 1, "slike": ["https://..."] } ] }
```

Dijelovi se uparuju po otpadu i stabilnoj vrijednosti `sifra`. Internet ID čine stalni prefiks otpada i broj dijela bez razmaka ili povlake. Prvih 676 otpada ima dva slova, zatim tri ili više. Isti prefiks označava istog dobavljača. Broj oglasa ima najmanje pet cifara, npr. `AL00042` ili `AL123456`. Pretraga po internet ID-u zahtijeva ispravan prefiks i broj. Ne resetovati sekvencu ID-eva. Parametar `oznaka` traži internet ID, internu šifru i OEM zajedno. Četvoroznakovne šifre ostaju interne. Pretraga zanemaruje razliku između velikih i malih slova. Za ažuriranje koristite istu šifru izvora. Ako je interna šifra promjenljiva, šaljite je odvojeno kao `interna_sifra`. API prihvata i `kod_boje`, `mjenjac`, `broj_brzina`, `kod_mjenjaca`, `karoserija` i `pogon`. U javnoj pretrazi `internet_id` označava oglas, a `sifra` internu šifru otpada. Uz `"potpuno": true`, sve čega nema u listi označava se kao prodano.

Neobavezna kolona `euro_norma` u API-ju prihvata brojeve 2–7 ili oznake Euro 2 do Euro 7. Bez vrijednosti oglas ostaje vidljiv u pretrazi bez filtera Euro norme.

## Struktura

```
server/   index.js, routes/ (javno, auth, kupac, otpad, admin, api-uvoz), lib/ (uvoz, auth), db/ (schema.sql, seed.js, katalog)
client/   src/pages (Pocetna, Marka, Generacija, Dijelovi, Dio, Korpa, Panel, Admin...), src/components
```

## Vozila za dijelove — uputa za Claudea

GET /shop-api/parts koristi sljedeći format.
Na svaki povezani dio dodaj sljedeća polja uz postojeća. Sačuvaj vehicle (tekst modela),
id dijela, redoslijed, next i available.

```json
{
  "vehicleId": "v-123",
  "donor": {
    "make": "Volkswagen", "model": "Golf VI", "year": 2010,
    "engineCode": "CAYC", "fuel": "Dizel", "power": 77,
    "mileage": 185000, "gearbox": "Manuelni",
    "image": "https://example.org/img/vozilo.jpg"
  }
}
```

Koristi spare_part.vehicle_id i LEFT JOIN vehicle. vehicleId je stabilni ID konkretnog
vozila unutar otpada, do 128 znakova. Ako veza ne postoji, pošalji null za oba polja.
Za donor koristi podatke vozila, stvarno godište i javnu punu adresu glavne fotografije
vozila ako postoji. Ne šalji VIN, privatne bilješke, nabavnu cijenu ni podatke vlasnika.
Dohvati podatke skupno po stranici. Ako posrednički shop prosljeđuje odgovor, sačuvaj oba polja.

Za POST /api/uvoz na dijelu važi isti format ili vozilo_id umjesto vehicleId.
Pri svakom slanju dijela ponovi vezu, izostavljanje ID-a uklanja vezu.
Baza preuzima vozila uz dijelove. /vozila prikazuje samo vozila vidljivih otpada s dostupnim dijelovima i uparenom, aktivnom generacijom. Filteri, kartice i profil vozila koriste katalog Baze. Neuparena vozila ostaju dostupna za uparivanje, a dijelovi u prodaji. /api/donori i /api/donori/:id koriste javni ID Baze.
Postojeći /api/vozila ostaje katalog modela.

Provjeri dva vozila istog modela, dva dijela s prvog i jedan s drugog, te dio bez veze.
Poslije sinhronizacije provjeri linkove u oba smjera i uklanjanje vozila iz ponude
nakon prodaje posljednjeg dijela.

## Uparivanje vozila i galerija

U panelu otpada otvori Uparivanje vozila. U administraciji prvo izaberi otpad.
Nakon uvoza redovi prikazuju izvorni naziv, trenutni izbor i sigurnost prepoznavanja.
Visoka sigurnost automatski povezuje generaciju. Ostali nazivi idu na pregled.
Visoka je kad marka i naziv iz programa odgovaraju generaciji, a godište je unutar nje. Kad program šalje raspon (npr. `CX-5 (11-15)`) koji se od kataloga (2012–2014) razlikuje najviše godinu na početku i na kraju, i nijedna druga generacija tog naziva nije tako blizu, i to je visoka. Veća razlika, nejasan naziv ili dvije moguće generacije ostaju na pregledu. Ručna pravila uvijek imaju prednost.
Pravilo za naziv obuhvata postojeće i buduće dijelove tog otpada. Izbor Vozila
otvara pojedinačne izuzetke. Izuzetak važi za sve dijelove vozila i ima prednost.
Prije potvrde provjeri broj vozila i dijelova. Uklanjanje izuzetka vraća pravilo
za naziv, a uklanjanje pravila vraća automatski izbor. Panel prikazuje posljednjih
50 izmjena. Starim oglasima izvorni nazivi se dopunjavaju pri sljedećem uvozu.

Shop uz items i next može poslati niz vehicles. Za svaki vehicleId dovoljan je
jedan zapis po stranici. images su pune adrese fotografija vozila, addedAt je
datum dodavanja u milisekundama od Unix epohe. Dodatna polja su displacement
(cm³), body, drive, gearboxCode i gears. Za starije izvore ostaje donor.image.
Kod direktnog POST uvoza ista dodatna polja mogu se poslati u objektu donor.

## Točkovi

Kartice su na /tockovi/felne, /tockovi/gume i /tockovi/rezervni-tocak.
Za uparivanje se koristi server/db/felne-po-vozilu.json, prema CSV-u
felne-po-vozilu.csv. Posljednja vrijednost svakog reda označava provjeru.
Samo 1.771 provjeren red od 1.799 ulazi u izbor vozila. Raspored šarafa mora
biti isti. Tolerancija centralne rupe je 0,15 mm kao u Delić shopu. Kupac
mora posebno provjeriti ostale mjere i nosivost.

POST /api/uvoz prihvata
tocak (felne, gume ili rezervni) i polja iz tockovi.mjs, uz naziv i stabilnu šifru.

### Uputa za Delić shop

Baza na prvoj stranici GET /shop-api/parts šalje dodatni parametar wheels=1.
Uz items, vehicles i next vrati wheels samo za after=0 i wheels=1, pod istom
autorizacijom. To je potpuna lista na stanju. Za slike šalji pune javne URL-ove.

```json
{
  "wheels": [
    {"kind":"rim","id":1,"internal":"F1","type":"Aluminijumske felne","diameter":"16","width":"7","bolts":"5x112","center":"57.1","et":"42","make":"VW","model":"Golf","price":240,"images":[]},
    {"kind":"rim","id":2,"internal":"F2","type":"Rezervni točak","diameter":"16","bolts":"5x112","center":"57.1","price":80,"images":[]},
    {"kind":"tire","id":1,"internal":"G1","width":"205","profile":"55","diameter":"16","season":"Zimska","brand":"Dunlop","model":"Winter","load_index":"91H","dot":"2424","tread":6,"qty":4,"price":200,"images":[]}
  ]
}
```

U shop/lib/bazafeed.js koristi rims za kind rim i tires za kind tire (qty > 0).
Za fotografije koristi V.parseImgs(red).map(img). Zadrži izvorni broj id,
cijenu oglasa i oznake damaged, screws i chrome. Svaki zapis je jedan oglas,
a qty za gume označava broj komada u njemu. Baza razdvaja šifre prefiksima
wheel:rim: i wheel:tire:. Ako izvoz nije uspio, prekini odgovor greškom.
Izostavljen wheels sačuva ranije uvezene točkove, a prazan niz uklanja sve
shopove točkove iz ponude. Redoslijed i next za dijelove ostaju nepromijenjeni.

### Indeksi javne pretrage

Nakon pokretanja HTTP servera `lib/indeksi-pretrage.js` redom gradi indekse pomoću `CREATE INDEX CONCURRENTLY`. Za GIN indekse je potreban PostgreSQL dodatak `pg_trgm`. Ako aplikacija nema pravo instalacije, administrator baze može izvršiti `CREATE EXTENSION IF NOT EXISTS pg_trgm` u bazi aplikacije i ponovo pokrenuti servis. Pretraga radi i tokom izgradnje, uz sporije upite i privremeno povećano opterećenje diska. Provjera spremnosti svih pet indeksa:

```sql
SELECT indexrelid::regclass, indisvalid, pg_size_pretty(pg_relation_size(indexrelid))
FROM pg_index
WHERE indrelid = 'dijelovi'::regclass
  AND indexrelid::regclass::text IN ('idx_ponuda_generacija','idx_ponuda_otpad',
    'idx_ponuda_model_trgm','idx_ponuda_opis_trgm','idx_ponuda_oem_trgm');
```

### Administracija – Performanse i Duplikati

Performanse mjere trajanje javnih API zahtjeva do završetka odgovora. Ne uključuju preuzimanje slika ni prikaz stranice. Svaki serverski proces čuva u memoriji do 2.000 posljednjih mjerenja za protekli sat. Resetuju se restartom. Pored prosjeka i 95. percentila prikazuje se do 15 najsporijih zahtjeva preko 300 ms, samo s imenima filtera. Kartica provjerava spremnost indeksa i posljednju potvrdu stanja odobrenih otpada. Osvježavanje ponovo čita podatke.

Duplikati se pri otvaranju prikazuju za sve otpade, uz filter za pojedinačni otpad. Poređenje je uvijek unutar istog otpada, među aktivnim oglasima s pozitivnom količinom. Prvi kriterij poredi neprazne interne šifre bez razlike u veličini slova i okolnim razmacima. Drugi poredi naziv i adresu prve fotografije. Isti OEM nije dovoljan. Prikazuje se 20 grupa po stranici i do 10 najnovijih ID-ova u grupi. Rezultati su za ručnu provjeru, bez automatskog spajanja ili brisanja.

### Adrese za slanje

Registracija i korpa učitavaju prijedloge iz `client/src/poste-bih.json` tek kad se prikažu polja za adresu. Izbor popunjava grad i petocifreni poštanski broj. Moguć je i ručni unos za druga mjesta i države. Narudžba čuva naziv iz odobrenog profila kupca i adresu potvrđenu u korpi.

Izvori za prijedloge su [Pošte Srpske](https://www.postesrpske.com/pronadji-poste/), [Poštanski broj BiH](https://www.postanskibroj.ba/) i [spisak poštanskih brojeva u BiH](https://bs.wikipedia.org/wiki/Spisak_poštanskih_brojeva_u_Bosni_i_Hercegovini) saradnika Wikipedije. Popis je objedinjen i prilagođen za pretragu. Prerađeni popis dostupan je pod [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Prijedlozi ne potvrđuju dostavu na konkretnu adresu.

### Popravke u panelu servisa

Odobreni servis u „Popravkama“ bira vozilo ili ga upisuje ručno. Šabloni predlažu stavke koje se mogu isključiti. Čuvanje nove popravke otvara poređenje ponuda. Servis može provjeriti fotografije i OEM, zamijeniti oglas, prenijeti cijene i dostavu ili dodati izbor u korpu. Kupovina se potvrđuje u korpi. Za povratak istog vozila otvoriti „Karton vozila“ i „Nova popravka za ovo vozilo“. Ista marka, model ili interna oznaka ne spajaju automatski dvije mušterije. Karton sadrži evidentirane stavke i troškove, bez pretpostavke da su dijelovi ugrađeni.

Poređenje koristi javne oglase i važeće privatne cijene prijavljenog servisa. Kompatibilnost se provjerava prije kupovine. U zbir ulaze samo kombinacije sa cijenama svih dijelova i poznatom dostavom za svaki paket. Pretraga prikazuje do osam oglasa po otpadu i do 100 po stavci. Kombinacije za najviše 100 komada provjeravaju se uz ograničen broj koraka. Kod skraćene provjere rezultat je najbolji među provjerenim kombinacijama. Procjena se odnosi na odabrane stavke bez ranijeg sadržaja korpe.

Grupno slanje koristi postojeće privatne upite i njihova ograničenja. Primalac dobija opis vozila, odgovarajuće stavke i kontakt servisa. Odgovori su uz popravku i u tabu „Upiti“. U slučaju prekida prikazuje se broj poslanih upita. Prije ponovnog slanja osvježiti odgovore.

Dodatak u procentima računa se na nabavnu cijenu svakog komada. PDF i tekst za mušteriju uključuju prodajne iznose, rad, dostavu i ostale unesene troškove. Logo je opcionalan i čuva se lokalno po nalogu. PDF se priprema na uređaju tek na zahtjev. Dostupnost dijeljenja zavisi od aplikacija i podrške preglednika.

## Pametna nabavka

Odobren servis otvara **Moj nalog → Nabavka** ili pokreće zahtjev iz Popravki. Otpad otvara **Panel → Nabavka**. Zahtjev sadrži jednu generaciju, do 20 stavki, po jednu opcionu fotografiju za vozilo i svaku stavku i rok do 30 dana. Kod slobodnog naziva vozila iz popravke treba potvrditi generaciju iz kataloga. OEM se traži nezavisno od generacije. Ostali zahtjevi idu vidljivim otpadima koji imaju aktivne dijelove odgovarajuće generacije ili odgovarajuće vozilo s aktivnim dijelovima.

Otpad bira svoje oglase ili unosi ručnu ponudu. Privatne cijene i fiksna dostava su u KM. Popust važi za sve ponuđene stavke zajedno. Rok za odgovore zaključava izmjene, a nakon toga ponuda važi još onoliko dana koliko je otpad podesio u profilu. Otvaranje detalja bilježi pregled konkretne verzije. Izmijenjena ponuda se poredi sa zadnjom pregledanom verzijom. Sam pregled liste ne označava ponude pročitanim.

Razgovor, slike i dozvola za telefon pripadaju jednom paru servis–otpad unutar zahtjeva. Telegram prenosi obavještenja i link na sajt. Predračun pravi novu popravku u KM, u istom kartonu kada postoji izvorna popravka. Ne rezerviše dijelove. Narudžba zaključava izabranu ponudu i otkriva kontakt. Prodaja ručno ponuđene stavke ne mijenja zalihu drugih oglasa.

Server provjerava dostupnost, vlasništvo, verziju i iznos u transakciji. Zajednički obračun u `pametna.mjs` koristi feninge. Prijedlog kombinacije daje prednost većem broju traženih stavki pa nižem zbiru s dostavom. Pretraga je ograničena na 10.000 koraka, pa za velike spiskove nema garancije najniže cijene.

## Radnici otpada

Vlasnik u panelu otvara **Radnici → Dodaj radnika**. Broj radnika nije ograničen. Svaki radnik pripada jednom otpadu i koristi njegove postojeće poslove i zalihe. Ne kreira se novi otpad niti veza s programom. Raniji odgovori nemaju naknadno dodijeljenog autora.

- Na ličnom uređaju radnik otvori jednokratnu pozivnicu koja važi 24 sata i unese email i lozinku. Nakon toga koristi redovnu prijavu. Sesija traje najviše 30 dana.
- Na zajedničkom računaru vlasnik otvara **Radnici → Zajednički računari → Odobri uređaj i odjavi me**. Uređaj važi 30 dana. Na stranici `/smjena` radnik bira svoje ime i unosi četverocifreni PIN. Pet neuspješnih pokušaja blokira PIN na 15 minuta. Vlasnik bira vrijeme zaključavanja od 1 do 480 minuta. Može ukinuti sva odobrenja uređaja.
- Prodaja obrađuje upite, ponude i narudžbe. Magacin pregleda zalihu i šalje potvrđene narudžbe. Voditelj dodatno može rasporediti poslove. Vlasnik podešava ovlaštenja i može deaktivirati radnika uz prijenos poslova. Deaktivacija ukida pristup i čuva autorstvo.
- Novi upiti stižu nadležnim radnicima. Kod nastavka razgovora prednost ima zaduženi radnik koji je bio aktivan u posljednje dvije minute. Zajednički Telegram otpada ostaje povezan. Pojedinačni Telegram vodi na panel radi evidencije autora. Odgovori direktno iz zajedničkog Telegrama nemaju identitet pojedinačnog radnika.
- Privatna ponuda cijene ili verzija ponude u Nabavci određuje autora prodaje. Promet je vrijednost robe bez dostave za poslane i završene narudžbe kreirane u izabranom periodu. U mješovitoj korpi računaju se samo stavke vezane za ponudu tog radnika. Uspješnost mjeri udio privatnih ponuda i nabavki iz perioda koje su dovele do slanja. Periodi se računaju prema vremenskoj zoni Europe/Sarajevo.
- Upozorenje o drugoj ponudi zavisi od veze sa artiklom i roka ponude. Ne rezerviše dio. Evidencija počinje od objave ove funkcije.

Serverska provjera koristi `server/test/tim.test.js` i izolovanu bazu. Aktivne lične sesije provjeravaju verziju radnika, prava i odobrenje otpada na svakom zaštićenom zahtjevu.
