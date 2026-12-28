"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import type { PenjahitComputedRow, PenjahitPayrollSummarySheet } from "@/lib/payroll-penjahit";
import type { PayrollEmployeeOption } from "@/lib/payroll-admin";

type PeriodOption = { month: number; year: number; label: string };

type Props = {
  sheet: PenjahitPayrollSummarySheet | null;
  periodOptions: PeriodOption[];
  employeeOptions: PayrollEmployeeOption[];
};

type FormState = {
  employeeId: string;
  overrideGajiPokok: string;
  gajiPerDay: string;
  tunjanganJabatan: string;
  uangMakan: string;
  uangKerajinan: string;
  bpjs: string;
  bonusPerforma: string;
  potonganLainLain: string;
  overrideMasuk: string;
  overrideLembur: string;
  overrideIzin: string;
  overrideSakit: string;
  overrideSakitTanpaSurat: string;
  overrideSetengahHari: string;
  overrideKontrak: string;
  overridePinjaman: string;
};

type DialogState =
  | { open: false }
  | { open: true; mode: "add" }
  | { open: true; mode: "edit"; row: PenjahitComputedRow };

function formatRupiah(value: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

function formatNum(value: number) {
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format(value);
}

function digitsOnly(v: string) {
  return v.replace(/[^\d]/g, "");
}

function formatNumericInput(v: string) {
  const d = digitsOnly(v);
  return d ? Number(d).toLocaleString("id-ID") : "";
}

function parseNumber(v: string) {
  const d = digitsOnly(v);
  return d ? Number(d) : 0;
}

function emptyForm(employeeId = ""): FormState {
  return {
    employeeId,
    overrideGajiPokok: "",
    gajiPerDay: "",
    tunjanganJabatan: "",
    uangMakan: "",
    uangKerajinan: "",
    bpjs: "",
    bonusPerforma: "",
    potonganLainLain: "",
    overrideMasuk: "",
    overrideLembur: "",
    overrideIzin: "",
    overrideSakit: "",
    overrideSakitTanpaSurat: "",
    overrideSetengahHari: "",
    overrideKontrak: "",
    overridePinjaman: "",
  };
}

function formFromRow(row: PenjahitComputedRow): FormState {
  const fv = (n: number) => (n > 0 ? formatNumericInput(String(n)) : "");
  const fo = (n: number | null) => (n !== null ? formatNumericInput(String(n)) : "");
  return {
    employeeId: String(row.employeeId),
    overrideGajiPokok: fo(row.inputOverrideGajiPokok),
    gajiPerDay: fv(row.inputGajiPerDay),
    tunjanganJabatan: fv(row.inputTunjanganJabatan),
    uangMakan: fv(row.inputUangMakan),
    uangKerajinan: fv(row.inputUangKerajinan),
    bpjs: fv(row.inputBpjs),
    bonusPerforma: fv(row.inputBonusPerforma),
    potonganLainLain: fo(row.inputPotonganLainLain),
    overrideMasuk: fo(row.inputOverrideMasuk),
    overrideLembur: fo(row.inputOverrideLembur),
    overrideIzin: fo(row.inputOverrideIzin),
    overrideSakit: fo(row.inputOverrideSakit),
    overrideSakitTanpaSurat: fo(row.inputOverrideSakitTanpaSurat),
    overrideSetengahHari: fo(row.inputOverrideSetengahHari),
    overrideKontrak: fo(row.inputOverrideKontrak),
    overridePinjaman: fo(row.inputOverridePinjaman),
  };
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-[13px] font-semibold text-[#466668]">{label}</span>
      {children}
    </label>
  );
}

const inputCls =
  "h-11 w-full rounded-xl border border-[#d5e9ea] bg-white px-4 text-sm text-[#173033] outline-none placeholder:text-[#87a6a8] focus:border-[#19d7df] focus:shadow-[0_0_0_3px_rgba(25,215,223,0.16)]";

const thBase =
  "px-3 py-2.5 text-[10px] font-semibold uppercase tracking-wide text-[#7a6059] whitespace-nowrap border border-[#ede0d8] bg-[#fff5f0]";
const thSticky = `${thBase} sticky left-0 z-20`;
const thGroup =
  "px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-[#5a3028] bg-[#fde8df] border border-[#ede0d8] text-center";
const thYellow =
  "px-3 py-2.5 text-[10px] font-semibold uppercase tracking-wide text-[#7a6030] whitespace-nowrap border border-[#ede8b0] bg-[#fef9c3]";
const thYellowGroup =
  "px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-[#7a6030] bg-[#fef08a] border border-[#ede8b0] text-center";
const tdBase = "px-3 py-2.5 text-xs text-[#2d1b18] whitespace-nowrap border-b border-r border-[#f1e5de]";
const tdSticky = `${tdBase} sticky left-0 z-10 bg-white`;
const tdNum = `${tdBase} text-right tabular-nums`;
const tdRed = `${tdNum} text-red-600`;
const tdYellow = `${tdNum} bg-[#fefce8]`;
const tdYellowBold = `${tdNum} bg-[#fef08a] font-semibold`;
const tdGreen = `${tdNum} bg-[#f0fdf4] font-semibold`;

export default function AdminPenjahitPayrollSummary({ sheet, employeeOptions }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [dialog, setDialog] = useState<DialogState>({ open: false });
  const [form, setForm] = useState<FormState>(emptyForm());
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [dendaEditRow, setDendaEditRow] = useState<PenjahitComputedRow | null>(null);
  const [dendaValue, setDendaValue] = useState("");
  const [isDendaPending, startDendaTransition] = useTransition();
  const [dendaMessage, setDendaMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [kerajinanEditRow, setKerajinanEditRow] = useState<PenjahitComputedRow | null>(null);
  const [kerajinanValue, setKerajinanValue] = useState("");
  const [isKerajinanPending, startKerajinanTransition] = useTransition();
  const [kerajinanMessage, setKerajinanMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [pencairanEditRow, setPencairanEditRow] = useState<PenjahitComputedRow | null>(null);
  const [pencairanM1, setPencairanM1] = useState("");
  const [pencairanM2, setPencairanM2] = useState("");
  const [pencairanM3, setPencairanM3] = useState("");
  const [isPencairanPending, startPencairanTransition] = useTransition();
  const [pencairanMessage, setPencairanMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  function handlePeriodChange(e: React.ChangeEvent<HTMLInputElement>) {
    // input type="month" -> value "YYYY-MM"
    const [year, month] = e.target.value.split("-").map(Number);
    const params = new URLSearchParams(searchParams.toString());
    if (month && year) {
      params.set("month", String(month));
      params.set("year", String(year));
    } else {
      params.delete("month");
      params.delete("year");
    }
    router.push(`/admin/payroll-summary/penjahit?${params.toString()}`);
  }

  function openAdd() {
    setForm(emptyForm());
    setError(null);
    setDialog({ open: true, mode: "add" });
  }

  function openEdit(row: PenjahitComputedRow) {
    setForm(formFromRow(row));
    setError(null);
    setDialog({ open: true, mode: "edit", row });
  }

  function closeDialog() {
    setDialog({ open: false });
  }

  function setField(key: keyof FormState, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const employeeId =
      dialog.open && dialog.mode === "edit" ? dialog.row.employeeId : Number(form.employeeId);
    if (!employeeId || !sheet) return;

    const body = {
      action: "save_payroll",
      month: sheet.periodMonth,
      year: sheet.periodYear,
      employeeId,
      overrideGajiPokok: form.overrideGajiPokok !== "" ? parseNumber(form.overrideGajiPokok) : null,
      gajiPerDay: parseNumber(form.gajiPerDay),
      tunjanganJabatan: parseNumber(form.tunjanganJabatan),
      uangMakan: parseNumber(form.uangMakan),
      subsidi: 0,
      uangKerajinan: parseNumber(form.uangKerajinan),
      bpjs: parseNumber(form.bpjs),
      bonusPerforma: parseNumber(form.bonusPerforma),
      insentif: 0,
      uangTransport: 0,
      kendaraan: 0,
      perjalananDinasReimburse: 0,
      overrideMasuk: form.overrideMasuk !== "" ? parseNumber(form.overrideMasuk) : null,
      overrideLembur: form.overrideLembur !== "" ? parseNumber(form.overrideLembur) : null,
      overrideIzin: form.overrideIzin !== "" ? parseNumber(form.overrideIzin) : null,
      overrideSakit: form.overrideSakit !== "" ? parseNumber(form.overrideSakit) : null,
      overrideSakitTanpaSurat: form.overrideSakitTanpaSurat !== "" ? parseNumber(form.overrideSakitTanpaSurat) : null,
      overrideSetengahHari: form.overrideSetengahHari !== "" ? parseNumber(form.overrideSetengahHari) : null,
      overrideKontrak: form.overrideKontrak !== "" ? parseNumber(form.overrideKontrak) : null,
      overridePinjaman: form.overridePinjaman !== "" ? parseNumber(form.overridePinjaman) : null,
      overridePinjamanPribadi: form.potonganLainLain !== "" ? parseNumber(form.potonganLainLain) : null,
    };

    startTransition(async () => {
      try {
        const res = await fetch("/api/admin/payroll-summary", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = (await res.json()) as { message: string };
        if (!res.ok) {
          setError(data.message ?? "Gagal menyimpan.");
          return;
        }
        closeDialog();
        router.refresh();
      } catch {
        setError("Terjadi kesalahan jaringan.");
      }
    });
  }

  function openDendaEdit(row: PenjahitComputedRow) {
    setDendaEditRow(row);
    setDendaValue(row.potonganDenda > 0 ? formatNumericInput(String(Math.round(row.potonganDenda))) : "");
    setDendaMessage(null);
  }

  function openKerajinanEdit(row: PenjahitComputedRow) {
    setKerajinanEditRow(row);
    setKerajinanValue(row.kerajinanEarned > 0 ? formatNumericInput(String(Math.round(row.kerajinanEarned))) : "");
    setKerajinanMessage(null);
  }

  function submitKerajinanOverride(reset: boolean) {
    if (!kerajinanEditRow || !sheet) return;
    const body = {
      action: "save_kerajinan_penjahit",
      employeeId: kerajinanEditRow.employeeId,
      month: sheet.periodMonth,
      year: sheet.periodYear,
      kerajinan: reset ? "" : String(parseNumber(kerajinanValue)),
    };
    startKerajinanTransition(async () => {
      try {
        const res = await fetch("/api/admin/payroll-summary", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = (await res.json()) as { message?: string };
        if (!res.ok) {
          setKerajinanMessage({ type: "error", text: data.message ?? "Gagal menyimpan kerajinan." });
          return;
        }
        setKerajinanEditRow(null);
        router.refresh();
      } catch {
        setKerajinanMessage({ type: "error", text: "Terjadi kesalahan jaringan." });
      }
    });
  }

  function submitDendaOverride(reset: boolean) {
    if (!dendaEditRow || !sheet) return;
    const body = {
      action: "save_denda_penjahit",
      employeeId: dendaEditRow.employeeId,
      month: sheet.periodMonth,
      year: sheet.periodYear,
      denda: reset ? "" : String(parseNumber(dendaValue)),
    };
    startDendaTransition(async () => {
      try {
        const res = await fetch("/api/admin/payroll-summary", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = (await res.json()) as { message?: string };
        if (!res.ok) {
          setDendaMessage({ type: "error", text: data.message ?? "Gagal menyimpan denda." });
          return;
        }
        setDendaEditRow(null);
        router.refresh();
      } catch {
        setDendaMessage({ type: "error", text: "Terjadi kesalahan jaringan." });
      }
    });
  }

  function openPencairanEdit(row: PenjahitComputedRow) {
    setPencairanEditRow(row);
    const p = row.pencairan;
    setPencairanM1(p ? formatNumericInput(String(Math.round(Math.max(0, p.minggu1)))) : "");
    setPencairanM2(p ? formatNumericInput(String(Math.round(Math.max(0, p.minggu2)))) : "");
    setPencairanM3(p ? formatNumericInput(String(Math.round(Math.max(0, p.minggu3)))) : "");
    setPencairanMessage(null);
  }

  function submitPencairanOverride(reset: boolean) {
    if (!pencairanEditRow || !sheet) return;
    const body = reset
      ? {
          action: "save_pencairan_penjahit",
          employeeId: pencairanEditRow.employeeId,
          month: sheet.periodMonth,
          year: sheet.periodYear,
          reset: true,
        }
      : {
          action: "save_pencairan_penjahit",
          employeeId: pencairanEditRow.employeeId,
          month: sheet.periodMonth,
          year: sheet.periodYear,
          minggu1: String(parseNumber(pencairanM1)),
          minggu2: String(parseNumber(pencairanM2)),
          minggu3: String(parseNumber(pencairanM3)),
        };
    startPencairanTransition(async () => {
      try {
        const res = await fetch("/api/admin/payroll-summary", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = (await res.json()) as { message?: string };
        if (!res.ok) {
          setPencairanMessage({ type: "error", text: data.message ?? "Gagal menyimpan pencairan." });
          return;
        }
        setPencairanEditRow(null);
        router.refresh();
      } catch {
        setPencairanMessage({ type: "error", text: "Terjadi kesalahan jaringan." });
      }
    });
  }

  async function handleDownloadPdf() {
    if (isExportingPdf || !sheet || sheet.rows.length === 0) return;
    setIsExportingPdf(true);
    try {
      const { default: jsPDF } = await import("jspdf");
      const { default: autoTable } = await import("jspdf-autotable");

      const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
      const rp0 = (n: number) => (n > 0 ? formatRupiah(n) : "-");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(14);
      doc.text("Rekap Payroll Penjahit", 14, 15);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.text(`Periode: ${sheet.periodLabel}`, 14, 22);
      doc.text(`Total penjahit: ${sheet.rows.length}`, 14, 27.5);

      autoTable(doc, {
        startY: 32,
        head: [
          [
            { content: "No", rowSpan: 2 },
            { content: "Nama", rowSpan: 2 },
            { content: "Hari Kerja", rowSpan: 2 },
            { content: "Masuk", rowSpan: 2 },
            { content: "Lembur", colSpan: 2 },
            { content: "Izin", rowSpan: 2 },
            { content: "Sakit", rowSpan: 2 },
            { content: "Sakit Tanpa Surat", rowSpan: 2 },
            { content: "Setengah Hari", colSpan: 2 },
            { content: "Telat", colSpan: 2 },
            { content: "Total Potongan", colSpan: 5 },
            { content: "Pengembalian Kontrak", rowSpan: 2 },
            { content: "Penerimaan Bersih", rowSpan: 2 },
          ],
          [
            "Jam",
            "Bonus",
            "Count",
            "Potongan",
            "Count",
            "Potongan",
            "Denda",
            "Kontrak",
            "Pinjaman",
            "Lain-Lain",
            "Total",
          ],
        ],
        body: sheet.rows.map((row, index) => {
          const totalPotongan =
            row.potonganDenda + row.potonganKontrak + row.potonganPinjaman + row.potonganLainLain;
          return [
            index + 1,
            (row.nama || "").toUpperCase(),
            row.hariKerja,
            row.masuk,
            formatNum(row.lemburJam),
            rp0(row.bonusLembur),
            row.izin,
            row.sakit,
            row.sakitTanpaSurat,
            row.setengahHari,
            rp0(row.potonganSetengahHari),
            row.telat,
            rp0(row.potonganTelat),
            rp0(row.potonganDenda),
            rp0(row.potonganKontrak),
            rp0(row.potonganPinjaman),
            rp0(row.potonganLainLain),
            rp0(totalPotongan),
            rp0(row.contractReturn),
            formatRupiah(Math.max(0, row.penerimaanBersih)),
          ];
        }),
        theme: "grid",
        styles: { fontSize: 7, cellPadding: 1.6, halign: "right", valign: "middle", lineColor: [237, 224, 216] },
        headStyles: { fillColor: [143, 29, 34], textColor: [255, 255, 255], fontStyle: "bold", halign: "center", valign: "middle" },
        alternateRowStyles: { fillColor: [255, 250, 247] },
        columnStyles: {
          0: { halign: "center", cellWidth: 8 },
          1: { halign: "left", cellWidth: 34 },
          2: { halign: "center" },
          3: { halign: "center" },
          4: { halign: "center" },
          6: { halign: "center" },
          7: { halign: "center" },
          8: { halign: "center" },
          9: { halign: "center" },
          11: { halign: "center" },
        },
      });

      const month = String(sheet.periodMonth).padStart(2, "0");
      doc.save(`REKAP-PAYROLL-PENJAHIT-${sheet.periodYear}-${month}.pdf`);
    } catch (error) {
      console.error("PDF export failed:", error);
    } finally {
      setIsExportingPdf(false);
    }
  }

  const existingIds = new Set(sheet?.rows.map((r) => r.employeeId) ?? []);
  const availableEmployeeOptions = employeeOptions.filter((e) => !existingIds.has(e.employeeId));

  const currentPeriodValue = sheet
    ? `${sheet.periodYear}-${String(sheet.periodMonth).padStart(2, "0")}`
    : "";
  const dialogTitle =
    dialog.open && dialog.mode === "edit"
      ? `Edit Payroll — ${dialog.row.nama}`
      : "Tambah Payroll Penjahit";

  const totalNetAll = sheet?.rows.reduce((s, r) => s + r.penerimaanBersih, 0) ?? 0;
  const mingguanCount = sheet?.rows.filter((r) => r.tipePayroll === "mingguan").length ?? 0;
  const bulananCount = sheet?.rows.filter((r) => r.tipePayroll === "bulanan").length ?? 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="rounded-[32px] border border-[#ead7ce] bg-[linear-gradient(180deg,#fffdfc_0%,#fff6f2_100%)] shadow-[0_20px_60px_rgba(96,45,34,0.08)]">
        <div className="flex flex-col gap-4 border-b border-[#eddad1] px-6 py-6 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="inline-flex rounded-full border border-[#f0d8d1] bg-white/90 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.26em] text-[#a16f63]">
              Rekap Penjahit
            </div>
            <h3 className="mt-4 text-2xl font-semibold tracking-[-0.04em] text-[#241716]">
              {sheet ? sheet.periodLabel : "Belum ada data"}
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="month"
              value={currentPeriodValue}
              onChange={handlePeriodChange}
              className="h-10 rounded-xl border border-[#ead7ce] bg-white px-3 text-sm text-[#2d1b18] outline-none focus:border-[#c8716d]"
            />
            {sheet && sheet.rows.length > 0 ? (
              <button
                onClick={handleDownloadPdf}
                disabled={isExportingPdf}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#ead7ce] bg-white px-4 text-sm font-semibold text-[#8f1d22] hover:bg-[#fff2ec] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 3v12" />
                  <path d="m7 10 5 5 5-5" />
                  <path d="M5 21h14" />
                </svg>
                {isExportingPdf ? "Membuat PDF..." : "Download PDF"}
              </button>
            ) : null}
            <button
              onClick={openAdd}
              className="h-10 rounded-xl bg-[#8f1d22] px-5 text-sm font-semibold text-white hover:bg-[#7a1a1e] active:bg-[#6a1519]"
            >
              + Tambah Payroll
            </button>
          </div>
        </div>

        {sheet && sheet.rows.length > 0 && (
          <div className="grid grid-cols-2 gap-4 px-6 py-4 md:grid-cols-4">
            {[
              { label: "Total Penjahit", value: sheet.rows.length.toString() },
              { label: "Mingguan", value: mingguanCount.toString() },
              { label: "Bulanan", value: bulananCount.toString() },
              { label: "Total Penerimaan Bersih", value: formatRupiah(totalNetAll) },
            ].map((stat) => (
              <div key={stat.label} className="rounded-2xl border border-[#ead7ce] bg-white px-5 py-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#a16f63]">{stat.label}</p>
                <p className="mt-2 text-xl font-semibold text-[#241716]">{stat.value}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Empty state */}
      {!sheet || sheet.rows.length === 0 ? (
        <div className="rounded-[32px] border border-[#ead7ce] bg-white px-6 py-20 text-center shadow-sm">
          <p className="text-base font-semibold text-[#3b2723]">Belum ada data penjahit</p>
          <p className="mt-2 text-sm text-[#8a6f68]">
            Tidak ada data payroll penjahit pada periode ini.
          </p>
        </div>
      ) : (
        /* Main table */
        <section className="overflow-hidden rounded-[32px] border border-[#ead7ce] bg-white shadow-[0_8px_32px_rgba(96,45,34,0.06)]">
          <div className="overflow-auto max-h-[calc(100vh-260px)]">
            <table className="border-collapse text-left" style={{ minWidth: "3600px" }}>
              <thead className="sticky top-0 z-20">
                {/* Row 1 — group labels */}
                <tr>
                  <th className={thBase} rowSpan={2}>No</th>
                  <th className={thSticky} rowSpan={2}>Nama</th>
                  <th className={thBase} rowSpan={2}>Jabatan</th>
                  <th className={thBase} rowSpan={2}>Divisi / Sub</th>
                  <th className={thBase} rowSpan={2}>Pembagian Rekapan</th>
                  <th className={thBase} rowSpan={2}>Departemen</th>
                  <th className={thBase} rowSpan={2}>Bank</th>
                  <th className={thBase} rowSpan={2}>No Rekening</th>
                  {/* Nominal Tetap */}
                  <th className={thGroup} colSpan={6}>Nominal Tetap</th>
                  {/* individual cols */}
                  <th className={thBase} rowSpan={2}>Bonus Performa</th>
                  <th className={thBase} rowSpan={2}>Hari Kerja</th>
                  <th className={thBase} rowSpan={2}>Masuk</th>
                  <th className={thBase} rowSpan={2}>Total Gaji Pokok</th>
                  <th className={thBase} rowSpan={2}>Uang Absensi</th>
                  <th className={thBase} rowSpan={2}>Kerajinan</th>
                  <th className={thGroup} colSpan={2}>Lembur</th>
                  <th className={thBase} rowSpan={2}>Izin</th>
                  <th className={thBase} rowSpan={2}>Sakit</th>
                  <th className={thBase} rowSpan={2}>Sakit Tanpa Surat</th>
                  <th className={thGroup} colSpan={2}>Setengah Hari</th>
                  <th className={thGroup} colSpan={2}>Telat</th>
                  <th
                    className="px-3 py-2.5 text-[10px] font-semibold uppercase tracking-wide text-[#7a6030] whitespace-nowrap border border-[#ede8b0] bg-[#fefce8]"
                    rowSpan={2}
                  >
                    Total Gaji Sblm Potongan
                  </th>
                  <th className={thBase} rowSpan={2}>Total Gaji</th>
                  <th className={thGroup} colSpan={6}>Potongan</th>
                  <th className={thGroup} colSpan={5}>Total Potongan</th>
                  <th
                    className="px-3 py-2.5 text-[10px] font-semibold uppercase tracking-wide text-white whitespace-nowrap border border-[#86efac] bg-[#16a34a]"
                    rowSpan={2}
                  >
                    Pengembalian Kontrak
                  </th>
                  <th
                    className="px-3 py-2.5 text-[10px] font-semibold uppercase tracking-wide text-[#14532d] whitespace-nowrap border border-[#bbf7d0] bg-[#dcfce7]"
                    rowSpan={2}
                  >
                    Penerimaan Bersih
                  </th>
                  <th className={thYellowGroup} colSpan={4}>Pencairan</th>
                  <th className={thBase} rowSpan={2}>Aksi</th>
                </tr>
                {/* Row 2 — sub-labels */}
                <tr>
                  {/* Nominal Tetap */}
                  <th className={thBase}>Gaji Pokok</th>
                  <th className={thBase}>Gaji/Hari</th>
                  <th className={thBase}>Tunjangan Jabatan</th>
                  <th className={thBase}>Uang Absensi/Hari</th>
                  <th className={thBase}>Uang Kerajinan</th>
                  <th className={thBase}>BPJS</th>
                  {/* Lembur */}
                  <th className={thBase}>Jam</th>
                  <th className={thBase}>Bonus</th>
                  {/* Setengah Hari */}
                  <th className={thBase}>Count</th>
                  <th className={thBase}>Potongan</th>
                  {/* Telat */}
                  <th className={thBase}>Count</th>
                  <th className={thBase}>Potongan</th>
                  {/* Potongan */}
                  <th className={thBase}>Kontrak</th>
                  <th className={thBase}>Pinj 1 (Tgl 8)</th>
                  <th className={thBase}>Pinj 2 (Tgl 16)</th>
                  <th className={thYellow}>Pinj 3 (Tgl 25)</th>
                  <th className={thBase}>Pinj 4 (Tgl 1)</th>
                  <th className={thBase}>Lain-Lain</th>
                  {/* Total Potongan */}
                  <th className={thBase}>Denda</th>
                  <th className={thBase}>Kontrak</th>
                  <th className={thBase}>Pinjaman</th>
                  <th className={thBase}>Lain-Lain</th>
                  <th className={thBase}>Total</th>
                  {/* Pencairan */}
                  <th className={thYellow}>Minggu 1 (Tgl 8)</th>
                  <th className={thYellow}>Minggu 2 (Tgl 16)</th>
                  <th
                    className="px-3 py-2.5 text-[10px] font-semibold uppercase tracking-wide text-[#7a6030] whitespace-nowrap border border-[#ede8b0] bg-[#fef08a]"
                  >
                    Minggu 3 (Tgl 25)
                  </th>
                  <th className={thYellow}>Minggu 4 (Tgl 1)</th>
                </tr>
              </thead>
              <tbody>
                {sheet.rows.map((row, index) => {
                  const isMingguan = row.tipePayroll === "mingguan";
                  const totalPotongan =
                    row.potonganDenda + row.potonganKontrak + row.potonganPinjaman + row.potonganLainLain;
                  const pinj = row.cicilanPerMinggu;

                  return (
                    <tr key={row.payrollId} className="hover:bg-[#fffaf7]">
                      {/* Employee info */}
                      <td className={tdBase + " text-[#a16f63]"}>{index + 1}</td>
                      <td className={tdSticky + " font-medium uppercase max-w-[160px] truncate"}>{row.nama}</td>
                      <td className={tdBase}>{row.jabatan}</td>
                      <td className={tdBase}>
                        {row.divisi}
                        {row.subDivisi ? ` / ${row.subDivisi}` : ""}
                      </td>
                      <td className={tdBase}>{row.pembagianRekapan || "-"}</td>
                      <td className={tdBase}>{row.departemen}</td>
                      <td className={tdBase + " uppercase"}>{row.bank}</td>
                      <td className={tdBase}>{row.noRekening}</td>

                      {/* Nominal Tetap */}
                      <td className={tdNum}>{formatRupiah(row.gajiPokokMonthly)}</td>
                      <td className={tdNum}>{formatRupiah(row.gajiPokokPerHari)}</td>
                      <td className={tdNum}>{formatRupiah(row.tunjanganJabatan)}</td>
                      <td className={tdNum}>{formatRupiah(row.uangAbsensiPerHari)}</td>
                      <td className={tdNum}>{formatRupiah(row.uangKerajinanNominal)}</td>
                      <td className={tdNum}>{formatRupiah(row.bpjs)}</td>

                      {/* Bonus Performa */}
                      <td className={tdNum}>{formatRupiah(row.bonusPerforma)}</td>
                      {/* Hari Kerja */}
                      <td className={tdNum}>{row.hariKerja}</td>
                      {/* Masuk */}
                      <td className={tdNum}>{row.masuk}</td>
                      {/* Total Gaji Pokok */}
                      <td className={tdNum}>{formatRupiah(row.totalGajiPokok)}</td>
                      {/* Uang Absensi */}
                      <td className={tdNum}>{formatRupiah(row.uangAbsensiTotal)}</td>
                      {/* Kerajinan — klik untuk edit (override periode ini) */}
                      <td className={`${tdBase} text-right p-0`}>
                        <button
                          type="button"
                          onClick={() => openKerajinanEdit(row)}
                          title="Klik untuk edit kerajinan (hanya periode ini)"
                          className={`inline-flex w-full items-center justify-end gap-1 px-3 py-2.5 tabular-nums transition hover:bg-[#fff2ec] ${row.inputOverrideKerajinan !== null ? "font-semibold text-[#0d7f86] underline decoration-dotted underline-offset-2" : "text-[#2d1b18]"}`}
                        >
                          {row.kerajinanEarned > 0 ? formatRupiah(row.kerajinanEarned) : "-"}
                          {row.inputOverrideKerajinan !== null ? <span className="text-[10px]">✎</span> : null}
                        </button>
                      </td>
                      {/* Lembur */}
                      <td className={tdNum}>{formatNum(row.lemburJam)}</td>
                      <td className={tdNum}>{row.bonusLembur > 0 ? formatRupiah(row.bonusLembur) : "-"}</td>
                      {/* Izin */}
                      <td className={tdNum}>{row.izin}</td>
                      {/* Sakit */}
                      <td className={tdNum}>{row.sakit}</td>
                      {/* Sakit Tanpa Surat */}
                      <td className={tdNum}>{row.sakitTanpaSurat}</td>
                      {/* Setengah Hari */}
                      <td className={tdNum}>{row.setengahHari}</td>
                      <td className={tdRed}>{row.potonganSetengahHari > 0 ? formatRupiah(row.potonganSetengahHari) : "-"}</td>
                      {/* Telat */}
                      <td className={tdNum}>{row.telat}</td>
                      <td className={tdRed}>{row.potonganTelat > 0 ? formatRupiah(row.potonganTelat) : "-"}</td>

                      {/* Total Gaji Sebelum Potongan */}
                      <td className={tdYellow}>{formatRupiah(row.totalGajiSebelumPotongan)}</td>
                      {/* Total Gaji */}
                      <td className={tdNum}>{formatRupiah(row.totalGaji)}</td>

                      {/* Potongan */}
                      <td className={tdRed}>{row.potonganKontrak > 0 ? formatRupiah(row.potonganKontrak) : "-"}</td>
                      {/* Pinj 1,2,3,4 — for mingguan each = cicilanPerMinggu; for bulanan show "-" */}
                      <td className={tdRed}>{isMingguan && pinj > 0 ? formatRupiah(pinj) : "-"}</td>
                      <td className={tdRed}>{isMingguan && pinj > 0 ? formatRupiah(pinj) : "-"}</td>
                      <td className={`${tdRed} bg-[#fefce8]`}>{isMingguan && pinj > 0 ? formatRupiah(pinj) : "-"}</td>
                      <td className={tdRed}>
                        {isMingguan
                          ? pinj > 0 ? formatRupiah(pinj) : "-"
                          : row.potonganPinjaman > 0 ? formatRupiah(row.potonganPinjaman) : "-"}
                      </td>
                      <td className={tdRed}>{row.potonganLainLain > 0 ? formatRupiah(row.potonganLainLain) : "-"}</td>

                      {/* Total Potongan */}
                      <td className={`${tdBase} text-right p-0`}>
                        <button
                          type="button"
                          onClick={() => openDendaEdit(row)}
                          title="Klik untuk edit denda (hanya periode ini)"
                          className={`inline-flex w-full items-center justify-end gap-1 px-3 py-2.5 tabular-nums transition hover:bg-[#fff2ec] ${row.inputOverrideDenda !== null ? "font-semibold text-[#0d7f86] underline decoration-dotted underline-offset-2" : "text-red-600"}`}
                        >
                          {row.potonganDenda > 0 ? formatRupiah(row.potonganDenda) : "-"}
                          {row.inputOverrideDenda !== null ? <span className="text-[10px]">✎</span> : null}
                        </button>
                      </td>
                      <td className={tdRed}>{row.potonganKontrak > 0 ? formatRupiah(row.potonganKontrak) : "-"}</td>
                      <td className={tdRed}>{row.potonganPinjaman > 0 ? formatRupiah(row.potonganPinjaman) : "-"}</td>
                      <td className={tdRed}>{row.potonganLainLain > 0 ? formatRupiah(row.potonganLainLain) : "-"}</td>
                      <td className={tdRed + " font-semibold"}>{totalPotongan > 0 ? formatRupiah(totalPotongan) : "-"}</td>

                      {/* Pengembalian Kontrak */}
                      <td className={`${tdNum} font-semibold text-[#16a34a]`}>{row.contractReturn > 0 ? formatRupiah(row.contractReturn) : "-"}</td>
                      {/* Penerimaan Bersih */}
                      <td className={tdGreen}>{formatRupiah(Math.max(0, row.penerimaanBersih))}</td>

                      {/* Pencairan — Minggu 1-3 bisa diedit (override periode ini); Minggu 4 otomatis = sisa */}
                      {isMingguan && row.pencairan ? (
                        <>
                          <td className={`${tdBase} text-right p-0`}>
                            <button
                              type="button"
                              onClick={() => openPencairanEdit(row)}
                              title="Klik untuk edit pencairan mingguan (hanya periode ini). Minggu 4 otomatis = sisa."
                              className={`inline-flex w-full items-center justify-end gap-1 px-3 py-2.5 tabular-nums transition hover:bg-[#fff2ec] ${row.inputOverridePencairanMinggu1 !== null ? "font-semibold text-[#0d7f86] underline decoration-dotted underline-offset-2" : "text-[#2d1b18]"}`}
                            >
                              {formatRupiah(Math.max(0, row.pencairan.minggu1))}
                              {row.inputOverridePencairanMinggu1 !== null ? <span className="text-[10px]">✎</span> : null}
                            </button>
                          </td>
                          <td className={`${tdBase} text-right p-0`}>
                            <button
                              type="button"
                              onClick={() => openPencairanEdit(row)}
                              title="Klik untuk edit pencairan mingguan (hanya periode ini). Minggu 4 otomatis = sisa."
                              className={`inline-flex w-full items-center justify-end gap-1 px-3 py-2.5 tabular-nums transition hover:bg-[#fff2ec] ${row.inputOverridePencairanMinggu2 !== null ? "font-semibold text-[#0d7f86] underline decoration-dotted underline-offset-2" : "text-[#2d1b18]"}`}
                            >
                              {formatRupiah(Math.max(0, row.pencairan.minggu2))}
                              {row.inputOverridePencairanMinggu2 !== null ? <span className="text-[10px]">✎</span> : null}
                            </button>
                          </td>
                          <td className={`${tdBase} text-right p-0 bg-[#fefce8]`}>
                            <button
                              type="button"
                              onClick={() => openPencairanEdit(row)}
                              title="Klik untuk edit pencairan mingguan (hanya periode ini). Minggu 4 otomatis = sisa."
                              className={`inline-flex w-full items-center justify-end gap-1 px-3 py-2.5 font-semibold tabular-nums transition hover:bg-[#fff2ec] ${row.inputOverridePencairanMinggu3 !== null ? "text-[#0d7f86] underline decoration-dotted underline-offset-2" : "text-[#2d1b18]"}`}
                            >
                              {formatRupiah(Math.max(0, row.pencairan.minggu3))}
                              {row.inputOverridePencairanMinggu3 !== null ? <span className="text-[10px]">✎</span> : null}
                            </button>
                          </td>
                          <td className={row.pencairan.minggu4 < 0 ? `${tdBase} text-right font-semibold text-red-600` : tdYellow}>
                            {formatRupiah(row.pencairan.minggu4)}
                          </td>
                        </>
                      ) : (
                        <td
                          className={`${tdBase} text-center font-medium text-[#a16f63]`}
                          colSpan={4}
                        >
                          TIDAK ADA
                        </td>
                      )}

                      {/* Aksi */}
                      <td className={tdBase}>
                        <button
                          onClick={() => openEdit(row)}
                          className="rounded-lg border border-[#ead7ce] bg-white px-3 py-1.5 text-xs font-medium text-[#8f1d22] hover:bg-[#fff2ec] active:bg-[#fde8df]"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Dialog */}
      {dialog.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-xl rounded-3xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#eddad1] px-6 py-5">
              <h3 className="text-lg font-semibold text-[#241716]">{dialogTitle}</h3>
              <button
                onClick={closeDialog}
                className="rounded-full p-2 text-[#a16f63] hover:bg-[#fff2ec]"
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={handleSubmit}
              className="max-h-[75vh] space-y-4 overflow-y-auto px-6 py-5"
            >
              {error && (
                <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {error}
                </p>
              )}

              {dialog.mode === "add" && (
                <Field label="Karyawan">
                  <select
                    required
                    value={form.employeeId}
                    onChange={(e) => setField("employeeId", e.target.value)}
                    className={inputCls + " appearance-none"}
                  >
                    <option value="">Pilih karyawan penjahit...</option>
                    {availableEmployeeOptions.map((emp) => (
                      <option key={emp.employeeId} value={emp.employeeId}>
                        {emp.name.toUpperCase()}
                      </option>
                    ))}
                  </select>
                </Field>
              )}

              <p className="pt-1 text-[11px] font-bold uppercase tracking-widest text-[#a16f63]">
                Nominal Tetap
              </p>
              <Field label="Gaji Pokok (Bulanan)">
                <input
                  className={inputCls}
                  inputMode="numeric"
                  placeholder="0"
                  value={form.overrideGajiPokok}
                  onChange={(e) => setField("overrideGajiPokok", formatNumericInput(e.target.value))}
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Gaji Pokok/Hari">
                  <input
                    className={inputCls}
                    inputMode="numeric"
                    placeholder="0"
                    value={form.gajiPerDay}
                    onChange={(e) => setField("gajiPerDay", formatNumericInput(e.target.value))}
                  />
                </Field>
                <Field label="Tunjangan Jabatan">
                  <input
                    className={inputCls}
                    inputMode="numeric"
                    placeholder="0"
                    value={form.tunjanganJabatan}
                    onChange={(e) =>
                      setField("tunjanganJabatan", formatNumericInput(e.target.value))
                    }
                  />
                </Field>
                <Field label="Uang Absensi/Hari">
                  <input
                    className={inputCls}
                    inputMode="numeric"
                    placeholder="0"
                    value={form.uangMakan}
                    onChange={(e) => setField("uangMakan", formatNumericInput(e.target.value))}
                  />
                </Field>
                <Field label="BPJS">
                  <input
                    className={inputCls}
                    inputMode="numeric"
                    placeholder="0"
                    value={form.bpjs}
                    onChange={(e) => setField("bpjs", formatNumericInput(e.target.value))}
                  />
                </Field>
                <Field label="Uang Kerajinan (kosongkan = 10% gaji pokok)">
                  <input
                    className={inputCls}
                    inputMode="numeric"
                    placeholder="Otomatis 10% gaji pokok"
                    value={form.uangKerajinan}
                    onChange={(e) => setField("uangKerajinan", formatNumericInput(e.target.value))}
                  />
                </Field>
                <Field label="Bonus Performa">
                  <input
                    className={inputCls}
                    inputMode="numeric"
                    placeholder="0"
                    value={form.bonusPerforma}
                    onChange={(e) => setField("bonusPerforma", formatNumericInput(e.target.value))}
                  />
                </Field>
              </div>

              <p className="pt-1 text-[11px] font-bold uppercase tracking-widest text-[#a16f63]">
                Potongan Tambahan
              </p>
              <Field label="Potongan Lain-Lain">
                <input
                  className={inputCls}
                  inputMode="numeric"
                  placeholder="0 (kosongkan jika tidak ada)"
                  value={form.potonganLainLain}
                  onChange={(e) => setField("potonganLainLain", formatNumericInput(e.target.value))}
                />
              </Field>

              <p className="pt-1 text-[11px] font-bold uppercase tracking-widest text-[#a16f63]">
                Override Data (opsional — kosongkan = dari sistem)
              </p>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Override Masuk">
                  <input
                    className={inputCls}
                    inputMode="numeric"
                    placeholder="—"
                    value={form.overrideMasuk}
                    onChange={(e) => setField("overrideMasuk", digitsOnly(e.target.value))}
                  />
                </Field>
                <Field label="Override Lembur (jam)">
                  <input
                    className={inputCls}
                    inputMode="numeric"
                    placeholder="—"
                    value={form.overrideLembur}
                    onChange={(e) => setField("overrideLembur", digitsOnly(e.target.value))}
                  />
                </Field>
                <Field label="Override Izin">
                  <input
                    className={inputCls}
                    inputMode="numeric"
                    placeholder="—"
                    value={form.overrideIzin}
                    onChange={(e) => setField("overrideIzin", digitsOnly(e.target.value))}
                  />
                </Field>
                <Field label="Override Sakit">
                  <input
                    className={inputCls}
                    inputMode="numeric"
                    placeholder="—"
                    value={form.overrideSakit}
                    onChange={(e) => setField("overrideSakit", digitsOnly(e.target.value))}
                  />
                </Field>
                <Field label="Override Sakit Tanpa Surat">
                  <input
                    className={inputCls}
                    inputMode="numeric"
                    placeholder="—"
                    value={form.overrideSakitTanpaSurat}
                    onChange={(e) =>
                      setField("overrideSakitTanpaSurat", digitsOnly(e.target.value))
                    }
                  />
                </Field>
                <Field label="Override Setengah Hari">
                  <input
                    className={inputCls}
                    inputMode="numeric"
                    placeholder="—"
                    value={form.overrideSetengahHari}
                    onChange={(e) => setField("overrideSetengahHari", digitsOnly(e.target.value))}
                  />
                </Field>
                <Field label="Override Potongan Kontrak">
                  <input
                    className={inputCls}
                    inputMode="numeric"
                    placeholder="—"
                    value={form.overrideKontrak}
                    onChange={(e) => setField("overrideKontrak", formatNumericInput(e.target.value))}
                  />
                </Field>
                <Field label="Override Potongan Pinjaman">
                  <input
                    className={inputCls}
                    inputMode="numeric"
                    placeholder="—"
                    value={form.overridePinjaman}
                    onChange={(e) =>
                      setField("overridePinjaman", formatNumericInput(e.target.value))
                    }
                  />
                </Field>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={closeDialog}
                  className="h-11 flex-1 rounded-xl border border-[#ead7ce] text-sm font-semibold text-[#8f1d22] hover:bg-[#fff2ec]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="h-11 flex-1 rounded-xl bg-[#8f1d22] text-sm font-semibold text-white hover:bg-[#7a1a1e] disabled:opacity-50"
                >
                  {isPending ? "Menyimpan..." : "Simpan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {dendaEditRow ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl">
            <div className="bg-[#0d7f86] px-6 py-4">
              <h3 className="text-lg font-semibold text-white">Edit Denda</h3>
              <p className="mt-0.5 text-sm text-white/80">
                {dendaEditRow.nama} • {sheet?.periodLabel ?? ""}
              </p>
            </div>
            <div className="space-y-4 px-6 py-5">
              <p className="rounded-xl bg-[#f5fbfb] px-4 py-3 text-[13px] text-[#47696b]">
                Nilai diubah <span className="font-semibold">hanya untuk periode ini</span>. Periode lain tetap otomatis dari sistem.
                {dendaEditRow.inputOverrideDenda !== null
                  ? " Saat ini memakai nilai manual."
                  : " Saat ini otomatis dari sistem."}
              </p>
              <label className="block space-y-1.5">
                <span className="block text-[13px] font-semibold text-[#466668]">Denda (Rp)</span>
                <input
                  value={dendaValue}
                  onChange={(e) => setDendaValue(formatNumericInput(e.target.value))}
                  inputMode="numeric"
                  autoFocus
                  className="h-12 w-full rounded-2xl border border-[#d5e9ea] bg-white px-4 text-[#173033] outline-none focus:border-[#0d7f86] focus:shadow-[0_0_0_4px_rgba(13,127,134,0.16)]"
                  placeholder="0"
                />
              </label>
              {dendaMessage ? (
                <p className={dendaMessage.type === "error" ? "text-sm text-red-600" : "text-sm text-emerald-700"}>
                  {dendaMessage.text}
                </p>
              ) : null}
              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setDendaEditRow(null)}
                  className="h-11 flex-1 rounded-xl border border-[#ead7ce] text-sm font-semibold text-[#8f1d22] hover:bg-[#fff2ec]"
                >
                  Batal
                </button>
                {dendaEditRow.inputOverrideDenda !== null ? (
                  <button
                    type="button"
                    onClick={() => submitDendaOverride(true)}
                    disabled={isDendaPending}
                    className="h-11 flex-1 rounded-xl border border-[#0d7f86] text-sm font-semibold text-[#0d7f86] hover:bg-[#effbfb] disabled:opacity-60"
                  >
                    Reset Otomatis
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => submitDendaOverride(false)}
                  disabled={isDendaPending}
                  className="h-11 flex-1 rounded-xl bg-[#0d7f86] text-sm font-semibold text-white hover:bg-[#0a6a70] disabled:opacity-60"
                >
                  {isDendaPending ? "Menyimpan..." : "Simpan"}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {kerajinanEditRow ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl">
            <div className="bg-[#0d7f86] px-6 py-4">
              <h3 className="text-lg font-semibold text-white">Edit Kerajinan</h3>
              <p className="mt-0.5 text-sm text-white/80">
                {kerajinanEditRow.nama} • {sheet?.periodLabel ?? ""}
              </p>
            </div>
            <div className="space-y-4 px-6 py-5">
              <p className="rounded-xl bg-[#f5fbfb] px-4 py-3 text-[13px] text-[#47696b]">
                Nilai diubah <span className="font-semibold">hanya untuk periode ini</span>. Periode lain tetap otomatis dari sistem.
                {kerajinanEditRow.inputOverrideKerajinan !== null
                  ? " Saat ini memakai nilai manual."
                  : " Saat ini otomatis dari sistem."}
              </p>
              <label className="block space-y-1.5">
                <span className="block text-[13px] font-semibold text-[#466668]">Kerajinan (Rp)</span>
                <input
                  value={kerajinanValue}
                  onChange={(e) => setKerajinanValue(formatNumericInput(e.target.value))}
                  inputMode="numeric"
                  autoFocus
                  className="h-12 w-full rounded-2xl border border-[#d5e9ea] bg-white px-4 text-[#173033] outline-none focus:border-[#0d7f86] focus:shadow-[0_0_0_4px_rgba(13,127,134,0.16)]"
                  placeholder="0"
                />
              </label>
              {kerajinanMessage ? (
                <p className={kerajinanMessage.type === "error" ? "text-sm text-red-600" : "text-sm text-emerald-700"}>
                  {kerajinanMessage.text}
                </p>
              ) : null}
              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setKerajinanEditRow(null)}
                  className="h-11 flex-1 rounded-xl border border-[#ead7ce] text-sm font-semibold text-[#8f1d22] hover:bg-[#fff2ec]"
                >
                  Batal
                </button>
                {kerajinanEditRow.inputOverrideKerajinan !== null ? (
                  <button
                    type="button"
                    onClick={() => submitKerajinanOverride(true)}
                    disabled={isKerajinanPending}
                    className="h-11 flex-1 rounded-xl border border-[#0d7f86] text-sm font-semibold text-[#0d7f86] hover:bg-[#effbfb] disabled:opacity-60"
                  >
                    Reset Otomatis
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => submitKerajinanOverride(false)}
                  disabled={isKerajinanPending}
                  className="h-11 flex-1 rounded-xl bg-[#0d7f86] text-sm font-semibold text-white hover:bg-[#0a6a70] disabled:opacity-60"
                >
                  {isKerajinanPending ? "Menyimpan..." : "Simpan"}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {pencairanEditRow ? (
        (() => {
          const bersih = pencairanEditRow.penerimaanBersih;
          const m4Preview =
            bersih - parseNumber(pencairanM1) - parseNumber(pencairanM2) - parseNumber(pencairanM3);
          const anyOverride =
            pencairanEditRow.inputOverridePencairanMinggu1 !== null ||
            pencairanEditRow.inputOverridePencairanMinggu2 !== null ||
            pencairanEditRow.inputOverridePencairanMinggu3 !== null;
          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
              <div className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl">
                <div className="bg-[#0d7f86] px-6 py-4">
                  <h3 className="text-lg font-semibold text-white">Edit Pencairan Mingguan</h3>
                  <p className="mt-0.5 text-sm text-white/80">
                    {pencairanEditRow.nama} • {sheet?.periodLabel ?? ""}
                  </p>
                </div>
                <div className="space-y-4 px-6 py-5">
                  <p className="rounded-xl bg-[#f5fbfb] px-4 py-3 text-[13px] text-[#47696b]">
                    Isi Minggu 1–3 sesuai pencairan nyata. <span className="font-semibold">Minggu 4 otomatis = sisa</span>, jadi total selalu sama dengan Penerimaan Bersih (Rp {formatRupiah(bersih)}). Berlaku <span className="font-semibold">hanya periode ini</span>.
                    {anyOverride ? " Saat ini memakai nilai manual." : " Saat ini otomatis dari sistem."}
                  </p>
                  <div className="grid grid-cols-3 gap-3">
                    <label className="block space-y-1.5">
                      <span className="block text-[13px] font-semibold text-[#466668]">Minggu 1</span>
                      <input
                        value={pencairanM1}
                        onChange={(e) => setPencairanM1(formatNumericInput(e.target.value))}
                        inputMode="numeric"
                        autoFocus
                        className="h-12 w-full rounded-2xl border border-[#d5e9ea] bg-white px-3 text-[#173033] outline-none focus:border-[#0d7f86] focus:shadow-[0_0_0_4px_rgba(13,127,134,0.16)]"
                        placeholder="0"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="block text-[13px] font-semibold text-[#466668]">Minggu 2</span>
                      <input
                        value={pencairanM2}
                        onChange={(e) => setPencairanM2(formatNumericInput(e.target.value))}
                        inputMode="numeric"
                        className="h-12 w-full rounded-2xl border border-[#d5e9ea] bg-white px-3 text-[#173033] outline-none focus:border-[#0d7f86] focus:shadow-[0_0_0_4px_rgba(13,127,134,0.16)]"
                        placeholder="0"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="block text-[13px] font-semibold text-[#466668]">Minggu 3</span>
                      <input
                        value={pencairanM3}
                        onChange={(e) => setPencairanM3(formatNumericInput(e.target.value))}
                        inputMode="numeric"
                        className="h-12 w-full rounded-2xl border border-[#d5e9ea] bg-white px-3 text-[#173033] outline-none focus:border-[#0d7f86] focus:shadow-[0_0_0_4px_rgba(13,127,134,0.16)]"
                        placeholder="0"
                      />
                    </label>
                  </div>
                  <div className={`rounded-xl px-4 py-3 text-sm ${m4Preview < 0 ? "bg-red-50 text-red-700" : "bg-[#f0fdf4] text-[#166534]"}`}>
                    Minggu 4 (otomatis): <span className="font-semibold">Rp {formatRupiah(m4Preview)}</span>
                    {m4Preview < 0 ? " — negatif! Minggu 1–3 melebihi penerimaan bersih, kurangi dulu." : null}
                  </div>
                  {pencairanMessage ? (
                    <p className={pencairanMessage.type === "error" ? "text-sm text-red-600" : "text-sm text-emerald-700"}>
                      {pencairanMessage.text}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => setPencairanEditRow(null)}
                      className="h-11 flex-1 rounded-xl border border-[#ead7ce] text-sm font-semibold text-[#8f1d22] hover:bg-[#fff2ec]"
                    >
                      Batal
                    </button>
                    {anyOverride ? (
                      <button
                        type="button"
                        onClick={() => submitPencairanOverride(true)}
                        disabled={isPencairanPending}
                        className="h-11 flex-1 rounded-xl border border-[#0d7f86] text-sm font-semibold text-[#0d7f86] hover:bg-[#effbfb] disabled:opacity-60"
                      >
                        Reset Otomatis
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => submitPencairanOverride(false)}
                      disabled={isPencairanPending || m4Preview < 0}
                      className="h-11 flex-1 rounded-xl bg-[#0d7f86] text-sm font-semibold text-white hover:bg-[#0a6a70] disabled:opacity-60"
                    >
                      {isPencairanPending ? "Menyimpan..." : "Simpan"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()
      ) : null}
    </div>
  );
}
