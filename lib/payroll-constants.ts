export const PAYROLL_OMZET_BONUS_RATE = 0.007;

// Lembur dari jadwal = FLAT per hari, bukan dari selisih jam absen.
// Keputusan user 28 Des 2026: "shift lembur = tambahan 2 jam saja".
export const LEMBUR_SHIFT_BONUS_HOURS = 2;

// Deteksi "hari lembur" dari POLA JAM ABSENSI AKTUAL, bukan dari label shift.
// Alasan: label shift (jadwal_karyawan.shift & absensi.shift) terbukti tidak reliable —
// bisa diedit belakangan, bisa kosong saat absensi di-input admin, dan window check-in bisa
// tumpang-tindih antar shift. Yang PASTI benar = jam masuk & jam pulang yang tercatat.
// Shift lembur jamnya 10:00–21:00. Pola ini UNIK: hanya lembur yang masuk pagi-menjelang-siang
// DAN pulang malam. Shift lain tidak mungkin lolos dua syarat sekaligus:
//   - pagi (08:30–16:30): pulang <= 17:30  -> gagal syarat pulang.
//   - siang (12:00–21:00): masuk >= 11:45  -> gagal syarat masuk.
//   - jne/ayres: masuk siang/sore          -> gagal syarat masuk.
// Ambang diberi margin dari jam shift lembur: masuk <= 10:30 DAN pulang >= 19:30.
// Tiap hari (hadir) yang lolos = +2 jam lembur (LEMBUR_SHIFT_BONUS_HOURS), apa pun durasinya.
// Lembur variabel/lebih panjang tetap lewat pengajuan lembur (jam eksplisit).
export const LEMBUR_CHECKIN_MAX = "10:30:00";
export const LEMBUR_CHECKOUT_MIN = "19:30:00";

// Program kenaikan gaji tahunan (Insentif Kehadiran & Gaji Kontrak) EFEKTIF sejak 1 Juni 2026.
// Setiap karyawan naik +1 tingkat pada ANNIVERSARY-nya (bulan & tanggal masuk pertama), TAPI
// hanya untuk anniversary yang jatuh SESUDAH tanggal efektif ini. Anniversary pada/sebelum
// 1 Juni 2026 = baseline (TIDAK retroaktif): insentif/gaji tersimpan = nilai manual "sekarang".
// Anniversary yang jatuh PADA/SESUDAH 1 Juni 2026 ikut naik; yang SEBELUM 1 Juni = baseline.
// Akibatnya:
//   - Anniversary 1 Jun–Des → naik mulai 2026 (di bulan anniversary-nya). Mis. masuk 1 Jun → naik Jun 2026;
//     masuk 1 Sep → naik Sep 2026.
//   - Anniversary Jan–31 Mei → 2026 masih baseline (TETAP), naik pertama di anniversary 2027.
export const RAISE_EFFECTIVE_FROM = "2026-06-01";
