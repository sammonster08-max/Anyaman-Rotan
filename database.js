import { Capacitor } from "@capacitor/core";
import { CapacitorSQLite, SQLiteConnection } from "@capacitor-community/sqlite";
import { allocateLotsByAge, positiveQuantity } from "./calculations.js";

const DB_NAME = "anyaman_rotan";
const sqlite = new SQLiteConnection(CapacitorSQLite);
let db;
let transactionOpen = false;

const schema = `
CREATE TABLE IF NOT EXISTS models (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  price INTEGER NOT NULL CHECK(price >= 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL CHECK(type IN ('in','complete','deposit')),
  model_id INTEGER NOT NULL,
  model_name TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT '',
  quantity INTEGER NOT NULL CHECK(quantity > 0),
  unit_price INTEGER NOT NULL CHECK(unit_price >= 0),
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS lots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  in_transaction_id INTEGER NOT NULL UNIQUE,
  model_id INTEGER NOT NULL,
  model_name TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT '',
  quantity_in INTEGER NOT NULL CHECK(quantity_in > 0),
  quantity_done INTEGER NOT NULL DEFAULT 0 CHECK(quantity_done >= 0 AND quantity_done <= quantity_in),
  quantity_deposited INTEGER NOT NULL DEFAULT 0 CHECK(quantity_deposited >= 0 AND quantity_deposited <= quantity_done),
  unit_price INTEGER NOT NULL CHECK(unit_price >= 0),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS allocations (
  transaction_id INTEGER NOT NULL,
  lot_id INTEGER NOT NULL,
  quantity INTEGER NOT NULL CHECK(quantity > 0),
  PRIMARY KEY(transaction_id, lot_id)
);
CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions(created_at);
CREATE INDEX IF NOT EXISTS idx_transactions_model ON transactions(model_id);
CREATE INDEX IF NOT EXISTS idx_lots_model ON lots(model_id, created_at, id);
`;

function now() {
  return new Date().toISOString();
}

function nonNegativePrice(value) {
  const price = Number(value);
  if (!Number.isSafeInteger(price) || price < 0) {
    throw new Error("Harga jasa harus berupa bilangan bulat nol atau lebih.");
  }
  return price;
}

async function query(sql, values = []) {
  const result = await db.query(sql, values);
  return result.values ?? [];
}

async function run(sql, values = []) {
  return db.run(sql, values, transactionOpen);
}

async function inTransaction(action) {
  await db.beginTransaction();
  transactionOpen = true;
  try {
    const result = await action();
    await db.commitTransaction();
    return result;
  } catch (error) {
    try {
      await db.rollbackTransaction();
    } catch (rollbackError) {
      throw new Error(`${error.message} (Pembatalan transaksi database juga gagal: ${rollbackError.message})`);
    }
    throw error;
  } finally {
    transactionOpen = false;
  }
}

async function getActiveModel(id) {
  const rows = await query("SELECT * FROM models WHERE id = ? AND active = 1", [Number(id)]);
  if (!rows.length) throw new Error("Model tidak tersedia. Pilih model yang masih aktif.");
  return rows[0];
}

export async function initializeDatabase() {
  if (!Capacitor.isNativePlatform()) {
    throw new Error("Database SQLite tersedia di aplikasi Android. Pasang APK Anyaman Rotan untuk menggunakan aplikasi.");
  }
  if (!db) {
    db = await sqlite.createConnection(DB_NAME, false, "no-encryption", 1, false);
    await db.open();
    await db.execute(schema);
  }
  return db;
}

export async function listModels(includeInactive = true) {
  const activeClause = includeInactive ? "" : "WHERE active = 1";
  return query(`SELECT m.*,
    COALESCE((SELECT SUM(quantity_in) FROM lots l WHERE l.model_id=m.id),0) AS total_in,
    COALESCE((SELECT SUM(quantity_done) FROM lots l WHERE l.model_id=m.id),0) AS total_done,
    COALESCE((SELECT SUM(quantity_deposited) FROM lots l WHERE l.model_id=m.id),0) AS total_deposited
    FROM models m ${activeClause} ORDER BY m.active DESC, m.name COLLATE NOCASE`);
}

