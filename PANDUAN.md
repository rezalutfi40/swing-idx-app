# Pokoknya App! · App iPhone (v1.6)

Web app (PWA) yang dipasang lewat Safari, tanpa Mac dan tanpa App Store. Dulu bernama **Swing IDX**.
Alamat: **https://rezalutfi40.github.io/swing-idx-app/**

## Ganti nama ke "Pokoknya App!" (v1.6, 29 Nov 2026)
- **Yang berganti:** judul app & nama di ikon Home Screen, tulisan di Beranda dan Pengaturan, dashboard Claude, judul mockup,
  nama 3 jadwal Claude, paket Python bot (`swing/` → `pokoknya/`), nama workflow (`swing-trade` → `pokoknya-bot`),
  nama git bot (`pokoknya-bot`), dan kunci penyimpanan di perangkat (`swingidx.*` → `pokoknya.*`, dipindah otomatis sekali).
- **Yang sengaja tetap:** nama repo `swing-trade` & `swing-idx-app` (jadi alamat app tidak berubah), nama file workflow `swing.yml`
  (dipakai cron-job.org, tombol Pantau di app, dan jadwal Claude), secret, serta garam enkripsi porto (supaya PIN tidak perlu dimasukkan ulang).
- **Nama di Home Screen iPhone:** ikon yang sudah terpasang tetap bernama lama sampai dipasang ulang.
  Hapus ikon lama → buka alamat app di Safari → Share → **Add to Home Screen** (nama otomatis "Pokoknya App!").
  PIN, token, promo tersimpan & daftar Pantau tetap ada karena alamatnya sama.

## Struktur app
- **Beranda** muncul saat app dibuka, dengan tiga pilihan: **Investasi**, **Promo**, dan **Go to Office**.
- Tombol **Investasi | Promo | Kantor** di bar atas untuk pindah; ikon kotak di kiri atas untuk kembali ke Beranda.
- **Investasi** (warna emas), tab: **Ringkasan · Kandidat · Pantau · Emas · Berita**. Sejak v1.5 tab **Porto diganti Pantau**: portofolio tidak lagi ditampilkan (datanya tetap disimpan bot; perintah /beli dkk. masih jalan).
- **Promo** = promo F&B harian, warna biru, 3 tab: **Hari ini** (urut diskon terbesar + filter kategori), **Minggu ini** (pilih tanggal 7 hari ke depan), **Tersimpan** (disimpan di perangkat).
- **Kantor (Go to Office)** = rekomendasi berangkat kerja, warna hijau-teal, 2 tab: **Hari ini** dan **Rute** (lihat bagian di bawah).
- Detail promo: besaran, min. transaksi, maks. diskon, hari berlaku, layanan, periode, metode bayar (dengan ikon), syarat, dan link sumber (Resmi / Berita).
- Logo merchant dimuat dari situs merchant; kalau gagal, tampil inisial.
- Mockup desain: Promo https://claude.ai/artifact/TQbANqVk9SZmbCifrUXtsG · Tab Pantau https://claude.ai/artifact/88k8934QMvjXNMBLEBYiay · Go to Office https://claude.ai/artifact/YUXyArJ4UEoLZrb5n1xB3X
- Dashboard "Pokoknya App!": https://claude.ai/artifact/X3YuQGb4TYpJCd9M5Hkbny

## Cara kerja data
- Setiap kali bot selesai jalan, workflow **feed-app** di repo `swing-trade` membuat `feed.json` dan mengirimnya ke repo `swing-idx-app`.
- **Rekomendasi** (kandidat, Pantau, mendekati setup, emas, berita, catatan Claude) terbuka di perangkat mana pun tanpa login.
  Data pribadi sudah dibuang dari bagian ini: kas, modal, ukuran lot & risiko Rp, emas milikmu, saham yang kamu pegang.
- **Portofolio** dan **Go to Office** ikut di feed yang sama tapi terenkripsi AES-256 dengan PIN-mu. Buka sekali per perangkat lewat **Buka dengan PIN** (Pengaturan → Portofolio, atau kartu terkunci di tab Emas / Kantor).
- **Promo F&B**: jadwal Claude "Pokoknya App! · Promo F&B harian" (setiap hari 05.46 WIB) merangkum promo dari berita, situs bank, e-wallet & brand ke `data/promo.json` di repo `swing-trade`, lalu push. Push itu menjalankan feed-app.
  `publish_feed.py` membuang promo yang sudah lewat atau tanpa link sumber https, lalu memasukkannya ke bagian publik feed (tanpa PIN). Format & uji: README `swing-trade`, `tests/promo_test.py`.

## Pasang di iPhone
1. Buka alamat app di **Safari** → Share → **Add to Home Screen**.
2. Buka dari ikon. Untuk Go to Office & ukuran lot: Pengaturan → Portofolio → **Buka dengan PIN**.
Setelah update versi, tutup & buka lagi app-nya supaya versi baru terpakai.

