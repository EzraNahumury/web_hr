import AdminPayslipBuilder from "@/components/AdminPayslipBuilder";
import AdminShell from "@/components/AdminShell";
import { requireAdminSession } from "@/lib/auth";
import {
  getActivePayrollPeriod,
  getPayrollDateRange,
  formatPayrollPeriodLabel,
  listPayrollPeriods,
} from "@/lib/payroll-admin";
import { getPenjahitSheet, type PenjahitComputedRow } from "@/lib/payroll-penjahit";
import { getPartimeSheet, type PartimeComputedRow } from "@/lib/payroll-partime";
import { mapPenjahitRow, mapPartimeRow } from "@/lib/payslip-row";
import { getFreelanceSlipsForPeriod } from "@/lib/payslip-freelance";
import {
  getAdminPayrollSummarySheet,
  type AdminPayrollSummarySheet,
} from "@/lib/payroll-summary";
import { getFrozenSlipMapForPeriod } from "@/lib/payroll-snapshot";

function parsePositiveInt(value: string | string[] | undefined) {
  if (typeof value !== "string") {
    return null;
  }

  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function mergeWithPenjahit(
  sheet: AdminPayrollSummarySheet | null,
  penjahitRows: PenjahitComputedRow[],
  partimeRows: PartimeComputedRow[],
  fallbackPeriodMonth?: number,
  fallbackPeriodYear?: number,
  fallbackPeriodLabel?: string,
  fallbackRangeLabel?: string,
): AdminPayrollSummarySheet | null {
  if (!sheet && penjahitRows.length === 0 && partimeRows.length === 0) return sheet;

  const mappedPenjahit = [
    ...penjahitRows.map(mapPenjahitRow),
    ...partimeRows.map(mapPartimeRow),
  ];

  if (!sheet) {
    if (
      fallbackPeriodMonth === undefined ||
      fallbackPeriodYear === undefined ||
      !fallbackPeriodLabel ||
      !fallbackRangeLabel
    ) {
      return null;
    }
    const merged = [...mappedPenjahit].sort((a, b) => a.name.localeCompare(b.name));
    return {
      periodMonth: fallbackPeriodMonth,
      periodYear: fallbackPeriodYear,
      periodLabel: fallbackPeriodLabel,
      rangeLabel: fallbackRangeLabel,
      totalOmzet: 0,
      totalBonusOmzet: 0,
      totalNetIncome: merged.reduce((sum, r) => sum + r.netIncome, 0),
      totalDeduction: merged.reduce((sum, r) => sum + r.fineDeduction + r.contractCut + r.loanCut, 0),
      rows: merged.map((r, idx) => ({ ...r, number: idx + 1 })),
    };
  }

  const merged = [...sheet.rows, ...mappedPenjahit].sort((a, b) => a.name.localeCompare(b.name));
  return {
    ...sheet,
    rows: merged.map((r, idx) => ({ ...r, number: idx + 1 })),
    totalNetIncome: merged.reduce((sum, r) => sum + r.netIncome, 0),
    totalDeduction: merged.reduce((sum, r) => sum + r.fineDeduction + r.contractCut + r.loanCut, 0),
  };
}

export default async function AdminPayslipsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const adminPromise = requireAdminSession();
  const periodOptions = await listPayrollPeriods();
  const resolvedSearchParams = (await searchParams) ?? {};
  const requestedMonth = parsePositiveInt(resolvedSearchParams.month);
  const requestedYear = parsePositiveInt(resolvedSearchParams.year);
  const selectedEmployeeId = parsePositiveInt(resolvedSearchParams.employee);

  const loadCombinedSheet = async () => {
    const tryPeriod = async (month: number, year: number) => {
      const [sheet, penjahit, partime] = await Promise.all([
        getAdminPayrollSummarySheet({ month, year }),
        getPenjahitSheet({ month, year }),
        getPartimeSheet({ month, year }),
      ]);
      const penjahitRows = penjahit?.rows ?? [];
      const partimeRows = partime?.rows ?? [];
      return mergeWithPenjahit(
        sheet,
        penjahitRows,
        partimeRows,
        penjahit?.periodMonth ?? partime?.periodMonth ?? sheet?.periodMonth,
        penjahit?.periodYear ?? partime?.periodYear ?? sheet?.periodYear,
        penjahit?.periodLabel ?? partime?.periodLabel ?? sheet?.periodLabel,
        penjahit?.rangeLabel ?? partime?.rangeLabel ?? sheet?.rangeLabel,
      );
    };

    if (requestedMonth && requestedYear) {
      return tryPeriod(requestedMonth, requestedYear);
    }

    // Coba periode aktif saat ini terlebih dahulu
    const active = getActivePayrollPeriod();
    const activeMerged = await tryPeriod(active.month, active.year);
    if (activeMerged && activeMerged.rows.length > 0) {
      return activeMerged;
    }

    // Fallback ke periode paling baru yang punya data
    for (const option of periodOptions) {
      const merged = await tryPeriod(option.month, option.year);
      if (merged && merged.rows.length > 0) {
        return merged;
      }
    }

    return null;
  };

  const [admin, sheet] = await Promise.all([adminPromise, loadCombinedSheet()]);

  // Periode final mengikuti sheet bila ada; kalau tidak, pakai periode yang diminta / aktif.
  const active = getActivePayrollPeriod();
  const fMonth = sheet?.periodMonth ?? requestedMonth ?? active.month;
  const fYear = sheet?.periodYear ?? requestedYear ?? active.year;
  // Freelance tidak punya baris payroll -> slip dihitung live, ditambahkan ke daftar builder.
  const freelanceSlips = await getFreelanceSlipsForPeriod(fMonth, fYear);

  // Slip BEKU: ganti baris yang sudah dibekukan (saat distribusi) dengan nilai beku, agar
  // preview admin = slip yang diterima karyawan = yang dibayar (tidak ikut hitung ulang live).
  if (sheet) {
    const frozen = await getFrozenSlipMapForPeriod(fMonth, fYear);
    if (frozen.size > 0) {
      sheet.rows = sheet.rows.map((r) => frozen.get(r.employeeId) ?? r);
    }
  }

  const showBuilder = !!sheet || freelanceSlips.length > 0;
  const range = getPayrollDateRange(fMonth, fYear);
  const periodLabel = sheet?.periodLabel ?? formatPayrollPeriodLabel(fMonth, fYear);
  const rangeLabel = sheet?.rangeLabel ?? `${range.startSql} - ${range.endSql}`;

  return (
    <AdminShell
      title="Slip Gaji"
      description="Pilih karyawan untuk menampilkan slip gaji normal, sales, atau freelance dari hasil hitung payroll aktif."
      adminName={admin.fullName}
      adminEmail={admin.email}
      currentPath="/admin/payslips"
    >
      {showBuilder ? (
        <AdminPayslipBuilder
          periodLabel={periodLabel}
          rangeLabel={rangeLabel}
          rows={sheet?.rows ?? []}
          freelanceSlips={freelanceSlips}
          selectedEmployeeId={selectedEmployeeId}
          periodMonth={fMonth}
          periodYear={fYear}
        />
      ) : (
        <div className="rounded-[32px] border border-[#ead7ce] bg-white px-6 py-10 text-sm text-[#7a6059]">
          Belum ada payroll yang tersimpan, jadi slip gaji belum bisa dibuat untuk periode yang dipilih.
        </div>
      )}
    </AdminShell>
  );
}
