import { DatabaseSync } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';

import { createPerson, historySummary, insertTransaction, rangeSummary, replaceSplits } from './repo';
import { migrate } from './schema';

// The totals are SQL, so they are run against a real database here: a column that
// resolves to the wrong table still parses and still returns a plausible number.

let failures = 0;
const check = (label: string, condition: boolean, detail = '') => {
  if (!condition) {
    failures += 1;
    console.log(`  FAIL  ${label} ${detail}`);
  }
};

function openDatabase(): SQLiteDatabase {
  const raw = new DatabaseSync(':memory:');
  type Params = Array<string | number | null>;
  const db = {
    execAsync: async (sql: string) => raw.exec(sql),
    runAsync: async (sql: string, params: Params = []) => {
      const result = raw.prepare(sql).run(...params);
      return { changes: Number(result.changes), lastInsertRowId: Number(result.lastInsertRowid) };
    },
    getFirstAsync: async (sql: string, params: Params = []) => raw.prepare(sql).get(...params) ?? null,
    getAllAsync: async (sql: string, params: Params = []) => raw.prepare(sql).all(...params),
    withTransactionAsync: async (task: () => Promise<void>) => {
      raw.exec('BEGIN');
      try {
        await task();
        raw.exec('COMMIT');
      } catch (error) {
        raw.exec('ROLLBACK');
        throw error;
      }
    },
  };
  return db as unknown as SQLiteDatabase;
}

async function main() {
  const db = openDatabase();
  await migrate(db);

  const pay = async (amountPaise: number, category: string) => {
    const id = await insertTransaction(db, {
      accountId: null,
      amountPaise,
      direction: 'debit',
      title: null,
      merchant: null,
      category,
      occurredAt: 1_000 + amountPaise,
      source: 'manual',
      status: 'confirmed',
      confidence: 1,
      dedupKey: `test|${amountPaise}`,
    });
    if (id === null) throw new Error('not inserted');
    return id;
  };
  const owed = (personId: number, amountPaise: number) => ({
    personId,
    amountPaise,
    direction: 'owed_to_me' as const,
  });

  const asha = await createPerson(db, 'Asha');
  const ravi = await createPerson(db, 'Ravi');

  console.log('\nTotals with shared payments\n');

  // An unshared payment first, so payment ids and split ids do not line up.
  await pay(25000, 'Fuel');
  const dinner = await pay(100000, 'Food & Dining');
  await replaceSplits(db, dinner, [owed(asha, 50000), owed(ravi, 20000)]);
  const shopping = await pay(60000, 'Groceries');
  await replaceSplits(db, shopping, [owed(asha, 30000)]);

  const home = await rangeSummary(db, null, null);
  const category = (name: string) => home.byCategory.find((row) => row.category === name)?.total;
  check('spending counts only your shares', home.spent === 85000, String(home.spent));
  check('every share is counted as lent', home.lent === 100000, String(home.lent));
  check('an unshared payment counts in full', category('Fuel') === 25000, String(category('Fuel')));
  check('an unequal split leaves your share', category('Food & Dining') === 30000, String(category('Food & Dining')));
  check('an equal split leaves your share', category('Groceries') === 30000, String(category('Groceries')));

  const accounts = home.byAccount.reduce((total, row) => total + row.total, 0);
  check('the account breakdown agrees with the total', accounts === home.spent, String(accounts));

  const history = await historySummary(db, { search: '', source: 'all', from: null, to: null, categories: [] } as unknown as Parameters<typeof historySummary>[1]);
  check('History agrees with Home', history.spent === home.spent && history.lent === home.lent, JSON.stringify(history));

  console.log(failures === 0 ? '\nAll assertions passed\n' : `\n${failures} assertion(s) failed\n`);
  process.exit(failures === 0 ? 0 : 1);
}

void main();