## Isi ruang Investasi
| Tab | Isi |
|---|---|
| Ringkasan | Kondisi pasar (rezim IHSG), alert berita berbahaya, kandidat teratas, saham Pantau, emas |
| Kandidat | Skor, siap/tunggu, bar SL → entry → TP, R:R, label Syariah, tombol **Pantau**, grafik candlestick, alasan, berita perusahaan. Ukuran lot muncul setelah PIN |
| Pantau | Saham yang kamu klik Pantau: kenaikan sejak dipantau, harga acuan per sesi, status Layak / Waspada / Tidak layak lagi, grafik sejak dipantau, analisa & riwayat status |
| Emas | Rekomendasi Antam, harga beli & buyback, tren emas dunia, emasmu (setelah PIN) |
| Berita | Alert berita Claude (dengan jenis: aksi korporasi, dividen, kinerja, pemegang saham, status bursa…) & catatan analisa |

## Tab Pantau
- Tombol **Pantau** di kartu kandidat dan di layar detail saham. Klik dicatat sampai menit.
- Harga acuan mengikuti sesi saat diklik: sebelum 09.00 atau Sesi I → penutupan Sesi I hari itu (data 30 menit); istirahat siang atau Sesi II → penutupan hari itu; setelah tutup, akhir pekan, libur → penutupan Sesi I hari bursa berikutnya. Jam sesi di `SESI_BURSA` (`config.py` swing-trade).
- Tiap saham dinilai ulang setiap run bot, walau sudah keluar dari kandidat. **Tidak layak lagi**: tembus SL atau MA50 harian, tren mingguan berbalik turun, berita negatif berdampak tinggi. **Waspada**: di bawah MA20 harian, dekat target, berita negatif, 5 minggu tanpa kemajuan.
- Jadwal Claude "Pokoknya App! · Analis saham IDX" menarik berita perusahaan untuk semua saham Pantau dan menulis bagian "👁️ Pantauanmu" (worth it atau 🚩 berhenti) di catatan.
- Klik sampai ke bot: dengan token GitHub (Lanjutan, Actions: Read and write) app menjalankan workflow `swing.yml` input `perintah` = `/pantau KODE <waktu klik>` (tercatat ±2 menit); tanpa token app menyalin `/pantau KODE` untuk dikirim ke bot Telegram (waktu kirim = waktu klik). Berhenti: tombol **Berhenti pantau** atau `/lepas KODE`.
- Data: `data/pantau.json` (bot) → `latest.json` kunci `pantau` → feed bagian publik. Uji: `python tests/pantau_test.py`.

## Mencatat transaksi
Composer **Catat beli / jual / Ubah SL/TP / Setor / Tarik / Beli emas** masih ada di kode, tapi sejak v1.5 tidak ditampilkan (portofolio disembunyikan). Perintah Telegram tetap bisa dipakai langsung.

## Setup awal (sudah dilakukan)
Secrets di repo swing-trade: `APP_REPO_TOKEN` (token fine-grained, repo swing-idx-app, Contents: Read and write), `PORTO_PIN`
(minimal 8 karakter campuran huruf & angka disarankan, karena feed bisa diunduh siapa saja), dan `TOMTOM_API_KEY` (Go to Office).

## Lanjutan (opsional)
Pengaturan → Lanjutan: token GitHub (Contents: Read-only, Actions: Read and write) agar tombol **Pantau** langsung tercatat di bot,
dan untuk membaca repo langsung tanpa menunggu feed (termasuk `data/promo.json` dan `data/commute.json`).

## Catatan
- Feed hanya diperbarui saat bot jalan atau saat promo/berita di-push. Jadwal bawaan GitHub sering telat; pasang cron-job.org sesuai README `swing-trade`.
- Kunci porto lagi: Pengaturan → Portofolio → Kunci lagi. Ganti PIN: ubah secret `PORTO_PIN`; perangkat akan diminta PIN baru.
- Tanpa internet, app menampilkan data terakhir yang tersimpan (tanda "Offline").
- Hasil screening teknikal & berita, bukan nasihat keuangan. Selalu pakai stop loss. Syarat promo bisa berubah, cek lagi sebelum bayar. Waktu tempuh Go to Office adalah perkiraan.

## Go to Office
Ruang ketiga **Kantor** (warna hijau-teal): rekomendasi berangkat kerja tiap pagi hari kerja (transum vs dua rute mobil),
dengan perkiraan tiba, kejadian & berita di rute, dan cuaca. Datanya memakai lokasi rumah & kantor, jadi ikut **dikunci PIN**.
Mesin & pengaturannya ada di repo `swing-trade` (`commute.py`, README bagian Go to Office).
