import { RowDataPacket } from "mysql2";
import { pool } from "@/lib/db";
import { ensureAttendanceShiftSupport, getJakartaDate, isAttendanceApprovalRuleActive, isCheckInWithinOnTimeWindow, isDurationUnderMinutes, isEarlyLeaveByTime, isHalfDayByTime, isHalfDayRuleActive, PARTIME_MIN_WORK_MINUTES } from "@/lib/attendance";
import { getEmployeeRemainingLoanTotal } from "@/lib/loans";
import { getCombinedFinanceRows } from "@/lib/finance-rows";
import { getAttendanceCodeStatusMap } from "@/lib/attendance-codes";
import { computeAutoAlfaDates, enumerateDates, isAutoAlfaExcludedNip } from "@/lib/auto-alfa";
import { isSalesNasionalRole } from "@/lib/sales-roles";
import {
  ensureJadwalKaryawanSchema,
  JADWAL_EFFECTIVE_FROM,
} from "@/lib/jadwal-karyawan";

type CountRow = RowDataPacket & { total: number };

export async function getAdminDashboardStats() {
  const [employeeRows, attendanceRows, payrollRows, slipRows] =
    await Promise.all([
      pool.query<CountRow[]>("SELECT COUNT(*) AS total FROM karyawan"),
      pool.query<CountRow[]>(
        "SELECT COUNT(*) AS total FROM absensi WHERE tanggal = CURDATE()",
      ),
      pool.query<CountRow[]>(
        "SELECT COUNT(*) AS total FROM payroll WHERE status_payroll IN ('draft', 'processed')",
      ),
      pool.query<CountRow[]>(
        "SELECT COUNT(*) AS total FROM slip_gaji WHERE status_distribusi IN ('draft', 'didistribusikan')",
      ),
    ]);

  return {
    totalEmployees: employeeRows[0][0]?.total ?? 0,
    attendanceToday: attendanceRows[0][0]?.total ?? 0,
    payrollPending: payrollRows[0][0]?.total ?? 0,
    payslipsPending: slipRows[0][0]?.total ?? 0,
  };
}

type AttendanceRow = RowDataPacket & {
  employee_id: number;
  nama: string;
  no_karyawan: string;
  jabatan: string;
  divisi: string;
  sub_divisi: string | null;
  departemen: string;
  status_kepegawaian: string | null;
  is_shift: number | null;
  tanggal_masuk_pertama: string | null;
  tanggal_nonaktif: string | null;
  email: string;
  attendance_date: string | null;
  status_absensi: string | null;
  kode_absensi: string | null;
  jam_masuk: string | null;
  jam_pulang: string | null;
  foto_masuk: string | null;
  foto_pulang: string | null;
  latitude_masuk: number | null;
  longitude_masuk: number | null;
  latitude_pulang: number | null;
  longitude_pulang: number | null;
  terlambat_menit: number;
  setengah_hari: number;
  keterangan: string | null;
  absen_dipulihkan: number | null;
  butuh_approval: number | null;
  approval_status: string | null;
  approval_jenis: string | null;
  absensi_shift: string | null;
  scheduled_shift: string | null;
};

export type AttendanceDayDetail = {
  code: string;
  date: string;
  status: string | null;
  timeIn: string | null;
  timeOut: string | null;
  photoIn: string | null;
  photoOut: string | null;
  latitudeIn: number | null;
  longitudeIn: number | null;
  latitudeOut: number | null;
  longitudeOut: number | null;
  lateMinutes: number;
  note: string | null;
  isEarlyLeave: boolean;
  isOnTimeWindow: boolean;
  // Belum absen pulang (hadir tapi jam pulang kosong) -> memblokir absensi berikutnya.
  missingCheckout: boolean;
  // Sudah dipulihkan admin.
  recovered: boolean;
  // Approval telat/pulang-awal (aturan baru per 5 Juli 2026).
  needsApproval: boolean; // butuh approval & belum di-approve (dihitung tidak bekerja)
  approvalStatus: string | null; // pending | approved | rejected | null
  approvalJenis: string | null; // telat | pulang_awal | telat_pulang_awal | null
};

type AttendanceSheetRow = {
  employeeId: number;
  name: string;
  nip: string;
  role: string;
  division: string;
  subDivision: string;
  department: string;
  email: string;
  passwordLabel: string;
  statusKepegawaian: string | null;
  isShift: boolean;
  joinDate: string | null;
  resignDate: string | null;
  daily: Record<number, AttendanceDayDetail>;
};

type AttendanceSheetOptions = {
  month?: number;
  year?: number;
  view?: "month" | "week";
  week?: number;
};


function mapAttendanceCode(
  row: Pick<
    AttendanceRow,
    | "status_absensi"
    | "kode_absensi"
    | "jam_masuk"
    | "jam_pulang"
    | "foto_masuk"
    | "setengah_hari"
    | "absensi_shift"
    | "scheduled_shift"
    | "attendance_date"
  >,
) {
  const {
    status_absensi: status,
    kode_absensi: code,
    jam_masuk: timeIn,
    jam_pulang: timeOut,
    foto_masuk: photoIn,
    setengah_hari: halfDayFlag,
  } = row;
  const hasShift =
    !!(row.scheduled_shift && row.scheduled_shift !== "libur") || !!row.absensi_shift;
  // Setengah hari hanya berlaku untuk tanggal SEBELUM aturan baru (5 Juli 2026).
  const halfDayAllowed = isHalfDayRuleActive(row.attendance_date);
  const isHalfDay =
    halfDayAllowed &&
    (status === "setengah_hari" ||
      isHalfDayByTime(timeIn, timeOut, halfDayFlag, hasShift));
  const isSickWithoutProof = status === "sakit" && !photoIn;

  if (code) {
    switch (code) {
      case "PA":
        return "PA";
      case "O":
      case "T":
      case "S":
      case "X":
      case "SX":
        if (code === "SX" && isHalfDay) return "H";
        if (code === "T" && isHalfDay) return "H";
        return code;
      case "H":
        return isHalfDay ? "H" : "O";
      case "M":
        return "O";
      case "SH":
        return "H";
      case "A":
      case "I":
      case "L":
      case "C":
        return code;
      default:
        if (isSickWithoutProof) {
          return "SX";
        }

        if (isHalfDay) {
          return "H";
        }

        return code;
    }
  }

  switch (status) {
    case "hadir":
      return isHalfDay ? "H" : "O";
    case "sakit":
      return isSickWithoutProof ? "SX" : "S";
    case "izin":
      return "I";
    case "alfa":
      return "A";
    case "libur":
      return "L";
    case "setengah_hari":
      return "H";
    default:
      return "";
  }
}

function getPayrollPeriodRange(year: number, month: number) {
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const startDate = `${prevYear}-${String(prevMonth).padStart(2, "0")}-26`;
  const endDate = `${year}-${String(month).padStart(2, "0")}-25`;
  return { startDate, endDate, prevMonth, prevYear };
}

function buildPeriodDays(year: number, month: number) {
  const { prevMonth, prevYear } = getPayrollPeriodRange(year, month);
  const daysInPrevMonth = new Date(prevYear, prevMonth, 0).getDate();
  const days: number[] = [];
  for (let d = 26; d <= daysInPrevMonth; d++) days.push(d);
  for (let d = 1; d <= 25; d++) days.push(d);
  return days;
}

