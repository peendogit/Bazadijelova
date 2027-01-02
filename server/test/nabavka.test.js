import test from 'node:test';
import assert from 'node:assert/strict';
import { kombinacije } from '../lib/nabavka.js';

test('Nabavka sabira težinu po otpadu, poredi dostavu i ne duplira oglase',()=>{
  const tarife=new Map([1,2].map(id=>[id,[{razredi:[{do_kg:2,cijena_km:15},{do_kg:4,cijena_km:20}]}]]));
  const a={id:1,otpad_id:1,kg:2,cijena_km:10};
  const b={...a,id:2,cijena_km:40};
  const c={...a,id:3,otpad_id:2,cijena_km:20};
  const r=kombinacije([[a],[b,c]],tarife);
  assert.equal(r.najbolja.ukupno,6000);
  assert.equal(r.zajedno.ukupno,7000);
  assert.equal(kombinacije([[a],[a]],tarife).najbolja,null);
  for(const d of [{...a,kg:null},{...a,cijena_km:null},{...a,kg:5}])
    assert.equal(kombinacije([[d]],tarife).najbolja,null);
});

import { obracun } from '../../client/src/pages/panel/obracun.mjs';
test('Prodajni iznos uključuje dodatak samo na dijelove i zasebno dostavu',()=>{
  const p=obracun({stavke:[{naziv:'Far',kom:2,cijena:'10,50'}],marza:'20',rad:'10',ostalo:'2',dostava:'5'});
  assert.equal(p.ukupno,4220);
  assert.equal(p.razlika,420);
  assert.deepEqual(p.stavke,[{naziv:'Far',kom:2,iznos:2520,poznato:true}]);
});

import { kataloski } from '../../kataloski.mjs';
test('Prepoznavanje OEM broja u stavci popravke',()=>{
  for(const naziv of ['5G1 941 005','5g1-941.005','OEM: 5G1941005'])
    assert.equal(kataloski(naziv),'5G1941005');
  assert.equal(kataloski('03L 903 023 Q'),'03L903023Q');
  assert.equal(kataloski('OEM AB12'),'AB12');
  assert.equal(kataloski('Prednji branik 2016'),'');
  assert.equal(kataloski('Far H7'),'');
});

import {predlozi,zbirPonuda} from '../../pametna.mjs';
test('Izbor nabavke poštuje komplet, privatni popust, dostupnost i jednu dostavu po otpadu',()=>{
  const lista=[{otpad:1,ponuda:{uslov:'popust',popust:400,dostava:100,stavke:[{cijena:800},{cijena:500}]}},
    {otpad:2,ponuda:{uslov:'komplet',popust:0,dostava:50,stavke:[{cijena:350},{cijena:900}]}}];
  assert.equal(zbirPonuda(lista,[2,1]),null);
  assert.equal(zbirPonuda(lista,[1,null]).ukupno,900);
  assert.deepEqual(predlozi(lista,[0,1],new Set()).izbor,[1,1]);
  lista[0].ponuda.stavke[0].nedostupan=true;
  assert.deepEqual(predlozi(lista,[0,1],new Set()).izbor,[2,2]);
  assert.deepEqual(predlozi(lista,[0,1],new Set([0])).izbor,[null,1]);
});
