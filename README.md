# Anyaman Rotan

Aplikasi Android berbahasa Indonesia untuk mencatat produksi anyaman rotan. Catatan disimpan di database SQLite pada HP; fitur pencatatan, laporan, dan cadangan tidak memerlukan internet setelah APK dipasang.

## Isi aplikasi

- Ringkasan barang masuk, selesai, belum dikerjakan, sudah disetor, sisa setoran, dan nilai jasa.
- Model anyaman dengan harga jasa; model dapat diedit atau dinonaktifkan tanpa menghapus riwayat.
- Catatan barang masuk, pekerjaan selesai, dan setoran. Jumlah selesai/setor diperiksa terhadap stok yang tersedia.
- Harga jasa dicatat pada setiap transaksi. Perubahan harga model hanya berlaku untuk transaksi baru.
- Laporan harian, mingguan, bulanan, rentang tanggal, model, dan pemberi pekerjaan; laporan dapat dibagikan, disimpan sebagai PDF, atau diekspor sebagai CSV.
- Cadangan database ke JSON, pemulihan cadangan, dan konfirmasi dua kali sebelum menghapus seluruh data.
- Penyelesaian dan setoran dialokasikan ke barang masuk secara FIFO agar sisa stok per pemberi pekerjaan dapat dilaporkan.

## Membuat dan mengunduh APK hanya dengan HP

1. Buka repositori ini di GitHub, lalu pilih tab **Actions**.
2. Pilih workflow **Build APK Anyaman Rotan**.
3. Tekan **Run workflow**, pilih cabang `main`, kemudian jalankan.
4. Tunggu sampai workflow berstatus berhasil (centang hijau). Build berjalan di GitHub Actions; jangan anggap APK sudah tersedia sebelum proses ini berhasil.
5. Buka hasil proses workflow dan unduh artifact **Anyaman-Rotan-APK**.
6. Ekstrak ZIP artifact, buka `Anyaman-Rotan.apk`, lalu izinkan pemasangan dari sumber tersebut jika Android memintanya.
7. Pastikan nama file hasil adalah `Anyaman-Rotan.apk`, bukan file ZIP. Artifact terbaru juga menyertakan `SHA256SUMS.txt` untuk memeriksa hasil unduhan.

Workflow berjalan otomatis setiap kali ada perubahan ke cabang `main`. APK yang dibuat adalah APK debug untuk pemasangan pribadi, bukan paket rilis Play Store.

Jika memasang build yang lebih baru menampilkan **Aplikasi tidak terpasang**, cadangkan data dari menu **Data**, hapus aplikasi lama, lalu pasang APK terbaru. Build lama dibuat dengan kunci debug sementara yang berbeda-beda, sehingga Android tidak mengizinkan pembaruan langsung. Untuk mencegah masalah itu pada build berikutnya, atur secret repositori `ANYAMAN_DEBUG_KEYSTORE_BASE64` dengan kunci signing debug yang tetap; tanpa secret tersebut, workflow memperingatkan bahwa kunci sementara dipakai.

## Pengembangan

Memerlukan Node.js 22, Java JDK 17, Android SDK, dan Gradle Android:

```sh
npm ci
npm test
npm run android:debug
```

Perintah tersebut membundel aplikasi, menyinkronkan plugin, lalu membangun APK. APK lokal akan berada di `android/app/build/outputs/apk/debug/app-debug.apk`. Jika membuat proyek Android baru dari awal, jalankan `npx cap add android` terlebih dahulu; folder Android sudah disertakan di repositori ini.

## Penyimpanan dan cadangan

Database SQLite berada di penyimpanan aplikasi pada HP. Cadangkan data dari menu **Data** secara berkala dan simpan file JSON ke lokasi terpisah. Pemulihan mengganti seluruh database aktif, sehingga aplikasi meminta konfirmasi terlebih dahulu. Menghapus data aplikasi atau mencopot pemasangan dapat menghapus database di HP; pulihkan dari file cadangan untuk mengembalikannya.

Laporan periode menampilkan transaksi yang terjadi dalam periode yang dipilih, sementara angka sisa stok menunjukkan kondisi terkini. Jika pemberi pekerjaan tidak diisi saat barang masuk, transaksi tersebut masuk ke laporan “tanpa nama pemberi pekerjaan”.
