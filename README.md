# Anyaman Rotan

Aplikasi pencatatan produksi anyaman rotan offline untuk Android.

## Fitur
- Data model dan harga jasa per buah.
- Pencatatan barang masuk, selesai dikerjakan, dan disetor.
- Validasi agar jumlah selesai tidak melebihi barang yang belum dikerjakan.
- Validasi agar jumlah setoran tidak melebihi barang selesai yang belum disetor.
- Ringkasan stok dan nilai jasa berdasarkan jumlah yang disetor.
- Laporan hari ini, 7 hari terakhir, bulan ini, semua tanggal, dan filter per model.
- Tanggal dan jam otomatis mengikuti jam HP.
- Data disimpan di penyimpanan lokal browser/aplikasi.

## Cara membuat APK lewat GitHub dari HP
1. Buat repository baru bernama `Anyaman-Rotan` di GitHub.
2. Upload seluruh isi folder ZIP ini ke repository (termasuk folder `.github`).
3. Buka tab **Actions** di repository.
4. Pilih workflow **Build APK Anyaman Rotan** lalu tekan **Run workflow**. Jika workflow sudah berjalan otomatis setelah upload, buka proses paling baru.
5. Tunggu sampai tanda hijau selesai.
6. Buka proses tersebut, gulir ke bagian **Artifacts**, lalu unduh `Anyaman-Rotan-APK`.
7. Ekstrak ZIP hasil unduhan, lalu pasang `app-debug.apk` di HP Android. Izinkan pemasangan dari sumber tersebut jika Android meminta.

## Catatan penting
- APK hasil GitHub Actions adalah APK debug untuk uji coba/pribadi, bukan rilis Play Store.
- Semua data disimpan di perangkat. Jangan hapus data aplikasi atau uninstall sebelum membuat salinan/backup; fitur ekspor backup database belum disertakan pada versi awal.
- Jam transaksi memakai waktu perangkat. Pastikan tanggal, zona waktu, dan jam HP benar.
- Nilai jasa laporan dihitung dari jumlah barang yang disetor dikalikan harga model saat ini. Jika harga model diubah, laporan lama juga akan memakai harga baru. Catat harga dengan konsisten; fitur penguncian harga per transaksi dapat ditambahkan pada versi berikutnya.
- Sebelum digunakan untuk pencatatan usaha sesungguhnya, uji dengan data contoh dan pastikan perhitungan sesuai kesepakatan pemberi pekerjaan.