export async function getAttendanceSheet(options: AttendanceSheetOptions = {}) {
  await ensureAttendanceShiftSupport();
  const month = options.month ?? 3;
  const year = options.year ?? 2026;
  const view = options.view === "week" ? "week" : "month";
  const { startDate, endDate } = getPayrollPeriodRange(year, month);
  const [rows] = await pool.query<AttendanceRow[]>(
    `
      SELECT
        k.id AS employee_id,
        k.nama,
        k.no_karyawan,
        k.jabatan,
        k.divisi,
        k.sub_divisi,
        k.departemen,
        k.status_kepegawaian,
        k.is_shift,
        DATE_FORMAT(k.tanggal_masuk_pertama, '%Y-%m-%d') AS tanggal_masuk_pertama,
        DATE_FORMAT(k.tanggal_nonaktif, '%Y-%m-%d') AS tanggal_nonaktif,
        u.email,
        DATE_FORMAT(a.tanggal, '%Y-%m-%d') AS attendance_date,
        a.status_absensi,
        a.kode_absensi,
        DATE_FORMAT(a.jam_masuk, '%H:%i') AS jam_masuk,
        DATE_FORMAT(a.jam_pulang, '%H:%i') AS jam_pulang,
        a.foto_masuk,
        a.foto_pulang,
        a.latitude_masuk,
        a.longitude_masuk,
        a.latitude_pulang,
        a.longitude_pulang,
        a.terlambat_menit,
        a.setengah_hari,
        a.keterangan,
        a.absen_dipulihkan,
        a.butuh_approval,
        a.approval_status,
        a.approval_jenis,
        a.shift AS absensi_shift,
        j.shift AS scheduled_shift
      FROM karyawan k
      INNER JOIN users u ON u.id = k.user_id
      LEFT JOIN absensi a
        ON a.karyawan_id = k.id
        AND a.tanggal BETWEEN ? AND ?
      LEFT JOIN jadwal_karyawan j
        ON j.karyawan_id = k.id
        AND j.tanggal = a.tanggal
      WHERE k.status_data = 'aktif'
      ORDER BY k.nama ASC, a.tanggal ASC
    `,
    [startDate, endDate],
  );

  const periodDays = buildPeriodDays(year, month);
  const totalDays = periodDays.length;
  const totalWeeks = Math.ceil(totalDays / 7);
  const selectedWeek = Math.min(Math.max(options.week ?? 1, 1), totalWeeks);
  const weekStartIndex = (selectedWeek - 1) * 7;
  const weekEndIndex = Math.min(weekStartIndex + 7, totalDays);
  const activeDays =
    view === "week"
      ? periodDays.slice(weekStartIndex, weekEndIndex)
      : periodDays;

  const byEmployee = new Map<number, AttendanceSheetRow>();

  for (const row of rows) {
    if (!byEmployee.has(row.employee_id)) {
      byEmployee.set(row.employee_id, {
        employeeId: row.employee_id,
        name: row.nama,
        nip: row.no_karyawan,
        role: row.jabatan,
        division: row.divisi,
        subDivision: row.sub_divisi ?? "",
        department: row.departemen,
        email: row.email,
        passwordLabel: "Tersimpan",
        statusKepegawaian: row.status_kepegawaian,
        isShift: Number(row.is_shift ?? 0) === 1,
        joinDate: row.tanggal_masuk_pertama,
        resignDate: row.tanggal_nonaktif,
        daily: {},
      });
    }

    if (row.attendance_date) {
      const day = Number(row.attendance_date.split("-")[2]);
      const code = mapAttendanceCode(row);
      const knownShift =
        row.scheduled_shift && row.scheduled_shift !== "libur"
          ? row.scheduled_shift
          : row.absensi_shift;
      // Partime: presensi bebas, wajib kerja 5 jam. PA dinilai dari DURASI (< 5 jam), BUKAN
      // jam pulang tetap — sama seperti aturan di check-out. Jam masuk fleksibel → tidak ada
      // "di luar window", jadi dianggap tepat waktu selama hadir.
      const isPartimeRow = (row.status_kepegawaian ?? "").trim().toLowerCase() === "partime";
      const isEarlyLeave =
        code === "O" &&
        (isPartimeRow
          ? isDurationUnderMinutes(row.jam_masuk, row.jam_pulang, PARTIME_MIN_WORK_MINUTES)
          : isEarlyLeaveByTime(row.jam_masuk, row.jam_pulang, knownShift));
      const isOnTimeWindow =
        code === "O" &&
        (isPartimeRow ? true : isCheckInWithinOnTimeWindow(row.jam_masuk, knownShift));
      byEmployee.get(row.employee_id)!.daily[day] = {
        code,
        date: row.attendance_date,
        status: row.status_absensi,
        timeIn: row.jam_masuk,
        timeOut: row.jam_pulang,
        photoIn: row.foto_masuk,
        photoOut: row.foto_pulang,
        latitudeIn: row.latitude_masuk,
        longitudeIn: row.longitude_masuk,
        latitudeOut: row.latitude_pulang,
        longitudeOut: row.longitude_pulang,
        lateMinutes: row.terlambat_menit,
        note: row.keterangan,
        isEarlyLeave,
        isOnTimeWindow,
        missingCheckout:
          !!row.jam_masuk &&
          !row.jam_pulang &&
          (row.status_absensi === "hadir" || row.status_absensi === "setengah_hari"),
        recovered: Number(row.absen_dipulihkan ?? 0) === 1,
        // Belum di-approve = tidak dihitung bekerja. Pakai approval_status sebagai sumber
        // kebenaran (sama dgn modal detail); butuh_approval dipertahankan utk record legacy
        // yang approval_status-nya masih NULL. Ini mencegah rekap & modal saling beda.
        needsApproval:
          isAttendanceApprovalRuleActive(row.attendance_date) &&
          (Number(row.butuh_approval ?? 0) === 1 || row.approval_status != null) &&
          row.approval_status !== "approved",
        approvalStatus: row.approval_status ?? null,
        approvalJenis: row.approval_jenis ?? null,
      };
    }
  }

  // Kumpulan (karyawan:hari) yang PUNYA jadwal di hari itu — dipakai agar hari Minggu
  // hanya auto-libur untuk karyawan yang TIDAK dijadwalkan (mis. JNE bisa kerja Minggu).
  const scheduledDays = new Set<string>();
  // Map jadwal per karyawan (tanggal -> shift) utk hitung Auto-Alfa (hari kerja terjadwal absen).
  const jadwalShiftByEmp = new Map<number, Map<string, string>>();
  if (endDate >= JADWAL_EFFECTIVE_FROM) {
    await ensureJadwalKaryawanSchema();
    const [jadwalRows] = await pool.query<
      (RowDataPacket & {
        karyawan_id: number;
        tanggal: string;
        shift: string;
      })[]
    >(
      `
        SELECT karyawan_id, DATE_FORMAT(tanggal, '%Y-%m-%d') AS tanggal, shift
        FROM jadwal_karyawan
        WHERE tanggal BETWEEN ? AND ?
          AND tanggal >= ?
      `,
      [startDate, endDate, JADWAL_EFFECTIVE_FROM],
    );

    for (const j of jadwalRows) {
      const row = byEmployee.get(j.karyawan_id);
      if (!row) continue;
      const day = Number(j.tanggal.split("-")[2]);
      scheduledDays.add(`${j.karyawan_id}:${day}`);
      let jm = jadwalShiftByEmp.get(j.karyawan_id);
      if (!jm) {
        jm = new Map<string, string>();
        jadwalShiftByEmp.set(j.karyawan_id, jm);
      }
      jm.set(j.tanggal, j.shift);
      if (j.shift === "libur" && !row.daily[day]) {
        row.daily[day] = {
          code: "L",
          date: j.tanggal,
          status: "libur",
          timeIn: null,
          timeOut: null,
          photoIn: null,
          photoOut: null,
          latitudeIn: null,
          longitudeIn: null,
          latitudeOut: null,
          longitudeOut: null,
          lateMinutes: 0,
          note: "Libur terjadwal",
          isEarlyLeave: false,
          isOnTimeWindow: false,
          missingCheckout: false,
          recovered: false,
          needsApproval: false,
          approvalStatus: null,
          approvalJenis: null,
        };
      }
    }
  }

  // Hari MINGGU otomatis Libur (kode L) untuk karyawan yang TIDAK punya jadwal di hari itu
  // dan belum ada absensi. Hanya tampilan di rekap (tidak membuat record absensi), sehingga
  // TIDAK memengaruhi perhitungan payroll (Minggu memang di luar hari kerja).
  {
    const periodDays = buildPeriodDays(year, month);
    const { prevMonth: pMonth, prevYear: pYear } = getPayrollPeriodRange(year, month);
    for (const row of byEmployee.values()) {
      for (const d of periodDays) {
        if (row.daily[d]) continue;
        if (scheduledDays.has(`${row.employeeId}:${d}`)) continue;
        const dt = d >= 26 ? new Date(pYear, pMonth - 1, d) : new Date(year, month - 1, d);
        if (dt.getDay() !== 0) continue; // hanya hari Minggu
        const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
        row.daily[d] = {
          code: "L",
          date: iso,
          status: "libur",
          timeIn: null,
          timeOut: null,
          photoIn: null,
          photoOut: null,
          latitudeIn: null,
          longitudeIn: null,
          latitudeOut: null,
          longitudeOut: null,
          lateMinutes: 0,
          note: "Libur (Minggu)",
          isEarlyLeave: false,
          isOnTimeWindow: false,
          missingCheckout: false,
          recovered: false,
          needsApproval: false,
          approvalStatus: null,
          approvalJenis: null,
        };
      }
    }
  }

  // Auto-Alfa (revisi per 1 Okt 2026): hari KERJA yang sudah lewat & tidak terisi absensi
  // ditandai Alfa (A). Dikecualikan role non-presensi harian: freelance, sales nasional, partime.
  // Konsisten dengan perhitungan payroll (lib/auto-alfa.ts dipakai di dua tempat).
  {
    const todayIso = getJakartaDate();
    const periodDates = enumerateDates(startDate, endDate);
    for (const row of byEmployee.values()) {
      // Karyawan KELUAR/resign (punya tanggal_nonaktif): hari pada/sesudah tanggal nonaktif
      // ditandai kode "K" (Keluar) — BUKAN Alfa. Juga tidak ikut auto-alfa sama sekali
      // (hari sebelum resign yang kosong dibiarkan "-", tidak dihukum alfa).
      if (row.resignDate && row.resignDate <= endDate) {
        for (const dIso of periodDates) {
          if (dIso < row.resignDate) continue;
          const day = Number(dIso.split("-")[2]);
          if (row.daily[day]) continue; // sudah ada record nyata
          row.daily[day] = {
            code: "K",
            date: dIso,
            status: "keluar",
            timeIn: null,
            timeOut: null,
            photoIn: null,
            photoOut: null,
            latitudeIn: null,
            longitudeIn: null,
            latitudeOut: null,
            longitudeOut: null,
            lateMinutes: 0,
            note: "Karyawan keluar / nonaktif",
            isEarlyLeave: false,
            isOnTimeWindow: false,
            missingCheckout: false,
            recovered: false,
            needsApproval: false,
            approvalStatus: null,
            approvalJenis: null,
          };
        }
        continue;
      }

      const statusKep = (row.statusKepegawaian ?? "").trim().toLowerCase();
      const roleLower = (row.role ?? "").trim().toLowerCase();
      const isExcludedRole =
        statusKep === "freelance" ||
        statusKep === "partime" ||
        roleLower === "freelance" ||
        isSalesNasionalRole(row.role);
      if (isExcludedRole) continue;
      if (isAutoAlfaExcludedNip(row.nip)) continue; // owner & gaji per-kedatangan

      const existing = new Set<string>();
      for (const key of Object.keys(row.daily)) {
        const dd = row.daily[Number(key)];
        if (dd?.date) existing.add(dd.date);
      }
      const alfaDates = computeAutoAlfaDates({
        periodDays: periodDates,
        today: todayIso,
        joinDate: row.joinDate,
        resignDate: row.resignDate,
        isShift: row.isShift,
        existingDates: existing,
        jadwalShiftByDate: jadwalShiftByEmp.get(row.employeeId) ?? new Map<string, string>(),
      });
      for (const dIso of alfaDates) {
        const day = Number(dIso.split("-")[2]);
        if (row.daily[day]) continue;
        row.daily[day] = {
          code: "A",
          date: dIso,
          status: "alfa",
          timeIn: null,
          timeOut: null,
          photoIn: null,
          photoOut: null,
          latitudeIn: null,
          longitudeIn: null,
          latitudeOut: null,
          longitudeOut: null,
          lateMinutes: 0,
          note: "Alfa otomatis: tidak presensi",
          isEarlyLeave: false,
          isOnTimeWindow: false,
          missingCheckout: false,
          recovered: false,
          needsApproval: false,
          approvalStatus: null,
          approvalJenis: null,
        };
      }
    }
  }

  return {
    month,
    year,
    view,
    week: selectedWeek,
    totalWeeks,
    days: activeDays,
    rows: Array.from(byEmployee.values()),
  };
}

