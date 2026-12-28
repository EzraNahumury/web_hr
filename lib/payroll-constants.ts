export const PAYROLL_OMZET_BONUS_RATE = 0.007;

// ===================== LEMBUR (overtime) =====================
// SIAPA yang dapat lembur ditentukan dari JADWAL: jadwal_karyawan.shift = 'lembur'
// (yang di-set admin di bagan "set jadwal"). Ini sumber kebenaran "siapa dijadwalkan lembur".
// Karyawan yang TIDAK dijadwalkan lembur (mis. Manager shift pagi yang kebetulan datang pagi
// dan pulang malam) TIDAK dapat lembur — walau pola jamnya mirip lembur.
//
// Supaya tidak ada "lembur hantu" saat jadwal di-set lembur TAPI karyawan ternyata tidak
// menjalani lembur (mis. jadwal lembur tapi masuk pagi lalu pulang sore, atau masuk siang),
// hari lembur hanya dihitung bila karyawan benar-benar:
//   - HADIR, dan
//   - PULANG malam (jam pulang >= LEMBUR_CHECKOUT_MIN). Pulang sore (<=17:30) -> tidak dihitung.
// Karyawan yang datang siang (telat >= 2 jam) otomatis bernilai 0 lewat rumus di bawah.
export const LEMBUR_CHECKOUT_MIN = "19:30:00";

// NILAI lembur per hari = BASE 2 jam DIKURANGI keterlambatan (handling telat).
// Shift lembur mulai 10:00 = LEMBUR_START_MIN menit sejak 00:00. Telat = menit jam masuk
// setelah 10:00. Telat dibulatkan NAIK ke kelipatan 30 menit (LEMBUR_LATE_ROUND_MIN).
//   jam_lembur_hari = max(0, (LEMBUR_SHIFT_BONUS_HOURS*60) - telat_bulat) / 60
// Contoh: tepat waktu -> 2 jam; telat 30 mnt -> 1,5 jam; telat 1 jam -> 1 jam; telat >= 2 jam -> 0.
// (Keputusan user 28 Des 2026: lembur = 2 jam - telat, dibulatkan 30 menit.)
// Lembur variabel / lebih panjang tetap lewat pengajuan lembur (jam eksplisit, sumber #1).
export const LEMBUR_SHIFT_BONUS_HOURS = 2;
export const LEMBUR_START_MIN = 600; // 10:00 dalam menit sejak 00:00
export const LEMBUR_LATE_ROUND_MIN = 30;

// Ekspresi SQL (MySQL) untuk nilai lembur 1 hari dari absensi `a`, dipakai dengan
// GROUP BY (karyawan, tanggal). MIN(a.jam_masuk) = check-in paling awal hari itu.
// Hasil dalam JAM (bisa pecahan 0,5).
export const LEMBUR_HOURS_SQL = `GREATEST(0, ${LEMBUR_SHIFT_BONUS_HOURS} * 60 - CEILING(GREATEST(0, (HOUR(MIN(a.jam_masuk)) * 60 + MINUTE(MIN(a.jam_masuk))) - ${LEMBUR_START_MIN}) / ${LEMBUR_LATE_ROUND_MIN}) * ${LEMBUR_LATE_ROUND_MIN}) / 60`;

// Varian untuk query single-karyawan (save-path) yang GROUP BY tanggal saja — sama saja,
// MIN tetap aman untuk ONLY_FULL_GROUP_BY.
export const LEMBUR_HOURS_SQL_SINGLE = LEMBUR_HOURS_SQL;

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
