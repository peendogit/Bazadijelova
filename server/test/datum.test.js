import test from 'node:test';
import assert from 'node:assert/strict';
import { prikaziDatum, datumZaApi } from '../../client/src/datum.mjs';

test('Datumi su dd.mm.yyyy, vrijeme se prikazuje samo po potrebi',()=>{
  assert.equal(prikaziDatum('2027-03-05'),'05.03.2027');
  assert.equal(prikaziDatum('2027-03-05T08:07:06',true),'05.03.2027 08:07');
  assert.equal(prikaziDatum('2027-03-05T08:07:06','sekunde'),'05.03.2027 08:07:06');
  assert.equal(prikaziDatum(null),'—');
  assert.equal(datumZaApi('29.02.2028'),'2028-02-29');
  assert.equal(datumZaApi('29.02.2027'),null);
});