// Kode absensi & pemetaan kategori payroll dikelola dari Master (Kode Absensi), tersimpan
// di tabel attendance_code — lihat lib/attendance-codes.ts. Konstanta di bawah tetap ada
// sebagai referensi/dokumentasi kode bawaan.
export const ADMIN_ATTENDANCE_CODE_OPTIONS = [
  { code: "O", label: "Hadir (O)" },
  { code: "T", label: "Terlambat (T)" },
  { code: "PA", label: "Pulang Awal (PA)" },
  { code: "H", label: "Setengah Hari (H)" },
  { code: "S", label: "Sakit + Surat (S)" },
  { code: "SX", label: "Sakit Tanpa Surat (SX)" },
  { code: "I", label: "Izin (I)" },
  { code: "A", label: "Alfa (A)" },
  { code: "K", label: "Keluar (K)" },
  { code: "L", label: "Libur (L)" },
  { code: "LN", label: "Libur Nasional (LN)" },
  { code: "LP", label: "Libur Perusahaan (LP)" },
  { code: "C", label: "Cuti (C)" },
  { code: "-", label: "Tidak Absen (-)" },
] as const;

export async function setAttendanceCodeForDate(
  employeeId: number,
  dateIso: string,
  code: string,
) {
  if (!Number.isInteger(employeeId) || employeeId <= 0) {
    throw new Error("Karyawan tidak valid.");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) {
    throw new Error("Tanggal absensi tidak valid.");
  }

  // "-" = tidak absen: simpan penanda EKSPLISIT (kode '-') supaya menekan default auto-Libur
  // (mis. hari Minggu / libur terjadwal). Bukan hadir/alfa/libur-berbayar → di payroll tidak
  // dihitung apa-apa (holiday hanya LN/LP/C). Jam & foto dikosongkan (memang tidak absen).
  if (code === "-") {
    await pool.query(
      `
        INSERT INTO absensi (karyawan_id, tanggal, status_absensi, kode_absensi, setengah_hari, terlambat_menit)
        VALUES (?, ?, 'libur', '-', 0, 0)
        ON DUPLICATE KEY UPDATE
          status_absensi = 'libur',
          kode_absensi = '-',
          setengah_hari = 0,
          terlambat_menit = 0,
          jam_masuk = NULL,
          jam_pulang = NULL,
          foto_masuk = NULL,
          foto_pulang = NULL
      `,
      [employeeId, dateIso],
    );
    return { employeeId, date: dateIso, code: "-", status: "libur" };
  }

  // Peta kode -> kategori payroll kini dikelola dari Master (Kode Absensi), tersimpan di DB.
  const statusMap = await getAttendanceCodeStatusMap();
  const status = statusMap[code];
  if (!status) {
    throw new Error("Kode absensi tidak valid.");
  }

  // Reset terlambat hanya saat kode = T (terlambat). Kode lain (H/O/S/I/dll)
  // tidak boleh menyisakan terlambat_menit lama agar tidak salah hitung di payroll.
  const setengahHariFlag = code === "H" ? 1 : 0;
  const resetTerlambat = code !== "T";

  await pool.query(
    `
      INSERT INTO absensi (karyawan_id, tanggal, status_absensi, kode_absensi, setengah_hari, terlambat_menit)
      VALUES (?, ?, ?, ?, ?, 0)
      ON DUPLICATE KEY UPDATE
        status_absensi = VALUES(status_absensi),
        kode_absensi = VALUES(kode_absensi),
        setengah_hari = VALUES(setengah_hari),
        terlambat_menit = IF(? = 1, 0, terlambat_menit)
    `,
    [employeeId, dateIso, status, code, setengahHariFlag, resetTerlambat ? 1 : 0],
  );

  return { employeeId, date: dateIso, code, status };
}

