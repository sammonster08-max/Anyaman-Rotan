import { Capacitor } from "@capacitor/core";
import { Filesystem, Directory } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { jsPDF } from "jspdf";
import { getPeriodBounds, summarizeTransactions } from "./calculations.js";
import {
  clearAllData, currentStock, dashboardSummary, exportBackup, getProviders,
  initializeDatabase, listModels, recordCompletion, recordDeposit,
  recordIncoming, restoreBackup, saveModel, setModelActive, stockForModel,
  transactionsForReport
} from "./database.js";

const $ = (id) => document.getElementById(id);
const formatter = new Intl.NumberFormat("id-ID");
const rupiah = (value) => `Rp${formatter.format(Number(value) || 0)}`;
let models = [];
let currentReport = null;
let toastTimer;

function showToast(message, isError = false) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.toggle("error", isError);
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 3200);
}

function showPage(name) {
  document.querySelectorAll(".page").forEach((page) => page.classList.toggle("active", page.id === name));
  document.querySelectorAll(".tab").forEach((tab) => tab.classList.toggle("active", tab.dataset.page === name));
  if (name === "dashboard") refreshDashboard();
  if (name === "model") refreshModels();
  if (name === "laporan") refreshReport();
}

function localDate(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDate(value, includeTime = true) {
  if (!value) return "-";
  const date = new Date(value);
  return new Intl.DateTimeFormat("id-ID", includeTime
    ? { dateStyle: "medium", timeStyle: "short" }
    : { dateStyle: "medium" }).format(date);
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function optionsMarkup(items, placeholder) {
  return `<option value="">${escapeHtml(placeholder)}</option>${items.map((item) =>
    `<option value="${item.id}">${escapeHtml(item.name)} · ${rupiah(item.price)}</option>`
  ).join("")}`;
}

async function refreshSelects() {
  models = await listModels(true);
  const activeModels = models.filter((model) => Number(model.active) === 1);
  for (const id of ["mMasuk", "mSelesai", "mSetor"]) {
    const select = $(id);
    const previous = select.value;
    select.innerHTML = optionsMarkup(activeModels, activeModels.length ? "Pilih model" : "Tambahkan model terlebih dahulu");
    if (activeModels.some((model) => String(model.id) === previous)) select.value = previous;
  }
  const filter = $("filterModel");
  const oldFilter = filter.value;
  filter.innerHTML = `<option value="">Semua model</option>${models.map((model) =>
    `<option value="${model.id}">${escapeHtml(model.name)}${Number(model.active) ? "" : " (nonaktif)"}</option>`
  ).join("")}`;
  if (models.some((model) => String(model.id) === oldFilter)) filter.value = oldFilter;
  const providers = await getProviders();
  const providerFilter = $("filterProvider");
  const oldProvider = providerFilter.value;
  providerFilter.innerHTML = `<option value="">Semua pemberi pekerjaan</option>${providers.map((provider) =>
    `<option value="${escapeHtml(provider.name)}">${escapeHtml(provider.name)}</option>`
  ).join("")}`;
  if (providers.some((provider) => provider.name === oldProvider)) providerFilter.value = oldProvider;
  await updateStockHints();
}

async function updateStockHints() {
  const selections = [
    ["mSelesai", "sisaKerja", "belum dikerjakan"],
    ["mSetor", "sisaSetorHint", "selesai, belum disetor"]
  ];
  for (const [selectId, hintId, label] of selections) {
    const modelId = $(selectId).value;
    const hint = $(hintId);
    if (!modelId) { hint.textContent = ""; continue; }
    const stock = await stockForModel(modelId);
    const count = selectId === "mSelesai" ? stock.not_started : stock.ready_to_deposit;
    hint.textContent = `${formatter.format(count)} buah ${label}.`;
  }
}

async function refreshDashboard() {
  const summary = await dashboardSummary();
  $("sMasuk").textContent = formatter.format(summary.incoming);
  $("sSelesaiTotal").textContent = formatter.format(summary.completed);
  $("sBelum").textContent = formatter.format(summary.not_started);
  $("sSetor").textContent = formatter.format(summary.deposited);
  $("sSisaSetor").textContent = formatter.format(summary.ready_to_deposit);
  $("sUang").textContent = rupiah(summary.revenue);
  $("todayLabel").textContent = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium" }).format(new Date());
  const recent = await transactionsForReport({});
  $("recent").innerHTML = recent.length ? recent.slice(0, 5).map((transaction) => transactionMarkup(transaction)).join("") : "Belum ada aktivitas. Catat barang masuk untuk memulai.";
  $("recent").classList.toggle("empty-state", !recent.length);
}

function transactionLabel(type) {
  return ({ in: "Barang masuk", complete: "Pekerjaan selesai", deposit: "Barang disetor" })[type] ?? type;
}

function transactionMarkup(transaction) {
  const quantity = Number(transaction.report_quantity ?? transaction.quantity);
  const amount = transaction.type === "deposit" ? ` · ${rupiah(quantity * transaction.unit_price)}` : "";
  const provider = transaction.provider ? ` · ${escapeHtml(transaction.provider)}` : "";
  return `<article class="history-item"><div class="history-top"><span class="history-type">${transactionLabel(transaction.type)}</span><span class="history-date">${formatDate(transaction.created_at)}</span></div><div class="history-detail"><b>${formatter.format(quantity)} buah ${escapeHtml(transaction.model_name)}</b>${amount}${provider}</div>${transaction.note ? `<div class="history-note">${escapeHtml(transaction.note)}</div>` : ""}</article>`;
}

async function refreshModels() {
  await refreshSelects();
  const list = $("models");
  if (!models.length) {
    list.className = "list empty-state";
    list.textContent = "Belum ada model. Tambahkan model dan harga jasa terlebih dahulu.";
    return;
  }
  list.className = "list";
  list.innerHTML = models.map((model) => `<article class="item"><div class="item-main"><div><b>${escapeHtml(model.name)} ${Number(model.active) ? "" : '<span class="pill">Nonaktif</span>'}</b><div class="item-meta">${rupiah(model.price)} per buah · Masuk ${formatter.format(model.total_in)} · Selesai ${formatter.format(model.total_done)} · Disetor ${formatter.format(model.total_deposited)}</div></div></div><div class="item-actions"><button class="small-button" data-action="history" data-id="${model.id}">Riwayat</button><button class="small-button muted-button" data-action="edit" data-id="${model.id}">Edit</button><button class="small-button ${Number(model.active) ? "delete-button" : ""}" data-action="toggle" data-id="${model.id}">${Number(model.active) ? "Nonaktifkan" : "Aktifkan"}</button></div></article>`).join("");
}

async function refreshReport() {
  try {
    const bounds = getPeriodBounds($("periode").value, new Date(), $("dateFrom").value, $("dateTo").value);
    const modelId = $("filterModel").value;
    const provider = $("filterProvider").value;
    const filters = { start: bounds.start, end: bounds.end, modelId, provider };
    const [transactions, stock] = await Promise.all([
      transactionsForReport(filters),
      currentStock({ modelId, provider })
    ]);
    const totals = summarizeTransactions(transactions);
    currentReport = { bounds, filters, transactions, stock, totals };
    $("reportResult").innerHTML = `<p class="report-title">${escapeHtml(bounds.title)}${modelId ? ` · ${escapeHtml(models.find((m) => String(m.id) === modelId)?.name ?? "")}` : ""}${provider ? ` · ${escapeHtml(provider)}` : ""}</p>
      <div class="summaryline"><span>Barang masuk (periode)</span><b>${formatter.format(totals.in)} buah</b></div>
      <div class="summaryline"><span>Barang selesai (periode)</span><b>${formatter.format(totals.complete)} buah</b></div>
      <div class="summaryline"><span>Barang disetor (periode)</span><b>${formatter.format(totals.deposit)} buah</b></div>
      <div class="summaryline"><span>Nilai jasa setoran (periode)</span><b>${rupiah(totals.revenue)}</b></div>
      <div class="summaryline"><span>Sisa belum dikerjakan (saat ini)</span><b>${formatter.format(stock.not_started)} buah</b></div>
      <div class="summaryline"><span>Selesai, belum disetor (saat ini)</span><b>${formatter.format(stock.ready_to_deposit)} buah</b></div>`;
    $("history").innerHTML = transactions.length ? transactions.map(transactionMarkup).join("") : "Tidak ada transaksi untuk filter ini.";
    $("history").classList.toggle("empty-state", !transactions.length);
  } catch (error) {
    showToast(error.message, true);
  }
}

function reportText(report = currentReport) {
  if (!report) throw new Error("Tampilkan laporan terlebih dahulu.");
  const modelName = report.filters.modelId ? models.find((m) => String(m.id) === report.filters.modelId)?.name : "";
  return [
    "LAPORAN ANYAMAN ROTAN",
    report.bounds.title,
    modelName ? `Model: ${modelName}` : "",
    report.filters.provider ? `Pemberi pekerjaan: ${report.filters.provider}` : "",
    "",
    `Barang masuk: ${formatter.format(report.totals.in)} buah`,
    `Barang selesai: ${formatter.format(report.totals.complete)} buah`,
    `Barang disetor: ${formatter.format(report.totals.deposit)} buah`,
    `Sisa belum dikerjakan saat ini: ${formatter.format(report.stock.not_started)} buah`,
    `Selesai, belum disetor saat ini: ${formatter.format(report.stock.ready_to_deposit)} buah`,
    `Nilai jasa setoran: ${rupiah(report.totals.revenue)}`,
    "",
    ...report.transactions.map((transaction) =>
      `${formatDate(transaction.created_at)} · ${transactionLabel(transaction.type)} · ${transaction.report_quantity ?? transaction.quantity} ${transaction.model_name}${transaction.provider ? ` · ${transaction.provider}` : ""}${transaction.type === "deposit" ? ` · ${rupiah((transaction.report_quantity ?? transaction.quantity) * transaction.unit_price)}` : ""}`)
  ].filter(Boolean).join("\n");
}

function downloadBlob(name, blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function saveOrShareFile(filename, data, mimeType, shareText = "") {
  if (!Capacitor.isNativePlatform()) {
    downloadBlob(filename, new Blob([data], { type: mimeType }));
    return;
  }
  const result = await Filesystem.writeFile({
    path: filename,
    data,
    directory: Directory.Cache,
    recursive: true
  });
  await Share.share({
    title: filename,
    text: shareText,
    files: [result.uri],
    dialogTitle: "Simpan atau bagikan file"
  });
}

function csvCell(value) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

async function exportCsv() {
  if (!currentReport) throw new Error("Tampilkan laporan terlebih dahulu.");
  const rows = [
    ["Jenis transaksi", "Tanggal dan waktu", "Model", "Pemberi pekerjaan", "Jumlah", "Harga jasa per buah (Rp)", "Nilai jasa (Rp)", "Catatan"],
    ...currentReport.transactions.map((transaction) => [
      transactionLabel(transaction.type), formatDate(transaction.created_at), transaction.model_name, transaction.provider,
      transaction.report_quantity ?? transaction.quantity, transaction.unit_price,
      transaction.type === "deposit" ? (transaction.report_quantity ?? transaction.quantity) * transaction.unit_price : 0, transaction.note
    ])
  ];
  const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
  await saveOrShareFile(`Laporan-Anyaman-Rotan-${localDate()}.csv`, csv, "text/csv;charset=utf-8", "Laporan produksi Anyaman Rotan");
}

async function exportPdf() {
  if (!currentReport) throw new Error("Tampilkan laporan terlebih dahulu.");
  const report = currentReport;
  const pdf = new jsPDF();
  pdf.setFontSize(18);
  pdf.text("Laporan Anyaman Rotan", 15, 20);
  pdf.setFontSize(11);
  pdf.text(report.bounds.title, 15, 29);
  let y = 41;
  const lines = [
    `Barang masuk (periode): ${formatter.format(report.totals.in)} buah`,
    `Barang selesai (periode): ${formatter.format(report.totals.complete)} buah`,
    `Barang disetor (periode): ${formatter.format(report.totals.deposit)} buah`,
    `Nilai jasa setoran: ${rupiah(report.totals.revenue)}`,
    `Sisa belum dikerjakan: ${formatter.format(report.stock.not_started)} buah`,
    `Selesai, belum disetor: ${formatter.format(report.stock.ready_to_deposit)} buah`,
    "", "RIWAYAT TRANSAKSI"
  ];
  for (const line of lines) { pdf.text(line, 15, y); y += 7; }
  for (const transaction of report.transactions) {
    const quantity = transaction.report_quantity ?? transaction.quantity;
    const text = `${formatDate(transaction.created_at)} | ${transactionLabel(transaction.type)} | ${quantity} ${transaction.model_name}${transaction.provider ? ` | ${transaction.provider}` : ""}${transaction.type === "deposit" ? ` | ${rupiah(quantity * transaction.unit_price)}` : ""}`;
    const wrapped = pdf.splitTextToSize(text, 180);
    if (y + wrapped.length * 6 > 280) { pdf.addPage(); y = 18; }
    pdf.text(wrapped, 15, y);
    y += wrapped.length * 6 + 2;
  }
  const base64 = pdf.output("datauristring").split(",")[1];
  await saveOrShareFile(`Laporan-Anyaman-Rotan-${localDate()}.pdf`, base64, "application/pdf", "Laporan produksi Anyaman Rotan");
}

async function createBackup() {
  const data = await exportBackup();
  const json = JSON.stringify(data.export ?? data, null, 2);
  await saveOrShareFile(`Cadangan-Anyaman-Rotan-${localDate()}.json`, json, "application/json", "Cadangan data Anyaman Rotan");
  showToast("File cadangan siap disimpan atau dibagikan.");
}

async function restoreFromFile(file) {
  if (!file) return;
  if (!window.confirm("Pemulihan akan mengganti seluruh data saat ini. Lanjutkan?")) return;
  const content = await file.text();
  await restoreBackup(content);
  await refreshSelects();
  await refreshDashboard();
  await refreshModels();
  await refreshReport();
  showToast("Cadangan berhasil dipulihkan.");
}

function bindEvents() {
  document.querySelectorAll(".tab").forEach((tab) => tab.addEventListener("click", () => showPage(tab.dataset.page)));
  document.querySelectorAll("[data-go]").forEach((button) => button.addEventListener("click", () => showPage(button.dataset.go)));
  $("mSelesai").addEventListener("change", updateStockHints);
  $("mSetor").addEventListener("change", updateStockHints);
  $("periode").addEventListener("change", () => {
    $("dateRange").classList.toggle("hidden", $("periode").value !== "rentang");
    refreshReport();
  });
  $("filterModel").addEventListener("change", refreshReport);
  $("filterProvider").addEventListener("change", refreshReport);
  $("refreshReport").addEventListener("click", refreshReport);
  $("dateFrom").addEventListener("change", refreshReport);
  $("dateTo").addEventListener("change", refreshReport);
  $("formMasuk").addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      await recordIncoming({ modelId: $("mMasuk").value, quantity: $("jMasuk").value, provider: $("pMasuk").value, note: $("cMasuk").value });
      event.target.reset();
      await refreshAll();
      showToast("Barang masuk berhasil dicatat.");
    } catch (error) { showToast(error.message, true); }
  });
  $("formSelesai").addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      await recordCompletion({ modelId: $("mSelesai").value, quantity: $("jSelesai").value });
      event.target.reset();
      await refreshAll();
      showToast("Pekerjaan selesai berhasil dicatat.");
    } catch (error) { showToast(error.message, true); }
  });
  $("formSetor").addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      await recordDeposit({ modelId: $("mSetor").value, quantity: $("jSetor").value });
      event.target.reset();
      await refreshAll();
      showToast("Setoran berhasil dicatat.");
    } catch (error) { showToast(error.message, true); }
  });
  $("formModel").addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      const id = $("modelId").value;
      await saveModel({ id, name: $("namaModel").value, price: $("hargaModel").value });
      resetModelForm();
      await refreshAll();
      showToast(id ? "Model berhasil diperbarui." : "Model berhasil ditambahkan.");
    } catch (error) { showToast(error.message, true); }
  });
  $("cancelModelEdit").addEventListener("click", resetModelForm);
  $("models").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const model = models.find((entry) => String(entry.id) === button.dataset.id);
    if (!model) return;
    try {
      if (button.dataset.action === "edit") {
        $("modelId").value = model.id;
        $("namaModel").value = model.name;
        $("hargaModel").value = model.price;
        $("modelFormTitle").textContent = "Ubah model";
        $("saveModel").textContent = "Simpan perubahan";
        $("cancelModelEdit").classList.remove("hidden");
        $("namaModel").focus();
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else if (button.dataset.action === "toggle") {
        const active = Number(model.active) === 1;
        if (!window.confirm(`${active ? "Nonaktifkan" : "Aktifkan"} model "${model.name}"? Catatan lama tetap tersimpan.`)) return;
        await setModelActive(model.id, !active);
        await refreshAll();
        showToast(`Model berhasil ${active ? "dinonaktifkan" : "diaktifkan"}.`);
      } else if (button.dataset.action === "history") {
        $("filterModel").value = String(model.id);
        $("periode").value = "semua";
        showPage("laporan");
      }
    } catch (error) { showToast(error.message, true); }
  });
  $("share").addEventListener("click", async () => {
    try {
      const text = reportText();
      if (Capacitor.isNativePlatform()) await Share.share({ title: "Laporan Anyaman Rotan", text, dialogTitle: "Bagikan laporan" });
      else if (navigator.share) await navigator.share({ title: "Laporan Anyaman Rotan", text });
      else await navigator.clipboard.writeText(text);
    } catch (error) {
      if (error.name !== "AbortError") showToast(error.message || "Laporan tidak dapat dibagikan.", true);
    }
  });
  $("pdf").addEventListener("click", () => exportPdf().catch((error) => showToast(error.message, true)));
  $("csv").addEventListener("click", () => exportCsv().catch((error) => showToast(error.message, true)));
  $("backup").addEventListener("click", () => createBackup().catch((error) => showToast(`Cadangan gagal dibuat: ${error.message}`, true)));
  $("restore").addEventListener("click", () => $("restoreFile").click());
  $("restoreFile").addEventListener("change", async (event) => {
    try { await restoreFromFile(event.target.files[0]); } catch (error) { showToast(error.message, true); }
    event.target.value = "";
  });
  $("clearData").addEventListener("click", async () => {
    if (!window.confirm("Hapus semua model dan catatan produksi dari HP ini? Tindakan ini tidak dapat dibatalkan.")) return;
    if (!window.confirm("Pastikan Anda sudah membuat cadangan bila diperlukan. Hapus semua data sekarang?")) return;
    try {
      await clearAllData();
      resetModelForm();
      await refreshAll();
      showToast("Semua data berhasil dihapus.");
    } catch (error) { showToast(error.message, true); }
  });
}

function resetModelForm() {
  $("formModel").reset();
  $("modelId").value = "";
  $("modelFormTitle").textContent = "Tambah model";
  $("saveModel").textContent = "Tambah model";
  $("cancelModelEdit").classList.add("hidden");
}

async function refreshAll() {
  await refreshSelects();
  await refreshDashboard();
  await refreshModels();
  await refreshReport();
}

async function start() {
  bindEvents();
  $("dateFrom").value = localDate();
  $("dateTo").value = localDate();
  try {
    await initializeDatabase();
    await refreshAll();
  } catch (error) {
    showToast(error.message || "Database tidak dapat dibuka.", true);
    document.querySelector("main").insertAdjacentHTML("afterbegin", `<div class="panel" role="alert"><b>Database belum tersedia</b><p>${escapeHtml(error.message)}</p></div>`);
  }
}

start();
