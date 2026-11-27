# Swing IDX · App iPhone

App ini adalah web app (PWA) yang dipasang lewat Safari, tanpa Mac dan tanpa App Store.
Isinya membaca data dari repo `swing-trade` kamu, jadi selalu sama dengan bot Telegram dan dashboard.

## Pasang (sekali saja, ±10 menit, bisa semua dari iPhone)

### 1. Taruh file app di GitHub Pages
1. Simpan `swing-idx-app.zip` ke app **Files**, lalu ketuk zip-nya untuk membuka (jadi folder `swing-idx-app`).
2. Di Safari buka **github.com/new**:
   - Repository name: `swing-idx-app`
   - Pilih **Public** (isinya hanya kode tampilan; data & token kamu tidak ikut).
   - Ketuk **Create repository**.
3. Di halaman repo baru, ketuk **uploading an existing file** → **choose your files** → masuk folder `swing-idx-app` → **Select** semua file → **Commit changes**.
4. Buka **Settings → Pages**. Source: **Deploy from a branch**, Branch: **main** / **(root)** → **Save**.
5. Tunggu 1–2 menit. Alamat app-mu: **https://rezalutfi40.github.io/swing-idx-app/**

### 2. Pasang di Home Screen
1. Buka alamat di atas **di Safari** (bukan Chrome).
2. Ketuk tombol **Share** (kotak dengan panah) → **Add to Home Screen** → **Add**.
3. Buka app dari ikon "Swing IDX". Sekarang tampil layar penuh seperti app biasa.

### 3. Hubungkan ke data botmu
1. Di Safari buka **github.com/settings/personal-access-tokens/new** (Fine-grained token).
   - Token name: `swing-idx-app`, Expiration: 1 tahun (atau sesukamu).
   - Repository access: **Only select repositories** → `swing-trade`.
   - Permissions → Repository permissions:
     - **Contents: Read-only** (wajib)
     - **Actions: Read and write** (opsional, untuk tombol *Proses perintah sekarang*)
   - **Generate token**, salin.
2. Di app: ikon ⚙︎ (kanan atas) → tempel di **Token** → **Simpan & tes koneksi** → harus muncul "✓ Terhubung".
3. Isi **Bot** dengan username bot Telegram-mu (tanpa @), supaya tombol "Salin & buka Telegram" langsung membuka chat bot.

Token hanya tersimpan di iPhone ini dan hanya dikirim ke GitHub.

## Isi app
| Tab | Isi |
|---|---|
| Ringkasan | Ekuitas, untung/rugi, alert berita berbahaya, kandidat teratas, posisi, emas, pantauan |
| Kandidat | Kandidat swing mingguan: skor, siap/tunggu, bar SL → entry → TP, R:R, lot. Ketuk untuk grafik candlestick (harian/mingguan/bulanan), rencana trading, alasan, berita terkait |
| Porto | Posisi dengan status (hold / dekat SL / kena SL / sampai TP), perintah bot, riwayat transaksi |
| Emas | Kategori rekomendasi Antam, harga beli & buyback, tren emas dunia 52 minggu, emasmu |
| Berita | Alert berita Claude (saring negatif/positif/porto) dan Catatan analisa Claude |

## Mencatat transaksi
Tombol **Catat beli / jual / Ubah SL/TP / Setor / Tarik / Beli emas** menyusun perintah bot lengkap
(misal `/beli CMRY 23 1375 1160 1760`) beserta hitungan biaya, risiko ke SL, dan peringatan (kas kurang, lebih dari 3 posisi, risiko > 5%).
Ketuk **Salin & buka Telegram**, tempel, kirim. Bot memprosesnya tiap jam; dengan izin Actions kamu bisa ketuk **Proses sekarang**.
Begitu bot memproses, tab Porto langsung menampilkan posisinya (harga terbarunya ikut di laporan berikutnya).

## Memperbarui app
Upload ulang file yang berubah ke repo `swing-idx-app`. Buka app, tutup, buka lagi: versi baru terpakai.

## Catatan
- Tarik layar ke bawah atau ketuk ↻ untuk muat ulang. App juga memuat ulang sendiri saat dibuka setelah > 5 menit.
- Tanpa internet, app menampilkan data terakhir yang tersimpan (tanda "Offline").
- Tanpa token, app berjalan dalam **mode demo** dengan angka contoh.
- Hasil screening teknikal, bukan nasihat keuangan. Selalu pakai stop loss.