export async function listOvertimeRecords() {
  const { listOvertimeAll } = await import("@/lib/overtime");
  return listOvertimeAll();
}

type LoanRow = RowDataPacket & {
  id: number;
  nama: string;
  jabatan: string;
  departemen: string;
  jumlah_pinjaman: string;
  angsuran_per_bulan: string;
  total_sudah_bayar: string;
  sisa_pinjaman: string;
  status_pinjaman: string;
};

export async function listLoanRecords() {
  const [rows] = await pool.query<LoanRow[]>(
    `
      SELECT
        p.id,
        k.nama,
        k.jabatan,
        k.departemen,
        p.jumlah_pinjaman,
        p.angsuran_per_bulan,
        p.total_sudah_bayar,
        p.sisa_pinjaman,
        p.status_pinjaman
      FROM pinjaman p
      INNER JOIN karyawan k ON k.id = p.karyawan_id
      ORDER BY p.created_at DESC, p.id DESC
    `,
  );

  return rows;
}

type ContractRow = RowDataPacket & {
  id: number;
  nama: string;
  no_karyawan: string;
  jabatan: string;
  divisi: string;
  departemen: string;
  tanggal_kontrak: string | null;
  kenaikan_tiap_tahun: string;
  nominal_potongan: string;
  bulan: number;
  tahun: number;
};

export async function listContractDeductionRecords() {
  const [rows] = await pool.query<ContractRow[]>(
    `
      SELECT
        pk.id,
        k.nama,
        k.no_karyawan,
        k.jabatan,
        k.divisi,
        k.departemen,
        DATE_FORMAT(k.tanggal_kontrak, '%Y-%m-%d') AS tanggal_kontrak,
        k.kenaikan_tiap_tahun,
        pk.nominal_potongan,
        pk.bulan,
        pk.tahun
      FROM potongan_kontrak pk
      INNER JOIN karyawan k ON k.id = pk.karyawan_id
      ORDER BY pk.tahun DESC, pk.bulan DESC, k.nama ASC
    `,
  );

  return rows;
}

type PayrollSummaryRow = RowDataPacket & {
  id: number;
  nama: string;
  periode_bulan: number;
  periode_tahun: number;
  gaji_pokok: string;
  total_gaji_pokok: string;
  tunjangan_jabatan: string;
  tunjangan_lain: string;
  transport: string;
  bpjs: string;
  bonus_performa: string;
  hari_kerja: number;
  total_masuk: number;
  uang_makan: string;
  total_lembur_jam: string;
  total_setengah_hari: number;
  total_potongan: string;
  potongan_kontrak: string;
  potongan_pinjaman: string;
  potongan_keterlambatan: string;
  potongan_kerajinan: string;
  gaji_bersih: string;
};

export async function listPayrollSummary() {
  const [rows] = await pool.query<PayrollSummaryRow[]>(
    `
      SELECT
        p.id,
        k.nama,
        p.periode_bulan,
        p.periode_tahun,
        p.gaji_pokok,
        (p.gaji_pokok / NULLIF(p.hari_kerja, 0)) AS total_gaji_pokok,
        p.tunjangan_jabatan,
        p.tunjangan_lain,
        p.transport,
        p.bpjs,
        p.bonus_performa,
        p.hari_kerja,
        p.total_masuk,
        p.uang_makan,
        p.total_lembur_jam,
        p.total_setengah_hari,
        p.total_potongan,
        p.potongan_kontrak,
        p.potongan_pinjaman,
        p.potongan_keterlambatan,
        p.potongan_kerajinan,
        p.gaji_bersih
      FROM payroll p
      INNER JOIN karyawan k ON k.id = p.karyawan_id
      ORDER BY p.periode_tahun DESC, p.periode_bulan DESC, k.nama ASC
    `,
  );

  return rows;
}

type FinanceRow = RowDataPacket & {
  departemen: string;
  pembagian_rekapan: string | null;
  pembebanan: string | null;
  total_pencairan: string;
  total_potongan_kontrak: string;
  total_potongan_pinjaman: string;
  jumlah_karyawan: number;
};

async function ensureHrisSchemaSupport() {
  try {
    await pool.query(`
      ALTER TABLE karyawan
      ADD COLUMN pembebanan VARCHAR(100) NULL AFTER pembagian_rekapan
    `);
  } catch (error: unknown) {
    if (
      !(typeof error === "object" && error !== null && "code" in error) ||
      error.code !== "ER_DUP_FIELDNAME"
    ) {
      throw error;
    }
  }
}

export async function listFinanceSummary() {
  await ensureHrisSchemaSupport();
  const [rows] = await pool.query<FinanceRow[]>(
    `
      SELECT
        k.departemen,
        k.pembagian_rekapan,
        k.pembebanan,
        SUM(p.gaji_bersih) AS total_pencairan,
        SUM(p.potongan_kontrak) AS total_potongan_kontrak,
        SUM(p.potongan_pinjaman) AS total_potongan_pinjaman,
        COUNT(*) AS jumlah_karyawan
      FROM payroll p
      INNER JOIN karyawan k ON k.id = p.karyawan_id
      GROUP BY k.departemen, k.pembagian_rekapan, k.pembebanan
      ORDER BY k.departemen ASC, k.pembagian_rekapan ASC, k.pembebanan ASC
    `,
  );

  return rows;
}

// Rincian per karyawan untuk popup "dari mana nominal ini" di tabel Pembagian Rekapan.
export type FinanceMember = {
  name: string;
  gaji: number;
  denda: number;
  kontrak: number;
  pinjaman: number;
  lain: number;
  total: number;
};

export type FinanceUnitDeptData = {
  departemen: string;
  totalGaji: number;
  totalPotonganDenda: number;
  totalPotonganKontrak: number;
  totalPotonganPinjaman: number;
  totalPotonganLain: number;
  total: number;
  members: FinanceMember[];
};

export type FinanceUnitGroup = {
  unit: string;
  departments: FinanceUnitDeptData[];
  totals: FinanceUnitDeptData;
};

export type FinanceByUnitResult = {
  unitGroups: FinanceUnitGroup[];
  period: { month: number; year: number } | null;
};