export async function saveModel({ id, name, price }) {
  const cleanName = String(name ?? "").trim();
  if (!cleanName) throw new Error("Nama model harus diisi.");
  if (cleanName.length > 100) throw new Error("Nama model maksimal 100 karakter.");
  const cleanPrice = nonNegativePrice(price);
  try {
    if (id) {
      await run("UPDATE models SET name=?, price=? WHERE id=?", [cleanName, cleanPrice, Number(id)]);
    } else {
      await run("INSERT INTO models(name,price,active,created_at) VALUES(?,?,1,?)", [cleanName, cleanPrice, now()]);
    }
  } catch (error) {
    if (String(error.message).toLowerCase().includes("unique")) {
      throw new Error("Nama model tersebut sudah digunakan.");
    }
    throw error;
  }
}

export async function setModelActive(id, active) {
  await run("UPDATE models SET active=? WHERE id=?", [active ? 1 : 0, Number(id)]);
}

export async function recordIncoming({ modelId, quantity, provider, note }) {
  const model = await getActiveModel(modelId);
  const count = positiveQuantity(quantity);
  const giver = String(provider ?? "").trim().slice(0, 100);
  const memo = String(note ?? "").trim().slice(0, 500);
  const createdAt = now();
  await inTransaction(async () => {
    const result = await run("INSERT INTO transactions(type,model_id,model_name,provider,quantity,unit_price,note,created_at) VALUES('in',?,?,?,?,?,?,?)",
      [model.id, model.name, giver, count, model.price, memo, createdAt]);
    await run("INSERT INTO lots(in_transaction_id,model_id,model_name,provider,quantity_in,unit_price,created_at) VALUES(?,?,?,?,?,?,?)",
      [result.changes.lastId, model.id, model.name, giver, count, model.price, createdAt]);
  });
}

async function allocateFifo(modelId, quantity, stage) {
  const remainingField = stage === "complete" ? "(quantity_in - quantity_done)" : "(quantity_done - quantity_deposited)";
  const updateField = stage === "complete" ? "quantity_done" : "quantity_deposited";
  const rows = await query(`SELECT id, ${remainingField} AS available FROM lots WHERE model_id=? AND ${remainingField}>0 ORDER BY created_at,id`, [Number(modelId)]);
  return { allocations: allocateLotsByAge(rows, quantity, stage), updateField };
}

export async function recordCompletion({ modelId, quantity, note = "" }) {
  const model = await getActiveModel(modelId);
  const count = positiveQuantity(quantity);
  const { allocations, updateField } = await allocateFifo(model.id, count, "complete");
  const createdAt = now();
  await inTransaction(async () => {
    const result = await run("INSERT INTO transactions(type,model_id,model_name,quantity,unit_price,note,created_at) VALUES('complete',?,?,?,?,?,?)",
      [model.id, model.name, count, model.price, String(note).trim().slice(0, 500), createdAt]);
    for (const allocation of allocations) {
      await run(`UPDATE lots SET ${updateField}=${updateField}+? WHERE id=?`, [allocation.quantity, allocation.lotId]);
      await run("INSERT INTO allocations(transaction_id,lot_id,quantity) VALUES(?,?,?)", [result.changes.lastId, allocation.lotId, allocation.quantity]);
    }
  });
}

export async function recordDeposit({ modelId, quantity, note = "" }) {
  const model = await getActiveModel(modelId);
  const count = positiveQuantity(quantity);
  const { allocations, updateField } = await allocateFifo(model.id, count, "deposit");
  const createdAt = now();
  await inTransaction(async () => {
    const result = await run("INSERT INTO transactions(type,model_id,model_name,quantity,unit_price,note,created_at) VALUES('deposit',?,?,?,?,?,?)",
      [model.id, model.name, count, model.price, String(note).trim().slice(0, 500), createdAt]);
    for (const allocation of allocations) {
      await run(`UPDATE lots SET ${updateField}=${updateField}+? WHERE id=?`, [allocation.quantity, allocation.lotId]);
      await run("INSERT INTO allocations(transaction_id,lot_id,quantity) VALUES(?,?,?)", [result.changes.lastId, allocation.lotId, allocation.quantity]);
    }
  });
}

export async function dashboardSummary() {
  const [stockRows, moneyRows] = await Promise.all([
    query(`SELECT COALESCE(SUM(quantity_in),0) AS incoming,
      COALESCE(SUM(quantity_done),0) AS completed,
      COALESCE(SUM(quantity_in-quantity_done),0) AS not_started,
      COALESCE(SUM(quantity_deposited),0) AS deposited,
      COALESCE(SUM(quantity_done-quantity_deposited),0) AS ready_to_deposit FROM lots`),
    query("SELECT COALESCE(SUM(quantity*unit_price),0) AS revenue FROM transactions WHERE type='deposit'")
  ]);
  return { ...stockRows[0], revenue: moneyRows[0].revenue };
}

