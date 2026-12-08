import type { RowDataPacket } from "mysql2";

import { pool } from "@/lib/db";
import {
  getAdminPayrollSummarySheet,
  type AdminPayrollSummarySheetRow,
} from "@/lib/payroll-summary";
import { getPenjahitSheet } from "@/lib/payroll-penjahit";
import { getPartimeSheet } from "@/lib/payroll-partime";
import { mapPenjahitRow, mapPartimeRow } from "@/lib/payslip-row";

// Slip gaji BEKU (snapshot). Masalah: slip, summary, dan finance semuanya menghitung ulang
// LIVE tiap dibuka, sehingga slip yang sudah dibagikan bisa bergeser dari angka yang dibayar
// (mis. omzet/kenaikan masuk belakangan, write-on-read). Solusi: saat admin MENDISTRIBUSIKAN
// slip ("Bagikan"), bekukan BARIS SLIP penuh (take home + seluruh komponen) ke tabel slip_gaji.
// Slip yang dilihat karyawan & admin membaca nilai beku ini — tidak berubah lagi.

let schemaReady: Promise<void> | null = null;

export async function ensureSlipSnapshotSchema() {
  if (!schemaReady) {
    schemaReady = (async () => {
      const safe = async (sql: string) => {
        try {
          await pool.query(sql);
        } catch (error: unknown) {
          const code =
            typeof error === "object" && error !== null && "code" in error
              ? (error as { code: string }).code
              : "";
          if (code !== "ER_DUP_FIELDNAME") throw error;
        }
      };
      await safe(`ALTER TABLE slip_gaji ADD COLUMN take_home_pay BIGINT NULL AFTER status_distribusi`);
      await safe(`ALTER TABLE slip_gaji ADD COLUMN snapshot_json LONGTEXT NULL AFTER take_home_pay`);
      await safe(`ALTER TABLE slip_gaji ADD COLUMN snapshot_at DATETIME NULL AFTER snapshot_json`);
    })();
  }
  return schemaReady;
}

// Baris SLIP per karyawan untuk satu periode (regular + penjahit + partime), persis seperti
// yang dibangun halaman slip. CATATAN: pakai baris SLIP, bukan baris Finance — penjahit mingguan
// di slip tampil penuh + jadwal pencairan (netIncome = penerimaan bersih), sedangkan Finance
// membayar sisa (minggu4). Jadi snapshot slip memakai tampilan slip yang benar.
async function buildSlipRowsForPeriod(
  month: number,
  year: number,
): Promise<Map<number, AdminPayrollSummarySheetRow>> {
  const [sheet, penjahit, partime] = await Promise.all([
    getAdminPayrollSummarySheet({ month, year }),
    getPenjahitSheet({ month, year }),
    getPartimeSheet({ month, year }),
  ]);
  const map = new Map<number, AdminPayrollSummarySheetRow>();
  if (sheet) for (const r of sheet.rows) map.set(r.employeeId, r);
  if (penjahit) for (const r of penjahit.rows) map.set(r.employeeId, mapPenjahitRow(r));
  if (partime) for (const r of partime.rows) map.set(r.employeeId, mapPartimeRow(r));
  return map;
}

type PayrollPeriodRow = RowDataPacket & {
  payroll_id: number;
  karyawan_id: number;
  periode_bulan: number;
  periode_tahun: number;
};

// Bekukan snapshot slip untuk daftar payroll_id (dipanggil saat distribusi). Idempoten:
// aman dipanggil ulang (menimpa snapshot lama dengan hitungan terkini). Best-effort —
// kegagalan di sini tidak boleh membatalkan distribusi yang sudah commit.
export async function freezePayslipSnapshots(payrollIds: number[]): Promise<number> {
  const ids = [...new Set(payrollIds.filter((n) => Number.isInteger(n) && n > 0))];
  if (ids.length === 0) return 0;
  await ensureSlipSnapshotSchema();

  const placeholders = ids.map(() => "?").join(",");
  const [rows] = await pool.query<PayrollPeriodRow[]>(
    `SELECT id AS payroll_id, karyawan_id, periode_bulan, periode_tahun
     FROM payroll WHERE id IN (${placeholders})`,
    ids,
  );

  const byPeriod = new Map<
    string,
    { month: number; year: number; items: Array<{ payrollId: number; employeeId: number }> }
  >();
  for (const r of rows) {
    const key = `${r.periode_tahun}-${r.periode_bulan}`;
    let bucket = byPeriod.get(key);
    if (!bucket) {
      bucket = { month: r.periode_bulan, year: r.periode_tahun, items: [] };
      byPeriod.set(key, bucket);
    }
    bucket.items.push({ payrollId: r.payroll_id, employeeId: r.karyawan_id });
  }

  let frozen = 0;
  for (const { month, year, items } of byPeriod.values()) {
    const rowByEmp = await buildSlipRowsForPeriod(month, year);
    for (const it of items) {
      const row = rowByEmp.get(it.employeeId);
      if (!row) continue;
      await pool.query(
        `UPDATE slip_gaji SET take_home_pay = ?, snapshot_json = ?, snapshot_at = NOW() WHERE payroll_id = ?`,
        [Math.round(row.netIncome), JSON.stringify(row), it.payrollId],
      );
      frozen += 1;
    }
  }
  return frozen;
}

type SnapshotRow = RowDataPacket & {
  karyawan_id: number;
  take_home_pay: number | null;
  snapshot_json: string | null;
};

// Peta snapshot beku per karyawan untuk satu periode (hanya yang sudah didistribusikan).
// Dipakai halaman slip (karyawan & admin) untuk MENGGANTI hitungan live dengan nilai beku.
export async function getFrozenSlipMapForPeriod(
  month: number,
  year: number,
): Promise<Map<number, AdminPayrollSummarySheetRow>> {
  const map = new Map<number, AdminPayrollSummarySheetRow>();
  await ensureSlipSnapshotSchema();
  const [rows] = await pool.query<SnapshotRow[]>(
    `SELECT p.karyawan_id, sg.take_home_pay, sg.snapshot_json
     FROM slip_gaji sg
     INNER JOIN payroll p ON p.id = sg.payroll_id
     WHERE p.periode_bulan = ? AND p.periode_tahun = ?
       AND sg.status_distribusi IN ('didistribusikan', 'dibaca')
       AND sg.snapshot_json IS NOT NULL`,
    [month, year],
  );
  for (const r of rows) {
    if (!r.snapshot_json) continue;
    try {
      const parsed = JSON.parse(r.snapshot_json) as AdminPayrollSummarySheetRow;
      map.set(r.karyawan_id, parsed);
    } catch {
      // snapshot rusak -> lewati, biar fallback ke hitung live.
    }
  }
  return map;
}