// Unit untuk Finance: karyawan penempatan "Toko Solo" dipisah jadi unit "Ayres Solo".
const SOLO_FINANCE_UNIT = "Ayres Solo";
// Urutan tampil unit di Finance.
const FINANCE_UNIT_ORDER = ["AVA Sportivo", "Ayres Apparel", "Ayres Solo", "JNE"];
function financeUnitRank(unit: string) {
  const idx = FINANCE_UNIT_ORDER.indexOf(unit);
  return idx === -1 ? FINANCE_UNIT_ORDER.length : idx;
}
function financeUnitOf(row: { unit: string | null; penempatan?: string | null }): string {
  if ((row.penempatan ?? "").trim().toLowerCase() === "toko solo") return SOLO_FINANCE_UNIT;
  return row.unit ?? "-";
}

export async function listFinanceByUnit(period?: {
  month?: number;
  year?: number;
}): Promise<FinanceByUnitResult> {
  // Gabungan semua summary (main + Solo + Sales Nasional + Freelance + Penjahit + Partime)
  // supaya netIncome & potongan cocok dengan yang tampil di tiap Summary Payroll.
  const { rows: financeRows, period: resolvedPeriod } = await getCombinedFinanceRows(period);

  if (!financeRows.length) {
    return { unitGroups: [], period: null };
  }

  // Accumulate per unit → department
  const unitMap = new Map<string, Map<string, FinanceUnitDeptData>>();

  for (const row of financeRows) {
    const unit = financeUnitOf(row);
    const dept = row.department;

    if (!unitMap.has(unit)) unitMap.set(unit, new Map());
    const deptMap = unitMap.get(unit)!;

    const existing = deptMap.get(dept) ?? {
      departemen: dept,
      totalGaji: 0,
      totalPotonganDenda: 0,
      totalPotonganKontrak: 0,
      totalPotonganPinjaman: 0,
      totalPotonganLain: 0,
      total: 0,
      members: [],
    };

    existing.totalGaji += row.netIncome;
    existing.totalPotonganDenda += row.fineDeduction;
    existing.totalPotonganKontrak += row.contractCut;
    existing.totalPotonganPinjaman += row.loanCut;
    existing.totalPotonganLain += row.otherDeduction;
    existing.total =
      existing.totalGaji +
      existing.totalPotonganDenda +
      existing.totalPotonganKontrak +
      existing.totalPotonganPinjaman +
      existing.totalPotonganLain;
    existing.members.push({
      name: row.name,
      gaji: row.netIncome,
      denda: row.fineDeduction,
      kontrak: row.contractCut,
      pinjaman: row.loanCut,
      lain: row.otherDeduction,
      total: row.netIncome + row.fineDeduction + row.contractCut + row.loanCut + row.otherDeduction,
    });

    deptMap.set(dept, existing);
  }

  // Build sorted unit groups with per-unit totals (urutan tetap: AVA, Ayres, Ayres Solo, JNE)
  const unitGroups: FinanceUnitGroup[] = [];
  for (const [unit, deptMap] of Array.from(unitMap.entries()).sort(
    ([a], [b]) => financeUnitRank(a) - financeUnitRank(b) || a.localeCompare(b),
  )) {
    const departments = Array.from(deptMap.values()).sort((a, b) =>
      a.departemen.localeCompare(b.departemen),
    );

    const totals: FinanceUnitDeptData = {
      departemen: "Total",
      totalGaji: departments.reduce((s, d) => s + d.totalGaji, 0),
      totalPotonganDenda: departments.reduce(
        (s, d) => s + d.totalPotonganDenda,
        0,
      ),
      totalPotonganKontrak: departments.reduce(
        (s, d) => s + d.totalPotonganKontrak,
        0,
      ),
      totalPotonganPinjaman: departments.reduce(
        (s, d) => s + d.totalPotonganPinjaman,
        0,
      ),
      totalPotonganLain: departments.reduce(
        (s, d) => s + d.totalPotonganLain,
        0,
      ),
      total: departments.reduce((s, d) => s + d.total, 0),
      members: departments.flatMap((d) => d.members),
    };

    unitGroups.push({ unit, departments, totals });
  }

  return {
    unitGroups,
    period: resolvedPeriod,
  };
}

// ─── PEMBEBANAN ──────────────────────────────────────────────────────────────

const PEMBEBANAN_CONFIG = [
  { key: "produksi", label: "Produksi (25%)", factor: 0.25 },
  { key: "penjualan", label: "Penjualan (50%)", factor: 0.5 },
  { key: "umum", label: "Umum (50%)", factor: 0.5 },
] as const;

const UNIT_KEYWORDS: Record<string, string> = {
  ava: "ava",
  ayres: "ayres",
};

export type PembebananCell = {
  totalGaji: number;
  amount: number;
} | null;

export type PembebananRow = {
  label: string;
  typeKey: string;
  factor: number;
  byUnit: Record<string, PembebananCell>;
};

export type PembebananResult = {
  rows: PembebananRow[];
  units: string[];
  period: { month: number; year: number } | null;
};

export async function listFinancePembebanan(period?: {
  month?: number;
  year?: number;
}): Promise<PembebananResult> {
  const { rows: financeRows, period: resolvedPeriod } = await getCombinedFinanceRows(period);
  if (!financeRows.length)
    return { rows: [], units: [], period: null };

  // Accumulate totalSalary: typeKey -> unitKeyword -> total
  const acc = new Map<string, Map<string, number>>();

  for (const row of financeRows) {
    const pb = (row.pembebanan ?? "").toLowerCase().trim();
    if (!pb || pb === "tidak keduanya") continue;

    let matchedType: string | null = null;
    let matchedUnit: string | null = null;

    for (const cfg of PEMBEBANAN_CONFIG) {
      if (pb.includes(cfg.key)) {
        matchedType = cfg.key;
        break;
      }
    }
    for (const kw of Object.keys(UNIT_KEYWORDS)) {
      if (pb.includes(kw)) {
        matchedUnit = kw;
        break;
      }
    }
    if (!matchedType || !matchedUnit) continue;

    if (!acc.has(matchedType)) acc.set(matchedType, new Map());
    const unitMap = acc.get(matchedType)!;
    unitMap.set(matchedUnit, (unitMap.get(matchedUnit) ?? 0) + row.totalSalary);
  }

  // Collect ordered unit names from payroll rows (same order as finance table)
  const unitSet = new Set<string>();
  for (const row of financeRows) {
    unitSet.add(financeUnitOf(row));
  }
  const units = Array.from(unitSet).sort(
    (a, b) => financeUnitRank(a) - financeUnitRank(b) || a.localeCompare(b),
  );

  // Build result
  const rows: PembebananRow[] = PEMBEBANAN_CONFIG.map((cfg) => {
    const unitMap = acc.get(cfg.key);
    const byUnit: Record<string, PembebananCell> = {};

    for (const unitName of units) {
      const kw = Object.keys(UNIT_KEYWORDS).find((k) =>
        unitName.toLowerCase().includes(k),
      );
      const totalGaji = kw ? (unitMap?.get(kw) ?? 0) : 0;
      byUnit[unitName] =
        totalGaji > 0 ? { totalGaji, amount: totalGaji * cfg.factor } : null;
    }

    return { label: cfg.label, typeKey: cfg.key, factor: cfg.factor, byUnit };
  });

  return {
    rows,
    units,
    period: resolvedPeriod,
  };
}

// ─── KETERANGAN HUTANG DAN KONTRAK ───────────────────────────────────────────

export type KeteranganItem = {
  name: string;
  amount: number;
};

export type KeteranganHutangKontrakResult = {
  kontrak: Record<string, KeteranganItem[]>;
  hutangPerusahaan: Record<string, KeteranganItem[]>;
  hutangPribadi: Record<string, KeteranganItem[]>;
  period: { month: number; year: number } | null;
};

