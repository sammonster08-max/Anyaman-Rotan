export function positiveQuantity(value) {
  const quantity = Number(value);
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    throw new Error("Masukkan jumlah barang berupa bilangan bulat lebih dari nol.");
  }
  return quantity;
}

export function allocateLotsByAge(lots, quantity, stage) {
  let remaining = positiveQuantity(quantity);
  const allocations = [];
  for (const lot of lots) {
    if (!remaining) break;
    const available = Number(lot.available);
    if (!Number.isSafeInteger(available) || available <= 0) continue;
    const assigned = Math.min(remaining, available);
    allocations.push({ lotId: lot.id, quantity: assigned });
    remaining -= assigned;
  }
  if (remaining > 0) {
    throw new Error(stage === "complete"
      ? "Jumlah selesai melebihi barang yang belum dikerjakan."
      : "Jumlah setor melebihi barang selesai yang belum disetor.");
  }
  return allocations;
}

export function summarizeTransactions(transactions) {
  const summary = { in: 0, complete: 0, deposit: 0, revenue: 0 };
  for (const transaction of transactions) {
    const quantity = Number(transaction.report_quantity ?? transaction.quantity);
    summary[transaction.type] += quantity;
    if (transaction.type === "deposit") {
      summary.revenue += quantity * Number(transaction.unit_price);
    }
  }
  return summary;
}

export function getPeriodBounds(mode, now = new Date(), from = "", to = "") {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let end = new Date(start);
  let title = "Semua tanggal";
  if (mode === "hari") {
    end.setDate(end.getDate() + 1);
    title = "Hari ini";
  } else if (mode === "minggu") {
    start.setDate(start.getDate() - 6);
    end.setDate(end.getDate() + 1);
    title = "7 hari terakhir";
  } else if (mode === "bulan") {
    start.setDate(1);
    end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    title = new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric" }).format(now);
  } else if (mode === "rentang") {
    if (from && to && from > to) throw new Error("Tanggal awal tidak boleh melewati tanggal akhir.");
    if (!from) {
      if (!to) return { start: null, end: null, title: "Semua tanggal" };
      end = new Date(`${to}T00:00:00`);
      end.setDate(end.getDate() + 1);
      return { start: null, end: end.toISOString(), title: `Sampai ${to}` };
    }
    start.setTime(new Date(`${from}T00:00:00`).getTime());
    if (to) {
      end = new Date(`${to}T00:00:00`);
      end.setDate(end.getDate() + 1);
    } else end = null;
    title = `${from || "Awal"} – ${to || "Sekarang"}`;
  } else {
    return { start: null, end: null, title };
  }
  return { start: start.toISOString(), end: end?.toISOString() ?? null, title };
}
