import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildOrderCustomerTipSummarySql,
  buildShopTipStatsSql,
} from '../../../career/career-service/career-helpers.js';
import { buildOrderCustomerTipSubquery } from './cv-tip.helpers.js';

test('buildOrderCustomerTipSummarySql and buildShopTipStatsSql aggregate per order_service_id before summing per order', () => {
  const tipSummarySql = buildOrderCustomerTipSummarySql("'2026-11-01 00:00:00'", "'2026-12-01 00:00:00'");
  assert.match(tipSummarySql, /GROUP BY st_svc\.order_id, COALESCE\(st_svc\.order_service_id, 0\)/);
  assert.match(tipSummarySql, /SUM\(svc\.svc_customer_tip\) AS customer_tip/);
  assert.match(tipSummarySql, /GROUP BY svc\.order_id/);

  const shopStatsSql = buildShopTipStatsSql("'2026-11-01 00:00:00'", "'2026-12-01 00:00:00'");
  assert.match(shopStatsSql, /GROUP BY st_svc\.order_id, COALESCE\(st_svc\.order_service_id, 0\)/);
  assert.match(shopStatsSql, /SUM\(svc\.svc_customer_tip\) AS customer_tip/);
});

test('buildOrderCustomerTipSubquery aggregates per order_service_id before summing customer_tip_100 per order', () => {
  const subquerySql = buildOrderCustomerTipSubquery(
    'JOIN filtered_orders tip_orders ON tip_orders.orderId = st_svc.order_id',
    'WHERE st_svc.is_academy = 0'
  );
  assert.match(subquerySql, /JOIN filtered_orders tip_orders ON tip_orders\.orderId = st_svc\.order_id/);
  assert.match(subquerySql, /WHERE st_svc\.is_academy = 0/);
  assert.match(subquerySql, /GROUP BY st_svc\.order_id, COALESCE\(st_svc\.order_service_id, 0\)/);
  assert.match(subquerySql, /SUM\(svc\.svc_customer_tip\) AS customer_tip_100/);
  assert.match(subquerySql, /GROUP BY svc\.order_id/);
});