export async function listKeteranganHutangKontrak(period?: {
  month?: number;
  year?: number;
}): Promise<KeteranganHutangKontrakResult> {
  const { rows: financeRows, period: resolvedPeriod } = await getCombinedFinanceRows(period);
  if (!financeRows.length)
    return {
      kontrak: {},
      hutangPerusahaan: {},
      hutangPribadi: {},
      period: null,
    };

  const kontrak: Record<string, KeteranganItem[]> = {};
  const hutangPerusahaan: Record<string, KeteranganItem[]> = {};
  const hutangPribadi: Record<string, KeteranganItem[]> = {};

  for (const row of financeRows) {
    const unit = financeUnitOf(row);

    if (row.contractDeduction > 0) {
      if (!kontrak[unit]) kontrak[unit] = [];
      kontrak[unit].push({ name: row.name, amount: row.contractDeduction });
    }

    if (row.companyLoan > 0) {
      if (!hutangPerusahaan[unit]) hutangPerusahaan[unit] = [];
      hutangPerusahaan[unit].push({ name: row.name, amount: row.companyLoan });
    }

    if (row.personalLoan > 0) {
      if (!hutangPribadi[unit]) hutangPribadi[unit] = [];
      hutangPribadi[unit].push({ name: row.name, amount: row.personalLoan });
    }
  }

  return {
    kontrak,
    hutangPerusahaan,
    hutangPribadi,
    period: resolvedPeriod,
  };
}

// ─── PENCAIRAN GAJI ──────────────────────────────────────────────────────────

/** Unit yang selalu ditampilkan di tabel pencairan gaji, meskipun tidak ada data payroll */
const PENCAIRAN_UNIT_ORDER = ["AVA Sportivo", "Ayres Apparel", "Ayres Solo", "JNE"];

export type PencairanGajiByUnit = {
  totalBersih: number;
  uangKontrak: number;
  pengembalianKontrak: number;
  potonganTerlambat: number;
  potonganSetengahHari: number;
  potonganLain: number;
  potonganKerajinan: number;
  hutangPerusahaan: number;
  lemburTambahan: number;
};

export type PencairanGajiResult = {
  units: string[];
  byUnit: Record<string, PencairanGajiByUnit>;
  period: { month: number; year: number } | null;
};

let financeLemburTableReady: Promise<void> | null = null;

async function ensureFinanceLemburTable() {
  if (!financeLemburTableReady) {
    financeLemburTableReady = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS finance_lembur_tambahan (
          id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
          periode_bulan TINYINT UNSIGNED NOT NULL,
          periode_tahun SMALLINT UNSIGNED NOT NULL,
          unit VARCHAR(100) NOT NULL,
          nominal DECIMAL(14,2) NOT NULL DEFAULT 0.00,
          catatan VARCHAR(255) NULL,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (id),
          UNIQUE KEY uq_finance_lembur_unit (periode_bulan, periode_tahun, unit)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);
    })();
  }
  await financeLemburTableReady;
}

type FinanceLemburRow = RowDataPacket & {
  unit: string;
  nominal: string;
  catatan: string | null;
};

export async function listFinanceLemburTambahan(period: { month: number; year: number }) {
  await ensureFinanceLemburTable();
  const [rows] = await pool.query<FinanceLemburRow[]>(
    `SELECT unit, nominal, catatan FROM finance_lembur_tambahan
      WHERE periode_bulan = ? AND periode_tahun = ?`,
    [period.month, period.year],
  );
  const map = new Map<string, { nominal: number; catatan: string | null }>();
  for (const row of rows) {
    map.set(row.unit, {
      nominal: Number(row.nominal) || 0,
      catatan: row.catatan,
    });
  }
  return map;
}

export async function upsertFinanceLemburTambahan(
  period: { month: number; year: number },
  entries: { unit: string; nominal: number; catatan?: string | null }[],
) {
  await ensureFinanceLemburTable();
  for (const entry of entries) {
    const unitName = entry.unit.trim();
    if (!unitName) continue;
    await pool.query(
      `INSERT INTO finance_lembur_tambahan (periode_bulan, periode_tahun, unit, nominal, catatan)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE nominal = VALUES(nominal), catatan = VALUES(catatan)`,
      [period.month, period.year, unitName, entry.nominal, entry.catatan ?? null],
    );
  }
}

export async function listFinancePencairanGaji(period?: {
  month?: number;
  year?: number;
}): Promise<PencairanGajiResult> {
  const { rows: financeRows, period: resolvedSheetPeriod } = await getCombinedFinanceRows(period);

  // Collect unit names from payroll data, then merge with fixed order
  const unitSet = new Set<string>(PENCAIRAN_UNIT_ORDER);
  for (const row of financeRows) {
    unitSet.add(financeUnitOf(row));
  }
  const extraUnits = Array.from(unitSet)
    .filter((u) => !PENCAIRAN_UNIT_ORDER.includes(u))
    .sort();
  const units = [...PENCAIRAN_UNIT_ORDER, ...extraUnits];

  // Init accumulator
  const acc: Record<string, PencairanGajiByUnit> = {};
  for (const unit of units) {
    acc[unit] = {
      totalBersih: 0,
      uangKontrak: 0,
      pengembalianKontrak: 0,
      potonganTerlambat: 0,
      potonganSetengahHari: 0,
      potonganLain: 0,
      potonganKerajinan: 0,
      hutangPerusahaan: 0,
      lemburTambahan: 0,
    };
  }

  for (const row of financeRows) {
    const u = acc[financeUnitOf(row)];
    if (!u) continue;
    u.totalBersih += row.netIncome;
    u.uangKontrak += row.contractDeduction;
    u.pengembalianKontrak += row.contractReturn;
    u.potonganTerlambat += row.lateDeduction;
    // Potongan 1/2 hari — sebelumnya TIDAK ikut dijumlahkan sehingga "Total Gaji sebelum
    // dipotong" di Pencairan lebih kecil dari Total tabel unit (yang pakai fineDeduction =
    // 1/2 hari + telat + kerajinan). Kini konsisten.
    u.potonganSetengahHari += row.halfDayDeduction;
    u.potonganLain += row.otherDeduction;
    u.potonganKerajinan += row.diligenceCut;
    u.hutangPerusahaan += row.companyLoan;
  }

  // Tambah lembur custom (finance) per unit
  const resolvedPeriod =
    resolvedSheetPeriod ??
    (period?.month && period?.year ? { month: period.month, year: period.year } : null);

  if (resolvedPeriod) {
    const lemburMap = await listFinanceLemburTambahan(resolvedPeriod);
    for (const [unit, value] of lemburMap.entries()) {
      if (!acc[unit]) {
        acc[unit] = {
          totalBersih: 0,
          uangKontrak: 0,
          pengembalianKontrak: 0,
          potonganTerlambat: 0,
          potonganSetengahHari: 0,
          potonganLain: 0,
          potonganKerajinan: 0,
          hutangPerusahaan: 0,
          lemburTambahan: 0,
        };
        if (!units.includes(unit)) units.push(unit);
      }
      acc[unit].lemburTambahan = value.nominal;
    }
  }

  return {
    units,
    byUnit: acc,
    period: resolvedPeriod,
  };
}

type PayslipRow = RowDataPacket & {
  id: number;
  nomor_slip: string;
  status_distribusi: string;
  tanggal_distribusi: string | null;
  file_slip: string | null;
  payroll_id: number;
  nama: string;
  jabatan: string;
  divisi: string;
  bank: string | null;
  no_rekening: string | null;
  periode_bulan: number;
  periode_tahun: number;
  hari_kerja: number;
  total_lembur_jam: string;
  total_terlambat: number;
  total_setengah_hari: number;
  gaji_bersih: string;
};

