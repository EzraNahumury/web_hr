import type { RowDataPacket } from "mysql2";

import EmployeeShell from "@/components/EmployeeShell";
import EmployeePayslipPeriodPicker from "@/components/EmployeePayslipPeriodPicker";
import PayslipSheet from "@/components/PayslipSheet";
import FreelancePayslipSheet from "@/components/FreelancePayslipSheet";
import { requireEmployeeSession } from "@/lib/auth";
import { pool } from "@/lib/db";
import { getEmployeeByUserId } from "@/lib/hris";
import { getActivePayrollPeriod } from "@/lib/payroll-admin";
import { getPenjahitSheet } from "@/lib/payroll-penjahit";
import { getPartimeSheet } from "@/lib/payroll-partime";
import {
  getAdminPayrollSummarySheet,
  type AdminPayrollSummarySheetRow,
} from "@/lib/payroll-summary";
import { mapPenjahitRow, mapPartimeRow } from "@/lib/payslip-row";
import { getFreelanceSlipForEmployee } from "@/lib/payslip-freelance";
import { getFrozenSlipMapForPeriod } from "@/lib/payroll-snapshot";

type DistributedPeriodRow = RowDataPacket & {
  month: number;
  year: number;
};

const MONTH_NAMES = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

function parsePositiveInt(value: string | string[] | undefined) {
  if (typeof value !== "string") return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function formatPeriodLabel(month: number, year: number) {
  const idx = Math.max(0, Math.min(11, month - 1));
  return `${MONTH_NAMES[idx]} ${year}`;
}

async function getDistributedPeriods(employeeId: number): Promise<{ month: number; year: number }[]> {
  const [rows] = await pool.query<DistributedPeriodRow[]>(
    `
      SELECT DISTINCT p.periode_bulan AS month, p.periode_tahun AS year
      FROM slip_gaji sg
      INNER JOIN payroll p ON p.id = sg.payroll_id
      WHERE p.karyawan_id = ?
        AND sg.status_distribusi IN ('didistribusikan', 'dibaca')
      ORDER BY p.periode_tahun DESC, p.periode_bulan DESC
    `,
    [employeeId],
  );
  return rows.map((r) => ({ month: r.month, year: r.year }));
}

export default async function EmployeePayslipsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireEmployeeSession();
  const employee = await getEmployeeByUserId(session.userId);
  if (!employee) {
    return <main className="p-10">Data karyawan tidak ditemukan.</main>;
  }

  const resolvedSearchParams = (await searchParams) ?? {};
  const requestedMonth = parsePositiveInt(resolvedSearchParams.month);
  const requestedYear = parsePositiveInt(resolvedSearchParams.year);

  const isFreelance =
    (employee.jabatan ?? "").trim().toLowerCase() === "freelance" ||
    (employee.status_kepegawaian ?? "").trim().toLowerCase() === "freelance";

  // Freelance tidak punya baris payroll/slip_gaji -> slip dihitung LIVE dari pekerjaan mereka
  // (jam/pengerjaan/harian/custom) dan langsung bisa dilihat tanpa distribusi.
  if (isFreelance) {
    const active = getActivePayrollPeriod();
    const month = requestedMonth ?? active.month;
    const year = requestedYear ?? active.year;
    const slip = await getFreelanceSlipForEmployee(employee.id, month, year);
    const periodLabel = formatPeriodLabel(month, year);
    const start = new Date(year, month - 2, 26);
    const end = new Date(year, month - 1, 25);
    const fmt = new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "long", year: "numeric", timeZone: "Asia/Jakarta" });
    const freelanceRangeLabel = `${fmt.format(start)} - ${fmt.format(end)}`;
    return (
      <EmployeeShell
        title="Slip Gaji"
        description="Slip gaji freelance dihitung dari pekerjaan Anda pada periode terpilih."
        employeeName={employee.nama}
        employeeMeta={`${employee.no_karyawan} • ${employee.jabatan}`}
        currentPath="/employee/payslips"
        employeeRole={employee.jabatan}
        employeeDepartment={employee.departemen}
      >
        <div className="space-y-6">
          <section className="rounded-[28px] border border-[#ead7ce] bg-[linear-gradient(180deg,#fffdfb_0%,#fff5ef_100%)] px-5 py-5 shadow-[0_18px_40px_rgba(96,45,34,0.06)] sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#a16f63]">Periode Slip</p>
                <h2 className="mt-2 text-xl font-semibold text-[#241716] sm:text-2xl">{periodLabel}</h2>
                <p className="mt-1 text-sm text-[#7b665d]">Pilih bulan untuk melihat slip periode lain.</p>
              </div>
              <EmployeePayslipPeriodPicker value={`${year}-${String(month).padStart(2, "0")}`} />
            </div>
          </section>
          {slip ? (
            <FreelancePayslipSheet slip={slip} periodLabel={periodLabel} rangeLabel={freelanceRangeLabel} />
          ) : (
            <div className="rounded-[28px] border border-[#ead7ce] bg-white px-6 py-10 text-sm text-[#7a6059]">
              Belum ada pekerjaan freelance pada periode ini.
            </div>
          )}
        </div>
      </EmployeeShell>
    );
  }

  const periods = await getDistributedPeriods(employee.id);

  const fallbackPeriod = periods[0] ?? null;
  // Calendar bebas pilih bulan; slip hanya tampil utk periode yang sudah DIDISTRIBUSI.
  const selectedPeriod =
    requestedMonth && requestedYear
      ? { month: requestedMonth, year: requestedYear }
      : fallbackPeriod;
  const isSelectedDistributed = selectedPeriod
    ? periods.some((p) => p.month === selectedPeriod.month && p.year === selectedPeriod.year)
    : false;

  const isPenjahit = (employee.sub_divisi ?? "").trim().toLowerCase() === "penjahit";
  const isPartime = (employee.status_kepegawaian ?? "").trim().toLowerCase() === "partime";

  const payslipRow: AdminPayrollSummarySheetRow | null = await (async () => {
    if (!selectedPeriod || !isSelectedDistributed) return null;

    if (isPenjahit) {
      const sheet = await getPenjahitSheet({ month: selectedPeriod.month, year: selectedPeriod.year });
      const found = sheet?.rows.find((r) => r.employeeId === employee.id);
      return found ? mapPenjahitRow(found) : null;
    }

    if (isPartime) {
      const sheet = await getPartimeSheet({ month: selectedPeriod.month, year: selectedPeriod.year });
      const found = sheet?.rows.find((r) => r.employeeId === employee.id);
      return found ? mapPartimeRow(found) : null;
    }

    const sheet = await getAdminPayrollSummarySheet({ month: selectedPeriod.month, year: selectedPeriod.year });
    return sheet?.rows.find((r) => r.employeeId === employee.id) ?? null;
  })();

  // Slip BEKU: bila snapshot (dibekukan saat distribusi) ada untuk periode ini, pakai nilai beku
  // — bukan hitung ulang live — supaya slip = yang dibayar & tidak berubah lagi.
  const displayRow: AdminPayrollSummarySheetRow | null = await (async () => {
    if (!payslipRow || !selectedPeriod || !isSelectedDistributed) return payslipRow;
    const frozen = await getFrozenSlipMapForPeriod(selectedPeriod.month, selectedPeriod.year);
    return frozen.get(employee.id) ?? payslipRow;
  })();

  const selectedPeriodLabel = selectedPeriod
    ? formatPeriodLabel(selectedPeriod.month, selectedPeriod.year)
    : "—";

  const rangeLabel = (() => {
    if (!selectedPeriod) return "";
    const start = new Date(selectedPeriod.year, selectedPeriod.month - 2, 26);
    const end = new Date(selectedPeriod.year, selectedPeriod.month - 1, 25);
    const fmt = new Intl.DateTimeFormat("id-ID", {
      day: "2-digit",
      month: "long",
      year: "numeric",
      timeZone: "Asia/Jakarta",
    });
    return `${fmt.format(start)} - ${fmt.format(end)}`;
  })();

  return (
    <EmployeeShell
      title="Slip Gaji"
      description="Lihat slip gaji periode aktif maupun bulan-bulan sebelumnya."
      employeeName={employee.nama}
      employeeMeta={`${employee.no_karyawan} • ${employee.jabatan}`}
      currentPath="/employee/payslips"
      employeeRole={employee.jabatan}
      employeeDepartment={employee.departemen}
    >
      <div className="space-y-6">
        <section className="rounded-[28px] border border-[#ead7ce] bg-[linear-gradient(180deg,#fffdfb_0%,#fff5ef_100%)] px-5 py-5 shadow-[0_18px_40px_rgba(96,45,34,0.06)] sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#a16f63]">Periode Slip</p>
              <h2 className="mt-2 text-xl font-semibold text-[#241716] sm:text-2xl">{selectedPeriodLabel}</h2>
              <p className="mt-1 text-sm text-[#7b665d]">Pilih bulan untuk melihat slip gaji periode lain.</p>
            </div>

            <EmployeePayslipPeriodPicker
              value={
                selectedPeriod
                  ? `${selectedPeriod.year}-${String(selectedPeriod.month).padStart(2, "0")}`
                  : ""
              }
            />
          </div>
        </section>

        {displayRow && selectedPeriod ? (
          <PayslipSheet row={displayRow} periodLabel={selectedPeriodLabel} rangeLabel={rangeLabel} />
        ) : (
          <div className="rounded-[28px] border border-[#ead7ce] bg-white px-6 py-10 text-sm text-[#7a6059]">
            {periods.length === 0
              ? "Belum ada slip gaji yang didistribusikan untuk Anda."
              : "Slip gaji untuk periode ini belum tersedia."}
          </div>
        )}
      </div>
    </EmployeeShell>
  );
}
