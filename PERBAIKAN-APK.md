# Perbaikan build APK Anyaman Rotan

Perubahan:
- Workflow GitHub Actions menjalankan tes aplikasi sebelum build.
- Android SDK platform dan build-tools dipasang secara eksplisit.
- APK debug dibangun ulang dari proyek sumber menggunakan Gradle.
- APK diperiksa dengan zipalign dan apksigner sebelum diunggah sebagai artifact.
- Nama hasil unduhan: `Anyaman-Rotan.apk`.

## Cara membuat APK
1. Unggah seluruh isi proyek ke repository GitHub `Anyaman-Rotan` pada branch `main`.
2. Buka tab Actions.
3. Pilih `Build APK Anyaman Rotan`.
4. Tekan Run workflow.
5. Tunggu sampai semua langkah berstatus berhasil.
6. Unduh artifact `Anyaman-Rotan-APK`, ekstrak ZIP, lalu instal `Anyaman-Rotan.apk`.

## Jika Android menampilkan "Aplikasi tidak terpasang"
- Pastikan file yang dipasang adalah `Anyaman-Rotan.apk` hasil artifact terbaru, bukan ZIP artifact.
- Versi lama APK ditandatangani dengan kunci berbeda. Cadangkan data dari menu **Data**, hapus aplikasi versi lama dari HP, lalu instal APK terbaru.
- Unduh ulang jika ukuran file 0 byte atau unduhan belum selesai.
- Buka Setelan > Keamanan/Privasi > Instal aplikasi tidak dikenal, lalu izinkan aplikasi File Manager yang digunakan.
- Jika tetap gagal, kirim screenshot pesan lengkap dan file `SHA256SUMS.txt` dari artifact.

Catatan: workflow menghasilkan APK debug bertanda tangan otomatis oleh Android Gradle Plugin untuk pengujian/pemasangan pribadi. Untuk Play Store diperlukan konfigurasi signing release tersendiri.

Untuk memakai kunci yang sama pada build selanjutnya, tambahkan secret repositori `ANYAMAN_DEBUG_KEYSTORE_BASE64` berisi keystore debug dalam format Base64. Buat keystore dengan alias `androiddebugkey` dan kata sandi `android` untuk store maupun key. Workflow akan memasangnya sebagai kunci debug sebelum build.