export async function listPayslips() {
  const [rows] = await pool.query<PayslipRow[]>(
    `
      SELECT
        sg.id,
        sg.nomor_slip,
        sg.status_distribusi,
        DATE_FORMAT(sg.tanggal_distribusi, '%d %b %Y %H:%i') AS tanggal_distribusi,
        sg.file_slip,
        sg.payroll_id,
        k.nama,
        k.jabatan,
        k.divisi,
        k.bank,
        k.no_rekening,
        p.periode_bulan,
        p.periode_tahun,
        p.hari_kerja,
        p.total_lembur_jam,
        p.total_terlambat,
        p.total_setengah_hari,
        p.gaji_bersih
      FROM slip_gaji sg
      INNER JOIN payroll p ON p.id = sg.payroll_id
      INNER JOIN karyawan k ON k.id = p.karyawan_id
      ORDER BY p.periode_tahun DESC, p.periode_bulan DESC, k.nama ASC
    `,
  );

  return rows;
}

type DistributionRow = RowDataPacket & {
  id: number;
  nomor_slip: string;
  nama: string;
  tanggal_distribusi: string;
  didistribusikan_oleh_nama: string;
  status_baca: number;
  status_distribusi: string;
};

export async function listPayslipDistribution(period?: { month: number; year: number }) {
  const params: Array<number> = [];
  let periodFilter = "";
  if (period && Number.isInteger(period.month) && Number.isInteger(period.year)) {
    periodFilter = "WHERE p.periode_bulan = ? AND p.periode_tahun = ?";
    params.push(period.month, period.year);
  }
  const [rows] = await pool.query<DistributionRow[]>(
    `
      SELECT
        lds.id,
        sg.nomor_slip,
        k.nama,
        DATE_FORMAT(lds.tanggal_distribusi, '%d %b %Y %H:%i') AS tanggal_distribusi,
        u.nama AS didistribusikan_oleh_nama,
        lds.status_baca,
        sg.status_distribusi
      FROM log_distribusi_slip lds
      INNER JOIN slip_gaji sg ON sg.id = lds.slip_gaji_id
      INNER JOIN payroll p ON p.id = sg.payroll_id
      INNER JOIN karyawan k ON k.id = lds.karyawan_id
      INNER JOIN users u ON u.id = lds.didistribusikan_oleh
      ${periodFilter}
      ORDER BY lds.tanggal_distribusi DESC
    `,
    params,
  );

  return rows;
}

type PendingSlipRow = RowDataPacket & {
  id: number;
  karyawan_id: number;
  payroll_id: number;
};

type PendingPayrollRow = RowDataPacket & {
  payroll_id: number;
  karyawan_id: number;
  nama: string;
  jabatan: string;
  divisi: string;
  periode_bulan: number;
  periode_tahun: number;
  periode_label: string;
};

export async function listPendingPayrollsForDistribution(period?: { month: number; year: number }) {
  const params: Array<number> = [];
  let periodFilter = "";
  if (period && Number.isInteger(period.month) && Number.isInteger(period.year)) {
    periodFilter = "AND p.periode_bulan = ? AND p.periode_tahun = ?";
    params.push(period.month, period.year);
  }
  const [rows] = await pool.query<PendingPayrollRow[]>(
    `
      SELECT
        p.id AS payroll_id,
        p.karyawan_id,
        k.nama,
        k.jabatan,
        k.divisi,
        p.periode_bulan,
        p.periode_tahun,
        CONCAT(p.periode_bulan, '/', p.periode_tahun) AS periode_label
      FROM payroll p
      INNER JOIN karyawan k ON k.id = p.karyawan_id AND k.status_data = 'aktif'
      LEFT JOIN slip_gaji sg ON sg.payroll_id = p.id
      WHERE (sg.id IS NULL OR sg.status_distribusi = 'draft')
        ${periodFilter}
      ORDER BY p.periode_tahun DESC, p.periode_bulan DESC, k.nama ASC
    `,
    params,
  );

  return rows;
}

