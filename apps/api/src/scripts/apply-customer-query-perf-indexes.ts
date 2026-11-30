import dotenv from 'dotenv';
import path from 'path';
import { createLegacyIndexClient, ensureLegacyIndexesSafely } from './lib/apply-legacy-indexes.js';

dotenv.config({ path: path.join(__dirname, '../../.env') });

const customerQueryIndexes = [
  {
    name: 'idx_usb_user_created_expiry',
    table: 'user_service_balance',
    columns: ['user_id', 'date_created', 'date_expired'],
  },
  {
    name: 'idx_usbt_balance_created_id',
    table: 'user_service_balance_transaction',
    columns: ['user_service_balance_id', 'date_created', 'id'],
  },
  { name: 'idx_order_service_combo_order_total', table: 'order_service_combo', columns: ['order_id', 'total_price'] },
  { name: 'idx_order_service_order', table: 'order_service', columns: ['order_id'] },
] as const;

async function main() {
  const legacy = createLegacyIndexClient();

  try {
    await ensureLegacyIndexesSafely(legacy, customerQueryIndexes);
  } finally {
    await legacy.$disconnect();
  }
}

main().catch((error) => {
  console.error('Failed to apply customer-query legacy indexes:', error);
  process.exitCode = 1;
});
