# Swing IDX · App iPhone (v1.4)

Web app (PWA) yang dipasang lewat Safari, tanpa Mac dan tanpa App Store.
Alamat: **https://rezalutfi40.github.io/swing-idx-app/**

## Go to Office (v1.4)
Ruang ketiga **Kantor** (warna hijau-teal), bisa dibuka dari Beranda atau tombol **Investasi | Promo | Kantor** di atas.
Di pagi hari kerja (sebelum 10.00 WIB) kartu Go to Office tampil paling atas di Beranda.
- **Hari ini:** pilih jam berangkat, lihat rekomendasi (transum / mobil via Jagorawi / mobil via Jl Raya Bogor), perkiraan tiba,
  jam berangkat paling lambat, alasan, rentang tiba tiap pilihan terhadap target, kejadian & berita di rute, cuaca rumah & kantor sampai sore,
  dan saran untuk pulang.
- **Rute:** rincian per ruas (jam lewat, menit hari ini vs biasanya, status) dan tabel "kalau berangkat jam lain".
- Datanya memakai lokasi rumah, jadi ikut **dikunci PIN** seperti portofolio. Dihitung bot (workflow `commute` di repo swing-trade).

## Cara kerja data
- Setiap kali bot selesai jalan, workflow **feed-app** di repo `swing-trade` membuat `feed.json` dan mengirimnya ke repo `swing-idx-app`.
- **Rekomendasi** (kandidat, pantauan, emas, berita, catatan Claude) terbuka di perangkat mana pun tanpa login.
  Data pribadi sudah dibuang dari bagian ini: kas, modal, ukuran lot & risiko Rp, emas milikmu, saham yang kamu pegang.
- **Portofolio** ikut di feed yang sama tapi terenkripsi AES-256 dengan PIN-mu. Buka sekali per perangkat lewat **Buka dengan PIN**.

## Pasang fitur ini (sekali, dari PC)

### 1. Perbarui file app
Upload `app.js`, `sw.js`, `styles.css`, `PANDUAN.md` dari `swing-idx-app.zip` ke repo **swing-idx-app**
(Add file → Upload files → seret file → Commit changes). Timpa file lama.

### 2. Token untuk bot menulis feed
github.com/settings/personal-access-tokens/new
- Token name: `swing-feed`
- Repository access: **Only select repositories** → **swing-idx-app**
- Permissions → **Contents: Read and write**
- Generate, salin.

### 3. Secrets di repo swing-trade
swing-trade → Settings → Secrets and variables → Actions → **New repository secret**, dua kali:
- `APP_REPO_TOKEN` = token dari langkah 2
- `PORTO_PIN` = PIN pembuka portofolio pilihanmu

PIN: minimal 6 karakter. Karena feed bisa diunduh siapa saja, **pakai minimal 8 karakter campuran huruf & angka**
(contoh pola: dua kata + angka). PIN angka 6 digit bisa ditebak dengan komputer kuat.

### 4. Tambahkan file bot ke repo swing-trade
Dari `swing-trade-feed.zip`: buka repo **swing-trade** → Add file → Upload files → seret **isi** folder
(`publish_feed.py` dan folder `.github`) → Commit changes.
Ini otomatis menjalankan workflow **feed-app** pertama kali (Actions → feed-app harus hijau).

### 5. Buka app
Muat ulang app. Rekomendasi tampil tanpa token. Ketuk **Buka dengan PIN** sekali di tiap perangkat untuk melihat portofolio.

## Pasang di iPhone
1. Buka alamat app di **Safari** → Share → **Add to Home Screen**.
2. Buka dari ikon. Ketuk **Buka dengan PIN** di tab Porto.

## Isi app
| Tab | Isi |
|---|---|
| Ringkasan | Ekuitas & untung/rugi (setelah PIN), alert berita berbahaya, kandidat teratas, posisi, emas, pantauan |
| Kandidat | Skor, siap/tunggu, bar SL → entry → TP, R:R, grafik candlestick, alasan, berita terkait. Ukuran lot muncul setelah PIN |
| Porto | Posisi & status, riwayat transaksi, perintah bot |
| Emas | Rekomendasi Antam, harga beli & buyback, tren emas dunia, emasmu (setelah PIN) |
| Berita | Alert berita Claude & catatan analisa |

## Mencatat transaksi
Tombol **Catat beli / jual / Ubah SL/TP / Setor / Tarik / Beli emas** menyusun perintah bot (misal `/beli CMRY 23 1375 1160 1760`)
plus hitungan biaya & risiko. Ketuk **Salin & buka Telegram**, tempel, kirim.

## Lanjutan (opsional)
Pengaturan → Lanjutan: token GitHub (Contents: Read-only, Actions: Read and write) untuk tombol **Proses perintah sekarang**
dan membaca repo langsung tanpa menunggu feed. Tidak perlu untuk pemakaian biasa.

## Catatan
- Feed hanya diperbarui saat bot jalan. Jadwal bawaan GitHub sering telat; pasang cron-job.org sesuai README `swing-trade`.
- Kunci porto lagi: Pengaturan → Portofolio → Kunci lagi. Ganti PIN: ubah secret `PORTO_PIN`; perangkat akan diminta PIN baru.
- Tanpa internet, app menampilkan data terakhir yang tersimpan (tanda "Offline").
- Hasil screening teknikal, bukan nasihat keuangan. Selalu pakai stop loss.

## Promo F&B (v1.3)
Saat app dibuka, **Beranda** menampilkan dua pilihan: **Investasi** (isi app sebelumnya: Ringkasan, Kandidat, Porto, Emas, Berita) dan **Promo**.
Tombol **Investasi | Promo** di atas untuk pindah, ikon kotak di kiri atas untuk kembali ke Beranda.

- Promo dirangkum jadwal Claude setiap pagi ke `data/promo.json` di repo `swing-trade`, lalu ikut terkirim lewat `feed.json` (tanpa PIN, tidak ada data pribadi).
- Tab **Hari ini**: promo yang berlaku hari ini, urut diskon terbesar, dengan filter kategori. **Minggu ini**: pilih tanggal 7 hari ke depan. **Tersimpan**: promo yang kamu simpan di perangkat ini.
- Promo tanpa link sumber atau yang sudah lewat tanggalnya dibuang otomatis. Syarat bisa berubah, cek lagi sebelum bayar.
- Logo merchant dimuat dari situs merchant; kalau gagal, tampil inisial.
