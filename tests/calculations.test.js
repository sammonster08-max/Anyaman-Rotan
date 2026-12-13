import test from "node:test";
import assert from "node:assert/strict";
import {
  allocateLotsByAge, getPeriodBounds, positiveQuantity, summarizeTransactions
} from "../calculations.js";

test("quantities must be positive whole numbers", () => {
  assert.equal(positiveQuantity("4"), 4);
  for (const invalid of ["0", "-1", "1.5", "", "abc"]) {
    assert.throws(() => positiveQuantity(invalid), /bilangan bulat lebih dari nol/);
  }
});

test("completion and deposit allocate stock oldest-first and reject shortages", () => {
  const lots = [
    { id: 11, available: 2 },
    { id: 12, available: 5 }
  ];
  assert.deepEqual(allocateLotsByAge(lots, 4, "complete"), [
    { lotId: 11, quantity: 2 }, { lotId: 12, quantity: 2 }
  ]);
  assert.deepEqual(allocateLotsByAge(lots, 5, "deposit"), [
    { lotId: 11, quantity: 2 }, { lotId: 12, quantity: 3 }
  ]);
  assert.throws(() => allocateLotsByAge(lots, 8, "complete"), /melebihi barang yang belum dikerjakan/);
  assert.throws(() => allocateLotsByAge(lots, 8, "deposit"), /melebihi barang selesai yang belum disetor/);
});

test("service revenue uses the price snapshot on each deposit", () => {
  const total = summarizeTransactions([
    { type: "in", quantity: 10, unit_price: 10000 },
    { type: "complete", quantity: 7, unit_price: 12000 },
    { type: "deposit", quantity: 3, unit_price: 10000 },
    { type: "deposit", quantity: 2, unit_price: 12000 }
  ]);
  assert.deepEqual(total, { in: 10, complete: 7, deposit: 5, revenue: 54000 });
});

test("filtered report totals use provider-allocated quantities", () => {
  const total = summarizeTransactions([
    { type: "in", quantity: 5 },
    { type: "complete", quantity: 5, report_quantity: 2 },
    { type: "deposit", quantity: 4, report_quantity: 1, unit_price: 15000 }
  ]);
  assert.deepEqual(total, { in: 5, complete: 2, deposit: 1, revenue: 15000 });
});

test("daily, weekly, monthly, and custom reports use inclusive local dates", () => {
  const now = new Date(2026, 0, 3, 14, 30);
  const daily = getPeriodBounds("hari", now);
  assert.equal(daily.start, new Date(2026, 0, 3).toISOString());
  assert.equal(daily.end, new Date(2026, 0, 4).toISOString());

  const weekly = getPeriodBounds("minggu", now);
  assert.equal(weekly.start, new Date(2025, 11, 28).toISOString());
  assert.equal(weekly.end, new Date(2026, 0, 4).toISOString());

  const monthly = getPeriodBounds("bulan", now);
  assert.equal(monthly.start, new Date(2026, 0, 1).toISOString());
  assert.equal(monthly.end, new Date(2026, 1, 1).toISOString());

  const custom = getPeriodBounds("rentang", now, "2025-12-30", "2026-01-02");
  assert.equal(custom.start, new Date(2025, 11, 30).toISOString());
  assert.equal(custom.end, new Date(2026, 0, 3).toISOString());
  const throughDate = getPeriodBounds("rentang", now, "", "2026-01-02");
  assert.equal(throughDate.start, null);
  assert.equal(throughDate.end, new Date(2026, 0, 3).toISOString());
  assert.throws(() => getPeriodBounds("rentang", now, "2026-01-03", "2026-01-01"), /Tanggal awal/);
});
