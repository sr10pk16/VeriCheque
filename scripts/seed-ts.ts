import 'dotenv/config';
import { ensureSeededDataset } from '../src/lib/seed-dataset.ts';

async function main() {
  const force = process.argv.includes('--reset');
  console.log(`Seeding VeriCheque Enterprise dataset (forceReset=${force})...`);
  const result = await ensureSeededDataset(force);
  console.log('Seed completed:', result);
  process.exit(0);
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