export async function distributePendingPayslips(adminUserId: number, payrollIds: number[]) {
  if (payrollIds.length === 0) {
    return { distributed: 0, payrollIds: [] as number[] };
  }

  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    await connection.query(
      `
        INSERT INTO slip_gaji (payroll_id, nomor_slip, status_distribusi, created_at)
        SELECT
          p.id,
          CONCAT('SLP-', LPAD(p.periode_bulan, 2, '0'), p.periode_tahun, '-', p.karyawan_id),
          'draft',
          NOW()
        FROM payroll p
        LEFT JOIN slip_gaji sg ON sg.payroll_id = p.id
        WHERE sg.id IS NULL AND p.id IN (?)
      `,
      [payrollIds],
    );

    const [pendingRows] = await connection.query<PendingSlipRow[]>(
      `
        SELECT sg.id, p.karyawan_id, p.id AS payroll_id
        FROM slip_gaji sg
        INNER JOIN payroll p ON p.id = sg.payroll_id
        WHERE sg.status_distribusi = 'draft' AND p.id IN (?)
      `,
      [payrollIds],
    );

    if (pendingRows.length === 0) {
      await connection.commit();
      return { distributed: 0, payrollIds: [] as number[] };
    }

    const ids = pendingRows.map((row) => row.id);
    await connection.query(
      `UPDATE slip_gaji SET status_distribusi = 'didistribusikan', tanggal_distribusi = NOW() WHERE id IN (?)`,
      [ids],
    );

    const logValues = pendingRows.map((row) => [
      row.id,
      row.karyawan_id,
      adminUserId,
    ]);
    await connection.query(
      `
        INSERT INTO log_distribusi_slip
          (slip_gaji_id, karyawan_id, didistribusikan_oleh, tanggal_distribusi, status_baca)
        VALUES ?
      `,
      [logValues.map((v) => [...v, new Date(), 0])],
    );

    await connection.commit();
    return {
      distributed: pendingRows.length,
      payrollIds: pendingRows.map((row) => row.payroll_id),
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

// Batalkan distribusi slip (dari id log distribusi): slip balik ke draft, log dihapus,
// sehingga karyawan tidak bisa lihat lagi & slip muncul lagi di daftar pending.
// Menerima satu atau banyak id log sekaligus.
export async function undoPayslipDistribution(logIds: number | number[]) {
  const ids = (Array.isArray(logIds) ? logIds : [logIds])
    .map((value) => Number(value))
    .filter((value) => Number.isInteger(value) && value > 0);
  if (ids.length === 0) {
    throw new Error("ID distribusi tidak valid.");
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.query<(RowDataPacket & { slip_gaji_id: number })[]>(
      `SELECT DISTINCT slip_gaji_id FROM log_distribusi_slip WHERE id IN (?)`,
      [ids],
    );
    const slipIds = rows.map((row) => row.slip_gaji_id);
    if (slipIds.length === 0) {
      await connection.rollback();
      throw new Error("Data distribusi tidak ditemukan.");
    }

    await connection.query(
      `UPDATE slip_gaji SET status_distribusi = 'draft', tanggal_distribusi = NULL WHERE id IN (?)`,
      [slipIds],
    );
    await connection.query(
      `DELETE FROM log_distribusi_slip WHERE slip_gaji_id IN (?)`,
      [slipIds],
    );

    await connection.commit();
    return { undone: slipIds.length };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

type EmployeeCardRow = RowDataPacket & {
  id: number;
  user_id?: number;
  nama: string;
  no_karyawan: string;
  jabatan: string;
  divisi: string;
  sub_divisi?: string | null;
  penempatan?: string | null;
  departemen: string;
  status_kepegawaian?: string | null;
  bank?: string | null;
  no_rekening?: string | null;
  tanggal_masuk_pertama?: string | null;
};

export async function getEmployeeByEmail(email: string) {
  const [rows] = await pool.query<EmployeeCardRow[]>(
    `
      SELECT
        k.id,
        k.nama,
        k.no_karyawan,
        k.jabatan,
        k.divisi,
        k.departemen
      FROM karyawan k
      INNER JOIN users u ON u.id = k.user_id
      WHERE u.email = ?
      LIMIT 1
    `,
    [email],
  );

  return rows[0] ?? null;
}

export async function getEmployeeByUserId(userId: number) {
  const [rows] = await pool.query<EmployeeCardRow[]>(
    `
      SELECT
        k.id,
        k.user_id,
        k.nama,
        k.no_karyawan,
        k.jabatan,
        k.divisi,
        k.sub_divisi,
        k.penempatan,
        k.departemen,
        k.status_kepegawaian,
        k.bank,
        k.no_rekening,
        DATE_FORMAT(k.tanggal_masuk_pertama, '%Y-%m-%d') AS tanggal_masuk_pertama
      FROM karyawan k
      WHERE k.user_id = ?
      LIMIT 1
    `,
    [userId],
  );

  return rows[0] ?? null;
}

export async function getFirstEmployee() {
  const [rows] = await pool.query<EmployeeCardRow[]>(
    `
      SELECT
        k.id,
        k.nama,
        k.no_karyawan,
        k.jabatan,
        k.divisi,
        k.departemen
      FROM karyawan k
      ORDER BY k.id ASC
      LIMIT 1
    `,
  );

  return rows[0] ?? null;
}

type EmployeeAttendanceHistoryRow = RowDataPacket & {
  tanggal: string;
  jam_masuk: string | null;
  jam_pulang: string | null;
  status_absensi: string;
  terlambat_menit: number;
  keterangan: string | null;
  catatan_atasan: string | null;
  approval_status: string | null;
};

type EmployeeTodayAttendanceRow = RowDataPacket & {
  tanggal: string;
  jam_masuk: string | null;
  jam_pulang: string | null;
  status_absensi: string | null;
};

export async function getEmployeeOverview(employeeId: number) {
  const [attendanceRows, overtimeRows, loanRows, payslipRows] =
    await Promise.all([
      pool.query<CountRow[]>(
        "SELECT COUNT(*) AS total FROM absensi WHERE karyawan_id = ? AND MONTH(tanggal) = MONTH(CURDATE()) AND YEAR(tanggal) = YEAR(CURDATE()) AND status_absensi = 'hadir'",
        [employeeId],
      ),
      pool.query<(CountRow & { total_jam?: string })[]>(
        "SELECT COUNT(*) AS total, COALESCE(SUM(total_jam), 0) AS total_jam FROM lembur WHERE karyawan_id = ?",
        [employeeId],
      ),
      getEmployeeRemainingLoanTotal(employeeId),
      pool.query<CountRow[]>(
        "SELECT COUNT(*) AS total FROM slip_gaji sg INNER JOIN payroll p ON p.id = sg.payroll_id WHERE p.karyawan_id = ?",
        [employeeId],
      ),
    ]);

  return {
    attendanceThisMonth: attendanceRows[0][0]?.total ?? 0,
    overtimeCount: overtimeRows[0][0]?.total ?? 0,
    overtimeHours:
      (overtimeRows[0][0] as RowDataPacket & { total_jam?: string })
        ?.total_jam ?? "0",
    remainingLoan: loanRows ?? "0",
    payslipCount: payslipRows[0][0]?.total ?? 0,
  };
}

export async function getEmployeeAttendanceHistory(
  employeeId: number,
  range?: { startSql: string; endSql: string },
) {
  const [rows] = await pool.query<EmployeeAttendanceHistoryRow[]>(
    `
      SELECT
        DATE_FORMAT(tanggal, '%d %b %Y') AS tanggal,
        DATE_FORMAT(jam_masuk, '%H:%i') AS jam_masuk,
        DATE_FORMAT(jam_pulang, '%H:%i') AS jam_pulang,
        status_absensi,
        terlambat_menit,
        keterangan,
        catatan_atasan,
        approval_status
      FROM absensi
      WHERE karyawan_id = ?
        ${range ? "AND tanggal BETWEEN ? AND ?" : ""}
      ORDER BY tanggal ASC
    `,
    range ? [employeeId, range.startSql, range.endSql] : [employeeId],
  );

  return rows;
}

export async function getEmployeeTodayAttendance(employeeId: number) {
  const [rows] = await pool.query<EmployeeTodayAttendanceRow[]>(
    `
      SELECT
        DATE_FORMAT(tanggal, '%d %b %Y') AS tanggal,
        DATE_FORMAT(jam_masuk, '%H:%i') AS jam_masuk,
        DATE_FORMAT(jam_pulang, '%H:%i') AS jam_pulang,
        status_absensi
      FROM absensi
      WHERE karyawan_id = ? AND tanggal = CURDATE()
      LIMIT 1
    `,
    [employeeId],
  );

  const row = rows[0];

  if (!row) {
    return null;
  }

  return {
    tanggal: row.tanggal,
    jamMasuk: row.jam_masuk,
    jamPulang: row.jam_pulang,
    statusAbsensi: row.status_absensi,
  };
}

export async function getEmployeeOvertime(employeeId: number) {
  const { getEmployeeOvertimeList } = await import("@/lib/overtime");
  return getEmployeeOvertimeList(employeeId);
}

export async function getEmployeeLoans(employeeId: number) {
  const [rows] = await pool.query<LoanRow[]>(
    `
      SELECT
        p.id,
        k.nama,
        k.jabatan,
        k.departemen,
        p.jumlah_pinjaman,
        p.angsuran_per_bulan,
        p.total_sudah_bayar,
        p.sisa_pinjaman,
        p.status_pinjaman
      FROM pinjaman p
      INNER JOIN karyawan k ON k.id = p.karyawan_id
      WHERE p.karyawan_id = ?
      ORDER BY p.id DESC
    `,
    [employeeId],
  );

  return rows;
}

export async function getEmployeeContract(employeeId: number) {
  const [rows] = await pool.query<ContractRow[]>(
    `
      SELECT
        pk.id,
        k.nama,
        k.no_karyawan,
        k.jabatan,
        k.divisi,
        k.departemen,
        DATE_FORMAT(k.tanggal_kontrak, '%Y-%m-%d') AS tanggal_kontrak,
        k.kenaikan_tiap_tahun,
        pk.nominal_potongan,
        pk.bulan,
        pk.tahun
      FROM potongan_kontrak pk
      INNER JOIN karyawan k ON k.id = pk.karyawan_id
      WHERE pk.karyawan_id = ?
      ORDER BY pk.tahun DESC, pk.bulan DESC
    `,
    [employeeId],
  );

  return rows;
}

export async function getEmployeePayslips(employeeId: number) {
  const [rows] = await pool.query<PayslipRow[]>(
    `
      SELECT
        sg.id,
        sg.nomor_slip,
        sg.status_distribusi,
        DATE_FORMAT(sg.tanggal_distribusi, '%d %b %Y %H:%i') AS tanggal_distribusi,
        sg.file_slip,
        sg.payroll_id,
        k.nama,
        k.jabatan,
        k.divisi,
        k.bank,
        k.no_rekening,
        p.periode_bulan,
        p.periode_tahun,
        p.hari_kerja,
        p.total_lembur_jam,
        p.total_terlambat,
        p.total_setengah_hari,
        p.gaji_bersih
      FROM slip_gaji sg
      INNER JOIN payroll p ON p.id = sg.payroll_id
      INNER JOIN karyawan k ON k.id = p.karyawan_id
      WHERE p.karyawan_id = ?
        AND sg.status_distribusi IN ('didistribusikan', 'dibaca')
      ORDER BY p.periode_tahun DESC, p.periode_bulan DESC
    `,
    [employeeId],
  );

  return rows;
}