export async function stockForModel(modelId) {
  const rows = await query(`SELECT COALESCE(SUM(quantity_in-quantity_done),0) AS not_started,
    COALESCE(SUM(quantity_done-quantity_deposited),0) AS ready_to_deposit
    FROM lots WHERE model_id=?`, [Number(modelId)]);
  return rows[0];
}

export async function getProviders() {
  return query("SELECT DISTINCT provider AS name FROM lots WHERE TRIM(provider)<>'' ORDER BY provider COLLATE NOCASE");
}

export async function transactionsForReport({ start, end, modelId, provider }) {
  const conditions = [];
  const values = [];
  const reportQuantity = provider
    ? "CASE WHEN t.type='in' THEN t.quantity ELSE COALESCE(SUM(CASE WHEN l.provider=? THEN a.quantity ELSE 0 END),0) END"
    : "CASE WHEN t.type='in' THEN t.quantity ELSE COALESCE(SUM(a.quantity),0) END";
  if (provider) values.push(provider);
  if (start) { conditions.push("t.created_at>=?"); values.push(start); }
  if (end) { conditions.push("t.created_at<?"); values.push(end); }
  if (modelId) { conditions.push("t.model_id=?"); values.push(Number(modelId)); }
  if (provider) {
    conditions.push(`( (t.type='in' AND t.provider=?) OR (t.type!='in' AND EXISTS (
      SELECT 1 FROM allocations af JOIN lots lf ON lf.id=af.lot_id
      WHERE af.transaction_id=t.id AND lf.provider=?
    )))`);
    values.push(provider, provider);
  }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  return query(`SELECT t.*, ${reportQuantity} AS report_quantity
    FROM transactions t
    LEFT JOIN allocations a ON a.transaction_id=t.id
    LEFT JOIN lots l ON l.id=a.lot_id
    ${where} GROUP BY t.id ORDER BY t.created_at DESC,t.id DESC`, values);
}

export async function currentStock({ modelId, provider }) {
  const conditions = [];
  const values = [];
  if (modelId) { conditions.push("model_id=?"); values.push(Number(modelId)); }
  if (provider) { conditions.push("provider=?"); values.push(provider); }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const rows = await query(`SELECT COALESCE(SUM(quantity_in),0) AS incoming,
    COALESCE(SUM(quantity_done),0) AS completed,
    COALESCE(SUM(quantity_in-quantity_done),0) AS not_started,
    COALESCE(SUM(quantity_deposited),0) AS deposited,
    COALESCE(SUM(quantity_done-quantity_deposited),0) AS ready_to_deposit FROM lots ${where}`, values);
  return rows[0];
}

export async function modelHistory(modelId) {
  return query("SELECT * FROM transactions WHERE model_id=? ORDER BY created_at DESC,id DESC LIMIT 100", [Number(modelId)]);
}

export async function exportBackup() {
  return db.exportToJson("full");
}

export async function restoreBackup(jsonText) {
  let backup;
  try { backup = JSON.parse(jsonText); } catch { throw new Error("File cadangan bukan JSON yang valid."); }
  if (!backup || backup.database !== DB_NAME || !Array.isArray(backup.tables)) {
    throw new Error("File ini bukan cadangan database Anyaman Rotan.");
  }
  const valid = await sqlite.isJsonValid(JSON.stringify(backup));
  if (!valid.result) throw new Error("Isi file cadangan tidak valid.");
  backup.overwrite = true;
  await sqlite.closeConnection(DB_NAME, false);
  db = undefined;
  try {
    await sqlite.importFromJson(JSON.stringify(backup));
    await initializeDatabase();
  } catch (error) {
    try {
      await initializeDatabase();
    } catch (recoveryError) {
      throw new Error(`Pemulihan gagal: ${error.message}. Database juga gagal dibuka kembali: ${recoveryError.message}`);
    }
    throw new Error(`Pemulihan cadangan gagal: ${error.message}`);
  }
}

export async function clearAllData() {
  await inTransaction(async () => {
    await run("DELETE FROM allocations");
    await run("DELETE FROM lots");
    await run("DELETE FROM transactions");
    await run("DELETE FROM models");
  });
}
