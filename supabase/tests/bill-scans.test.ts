import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';

import { createTestDb, type TestDb } from './harness.ts';

let t: TestDb;
let asha: string;
let home: string;
const scan = (user: string) => t.as(user, `select public.start_bill_scan($1)`, [home]);

before(async () => {
  t = await createTestDb();
  asha = await t.addUser('asha');
  home = (await t.as(asha, `select public.create_household('Home', 'EUR', 'UTC') as id`)).rows[0].id;
});

describe('bill scans', () => {
  test('only household members can scan', async () => {
    const dan = await t.addUser('dan');
    await assert.rejects(scan(dan), /not_allowed/);
    await assert.rejects(t.asAnon(`select public.start_bill_scan($1)`, [home]), /permission denied/);
  });

  test('40 scans a day each, then again the next day', async () => {
    for (let n = 0; n < 40; n++) await scan(asha);
    await assert.rejects(scan(asha), /scan_limit/);
    await t.db.query(`update public.bill_scans set scanned_at = now() - interval '25 hours' where user_id = $1`, [asha]);
    await scan(asha);
  });

  test('nobody can reset their own count', async () => {
    await assert.rejects(t.as(asha, `delete from public.bill_scans`), /permission denied/);
    await assert.rejects(t.as(asha, `select * from public.bill_scans`), /permission denied/);
  });
});
