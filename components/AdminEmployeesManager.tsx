"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { addMonthsToIsoDate, calculateEmploymentTimeline } from "@/lib/contract-timeline";
import { useConfirm } from "@/components/ConfirmDialog";
import type { EmployeeListItem, LookupOption } from "@/lib/employees";
import type { ItemLoanRecord } from "@/lib/item-loans";

type Lookups = {
  units: LookupOption[];
  roles: LookupOption[];
  departments: LookupOption[];
  divisions: LookupOption[];
  subDivisions: LookupOption[];
  placements: LookupOption[];
  costAllocations: LookupOption[];
  banks: LookupOption[];
  workStatuses: LookupOption[];
  dataStatuses: LookupOption[];
  [key: string]: LookupOption[];
};

type Stats = {
  totalEmployees: number;
  totalContract: number;
  activeLoans: number;
};

type Props = {
  initialEmployees: EmployeeListItem[];
  lookups: Lookups;
  stats: Stats;
};

type FormState = {
  name: string;
  nip: string;
  unit: string;
  role: string;
  department: string;
  division: string;
  subDivision: string;
  placements: string[];
  costAllocation: string;
  employmentStatus: "training" | "tetap" | "kontrak" | "freelance" | "partime";
  dataStatus: "aktif" | "nonaktif";
  firstJoinDate: string;
  contractDate: string;
  contractEndDate: string;
  annualRaise: string;
  userActive: boolean;
  isShift: boolean;
  penjahitPayrollType: "mingguan" | "bulanan" | "";
  csType: "selling" | "order" | "grosir" | "marketplace" | "";
  bonusGroup: "ava" | "ayres" | "operasional" | "";
  cutiHamil: boolean;
  cutiHamilMulai: string;
  freelanceTipePayroll: "jam" | "pengerjaan" | "custom_pengerjaan" | "harian" | "";
};

const emptyForm: FormState = {
  name: "",
  nip: "",
  unit: "",
  role: "",
  department: "",
  division: "",
  subDivision: "",
  placements: [""],
  costAllocation: "",
  employmentStatus: "kontrak",
  dataStatus: "aktif",
  firstJoinDate: "",
  contractDate: "",
  contractEndDate: "",
  annualRaise: "0",
  userActive: true,
  isShift: false,
  penjahitPayrollType: "",
  csType: "",
  bonusGroup: "",
  cutiHamil: false,
  cutiHamilMulai: "",
  freelanceTipePayroll: "",
};

const inputClassName =
  "h-12 w-full rounded-2xl border border-[#ead7ce] bg-white px-4 text-[#2d1b18] outline-none placeholder:text-[#b1948d] focus:border-[#c8716d] focus:shadow-[0_0_0_4px_rgba(200,113,109,0.12)]";
const selectClassName =
  `${inputClassName} appearance-none bg-[url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='18' height='18' viewBox='0 0 24 24' fill='none' stroke='%23845b52' stroke-width='2.25' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E")] bg-[length:18px_18px] bg-[right_1rem_center] bg-no-repeat pr-11`;

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="space-y-2.5">
      <span className="text-[13px] font-semibold text-[#6f5a54]">{label}</span>
      {children}
    </label>
  );
}

function sanitizeCurrencyInput(value: string) {
  return value.replace(/[^\d]/g, "");
}

function formatRupiahInput(value: string) {
  const digits = sanitizeCurrencyInput(value);
  return digits ? Number(digits).toLocaleString("id-ID") : "";
}

function formatRupiahDisplay(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === "") return "Rp 0";
  const num = typeof value === "number" ? value : Number(String(value).replace(/[^\d.-]/g, ""));
  if (!Number.isFinite(num)) return "Rp 0";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(num);
}

function formatStatus(status: EmployeeListItem["employmentStatus"]) {
  if (status === "training") return "Training";
  if (status === "tetap") return "Tetap";
  if (status === "kontrak") return "Kontrak";
  if (status === "freelance") return "Freelance";
  if (status === "partime") return "Partime";
  return status;
}

function EditIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

function ViewIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function DeleteIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M19 6l-1 14H6L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
    </svg>
  );
}

function SpinnerIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 animate-spin" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" className="opacity-25" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function toFormState(employee: EmployeeListItem): FormState {
  return {
    name: employee.name,
    nip: employee.nip,
    unit: employee.unit ?? "",
    role: employee.role ?? "",
    department: employee.department ?? "",
    division: employee.division ?? "",
    subDivision: employee.subDivision ?? "",
    placements: [employee.placement ?? "", ...employee.extraPlacements],
    costAllocation: employee.costAllocation ?? "",
    employmentStatus: employee.employmentStatus,
    dataStatus: employee.dataStatus,
    firstJoinDate: employee.firstJoinDate ?? "",
    contractDate: employee.contractDate ?? "",
    contractEndDate: employee.contractEndDate ?? "",
    annualRaise: formatRupiahInput(String(Math.trunc(Number(employee.annualRaise) || 0))),
    userActive: employee.userActive,
    isShift: employee.isShift,
    penjahitPayrollType: employee.penjahitPayrollType ?? "",
    csType: employee.csType ?? "",
    bonusGroup: employee.bonusGroup ?? "",
    cutiHamil: employee.cutiHamil ?? false,
    cutiHamilMulai: employee.cutiHamilMulai ?? "",
    freelanceTipePayroll: employee.freelanceTipePayroll ?? "",
  };
}

