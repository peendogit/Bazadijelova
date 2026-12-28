-- Pokrenuti u jednoj transakciji. Postojeća shema sprečava ponavljanje.
SET LOCAL lock_timeout = '5s';
CREATE SCHEMA arhiva_narudzbi_10cb706;
REVOKE ALL ON SCHEMA arhiva_narudzbi_10cb706 FROM PUBLIC;
LOCK TABLE narudzbe, narudzba_stavke, ocjene IN SHARE ROW EXCLUSIVE MODE;
CREATE TABLE arhiva_narudzbi_10cb706.narudzbe AS TABLE narudzbe;
CREATE TABLE arhiva_narudzbi_10cb706.stavke AS TABLE narudzba_stavke;
CREATE TABLE arhiva_narudzbi_10cb706.veze_ocjena AS
  SELECT id, narudzba_id FROM ocjene WHERE narudzba_id IS NOT NULL;
-- Stavke se brišu kaskadno. Ocjene ostaju. ID-evi se ne koriste ponovo.
DELETE FROM narudzbe;
DO $$
BEGIN
  IF EXISTS (SELECT FROM narudzbe) OR EXISTS (SELECT FROM narudzba_stavke)
    OR EXISTS (SELECT FROM ocjene WHERE narudzba_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Nepotpun reset';
  END IF;
END $$;
