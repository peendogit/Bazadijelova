-- bazadijelova.com — šema baze (PostgreSQL)
-- Pokreće se automatski pri startu servera (sve je IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS otpadi (
  id            SERIAL PRIMARY KEY,
  naziv         TEXT NOT NULL,
  slug          TEXT UNIQUE NOT NULL,
  grad          TEXT,
  adresa        TEXT,
  telefon       TEXT,
  email         TEXT,
  lat           NUMERIC(9,6),
  lng           NUMERIC(9,6),
  opis          TEXT,
  dostava_info  TEXT,
  dostava_cijena_km NUMERIC(10,2) DEFAULT 10,
  licno_preuzimanje BOOLEAN DEFAULT TRUE,
  odobren       BOOLEAN DEFAULT FALSE,
  api_kljuc     TEXT UNIQUE,
  kreiran       TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS korisnici (
  id            SERIAL PRIMARY KEY,
  email         TEXT UNIQUE NOT NULL,
  lozinka_hash  TEXT NOT NULL,
  ime           TEXT,
  telefon       TEXT,
  uloga         TEXT NOT NULL DEFAULT 'kupac' CHECK (uloga IN ('kupac','otpad','admin')),
  otpad_id      INTEGER REFERENCES otpadi(id) ON DELETE SET NULL,
  kreiran       TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS marke (
  id    SERIAL PRIMARY KEY,
  naziv TEXT NOT NULL,
  slug  TEXT UNIQUE NOT NULL
);

-- Model je grupa (npr. "Audi A3, S3"); generacija je konkretna serija (A3/S3 8P 2005-2013)
CREATE TABLE IF NOT EXISTS modeli (
  id       SERIAL PRIMARY KEY,
  marka_id INTEGER NOT NULL REFERENCES marke(id) ON DELETE CASCADE,
  naziv    TEXT NOT NULL,
  slug     TEXT NOT NULL,
  UNIQUE (marka_id, slug)
);

CREATE TABLE IF NOT EXISTS generacije (
  id        SERIAL PRIMARY KEY,
  model_id  INTEGER NOT NULL REFERENCES modeli(id) ON DELETE CASCADE,
  naziv     TEXT NOT NULL,
  kod       TEXT,            -- tvornička oznaka (8P, 1K, E90...), koristi se i za VIN
  od_god    INTEGER,
  do_god    INTEGER,
  slug      TEXT NOT NULL,
  UNIQUE (model_id, slug)
);

CREATE TABLE IF NOT EXISTS kategorije (
  id        SERIAL PRIMARY KEY,
  naziv     TEXT NOT NULL,
  slug      TEXT UNIQUE NOT NULL,
  ikona     TEXT,
  redoslijed INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS dijelovi (
  id            SERIAL PRIMARY KEY,
  otpad_id      INTEGER NOT NULL REFERENCES otpadi(id) ON DELETE CASCADE,
  vanjska_sifra TEXT,                -- šifra iz programa otpada (za uvoz)
  marka_id      INTEGER REFERENCES marke(id),
  generacija_id INTEGER REFERENCES generacije(id),
  kategorija_id INTEGER REFERENCES kategorije(id),
  naziv         TEXT NOT NULL,
  oem           TEXT,
  oem_norm      TEXT,                -- OEM bez razmaka/crtica, velika slova
  stanje        TEXT DEFAULT 'B' CHECK (stanje IN ('A','B','C','N')),  -- A odlično, B dobro, C oštećeno, N novo
  km            INTEGER,             -- kilometraža vozila donora
  godiste       INTEGER,
  motor         TEXT,
  gorivo        TEXT,
  vin_donora    TEXT,
  cijena_km     NUMERIC(10,2) NOT NULL DEFAULT 0,
  kolicina      INTEGER NOT NULL DEFAULT 1,
  status        TEXT NOT NULL DEFAULT 'aktivan' CHECK (status IN ('aktivan','prodan')),
  slike         TEXT[] DEFAULT '{}',
  opis          TEXT,
  kreiran       TIMESTAMPTZ DEFAULT NOW(),
  azuriran      TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (otpad_id, vanjska_sifra)
);

CREATE INDEX IF NOT EXISTS idx_dijelovi_oem ON dijelovi(oem_norm);
-- Ukidanje rezervacija. Sačuvaj istoriju narudžbi i stare zapise sinhronizacije.
UPDATE dijelovi SET status = CASE WHEN kolicina > 0 THEN 'aktivan' ELSE 'prodan' END, azuriran = NOW()
WHERE status = 'rezervisan';

CREATE INDEX IF NOT EXISTS idx_dijelovi_gen ON dijelovi(generacija_id, kategorija_id) WHERE status = 'aktivan';
CREATE INDEX IF NOT EXISTS idx_dijelovi_marka ON dijelovi(marka_id) WHERE status = 'aktivan';
CREATE INDEX IF NOT EXISTS idx_dijelovi_otpad ON dijelovi(otpad_id);

-- Pitanje kupca otpadu o dijelu
CREATE TABLE IF NOT EXISTS upiti (
  id          SERIAL PRIMARY KEY,
  otpad_id    INTEGER NOT NULL REFERENCES otpadi(id) ON DELETE CASCADE,
  dio_id      INTEGER REFERENCES dijelovi(id) ON DELETE SET NULL,
  korisnik_id INTEGER REFERENCES korisnici(id) ON DELETE SET NULL,
  ime         TEXT NOT NULL,
  telefon     TEXT,
  email       TEXT,
  poruka      TEXT NOT NULL,
  odgovor     TEXT,
  status      TEXT NOT NULL DEFAULT 'novi' CHECK (status IN ('novi','odgovoren','zatvoren')),
  kreiran     TIMESTAMPTZ DEFAULT NOW()
);

-- Narudžba iz korpe (jedna narudžba po otpadu)
CREATE TABLE IF NOT EXISTS narudzbe (
  id          SERIAL PRIMARY KEY,
  otpad_id    INTEGER NOT NULL REFERENCES otpadi(id) ON DELETE CASCADE,
  korisnik_id INTEGER REFERENCES korisnici(id) ON DELETE SET NULL,
  ime         TEXT NOT NULL,
  telefon     TEXT NOT NULL,
  email       TEXT,
  adresa      TEXT,
  grad        TEXT,
  nacin       TEXT NOT NULL DEFAULT 'dostava' CHECK (nacin IN ('dostava','licno')),
  napomena    TEXT,
  ukupno_km   NUMERIC(10,2) NOT NULL DEFAULT 0,
  dostava_km  NUMERIC(10,2) NOT NULL DEFAULT 0,
  status      TEXT NOT NULL DEFAULT 'nova' CHECK (status IN ('nova','potvrdjena','poslana','zavrsena','otkazana')),
  kreiran     TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS narudzba_stavke (
  id          SERIAL PRIMARY KEY,
  narudzba_id INTEGER NOT NULL REFERENCES narudzbe(id) ON DELETE CASCADE,
  dio_id      INTEGER REFERENCES dijelovi(id) ON DELETE SET NULL,
  naziv       TEXT NOT NULL,
  oem         TEXT,
  cijena_km   NUMERIC(10,2) NOT NULL
);

-- Dnevnik uvoza zaliha
CREATE TABLE IF NOT EXISTS uvozi (
  id         SERIAL PRIMARY KEY,
  otpad_id   INTEGER NOT NULL REFERENCES otpadi(id) ON DELETE CASCADE,
  izvor      TEXT NOT NULL,        -- 'csv' ili 'api'
  novih      INTEGER DEFAULT 0,
  azuriranih INTEGER DEFAULT 0,
  prodanih   INTEGER DEFAULT 0,
  gresaka    INTEGER DEFAULT 0,
  greske     TEXT[] DEFAULT '{}',
  kreiran    TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE uvozi ADD COLUMN IF NOT EXISTS stanje_programa JSONB;

-- ===== v2.1: povezivanje programa, Telegram, paketi, ocjene, zahtjevi =====

ALTER TABLE otpadi ADD COLUMN IF NOT EXISTS telegram_chat_id TEXT;
ALTER TABLE otpadi ADD COLUMN IF NOT EXISTS telegram_kod TEXT;
ALTER TABLE otpadi ADD COLUMN IF NOT EXISTS paket TEXT NOT NULL DEFAULT 'besplatno';
ALTER TABLE otpadi ADD COLUMN IF NOT EXISTS paket_do DATE;
ALTER TABLE otpadi ADD COLUMN IF NOT EXISTS izvor_url TEXT;        -- adresa programa otpada (shop-api)
ALTER TABLE otpadi ADD COLUMN IF NOT EXISTS izvor_kljuc TEXT;
ALTER TABLE otpadi ADD COLUMN IF NOT EXISTS izvor_zadnje TIMESTAMPTZ;
ALTER TABLE otpadi ADD COLUMN IF NOT EXISTS izvor_greska TEXT;

ALTER TABLE otpadi ADD COLUMN IF NOT EXISTS postanski_broj TEXT;
ALTER TABLE narudzbe ADD COLUMN IF NOT EXISTS primalac TEXT;
ALTER TABLE narudzbe ADD COLUMN IF NOT EXISTS postanski_broj TEXT;
ALTER TABLE otpadi ADD COLUMN IF NOT EXISTS mapa_link TEXT;
ALTER TABLE narudzbe ADD COLUMN IF NOT EXISTS token TEXT;
ALTER TABLE korisnici ADD COLUMN IF NOT EXISTS telegram_chat_id TEXT;

CREATE TABLE IF NOT EXISTS ocjene (
  id          SERIAL PRIMARY KEY,
  otpad_id    INTEGER NOT NULL REFERENCES otpadi(id) ON DELETE CASCADE,
  narudzba_id INTEGER UNIQUE REFERENCES narudzbe(id) ON DELETE SET NULL,
  ocjena      INTEGER NOT NULL CHECK (ocjena BETWEEN 1 AND 5),
  komentar    TEXT,
  ime         TEXT,
  kreiran     TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ocjene_otpad ON ocjene(otpad_id);

-- "Tražim dio": kupac objavi šta mu treba, otpadi šalju ponude
CREATE TABLE IF NOT EXISTS zahtjevi (
  id            SERIAL PRIMARY KEY,
  token         TEXT UNIQUE NOT NULL,
  korisnik_id   INTEGER REFERENCES korisnici(id) ON DELETE SET NULL,
  ime           TEXT NOT NULL,
  telefon       TEXT,
  email         TEXT,
  naziv         TEXT NOT NULL,
  marka_id      INTEGER REFERENCES marke(id),
  generacija_id INTEGER REFERENCES generacije(id),
  godiste       INTEGER,
  motor         TEXT,
  oem           TEXT,
  opis          TEXT,
  grad          TEXT,
  status        TEXT NOT NULL DEFAULT 'otvoren' CHECK (status IN ('otvoren','zatvoren')),
  kreiran       TIMESTAMPTZ DEFAULT NOW(),
  istice        TIMESTAMPTZ DEFAULT NOW() + INTERVAL '30 days'
);
CREATE INDEX IF NOT EXISTS idx_zahtjevi_status ON zahtjevi(status, kreiran DESC);

CREATE TABLE IF NOT EXISTS ponude (
  id          SERIAL PRIMARY KEY,
  zahtjev_id  INTEGER NOT NULL REFERENCES zahtjevi(id) ON DELETE CASCADE,
  otpad_id    INTEGER NOT NULL REFERENCES otpadi(id) ON DELETE CASCADE,
  dio_id      INTEGER REFERENCES dijelovi(id) ON DELETE SET NULL,
  cijena_km   NUMERIC(10,2),
  stanje      TEXT CHECK (stanje IN ('A','B','C','N')),
  poruka      TEXT,
  kreiran     TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (zahtjev_id, otpad_id)
);

-- ===== v2.2: brza pošta i težine =====

-- Tipovi dijelova s fiksnom težinom (upravlja admin). Ključne riječi služe za automatsko prepoznavanje iz naziva.
CREATE TABLE IF NOT EXISTS tipovi_dijelova (
  id            SERIAL PRIMARY KEY,
  naziv         TEXT UNIQUE NOT NULL,
  kategorija_id INTEGER REFERENCES kategorije(id) ON DELETE SET NULL,
  tezina_kg     NUMERIC(7,2) NOT NULL,
  kljucne       TEXT[] NOT NULL DEFAULT '{}'
);

ALTER TABLE dijelovi ADD COLUMN IF NOT EXISTS tip_id INTEGER REFERENCES tipovi_dijelova(id) ON DELETE SET NULL;
ALTER TABLE dijelovi ADD COLUMN IF NOT EXISTS tezina_kg NUMERIC(7,2);   -- ručna težina, ima prednost nad tipom

-- Cjenovnik brze pošte: svaki otpad ima svoje pošte, svaka pošta svoje razrede težine
CREATE TABLE IF NOT EXISTS kurirske_sluzbe (
  id         SERIAL PRIMARY KEY,
  otpad_id   INTEGER NOT NULL REFERENCES otpadi(id) ON DELETE CASCADE,
  naziv      TEXT NOT NULL,
  redoslijed INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_kurir_otpad ON kurirske_sluzbe(otpad_id);

CREATE TABLE IF NOT EXISTS kurir_cijene (
  id        SERIAL PRIMARY KEY,
  sluzba_id INTEGER NOT NULL REFERENCES kurirske_sluzbe(id) ON DELETE CASCADE,
  do_kg     NUMERIC(7,2) NOT NULL,
  cijena_km NUMERIC(10,2) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_kurir_cijene ON kurir_cijene(sluzba_id, do_kg);

ALTER TABLE narudzbe ADD COLUMN IF NOT EXISTS kurir TEXT;
ALTER TABLE narudzbe ADD COLUMN IF NOT EXISTS tezina_kg NUMERIC(7,2);
ALTER TABLE narudzbe ADD COLUMN IF NOT EXISTS dostava_po_dogovoru BOOLEAN NOT NULL DEFAULT FALSE;

-- Otpad može za sebe promijeniti težinu tipa dijela (ima prednost nad standardnom težinom admina)
CREATE TABLE IF NOT EXISTS otpad_tezine (
  otpad_id  INTEGER NOT NULL REFERENCES otpadi(id) ON DELETE CASCADE,
  tip_id    INTEGER NOT NULL REFERENCES tipovi_dijelova(id) ON DELETE CASCADE,
  tezina_kg NUMERIC(7,2) NOT NULL,
  PRIMARY KEY (otpad_id, tip_id)
);

-- ===== v2.3: živa sinhronizacija, potražnja =====

-- Kad je program otpada zadnji put potvrdio stanje (uspješno povlačenje ili API poziv).
-- Kupci vide samo otpade čije je stanje potvrđeno u zadnjih ZIVO_SATI sati (standardno 24).
ALTER TABLE otpadi ADD COLUMN IF NOT EXISTS stanje_potvrdjeno TIMESTAMPTZ;
ALTER TABLE otpadi ADD COLUMN IF NOT EXISTS skriven_javljeno BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE otpadi SET stanje_potvrdjeno = izvor_zadnje
  WHERE stanje_potvrdjeno IS NULL AND izvor_zadnje IS NOT NULL AND izvor_greska IS NULL;
UPDATE otpadi o SET stanje_potvrdjeno = (SELECT MAX(kreiran) FROM uvozi u WHERE u.otpad_id = o.id AND u.izvor = 'api')
  WHERE stanje_potvrdjeno IS NULL;

-- Potražnja: šta kupci traže i gledaju (bez ličnih podataka; posjetilac je dnevni anonimni otisak)
CREATE TABLE IF NOT EXISTS potraznja (
  id            BIGSERIAL PRIMARY KEY,
  vrsta         TEXT NOT NULL CHECK (vrsta IN ('pretraga','pregled','upit','zahtjev','narudzba')),
  marka_id      INTEGER,
  generacija_id INTEGER,
  kategorija_id INTEGER,
  tip_id        INTEGER,
  oem_norm      TEXT,
  tekst         TEXT,
  rezultata     INTEGER,
  dio_id        INTEGER,
  otpad_id      INTEGER,          -- otpad čiji je dio (pregled, upit, narudžba)
  srbija        BOOLEAN NOT NULL DEFAULT FALSE,
  posjetilac    TEXT,
  kreiran       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_potraznja_vrijeme ON potraznja(kreiran);
CREATE INDEX IF NOT EXISTS idx_potraznja_gen ON potraznja(generacija_id, kreiran) WHERE generacija_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_potraznja_otpad ON potraznja(otpad_id, kreiran) WHERE otpad_id IS NOT NULL;

-- Otisak reda iz uvoza: nepromijenjen dio se pri sinhronizaciji preskače (brže, bez prepisivanja)
ALTER TABLE dijelovi ADD COLUMN IF NOT EXISTS uvoz_otisak TEXT;

-- Dijelovi bez prepoznate marke se pri sljedećoj sinhronizaciji ponovo obrade (npr. poslije dodavanja "VW" = Volkswagen)
UPDATE dijelovi SET uvoz_otisak = NULL WHERE marka_id IS NULL AND uvoz_otisak IS NOT NULL;

-- Prodaja na sajtu ima prednost nad stanjem uvezenim iz programa.
ALTER TABLE dijelovi ADD COLUMN IF NOT EXISTS prodan_na_sajtu BOOLEAN NOT NULL DEFAULT FALSE;
CREATE INDEX IF NOT EXISTS idx_stavke_dio_nar ON narudzba_stavke(dio_id, narudzba_id);
UPDATE dijelovi d SET prodan_na_sajtu = TRUE, status = 'prodan', azuriran = NOW()
WHERE (NOT d.prodan_na_sajtu OR d.status <> 'prodan') AND EXISTS (
  SELECT 1 FROM narudzba_stavke s JOIN narudzbe n ON n.id = s.narudzba_id
  WHERE s.dio_id = d.id AND n.otpad_id = d.otpad_id AND n.status IN ('potvrdjena','poslana','zavrsena')
);

-- Model iz programa za oglase bez pouzdano određene generacije.
ALTER TABLE dijelovi ADD COLUMN IF NOT EXISTS model_izvora TEXT;

-- Internet ID je postojeći primarni ključ, a interna šifra pripada otpadu.
ALTER TABLE dijelovi ADD COLUMN IF NOT EXISTS spec JSONB;
CREATE INDEX IF NOT EXISTS idx_dijelovi_interna ON dijelovi (lower(spec->>'interna_sifra'));

-- Redoslijed za pretragu po početku normalizovanog kataloškog broja.
CREATE INDEX IF NOT EXISTS idx_oem_pocetak ON dijelovi (oem_norm COLLATE "C")
  WHERE status = 'aktivan' AND kolicina > 0;
CREATE INDEX IF NOT EXISTS idx_drugi_oem_pocetak ON dijelovi
  (regexp_replace(upper(spec->>'drugi_oem'), '[^A-Z0-9]', '', 'g') COLLATE "C")
  WHERE status = 'aktivan' AND kolicina > 0;

-- Javni katalog je nezavisan od težina i izvornih naziva otpada.
CREATE TABLE IF NOT EXISTS javni_tipovi (
  id SERIAL PRIMARY KEY,
  naziv TEXT NOT NULL,
  kljuc TEXT NOT NULL UNIQUE,
  nazivi TEXT[] NOT NULL
);
CREATE TABLE IF NOT EXISTS inicijalizacije (naziv TEXT PRIMARY KEY);

-- Tip dijela se poredi bez obzira na velika slova i kvačice (isti izraz kao normTip u lib/javni-tipovi.js).
DROP INDEX IF EXISTS idx_dijelovi_javni_tip;
CREATE INDEX IF NOT EXISTS idx_dijelovi_javni_tip_norm ON dijelovi
  (replace(replace(translate(lower(btrim(COALESCE(NULLIF(spec->>'tip_izvora', ''), naziv))), 'čćšžČĆŠŽ', 'ccszccsz'), 'đ', 'dj'), 'Đ', 'dj'))
  WHERE status = 'aktivan' AND kolicina > 0;

-- Najnoviji aktivni oglasi za početnu stranicu.
CREATE INDEX IF NOT EXISTS idx_ponuda_novo ON dijelovi (kreiran DESC, id DESC)
  INCLUDE (otpad_id) WHERE status = 'aktivan' AND kolicina > 0;

-- Nazivi modela u programima otpada ("Golf 7") za uparivanje dijela s generacijom; "provjeriti" = godine sa samo jednog izvora
ALTER TABLE generacije ADD COLUMN IF NOT EXISTS nazivi_izvora TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE generacije ADD COLUMN IF NOT EXISTS provjeriti BOOLEAN NOT NULL DEFAULT false;

-- Upiti: kad je otpad prvi put reagovao (odgovor ili zatvaranje). Admin iz toga vidi brzinu odgovora po otpadu.
-- Stari odgovoreni upiti ostaju bez vremena i ne ulaze u prosjek.
ALTER TABLE upiti ADD COLUMN IF NOT EXISTS odgovoreno TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_upiti_otpad ON upiti(otpad_id, kreiran);

-- Katalog vozila: ručne izmjene iz admina ostaju i poslije ponovnog seeda.
-- kljuc_liste veže generaciju za red iz db/katalog-generacije.json i kad joj admin promijeni naziv ili model.
ALTER TABLE modeli ADD COLUMN IF NOT EXISTS rucno BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE generacije ADD COLUMN IF NOT EXISTS rucno BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE generacije ADD COLUMN IF NOT EXISTS kljuc_liste TEXT;
-- Marke, modeli i generacije koje je admin obrisao: seed ih ne vraća.
CREATE TABLE IF NOT EXISTS katalog_iskljuceno (kljuc TEXT PRIMARY KEY, kreiran TIMESTAMPTZ DEFAULT NOW());

-- Novi otpadi mogu pripremiti ponudu prije prvog odobrenja.
ALTER TABLE otpadi ADD COLUMN IF NOT EXISTS ceka_odobrenje boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS sesije (
  id uuid PRIMARY KEY,
  korisnik_id integer NOT NULL REFERENCES korisnici(id) ON DELETE CASCADE,
  istice timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sesije_korisnik ON sesije(korisnik_id);
CREATE INDEX IF NOT EXISTS sesije_istek ON sesije(istice);

CREATE TABLE IF NOT EXISTS admin_dnevnik (
  id bigserial PRIMARY KEY,
  vrijeme timestamptz NOT NULL DEFAULT now(),
  admin_id integer NOT NULL,
  radnja text NOT NULL,
  status integer
);
CREATE INDEX IF NOT EXISTS admin_dnevnik_vrijeme ON admin_dnevnik(vrijeme);

CREATE TABLE IF NOT EXISTS donori (
  id SERIAL PRIMARY KEY,
  otpad_id INTEGER NOT NULL REFERENCES otpadi(id) ON DELETE CASCADE,
  izvor_id TEXT NOT NULL,
  podaci JSONB NOT NULL,
  UNIQUE (otpad_id, izvor_id)
);
ALTER TABLE dijelovi ADD COLUMN IF NOT EXISTS donor_id INTEGER REFERENCES donori(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS dijelovi_donor_aktivni ON dijelovi(donor_id, otpad_id)
  WHERE donor_id IS NOT NULL AND status='aktivan' AND kolicina>0;

-- Izvorni naziv ostaje nepromijenjen kada korisnik popravi katalog.
ALTER TABLE dijelovi ADD COLUMN IF NOT EXISTS izvor_vozila TEXT;
ALTER TABLE dijelovi ADD COLUMN IF NOT EXISTS auto_marka INTEGER;
ALTER TABLE dijelovi ADD COLUMN IF NOT EXISTS auto_gen INTEGER;
ALTER TABLE dijelovi ADD COLUMN IF NOT EXISTS sigurnost TEXT;
ALTER TABLE dijelovi ADD COLUMN IF NOT EXISTS rucno_vozilo BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS idx_uparivanje ON dijelovi(otpad_id,izvor_vozila) WHERE izvor_vozila IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_uparivanje_donor ON dijelovi(otpad_id,donor_id) WHERE donor_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS pravila_vozila (
  otpad_id INTEGER REFERENCES otpadi ON DELETE CASCADE,
  kljuc TEXT NOT NULL,
  generacija_id INTEGER NOT NULL REFERENCES generacije,
  PRIMARY KEY(otpad_id,kljuc)
);
CREATE TABLE IF NOT EXISTS istorija_vozila (
  id BIGSERIAL PRIMARY KEY,
  otpad_id INTEGER NOT NULL REFERENCES otpadi ON DELETE CASCADE,
  kljuc TEXT NOT NULL, autor INTEGER REFERENCES korisnici ON DELETE SET NULL,
  vrijeme TIMESTAMPTZ DEFAULT now(), prije TEXT, poslije TEXT, dijelova INTEGER
);
CREATE INDEX IF NOT EXISTS idx_istorija_vozila ON istorija_vozila(otpad_id,id DESC);
ALTER TABLE donori ADD COLUMN IF NOT EXISTS katalog_gen INTEGER REFERENCES generacije ON DELETE SET NULL;
ALTER TABLE donori ADD COLUMN IF NOT EXISTS rucno BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE donori ADD COLUMN IF NOT EXISTS dodano BIGINT;
CREATE INDEX IF NOT EXISTS idx_donori_dodano ON donori(dodano DESC NULLS LAST,id DESC);

-- Stare grupne generacije zadržavaju ID i postojeće veze, ali se ne nude za novi izbor.
ALTER TABLE generacije ADD COLUMN IF NOT EXISTS arhivirana BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS verzije_vozila (verzija TEXT PRIMARY KEY, vrijeme TIMESTAMPTZ DEFAULT now());

CREATE INDEX IF NOT EXISTS idx_tockovi_ponuda ON dijelovi ((spec->>'tocak'),kreiran DESC,id DESC)
  WHERE status='aktivan' AND kolicina>0 AND spec ? 'tocak';

-- Servis je kupac sa zasebnom provjerom centralnog administratora.
ALTER TABLE korisnici ADD COLUMN IF NOT EXISTS servis JSONB;
ALTER TABLE korisnici ADD COLUMN IF NOT EXISTS provjera TEXT CHECK (provjera IN ('ceka','odobren','odbijen'));
ALTER TABLE otpadi ADD COLUMN IF NOT EXISTS viber TEXT;
ALTER TABLE otpadi ADD COLUMN IF NOT EXISTS whatsapp TEXT;
ALTER TABLE otpadi ADD COLUMN IF NOT EXISTS jib TEXT;
ALTER TABLE otpadi ADD COLUMN IF NOT EXISTS ponuda_dana INTEGER NOT NULL DEFAULT 3 CHECK (ponuda_dana BETWEEN 1 AND 365);
ALTER TABLE upiti ADD COLUMN IF NOT EXISTS za_cijenu BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE upiti ADD COLUMN IF NOT EXISTS ponuda_km NUMERIC(10,2);
ALTER TABLE upiti ADD COLUMN IF NOT EXISTS vrijedi_do TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_zadnja_ponuda ON upiti(otpad_id,dio_id,odgovoreno DESC,id DESC) WHERE za_cijenu AND ponuda_km IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_servis_cijena ON upiti(korisnik_id,dio_id,id DESC) WHERE za_cijenu;
CREATE INDEX IF NOT EXISTS idx_upiti_novi ON upiti(otpad_id) INCLUDE (za_cijenu) WHERE status='novi';
ALTER TABLE narudzbe ADD COLUMN IF NOT EXISTS razlog TEXT;
ALTER TABLE narudzbe ADD COLUMN IF NOT EXISTS posiljka TEXT;
ALTER TABLE narudzbe ADD COLUMN IF NOT EXISTS naknadna_dostava NUMERIC(10,2);

CREATE INDEX IF NOT EXISTS idx_narudzbe_otpad_nove ON narudzbe(otpad_id) WHERE status='nova';
CREATE INDEX IF NOT EXISTS idx_stavke_narudzba ON narudzba_stavke(narudzba_id,id);
CREATE INDEX IF NOT EXISTS idx_narudzbe_nalog ON narudzbe(korisnik_id, kreiran DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_upiti_nalog ON upiti(korisnik_id, kreiran DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_zahtjevi_nalog ON zahtjevi(korisnik_id, kreiran DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_primljene_narudzbe ON narudzbe(otpad_id, kreiran DESC, id DESC);

CREATE TABLE IF NOT EXISTS katalog_posta (
  id SERIAL PRIMARY KEY,
  naziv TEXT NOT NULL CHECK (length(trim(naziv)) BETWEEN 1 AND 60),
  aktivna BOOLEAN NOT NULL DEFAULT true
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_katalog_posta_naziv
  ON katalog_posta (lower(regexp_replace(naziv, '[[:space:]-]+', '', 'g')));
INSERT INTO katalog_posta(naziv) VALUES
  ('X-Express'), ('EuroExpress'), ('Express One'), ('A2B Express'),
  ('BH PostExpress'), ('Pošte Srpske – Brza pošta'), ('HP Mostar – Brza pošta'),
  ('In Time'), ('Intereuropa Ekspress'), ('DHL Express'), ('FedEx'), ('TNT Express'), ('UPS')
ON CONFLICT DO NOTHING;
CREATE INDEX IF NOT EXISTS idx_panel_narudzbe ON narudzbe(otpad_id,(status='nova') DESC,kreiran DESC,id DESC);
CREATE INDEX IF NOT EXISTS idx_panel_arhiva ON narudzbe(otpad_id,kreiran DESC,id DESC) WHERE status='poslana';
CREATE INDEX IF NOT EXISTS idx_panel_upiti ON upiti(otpad_id,(status='novi') DESC,((status='novi') AND za_cijenu) DESC,kreiran DESC,id DESC);

CREATE TABLE IF NOT EXISTS servis_popravke (
  id SERIAL PRIMARY KEY,
  korisnik_id INTEGER NOT NULL REFERENCES korisnici(id) ON DELETE CASCADE,
  verzija INTEGER NOT NULL DEFAULT 1,
  podaci JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS servis_popravke_lista ON servis_popravke(korisnik_id,id DESC);

CREATE TABLE IF NOT EXISTS servis_omiljeni (
  korisnik_id INTEGER NOT NULL REFERENCES korisnici(id) ON DELETE CASCADE,
  otpad_id INTEGER NOT NULL REFERENCES otpadi(id) ON DELETE CASCADE,
  PRIMARY KEY(korisnik_id,otpad_id)
);

-- Karton nastaje uz prvu popravku. Stari zapisi nemaju pouzdan datum.
ALTER TABLE servis_popravke ADD COLUMN IF NOT EXISTS karton INTEGER;
ALTER TABLE servis_popravke ADD COLUMN IF NOT EXISTS kreirana TIMESTAMPTZ;
ALTER TABLE servis_popravke ALTER COLUMN kreirana SET DEFAULT now();
CREATE INDEX IF NOT EXISTS servis_karton ON servis_popravke(korisnik_id,COALESCE(karton,id),id DESC);
ALTER TABLE upiti ADD COLUMN IF NOT EXISTS popravka_id INTEGER REFERENCES servis_popravke(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS upiti_popravke ON upiti(popravka_id,korisnik_id) WHERE popravka_id IS NOT NULL;

-- Privatna nabavka. Jedan razgovor po otpadu, revizije ponuda su nepromjenjive.
CREATE TABLE IF NOT EXISTS nab_zahtjev (
 id serial PRIMARY KEY, servis int NOT NULL REFERENCES korisnici ON DELETE CASCADE,
 gen int REFERENCES generacije ON DELETE SET NULL, vozilo text NOT NULL,
 stavke jsonb NOT NULL, slika text, rok timestamptz NOT NULL,
 popravka int REFERENCES servis_popravke ON DELETE SET NULL,
 obavijesti text NOT NULL, sazetak boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS nab_servis ON nab_zahtjev(servis,id DESC);
CREATE TABLE IF NOT EXISTS nab_razgovor (
 zahtjev int REFERENCES nab_zahtjev ON DELETE CASCADE, otpad int REFERENCES otpadi ON DELETE CASCADE,
 verzija int NOT NULL DEFAULT 0, vidio int NOT NULL DEFAULT 0, kontakt boolean NOT NULL DEFAULT false,
 novo_servis boolean NOT NULL DEFAULT false, novo_otpad boolean NOT NULL DEFAULT false, otvoren boolean NOT NULL DEFAULT false,
 narudzba int REFERENCES narudzbe ON DELETE SET NULL, izabrano int[] NOT NULL DEFAULT '{}',
 PRIMARY KEY (zahtjev,otpad)
);
CREATE INDEX IF NOT EXISTS nab_otpad ON nab_razgovor(otpad,zahtjev DESC);
CREATE TABLE IF NOT EXISTS nab_ponuda (
 zahtjev int, otpad int, verzija int, podaci jsonb NOT NULL, vrijedi_do timestamptz NOT NULL, vrijeme timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (zahtjev,otpad,verzija), FOREIGN KEY (zahtjev,otpad) REFERENCES nab_razgovor ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS nab_poruka (
 id serial PRIMARY KEY, zahtjev int, otpad int, prodavac boolean NOT NULL,
 stavka int, tekst text NOT NULL, slika text, vrijeme timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY (zahtjev,otpad) REFERENCES nab_razgovor ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS nab_chat ON nab_poruka(zahtjev,otpad,id);
ALTER TABLE narudzba_stavke ADD COLUMN IF NOT EXISTS rucna_ponuda boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS nab_rok ON nab_zahtjev(rok) WHERE NOT sazetak AND obavijesti<>'sve';
CREATE TABLE IF NOT EXISTS nab_povezivanje (
 servis int PRIMARY KEY REFERENCES korisnici ON DELETE CASCADE, kod text UNIQUE NOT NULL, istice timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS nab_neprocitano_otpad ON nab_razgovor(otpad,zahtjev) WHERE novo_otpad;
CREATE INDEX IF NOT EXISTS nab_neprocitano_servis ON nab_razgovor(zahtjev,otpad) WHERE novo_servis;

-- Zaposleni ne posjeduju zalihe. Svi poslovni zapisi ostaju na otpadu.
ALTER TABLE otpadi ADD COLUMN IF NOT EXISTS zakljucavanje int NOT NULL DEFAULT 15;
CREATE TABLE IF NOT EXISTS radnici(
 id serial PRIMARY KEY, otpad int NOT NULL REFERENCES otpadi ON DELETE CASCADE,
 vlasnik int NOT NULL REFERENCES korisnici ON DELETE CASCADE,
 ime text NOT NULL, uloga text NOT NULL, prava text[] NOT NULL, telefon text, foto text,
 email text UNIQUE, lozinka text, pin text, poziv text UNIQUE, rok timestamptz,
 aktivan boolean NOT NULL DEFAULT true, verzija int NOT NULL DEFAULT 1,
 zadnje timestamptz, telegram text, kod text UNIQUE, kod_rok timestamptz,
 pokusaji int DEFAULT 0, blokada timestamptz
);
CREATE INDEX IF NOT EXISTS rad_otpad ON radnici(otpad);
CREATE TABLE IF NOT EXISTS terminali(
 id text PRIMARY KEY, vlasnik int REFERENCES korisnici ON DELETE CASCADE,
 otpad int REFERENCES otpadi ON DELETE CASCADE, rok timestamptz NOT NULL
);
ALTER TABLE sesije ADD COLUMN IF NOT EXISTS aktivnost timestamptz DEFAULT now();
CREATE TABLE IF NOT EXISTS zaduzenja(
 otpad int REFERENCES otpadi ON DELETE CASCADE, vrsta text, broj int,
 radnik int REFERENCES radnici ON DELETE SET NULL, pise int REFERENCES radnici ON DELETE SET NULL,
 do_kad timestamptz, PRIMARY KEY(otpad,vrsta,broj)
);
CREATE TABLE IF NOT EXISTS rad_dnevnik(
 id serial PRIMARY KEY, otpad int REFERENCES otpadi ON DELETE CASCADE,
 radnik int REFERENCES radnici ON DELETE SET NULL, vrsta text, broj int,
 akcija text, opis text, vrijeme timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rad_datum ON rad_dnevnik(otpad,vrijeme DESC);
CREATE INDEX IF NOT EXISTS rad_osoba ON rad_dnevnik(otpad,radnik,vrijeme DESC);
ALTER TABLE upiti ADD COLUMN IF NOT EXISTS autor int REFERENCES radnici ON DELETE SET NULL;
ALTER TABLE ponude ADD COLUMN IF NOT EXISTS autor int REFERENCES radnici ON DELETE SET NULL;
ALTER TABLE nab_ponuda ADD COLUMN IF NOT EXISTS autor int REFERENCES radnici ON DELETE SET NULL;
ALTER TABLE nab_poruka ADD COLUMN IF NOT EXISTS autor int REFERENCES radnici ON DELETE SET NULL;
ALTER TABLE narudzbe ADD COLUMN IF NOT EXISTS prodavac_id int REFERENCES radnici ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS rad_prodaja ON narudzbe(otpad_id,prodavac_id,kreiran) WHERE prodavac_id IS NOT NULL;
ALTER TABLE narudzba_stavke ADD COLUMN IF NOT EXISTS izvor_upita int REFERENCES upiti ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS rad_upit_stavka ON narudzba_stavke(izvor_upita) WHERE izvor_upita IS NOT NULL;
CREATE INDEX IF NOT EXISTS rad_ponude ON nab_ponuda(otpad,autor,vrijeme);
CREATE INDEX IF NOT EXISTS rad_upiti ON upiti(otpad_id,autor,odgovoreno) WHERE autor IS NOT NULL;
CREATE TABLE IF NOT EXISTS rad_ponudjeno(
 otpad int REFERENCES otpadi ON DELETE CASCADE, vrsta text, broj int, dio int REFERENCES dijelovi ON DELETE CASCADE,
 kupac int REFERENCES korisnici ON DELETE CASCADE, radnik int REFERENCES radnici ON DELETE SET NULL,
 iznos numeric, istice timestamptz, vrijeme timestamptz DEFAULT now(), PRIMARY KEY(otpad,vrsta,broj,dio)
);
CREATE INDEX IF NOT EXISTS rad_dio ON rad_ponudjeno(otpad,dio,istice);
CREATE INDEX IF NOT EXISTS rad_pisanje ON zaduzenja(otpad,do_kad) WHERE pise IS NOT NULL;
CREATE INDEX IF NOT EXISTS rad_zadaci ON zaduzenja(otpad,radnik);