export default function AdminEmployeesManager({ initialEmployees, lookups, stats }: Props) {
  const confirm = useConfirm();
  const [employees, setEmployees] = useState(initialEmployees);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [viewingEmployee, setViewingEmployee] = useState<EmployeeListItem | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [employeeLoans, setEmployeeLoans] = useState<ItemLoanRecord[]>([]);
  const [loadingLoans, setLoadingLoans] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"aktif" | "nonaktif" | "semua">("aktif");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [toast, setToast] = useState<{ title: string; description: string; type: "success" | "error" } | null>(null);

  const tableScrollRef = useRef<HTMLDivElement | null>(null);
  const ghostScrollRef = useRef<HTMLDivElement | null>(null);
  const [tableScrollWidth, setTableScrollWidth] = useState(0);
  const [ghostBar, setGhostBar] = useState<{ left: number; width: number; visible: boolean }>({
    left: 0,
    width: 0,
    visible: false,
  });

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  // Kosongkan field password tiap kali modal detail dibuka/ditutup/ganti karyawan.
  useEffect(() => {
    setNewPassword("");
    setShowNewPassword(false);
  }, [viewingEmployee]);

  // Ambil catatan peminjaman barang milik karyawan saat modal detail dibuka.
  useEffect(() => {
    if (!viewingEmployee) {
      setEmployeeLoans([]);
      return;
    }
    let cancelled = false;
    setLoadingLoans(true);
    fetch(`/api/admin/item-loans?employeeId=${viewingEmployee.id}`)
      .then((res) => (res.ok ? res.json() : { rows: [] }))
      .then((data: { rows?: ItemLoanRecord[] }) => {
        if (!cancelled) setEmployeeLoans(data.rows ?? []);
      })
      .catch(() => {
        if (!cancelled) setEmployeeLoans([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingLoans(false);
      });
    return () => {
      cancelled = true;
    };
  }, [viewingEmployee]);

  useEffect(() => {
    const tableEl = tableScrollRef.current;
    if (!tableEl) return;

    const recompute = () => {
      const rect = tableEl.getBoundingClientRect();
      const viewportH = window.innerHeight;
      const hasOverflow = tableEl.scrollWidth - tableEl.clientWidth > 1;
      const tableScrollbarVisible = rect.bottom <= viewportH;
      const inView = rect.top < viewportH && rect.bottom > 0;
      setTableScrollWidth(tableEl.scrollWidth);
      setGhostBar({
        left: rect.left,
        width: rect.width,
        visible: hasOverflow && inView && !tableScrollbarVisible,
      });
    };

    recompute();

    const ro = new ResizeObserver(recompute);
    ro.observe(tableEl);
    const inner = tableEl.firstElementChild;
    if (inner) ro.observe(inner);

    window.addEventListener("scroll", recompute, { passive: true });
    window.addEventListener("resize", recompute);

    let lock = false;
    const syncFromTable = () => {
      const ghostEl = ghostScrollRef.current;
      if (!ghostEl || lock) return;
      lock = true;
      ghostEl.scrollLeft = tableEl.scrollLeft;
      requestAnimationFrame(() => {
        lock = false;
      });
    };
    tableEl.addEventListener("scroll", syncFromTable, { passive: true });

    return () => {
      ro.disconnect();
      window.removeEventListener("scroll", recompute);
      window.removeEventListener("resize", recompute);
      tableEl.removeEventListener("scroll", syncFromTable);
    };
  }, []);

  useEffect(() => {
    const ghostEl = ghostScrollRef.current;
    const tableEl = tableScrollRef.current;
    if (!ghostEl || !tableEl) return;
    let lock = false;
    const syncFromGhost = () => {
      if (lock) return;
      lock = true;
      tableEl.scrollLeft = ghostEl.scrollLeft;
      requestAnimationFrame(() => {
        lock = false;
      });
    };
    ghostEl.addEventListener("scroll", syncFromGhost, { passive: true });
    return () => ghostEl.removeEventListener("scroll", syncFromGhost);
  }, [ghostBar.visible]);

  const statusFilteredEmployees = useMemo(() => {
    if (statusFilter === "semua") return employees;
    return employees.filter((employee) => employee.dataStatus === statusFilter);
  }, [employees, statusFilter]);

  const filteredEmployees = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) return statusFilteredEmployees;
    return statusFilteredEmployees.filter((employee) =>
      [
        employee.name,
        employee.nip,
        employee.nik ?? "",
        employee.unit ?? "",
        employee.role,
        employee.department,
        employee.division,
        employee.subDivision ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(keyword),
    );
  }, [statusFilteredEmployees, search]);

  const aktifCount = useMemo(
    () => employees.filter((e) => e.dataStatus === "aktif").length,
    [employees],
  );
  const nonaktifCount = useMemo(
    () => employees.filter((e) => e.dataStatus === "nonaktif").length,
    [employees],
  );

  const timelinePreview = form.firstJoinDate ? calculateEmploymentTimeline(form.firstJoinDate) : null;
  const isTetap = form.employmentStatus === "tetap";

  function updateField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => {
      const next = { ...current, [key]: value };

      if (key === "firstJoinDate" && typeof value === "string") {
        if (!value) {
          next.contractDate = "";
          next.contractEndDate = "";
          return next;
        }

        const timeline = calculateEmploymentTimeline(value);
        if (timeline) {
          next.contractDate = timeline.contractDate;
          next.contractEndDate = timeline.contractEndDate;
        }
      }

      if (key === "contractDate" && typeof value === "string") {
        if (!value) {
          next.contractEndDate = "";
          return next;
        }

        const contractEndDate = addMonthsToIsoDate(value, 12);
        if (contractEndDate) {
          next.contractEndDate = contractEndDate;
        }
      }

      return next;
    });
  }

  function resetForm() {
    setForm(emptyForm);
    setEditingId(null);
    setIsFormOpen(false);
  }

  function openAddForm() {
    setForm(emptyForm);
    setEditingId(null);
    setIsFormOpen(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Download Excel data karyawan sesuai tab aktif (aktif/nonaktif/semua).
  function handleDownloadExcel() {
    const url = `/api/admin/employees/export?status=${statusFilter}`;
    const a = document.createElement("a");
    a.href = url;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    try {
      const body = {
        name: form.name,
        nip: form.nip,
        unit: form.unit,
        role: form.role,
        department: form.department,
        division: form.division,
        subDivision: form.subDivision,
        placement: form.placements[0] ?? "",
        extraPlacements: form.placements.slice(1).filter(Boolean),
        costAllocation: form.costAllocation,
        employmentStatus: form.employmentStatus,
        workStatus: form.employmentStatus,
        dataStatus: form.dataStatus,
        firstJoinDate: form.firstJoinDate,
        contractDate: form.contractDate,
        contractEndDate: form.contractEndDate,
        annualRaise: Number(sanitizeCurrencyInput(form.annualRaise) || 0),
        userActive: form.userActive,
        isShift: form.isShift,
        penjahitPayrollType: form.penjahitPayrollType || null,
        csType: form.csType || null,
        bonusGroup: form.bonusGroup || null,
        cutiHamil: form.cutiHamil,
        cutiHamilMulai: form.cutiHamil ? (form.cutiHamilMulai || null) : null,
        freelanceTipePayroll: form.freelanceTipePayroll || null,
      };

      const response = await fetch(editingId ? `/api/admin/employees/${editingId}` : "/api/admin/employees", {
        method: editingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = (await response.json()) as { message?: string; employee?: EmployeeListItem };
      if (!response.ok || !result.employee) {
        throw new Error(result.message || "Gagal menyimpan data karyawan.");
      }
      setEmployees((current) =>
        editingId
          ? current.map((employee) => (employee.id === editingId ? result.employee! : employee))
          : [result.employee!, ...current],
      );
      setToast({
        type: "success",
        title: editingId ? "Perubahan tersimpan" : "Karyawan ditambahkan",
        description: result.message || "Data berhasil disimpan.",
      });
      resetForm();
    } catch (error) {
      setToast({
        type: "error",
        title: "Simpan gagal",
        description: error instanceof Error ? error.message : "Terjadi kesalahan saat menyimpan data.",
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleEdit(employee: EmployeeListItem) {
    setEditingId(employee.id);
    setForm(toFormState(employee));
    setIsFormOpen(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const identityEntries: Array<{ label: string; value: string }> = viewingEmployee
    ? [
      { label: "Email", value: viewingEmployee.email || "-" },
      { label: "NIP", value: viewingEmployee.nip || "-" },
      { label: "Unit", value: viewingEmployee.unit || "-" },
      { label: "Jabatan", value: viewingEmployee.role || "-" },
    ]
    : [];
  const personalEntries: Array<{ label: string; value: string }> = viewingEmployee
    ? [
      { label: "Jenis Kelamin", value: viewingEmployee.gender || "-" },
      { label: "Tempat Lahir", value: viewingEmployee.birthPlace || "-" },
      { label: "Tanggal Lahir", value: viewingEmployee.birthDate || "-" },
      { label: "NIK", value: viewingEmployee.nik || "-" },
      { label: "Agama", value: viewingEmployee.religion || "-" },
      { label: "Nomor Telepon", value: viewingEmployee.phoneNumber || "-" },
    ]
    : [];
  const workEntries: Array<{ label: string; value: string }> = viewingEmployee
    ? [
      { label: "Departemen", value: viewingEmployee.department || "-" },
      { label: "Divisi", value: viewingEmployee.division || "-" },
      { label: "Sub Divisi", value: viewingEmployee.subDivision || "-" },
      { label: "Penempatan", value: viewingEmployee.placement || "-" },
      { label: "Pembebanan", value: viewingEmployee.costAllocation || "tidak keduanya" },
      { label: "Status Kepegawaian", value: formatStatus(viewingEmployee.employmentStatus) || "-" },
      { label: "Status Data", value: viewingEmployee.dataStatus || "-" },
      { label: "Akun", value: viewingEmployee.userActive ? "Aktif" : "Nonaktif" },
      ...(viewingEmployee.subDivision?.toLowerCase() === "penjahit" && viewingEmployee.penjahitPayrollType
        ? [{ label: "Tipe Payroll Penjahit", value: viewingEmployee.penjahitPayrollType === "mingguan" ? "Mingguan (tgl 1, 8, 16, 25)" : "Bulanan (tgl 25)" }]
        : []),
      ...(viewingEmployee.subDivision?.toLowerCase() === "customer service" && viewingEmployee.csType
        ? [{ label: "Tipe CS", value: { selling: "CS Selling", order: "CS Order", grosir: "CS Grosir", marketplace: "CS Marketplace" }[viewingEmployee.csType] }]
        : []),
      ...(viewingEmployee.cutiHamil
        ? [{ label: "Cuti Hamil", value: viewingEmployee.cutiHamilMulai ? `Aktif (mulai ${viewingEmployee.cutiHamilMulai})` : "Aktif" }]
        : []),
    ]
    : [];
  const financeEntries: Array<{ label: string; value: string }> = viewingEmployee
    ? [
      { label: "Bank", value: viewingEmployee.bank || "-" },
      { label: "No Rekening", value: viewingEmployee.accountNumber || "-" },
      { label: "Kenaikan / Tahun", value: formatRupiahDisplay(viewingEmployee.annualRaise) },
    ]
    : [];
  const timelineEntries: Array<{ label: string; value: string }> = viewingEmployee
    ? [
      { label: "Tanggal Pertama Masuk", value: viewingEmployee.firstJoinDate || "-" },
      { label: "Tanggal Kontrak", value: viewingEmployee.contractDate || "-" },
      { label: "Tanggal Selesai Kontrak", value: viewingEmployee.contractEndDate || "-" },
    ]
    : [];

  async function handleDelete(employee: EmployeeListItem) {
    const ok = await confirm({
      tone: "danger",
      title: "Hapus data karyawan?",
      description: `Data karyawan ${employee.name} (NIP ${employee.nip}) akan dihapus permanen dan tidak bisa dikembalikan.`,
      confirmLabel: "Hapus",
      cancelLabel: "Batal",
    });
    if (!ok) return;
    setDeletingId(employee.id);
    try {
      const response = await fetch(`/api/admin/employees/${employee.id}`, { method: "DELETE" });
      const result = (await response.json()) as { message?: string };
      if (!response.ok) {
        throw new Error(result.message || "Gagal menghapus data karyawan.");
      }
      setEmployees((current) => current.filter((item) => item.id !== employee.id));
      setToast({
        type: "success",
        title: "Karyawan dihapus",
        description: result.message || "Data berhasil dihapus.",
      });
    } catch (error) {
      setToast({
        type: "error",
        title: "Hapus gagal",
        description: error instanceof Error ? error.message : "Terjadi kesalahan saat menghapus data.",
      });
    } finally {
      setDeletingId(null);
    }
  }

  async function handleUpdatePassword() {
    if (!viewingEmployee) return;
    const password = newPassword.trim();
    if (password.length < 6) {
      setToast({
        type: "error",
        title: "Password terlalu pendek",
        description: "Password baru minimal 6 karakter.",
      });
      return;
    }
    setSavingPassword(true);
    try {
      const response = await fetch(`/api/admin/employees/${viewingEmployee.id}/password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const result = (await response.json()) as { message?: string };
      if (!response.ok) {
        throw new Error(result.message || "Gagal memperbarui password.");
      }
      setNewPassword("");
      setShowNewPassword(false);
      setToast({
        type: "success",
        title: "Password diperbarui",
        description: result.message || "Password karyawan berhasil diganti.",
      });
    } catch (error) {
      setToast({
        type: "error",
        title: "Gagal update password",
        description: error instanceof Error ? error.message : "Terjadi kesalahan saat memperbarui password.",
      });
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <div className="space-y-6">
      {toast ? (
        <div className="fixed right-6 top-24 z-50 max-w-sm rounded-[22px] border bg-white px-4 py-4 shadow-[0_18px_40px_rgba(15,23,42,0.14)]">
          <p className="text-sm font-semibold text-[#241716]">{toast.title}</p>
          <p className="mt-1 text-sm text-[#7a6059]">{toast.description}</p>
        </div>
      ) : null}

      <section className="grid gap-4 md:grid-cols-3">
        <article className="rounded-[28px] border border-[#ead7ce] bg-white p-5">
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#a16f63]">Total Karyawan</p>
          <p className="mt-3 text-4xl font-semibold text-[#241716]">{employees.length || stats.totalEmployees}</p>
        </article>
        <article className="rounded-[28px] border border-[#ead7ce] bg-white p-5">
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#a16f63]">Karyawan Kontrak</p>
          <p className="mt-3 text-4xl font-semibold text-[#241716]">{stats.totalContract}</p>
        </article>
        <article className="rounded-[28px] border border-[#ead7ce] bg-[linear-gradient(135deg,#8f1d22_0%,#bb5148_100%)] p-5 text-white">
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-white/70">Pinjaman Aktif</p>
          <p className="mt-3 text-4xl font-semibold">{stats.activeLoans}</p>
        </article>
      </section>

      <div className={isFormOpen ? "grid gap-6 2xl:grid-cols-[680px,minmax(0,1fr)]" : ""}>
        {isFormOpen && (
        <section className="overflow-hidden rounded-[32px] border border-[#ead7ce] bg-[linear-gradient(180deg,#fffdfc_0%,#fff6f2_100%)]">
          <div className="border-b border-[#eddad1] px-6 py-6">
            <div className="inline-flex rounded-full border border-[#f0d8d1] bg-white/90 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.26em] text-[#a16f63]">
              Form Data Karyawan
            </div>
            <h3 className="mt-4 text-2xl font-semibold text-[#241716]">
              {editingId ? "Edit Karyawan" : "Tambah Karyawan"}
            </h3>
          </div>

          <form className="space-y-6 px-6 py-6" onSubmit={handleSubmit}>
            <Field label="Nama"><input value={form.name} onChange={(event) => updateField("name", event.target.value)} className={inputClassName} required /></Field>

            <div className="grid gap-4 md:grid-cols-2">
              <Field label="NIP / No Karyawan">
                {editingId ? (
                  <input
                    value={form.nip}
                    readOnly
                    className={`${inputClassName} cursor-not-allowed bg-[#f5ebe5] text-[#7a6059]`}
                  />
                ) : (
                  <input
                    value="Akan di-generate otomatis dari Departemen.Divisi.Tahun.Urutan"
                    readOnly
                    className={`${inputClassName} cursor-not-allowed bg-[#f5ebe5] text-[#7a6059]`}
                  />
                )}
              </Field>
              <Field label="Unit"><select value={form.unit} onChange={(event) => updateField("unit", event.target.value)} className={selectClassName}><option value="">Pilih unit</option>{lookups.units.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></Field>
            </div>

            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              <Field label="Jabatan"><select value={form.role} onChange={(event) => { updateField("role", event.target.value); if (event.target.value.toLowerCase() !== "freelance") { updateField("freelanceTipePayroll", ""); } }} className={selectClassName}><option value="">Pilih jabatan</option>{lookups.roles.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></Field>
              <Field label="Departemen"><select value={form.department} onChange={(event) => updateField("department", event.target.value)} className={selectClassName}><option value="">Pilih departemen</option>{lookups.departments.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></Field>
              <Field label="Divisi"><select value={form.division} onChange={(event) => updateField("division", event.target.value)} className={selectClassName}><option value="">Pilih divisi</option>{lookups.divisions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></Field>
              <div className="space-y-2">
                <Field label="Sub Divisi"><select value={form.subDivision} onChange={(event) => { const v = event.target.value; updateField("subDivision", v); if (v.toLowerCase() !== "penjahit") { updateField("penjahitPayrollType", ""); } if (v.toLowerCase() !== "customer service") { updateField("csType", ""); } }} className={selectClassName}><option value="">Pilih sub divisi</option>{lookups.subDivisions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></Field>
                {form.subDivision.toLowerCase() === "customer service" ? (
                  <div className="flex flex-wrap gap-4 rounded-[14px] border border-[#ead7ce] bg-[#fff8f5] px-4 py-3">
                    {([
                      { value: "selling", label: "CS Selling" },
                      { value: "order", label: "CS Order" },
                      { value: "grosir", label: "CS Grosir" },
                      { value: "marketplace", label: "CS Marketplace" },
                    ] as const).map((opt) => (
                      <label key={opt.value} className="flex cursor-pointer items-center gap-2 text-sm text-[#2d1b18]">
                        <input type="checkbox" checked={form.csType === opt.value} onChange={() => updateField("csType", form.csType === opt.value ? "" : opt.value)} className="h-4 w-4 accent-[#8f1d22]" />
                        {opt.label}
                      </label>
                    ))}
                  </div>
                ) : null}
              </div>
              <div className="space-y-2">
                <span className="block text-sm font-medium text-[#4a3430]">Penempatan</span>
                {form.placements.map((p, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <select
                      value={p}
                      onChange={(event) => {
                        const next = [...form.placements];
                        next[idx] = event.target.value;
                        updateField("placements", next);
                      }}
                      className={selectClassName + " flex-1"}
                    >
                      <option value="">Pilih penempatan</option>
                      {lookups.placements.map((item) => (
                        <option key={item.value} value={item.value}>{item.label}</option>
                      ))}
                    </select>
                    {idx > 0 && (
                      <button
                        type="button"
                        onClick={() => updateField("placements", form.placements.filter((_, i) => i !== idx))}
                        className="h-12 w-12 flex-shrink-0 rounded-2xl border border-[#f1d0c9] bg-white text-[#b94040] hover:bg-[#fff2f0] text-lg leading-none"
                      >
                        ×
                      </button>
                    )}
                  </div>
                ))}
                {form.placements.length < lookups.placements.length && (
                  <button
                    type="button"
                    onClick={() => updateField("placements", [...form.placements, ""])}
                    className="h-9 rounded-xl border border-[#ead7ce] bg-white px-4 text-xs font-semibold text-[#8f1d22] hover:bg-[#fff5f2]"
                  >
                    + Tambah Penempatan
                  </button>
                )}
              </div>
              <Field label="Pembebanan"><select value={form.costAllocation} onChange={(event) => updateField("costAllocation", event.target.value)} className={selectClassName}><option value="">Pilih pembebanan</option>{lookups.costAllocations.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></Field>
              <Field label="Golongan Bonus"><select value={form.bonusGroup} onChange={(event) => updateField("bonusGroup", event.target.value as FormState["bonusGroup"])} className={selectClassName}><option value="">Pilih golongan bonus</option><option value="ava">AVA Sportivo</option><option value="ayres">Ayres</option><option value="operasional">Operasional (gabungan)</option></select></Field>
            </div>

            <div className="rounded-[18px] border border-[#ead7ce] bg-[#fff8f5] px-5 py-4">
              <label className="flex cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={form.cutiHamil}
                  onChange={(event) => updateField("cutiHamil", event.target.checked)}
                  className="h-4 w-4 accent-[#8f1d22]"
                />
                <span className="text-sm font-semibold text-[#2d1b18]">Cuti Hamil</span>
                <span className="text-xs text-[#a16f63]">(otomatis ke Summary Payroll: gaji pokok harian × hari kerja cuti, maks 25 hari)</span>
              </label>
              {form.cutiHamil ? (
                <div className="mt-3 max-w-xs">
                  <label className="mb-1.5 block text-[13px] font-semibold text-[#6f5a54]">Mulai Cuti Hamil</label>
                  <input
                    type="date"
                    value={form.cutiHamilMulai}
                    onChange={(event) => updateField("cutiHamilMulai", event.target.value)}
                    className={inputClassName}
                  />
                  <p className="mt-1.5 text-xs text-[#a16f63]">
                    Dihitung dari tanggal mulai sampai tgl 25 (cut off). Mulai tgl 7 → hari kerja 7–25. Kosong = 25 hari penuh.
                  </p>
                </div>
              ) : null}
            </div>

            {form.subDivision.toLowerCase() === "penjahit" ? (
              <div className="rounded-[18px] border border-[#ead7ce] bg-[#fff8f5] px-5 py-4">
                <p className="mb-3 text-[13px] font-semibold text-[#6f5a54]">Tipe Payroll Penjahit</p>
                <div className="flex gap-6">
                  <label className="flex cursor-pointer items-center gap-2.5">
                    <input type="radio" name="penjahitPayrollType" value="mingguan" checked={form.penjahitPayrollType === "mingguan"} onChange={() => updateField("penjahitPayrollType", "mingguan")} className="h-4 w-4 accent-[#8f1d22]" />
                    <span className="text-sm text-[#2d1b18]">Mingguan <span className="text-xs text-[#a16f63]">(bayar tgl 1, 8, 16, 25)</span></span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2.5">
                    <input type="radio" name="penjahitPayrollType" value="bulanan" checked={form.penjahitPayrollType === "bulanan"} onChange={() => updateField("penjahitPayrollType", "bulanan")} className="h-4 w-4 accent-[#8f1d22]" />
                    <span className="text-sm text-[#2d1b18]">Bulanan <span className="text-xs text-[#a16f63]">(bayar tgl 25)</span></span>
                  </label>
                </div>
              </div>
            ) : null}

            {form.role.toLowerCase() === "freelance" ? (
              <div className="rounded-[18px] border border-[#c8e6c9] bg-[#f1f8e9] px-5 py-4">
                <p className="mb-3 text-[13px] font-semibold text-[#33691e]">Tipe Payroll Freelance</p>
                <div className="flex flex-wrap gap-5">
                  <label className="flex cursor-pointer items-center gap-2.5">
                    <input type="radio" name="freelanceTipePayroll" value="jam" checked={form.freelanceTipePayroll === "jam"} onChange={() => updateField("freelanceTipePayroll", "jam")} className="h-4 w-4 accent-[#558b2f]" />
                    <span className="text-sm text-[#2d1b18]">Jam <span className="text-xs text-[#6f9a5a]">(otomatis dari absensi)</span></span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2.5">
                    <input type="radio" name="freelanceTipePayroll" value="pengerjaan" checked={form.freelanceTipePayroll === "pengerjaan"} onChange={() => updateField("freelanceTipePayroll", "pengerjaan")} className="h-4 w-4 accent-[#558b2f]" />
                    <span className="text-sm text-[#2d1b18]">Freelance Pengerjaan <span className="text-xs text-[#6f9a5a]">(harga/pcs × jumlah pcs)</span></span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2.5">
                    <input type="radio" name="freelanceTipePayroll" value="custom_pengerjaan" checked={form.freelanceTipePayroll === "custom_pengerjaan"} onChange={() => updateField("freelanceTipePayroll", "custom_pengerjaan")} className="h-4 w-4 accent-[#558b2f]" />
                    <span className="text-sm text-[#2d1b18]">Custom Pengerjaan <span className="text-xs text-[#6f9a5a]">(multi jenis pekerjaan)</span></span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2.5">
                    <input type="radio" name="freelanceTipePayroll" value="harian" checked={form.freelanceTipePayroll === "harian"} onChange={() => updateField("freelanceTipePayroll", "harian")} className="h-4 w-4 accent-[#558b2f]" />
                    <span className="text-sm text-[#2d1b18]">Harian <span className="text-xs text-[#6f9a5a]">(harga/hari × hari masuk)</span></span>
                  </label>
                </div>
              </div>
            ) : null}

            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                <Field label="Status Kepegawaian"><select value={form.employmentStatus} onChange={(event) => updateField("employmentStatus", event.target.value as FormState["employmentStatus"])} className={selectClassName}>{lookups.workStatuses.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></Field>
                <Field label="Status Data"><select value={form.dataStatus} onChange={(event) => updateField("dataStatus", event.target.value as FormState["dataStatus"])} className={selectClassName}>{lookups.dataStatuses.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></Field>
                <Field label="Kenaikan Tiap Tahun"><input value={form.annualRaise} onChange={(event) => updateField("annualRaise", formatRupiahInput(event.target.value))} className={inputClassName} inputMode="numeric" /></Field>
                <Field label="Shift">
                  <label className="flex h-11 items-center gap-2.5 rounded-xl border border-[#e8d5cc] bg-white px-3.5 text-sm text-[#3c2824]">
                    <input
                      type="checkbox"
                      checked={form.isShift}
                      onChange={(event) => updateField("isShift", event.target.checked)}
                      className="h-4 w-4 rounded border-[#c8716d] text-[#8f1d22] focus:ring-[#c8716d]"
                    />
                    <span>Ikut Set Jadwal (Bagan &amp; Master)</span>
                  </label>
                </Field>
              </div>

              <div className={`grid gap-4 md:grid-cols-2 ${isTetap ? "" : "xl:grid-cols-3"}`}>
                <Field label="Tanggal Pertama Masuk"><input type="date" value={form.firstJoinDate} onChange={(event) => updateField("firstJoinDate", event.target.value)} className={inputClassName} required /></Field>
                {!isTetap && (
                  <Field label="Tanggal Kontrak"><input type="date" value={form.contractDate} onChange={(event) => updateField("contractDate", event.target.value)} className={inputClassName} disabled={!editingId} /></Field>
                )}
                {!isTetap && (
                  <Field label="Tanggal Selesai Kontrak"><input type="date" value={form.contractEndDate} onChange={(event) => updateField("contractEndDate", event.target.value)} className={inputClassName} disabled={!editingId} /></Field>
                )}
              </div>

              {!isTetap && (
              <div className="rounded-[28px] border border-[#ead7ce] bg-white/70 p-4">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#a16f63]">Timeline Otomatis</p>
                <p className="mt-2 text-sm text-[#6f5a54]">
                  {editingId
                    ? "Mode edit membuka semua field timeline. Saat create, tanggal kontrak dan selesai kontrak dikunci dan dihitung otomatis dari tanggal pertama masuk."
                    : "Saat tambah karyawan baru, tanggal kontrak dan tanggal selesai kontrak dihitung otomatis dari tanggal pertama masuk dan dibuat read only."}
                </p>
                <div className="mt-4 grid gap-3 md:grid-cols-3">
                  <div className="rounded-[22px] bg-[#f9f3ef] px-4 py-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#a16f63]">Training</p>
                    <p className="mt-2 text-sm font-medium text-[#2f201d]">
                      {timelinePreview
                        ? `${timelinePreview.trainingStartDate} s/d ${timelinePreview.trainingEndDate}`
                        : "Isi tanggal pertama masuk"}
                    </p>
                  </div>
                  <div className="rounded-[22px] bg-[#f9f3ef] px-4 py-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#a16f63]">Mulai Kontrak</p>
                    <p className="mt-2 text-sm font-medium text-[#2f201d]">
                      {timelinePreview?.contractDate || form.contractDate || "-"}
                    </p>
                  </div>
                  <div className="rounded-[22px] bg-[#f9f3ef] px-4 py-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#a16f63]">Selesai Kontrak</p>
                    <p className="mt-2 text-sm font-medium text-[#2f201d]">
                      {timelinePreview?.contractEndDate || form.contractEndDate || "-"}
                    </p>
                  </div>
                </div>
              </div>
              )}
            </div>

            <label className="flex items-center gap-3 rounded-2xl border border-[#ead7ce] bg-white px-4 py-3 text-sm font-medium text-[#5f4a45]">
              <input type="checkbox" checked={form.userActive} onChange={(event) => updateField("userActive", event.target.checked)} className="h-4 w-4 rounded border-[#c8716d] text-[#8f1d22] focus:ring-[#c8716d]" />
              Akun karyawan aktif
            </label>

            <div className="flex flex-wrap gap-3">
              <button type="submit" disabled={isSubmitting} className="inline-flex h-12 items-center justify-center rounded-2xl bg-[#8f1d22] px-6 text-sm font-semibold text-white">
                {isSubmitting ? "Menyimpan..." : editingId ? "Simpan Perubahan" : "Tambah Karyawan"}
              </button>
              <button type="button" onClick={resetForm} className="inline-flex h-12 items-center justify-center rounded-2xl border border-[#e7d4cb] bg-white px-6 text-sm font-semibold text-[#3b2622]">
                Reset Form
              </button>
            </div>
          </form>
        </section>
        )}

        <section className="overflow-hidden rounded-[32px] border border-[#ead7ce] bg-white">
          <div className="border-b border-[#eddad1] px-6 py-5">
            <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.26em] text-[#a16f63]">
                  Tabel Data Karyawan
                </p>
                <h3 className="mt-3 text-2xl font-semibold text-[#241716]">
                  Schema Baru
                </h3>
              </div>
              <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari nama, NIP, NIK, unit, jabatan..." className={`${inputClassName} xl:max-w-sm`} />
                <div className="flex shrink-0 flex-col gap-2">
                  {!isFormOpen && (
                    <button
                      type="button"
                      onClick={openAddForm}
                      className="inline-flex h-12 items-center justify-center whitespace-nowrap rounded-2xl bg-[#8f1d22] px-6 text-sm font-semibold text-white transition hover:bg-[#7a181c]"
                    >
                      + Tambah Karyawan
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleDownloadExcel}
                    className="inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-2xl border border-[#0d7f86] bg-white px-6 text-sm font-semibold text-[#0d7f86] transition hover:bg-[#f0fbfb]"
                    title={`Download data karyawan tab "${statusFilter === "aktif" ? "Aktif" : statusFilter === "nonaktif" ? "Nonaktif" : "Semua"}" ke Excel`}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className="h-4 w-4 shrink-0" aria-hidden="true">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" strokeLinecap="round" strokeLinejoin="round" />
                      <polyline points="7 10 12 15 17 10" strokeLinecap="round" strokeLinejoin="round" />
                      <line x1="12" y1="15" x2="12" y2="3" strokeLinecap="round" />
                    </svg>
                    Download Data Karyawan
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-5 inline-flex flex-wrap gap-1 rounded-2xl border border-[#ead7ce] bg-[#fff8f4] p-1">
              {([
                { value: "aktif", label: "Aktif", count: aktifCount },
                { value: "nonaktif", label: "Nonaktif", count: nonaktifCount },
                { value: "semua", label: "Semua", count: employees.length },
              ] as const).map((tab) => {
                const isActive = statusFilter === tab.value;
                return (
                  <button
                    key={tab.value}
                    type="button"
                    onClick={() => setStatusFilter(tab.value)}
                    className={
                      isActive
                        ? "inline-flex items-center gap-2 rounded-xl bg-[#8f1d22] px-4 py-2 text-sm font-semibold text-white"
                        : "inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-[#7a6059] hover:bg-white"
                    }
                  >
                    {tab.label}
                    <span
                      className={
                        isActive
                          ? "rounded-full bg-white/25 px-2 py-0.5 text-[11px] text-white"
                          : "rounded-full bg-[#ead7ce] px-2 py-0.5 text-[11px] text-[#5f4b40]"
                      }
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div ref={tableScrollRef} className="overflow-auto max-h-[calc(100vh-260px)]">
            <table className="min-w-[2000px] border-collapse text-left">
              <thead className="sticky top-0 z-20">
                <tr className="border-b border-[#efe0d8] bg-[#fff8f4] text-xs uppercase tracking-[0.2em] text-[#9e7467]">
                  <th className="sticky left-0 z-20 bg-[#fff8f4] px-6 py-4 font-semibold shadow-[2px_0_0_0_#efe0d8]">Nama</th>
                  <th className="px-6 py-4 font-semibold">NIP</th>
                  <th className="px-6 py-4 font-semibold">Unit</th>
                  <th className="px-6 py-4 font-semibold">Jabatan</th>
                  <th className="px-6 py-4 font-semibold">Departemen</th>
                  <th className="px-6 py-4 font-semibold">Divisi</th>
                  <th className="px-6 py-4 font-semibold">Sub Divisi</th>
                  <th className="px-6 py-4 font-semibold">Penempatan</th>
                  <th className="px-6 py-4 font-semibold">Pembebanan</th>
                  <th className="px-6 py-4 font-semibold">Status</th>
                  <th className="px-6 py-4 font-semibold">Tgl Masuk</th>
                  <th className="px-6 py-4 font-semibold">Tgl Kontrak</th>
                  <th className="px-6 py-4 font-semibold">Selesai Kontrak</th>
                  <th className="px-6 py-4 font-semibold">Bank</th>
                  <th className="px-6 py-4 font-semibold">No Rekening</th>
                  <th className="px-6 py-4 font-semibold">TTL</th>
                  <th className="px-6 py-4 font-semibold">NIK</th>
                  <th className="px-6 py-4 font-semibold">Telepon</th>
                  <th className="px-6 py-4 font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredEmployees.length ? (
                  filteredEmployees.map((employee) => (
                    <tr key={employee.id} className="border-b border-[#f1e5de] text-sm text-[#513d39] hover:bg-[#fffaf7]">
                      <td className="sticky left-0 z-10 bg-white px-6 py-5 font-semibold uppercase text-[#241716] shadow-[2px_0_0_0_#f1e5de]">{employee.name}</td>
                      <td className="px-6 py-5">{employee.nip}</td>
                      <td className="px-6 py-5">{employee.unit || "-"}</td>
                      <td className="px-6 py-5">{employee.role}</td>
                      <td className="px-6 py-5">{employee.department}</td>
                      <td className="px-6 py-5">{employee.division}</td>
                      <td className="px-6 py-5">{employee.subDivision || "-"}</td>
                      <td className="px-6 py-5">{employee.placement || "-"}</td>
                      <td className="px-6 py-5">{employee.costAllocation || "tidak keduanya"}</td>
                      <td className="px-6 py-5">{formatStatus(employee.employmentStatus)}</td>
                      <td className="px-6 py-5">{employee.firstJoinDate || "-"}</td>
                      <td className="px-6 py-5">{employee.contractDate || "-"}</td>
                      <td className="px-6 py-5">{employee.contractEndDate || "-"}</td>
                      <td className="px-6 py-5">{employee.bank || "-"}</td>
                      <td className="px-6 py-5">{employee.accountNumber || "-"}</td>
                      <td className="px-6 py-5">
                        {[employee.birthPlace, employee.birthDate].filter(Boolean).join(", ") || "-"}
                      </td>
                      <td className="px-6 py-5">{employee.nik || "-"}</td>
                      <td className="px-6 py-5">{employee.phoneNumber || "-"}</td>
                      <td className="px-6 py-5">
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setViewingEmployee(employee)}
                            className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[#d9d6ea] bg-[#faf8ff] text-[#4e3f79] transition hover:border-[#cfc6e7] hover:bg-[#f3efff]"
                            aria-label={`Lihat ${employee.name}`}
                            title="Lihat"
                          >
                            <ViewIcon />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEdit(employee)}
                            className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[#e8d5cc] bg-white text-[#3c2824] transition hover:border-[#d6bbb0] hover:bg-[#fff7f2] hover:text-[#8f1d22]"
                            aria-label={`Edit ${employee.name}`}
                            title="Edit"
                          >
                            <EditIcon />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(employee)}
                            disabled={deletingId === employee.id}
                            className="flex h-10 w-10 items-center justify-center rounded-2xl border border-rose-200 bg-rose-50 text-rose-700 transition hover:border-rose-300 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-60"
                            aria-label={`Hapus ${employee.name}`}
                            title="Hapus"
                          >
                            {deletingId === employee.id ? <SpinnerIcon /> : <DeleteIcon />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={16} className="px-6 py-16 text-center text-[#8a6f68]">
                      Belum ada data yang cocok.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <div
        ref={ghostScrollRef}
        className="fixed z-40 overflow-x-auto border-t border-[#efe0d8] bg-[#fff8f4]/95 shadow-[0_-4px_12px_rgba(0,0,0,0.05)] backdrop-blur"
        aria-hidden="true"
        style={{
          left: ghostBar.left,
          width: ghostBar.width,
          bottom: 0,
          display: ghostBar.visible ? "block" : "none",
        }}
      >
        <div style={{ width: tableScrollWidth, height: 1 }} aria-hidden="true" />
      </div>

      {viewingEmployee ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4">
          <div className="max-h-[92vh] w-full max-w-6xl overflow-hidden rounded-[36px] border border-white/70 bg-[linear-gradient(180deg,#fffdfa_0%,#fff7f2_100%)] shadow-[0_40px_120px_rgba(15,23,42,0.28)]">
            <div className="relative overflow-hidden border-b border-[#ead9d1] bg-[linear-gradient(135deg,#fff8f2_0%,#fff1e8_52%,#fffdfa_100%)] px-6 py-6">
              <div className="absolute -right-10 -top-12 h-40 w-40 rounded-full bg-[#f4cdb8]/35 blur-3xl" />
              <div className="absolute left-1/3 top-0 h-32 w-32 rounded-full bg-[#f8dcca]/35 blur-3xl" />
              <div className="relative flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
                <div className="flex items-start gap-4">
                  <div className="flex h-18 w-18 items-center justify-center rounded-[28px] bg-[linear-gradient(135deg,#8f1d22_0%,#d06c4b_100%)] text-2xl font-semibold text-white shadow-[0_18px_45px_rgba(143,29,34,0.28)]">
                    {viewingEmployee.name.slice(0, 1).toUpperCase()}
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#a16f63]">
                      Detail Karyawan
                    </p>
                    <h3 className="mt-2 text-3xl font-semibold text-[#241716]">{viewingEmployee.name}</h3>
                    <p className="mt-2 text-sm text-[#7a6059]">
                      {viewingEmployee.nip} • {viewingEmployee.role} • {viewingEmployee.department}
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <span className="rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-[#8f1d22] shadow-sm">
                        {formatStatus(viewingEmployee.employmentStatus)}
                      </span>
                      <span className="rounded-full bg-[#f4ebe6] px-3 py-1 text-xs font-semibold text-[#6d524a]">
                        Status data: {viewingEmployee.dataStatus}
                      </span>
                      <span className="rounded-full bg-[#f4ebe6] px-3 py-1 text-xs font-semibold text-[#6d524a]">
                        Akun: {viewingEmployee.userActive ? "Aktif" : "Nonaktif"}
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingEmployee(null)}
                  className="rounded-2xl border border-[#e8d5cc] bg-white/90 px-4 py-2 text-sm font-semibold text-[#3c2824] shadow-sm"
                >
                  Tutup
                </button>
              </div>
            </div>

            <div className="max-h-[calc(92vh-140px)] overflow-y-auto px-6 py-6">
              <div className="grid gap-6 xl:grid-cols-[1.1fr,0.9fr]">
                <div className="space-y-6">
                  <section className="rounded-[30px] border border-[#ead7ce] bg-white p-5 shadow-[0_18px_50px_rgba(15,23,42,0.06)]">
                    <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#a16f63]">
                      Ringkasan
                    </p>
                    <div className="mt-4 grid gap-3 md:grid-cols-2">
                      {identityEntries.map((entry) => (
                        <div key={entry.label} className="rounded-[22px] bg-[#f9f3ef] px-4 py-3">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#a16f63]">
                            {entry.label}
                          </p>
                          <p className="mt-2 break-words text-sm font-medium text-[#2b1e1b]">{entry.value}</p>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="rounded-[30px] border border-[#ead7ce] bg-white p-5 shadow-[0_18px_50px_rgba(15,23,42,0.06)]">
                    <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#a16f63]">
                      Data Personal
                    </p>
                    <div className="mt-4 grid gap-3 md:grid-cols-2">
                      {personalEntries.map((entry) => (
                        <div key={entry.label} className="rounded-[22px] border border-[#f0e1d9] bg-[#fffaf7] px-4 py-3">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#a16f63]">
                            {entry.label}
                          </p>
                          <p className="mt-2 break-words text-sm text-[#3f302c]">{entry.value}</p>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="rounded-[30px] border border-[#ead7ce] bg-white p-5 shadow-[0_18px_50px_rgba(15,23,42,0.06)]">
                    <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#a16f63]">
                      Alamat
                    </p>
                    <div className="mt-4 grid gap-3 md:grid-cols-2">
                      <div className="rounded-[22px] border border-[#f0e1d9] bg-[#fffaf7] px-4 py-4">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#a16f63]">
                          Alamat KTP
                        </p>
                        <p className="mt-2 text-sm leading-6 text-[#3f302c]">{viewingEmployee.addressKtp || "-"}</p>
                      </div>
                      <div className="rounded-[22px] border border-[#f0e1d9] bg-[#fffaf7] px-4 py-4">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#a16f63]">
                          Alamat Rumah / Kost
                        </p>
                        <p className="mt-2 text-sm leading-6 text-[#3f302c]">{viewingEmployee.addressCurrent || "-"}</p>
                      </div>
                    </div>
                  </section>
                </div>

                <div className="space-y-6">
                  <section className="rounded-[30px] border border-[#ead7ce] bg-[linear-gradient(180deg,#fffdfb_0%,#fff7f1_100%)] p-5 shadow-[0_18px_50px_rgba(15,23,42,0.06)]">
                    <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#a16f63]">
                      Organisasi Kerja
                    </p>
                    <div className="mt-4 space-y-3">
                      {workEntries.map((entry) => (
                        <div key={entry.label} className="flex items-start justify-between gap-4 rounded-[20px] bg-white px-4 py-3">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9c766a]">
                            {entry.label}
                          </p>
                          <p className="text-right text-sm font-medium text-[#2f201d]">{entry.value}</p>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="rounded-[30px] border border-[#ead7ce] bg-white p-5 shadow-[0_18px_50px_rgba(15,23,42,0.06)]">
                    <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#a16f63]">
                      Finansial
                    </p>
                    <div className="mt-4 space-y-3">
                      {financeEntries.map((entry) => (
                        <div key={entry.label} className="rounded-[20px] border border-[#f0e1d9] bg-[#fffaf7] px-4 py-3">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#a16f63]">
                            {entry.label}
                          </p>
                          <p className="mt-2 text-sm font-medium text-[#2f201d]">{entry.value}</p>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="rounded-[30px] border border-[#ead7ce] bg-white p-5 shadow-[0_18px_50px_rgba(15,23,42,0.06)]">
                    <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#a16f63]">
                      Timeline Kerja
                    </p>
                    <div className="mt-4 space-y-3">
                      {timelineEntries.map((entry) => (
                        <div key={entry.label} className="rounded-[20px] bg-[#f9f3ef] px-4 py-3">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#a16f63]">
                            {entry.label}
                          </p>
                          <p className="mt-2 text-sm font-medium text-[#2f201d]">{entry.value}</p>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="rounded-[30px] border border-[#ead7ce] bg-white p-5 shadow-[0_18px_50px_rgba(15,23,42,0.06)]">
                    <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#a16f63]">
                      Dokumen
                    </p>
                    <div className="mt-4 rounded-[22px] bg-[linear-gradient(135deg,#fff5ef_0%,#fffdfa_100%)] p-4">
                      <p className="text-sm text-[#6d524a]">
                        Foto KTP
                      </p>
                      {viewingEmployee.ktpPhoto ? (
                        <div className="mt-3 flex flex-wrap gap-2">
                          <a
                            href={viewingEmployee.ktpPhoto}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex rounded-full bg-[#8f1d22] px-4 py-2 text-sm font-semibold text-white shadow-[0_14px_35px_rgba(143,29,34,0.22)]"
                          >
                            Buka Dokumen
                          </a>
                          <a
                            href={viewingEmployee.ktpPhoto}
                            download={`KTP-${viewingEmployee.name ?? "karyawan"}`}
                            className="inline-flex rounded-full border border-[#8f1d22] px-4 py-2 text-sm font-semibold text-[#8f1d22]"
                          >
                            Download
                          </a>
                        </div>
                      ) : (
                        <p className="mt-2 text-sm text-[#8a6f68]">Belum ada file KTP tersimpan.</p>
                      )}
                    </div>
                  </section>

                  <section className="rounded-[30px] border border-[#ead7ce] bg-white p-5 shadow-[0_18px_50px_rgba(15,23,42,0.06)]">
                    <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#a16f63]">
                      Peminjaman Barang
                    </p>
                    {loadingLoans ? (
                      <p className="mt-3 text-sm text-[#8a6f68]">Memuat...</p>
                    ) : employeeLoans.length === 0 ? (
                      <p className="mt-3 text-sm text-[#8a6f68]">Belum ada catatan peminjaman barang.</p>
                    ) : (
                      <div className="mt-4 space-y-3">
                        {employeeLoans.map((loan) => (
                          <div key={loan.id} className="rounded-[22px] bg-[linear-gradient(135deg,#fff5ef_0%,#fffdfa_100%)] p-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-[#241716]">{loan.loanDate || "-"}</span>
                            </div>
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {loan.items.map((it, idx) => (
                                <span key={idx} className="inline-flex rounded-full bg-[#f0f7ff] px-2.5 py-1 text-xs font-medium text-[#2f5d8a] ring-1 ring-[#c8e0f7]">
                                  {it}
                                </span>
                              ))}
                            </div>
                            {loan.note ? (
                              <p className="mt-2 text-xs text-[#7a6059]">{loan.note}</p>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="rounded-[30px] border border-[#ead7ce] bg-white p-5 shadow-[0_18px_50px_rgba(15,23,42,0.06)]">
                    <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#a16f63]">
                      Akun &amp; Keamanan
                    </p>
                    <p className="mt-2 text-sm text-[#8a6f68]">
                      Reset password login Web HR karyawan. Ini <span className="font-semibold">bukan</span> password akun Gmail — hanya untuk masuk aplikasi.
                    </p>
                    <label className="mt-4 block text-[11px] font-semibold uppercase tracking-[0.18em] text-[#a16f63]">
                      Password Baru
                    </label>
                    <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                      <div className="relative flex-1">
                        <input
                          type={showNewPassword ? "text" : "password"}
                          value={newPassword}
                          onChange={(event) => setNewPassword(event.target.value)}
                          placeholder="Minimal 6 karakter"
                          autoComplete="new-password"
                          className="h-11 w-full rounded-2xl border border-[#e2cfc7] bg-[#fffdfa] px-4 pr-12 text-sm text-[#241716] outline-none focus:border-[#c97f5b] focus:shadow-[0_0_0_4px_rgba(201,127,91,0.14)]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPassword((value) => !value)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#a16f63] hover:text-[#8f1d22]"
                        >
                          {showNewPassword ? "Sembunyi" : "Lihat"}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={handleUpdatePassword}
                        disabled={savingPassword || newPassword.trim().length < 6}
                        className="inline-flex h-11 items-center justify-center rounded-2xl bg-[#8f1d22] px-5 text-sm font-semibold text-white shadow-[0_14px_35px_rgba(143,29,34,0.22)] transition hover:bg-[#7a181d] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {savingPassword ? "Menyimpan..." : "Update Password"}
                      </button>
                    </div>
                  </section>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}



