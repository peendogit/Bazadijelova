import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('Prvi uvoz rute učitava konfiguraciju prije stvaranja PostgreSQL veze',()=>{
  const dir=mkdtempSync(join(tmpdir(),'baza-pokretanje-'));
  const file=join(dir,'.env');
  try{
    writeFileSync(file,'DATABASE_URL=postgresql://localhost/test_pokretanja');
    const result=spawnSync(process.execPath,['--input-type=module','-e',`
      import './routes/pametna.js';
      import {pool} from './db/index.js';
      if(!pool.options.connectionString.endsWith('/test_pokretanja')) process.exit(1);
      await pool.end();
    `],{cwd:fileURLToPath(new URL('..',import.meta.url)),env:{DOTENV_CONFIG_PATH:file,NODE_ENV:'test'}});
    assert.equal(result.status,0);
  }finally{
    unlinkSync(file);
    rmdirSync(dir);
  }
});
