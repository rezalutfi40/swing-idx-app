/* Pokoknya App! — PWA untuk iPhone (dulu "Swing IDX").
 * Data dibaca dari feed.json (dikirim bot ke repo app ini): rekomendasi terbuka tanpa login,
 * portofolio terenkripsi AES-256-GCM dan dibuka dengan PIN sekali per perangkat.
 * Opsional (Lanjutan): token GitHub untuk membaca repo swing-trade langsung & tombol Proses sekarang.
 * Transaksi tetap dicatat lewat bot Telegram: app menyusun perintahnya, lalu membuka Telegram. */
'use strict';

const VERSION = '1.6.0';
const FEE_BELI = 0.0015, FEE_JUAL = 0.0025, LEMBAR = 100, PERINGATAN_DEKAT_SL = 0.02, TIME_STOP_HARI = 35;
const DEF_CFG = { repo: 'rezalutfi40/swing-trade', branch: 'main', token: '', bot: '', theme: 'light', demo: false };
const KEY = { cfg: 'pokoknya.cfg', cache: 'pokoknya.cache', feed: 'pokoknya.feed', kunci: 'pokoknya.kunci', simpan: 'pokoknya.promoSimpan', pantau: 'pokoknya.pantauLokal' };

/* ---------- penyimpanan ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* abaikan */ } },
};
/* v1.6: nama app jadi "Pokoknya App!". Data lama (kunci "swingidx.*") dipindah sekali ke "pokoknya.*"
   supaya PIN porto, token, promo tersimpan & Pantau di perangkat tidak hilang. */
(function pindahDataLama() {
  Object.values(KEY).forEach((k) => {
    try {
      const lama = 'swingidx.' + k.slice('pokoknya.'.length);
      const v = localStorage.getItem(lama);
      if (v === null) return;
      if (localStorage.getItem(k) === null) localStorage.setItem(k, v);
      localStorage.removeItem(lama);
    } catch (e) { /* abaikan: dicoba lagi saat app dibuka berikutnya */ }
  });
})();
let cfg = Object.assign({}, DEF_CFG, store.get(KEY.cfg, {}));
if (!cfg.temaV2) { cfg.theme = 'light'; cfg.temaV2 = true; } // v1.1: tema terang jadi bawaan
const S = { raw: null, promo: null, commute: null, kantorDep: null, ruteOpsi: null, tabKantor: 'kantor', src: 'none', fetchedAt: null, error: null, loading: false, tab: 'beranda', space: 'beranda', tabInv: 'home', tabPromo: 'promo',
  promoFilter: 'semua', promoHari: null, promoDetail: null, feed: null, locked: false, portoAda: false, feedHilang: false,
  newsFilter: 'semua', newsView: 'alert', sortK: 'skor', tf: 'mingguan', detail: null };
let D = null; // data turunan
let P = null; // promo turunan

/* ---------- util ---------- */
const $ = (s, el = document) => el.querySelector(s);
const SVGNS = 'http://www.w3.org/2000/svg';
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  setProps(el, props);
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c.nodeType ? c : String(c));
  return el;
}
function sv(tag, props, ...kids) {
  const el = document.createElementNS(SVGNS, tag);
  setProps(el, props);
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c.nodeType ? c : String(c));
  return el;
}
function setProps(el, props) {
  if (!props) return;
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.setAttribute('class', v);
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'svg') el.innerHTML = v; // hanya untuk ikon konstanta di file ini
    else el.setAttribute(k, v === true ? '' : v);
  }
}
const num = (v) => (v == null || v === '' || isNaN(+v) ? null : +v);
const nfCache = {};
const nf = (v, d = 0) => {
  if (num(v) == null) return '–';
  const f = nfCache[d] || (nfCache[d] = new Intl.NumberFormat('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d }));
  return f.format(+v);
};
const rp = (v) => (num(v) == null ? '–' : (v < 0 ? '−' : '') + 'Rp ' + nf(Math.abs(v)));
const rpK = (v) => {
  if (num(v) == null) return '–';
  const nf2 = (x) => nf(x, 2).replace(/,00$/, '').replace(/(,\d)0$/, '$1');
  const a = Math.abs(v), s = v < 0 ? '−' : '';
  if (a >= 1e12) return s + 'Rp ' + nf2(a / 1e12) + ' T';
  if (a >= 1e9) return s + 'Rp ' + nf2(a / 1e9) + ' M';
  if (a >= 1e6) return s + 'Rp ' + nf2(a / 1e6) + ' jt';
  if (a >= 1e4) return s + 'Rp ' + nf(a / 1e3, 0) + ' rb';
  return s + 'Rp ' + nf(a);
};
const pct = (v, d = 2) => (num(v) == null ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v), d) + '%');
const tone = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : '');
const tglISO = (s) => {
  if (!s) return null;
  const t = String(s).replace(/(T\d\d:\d\d)([+-]\d\d:\d\d|Z)$/, '$1:00$2');
  const d = new Date(t);
  return isNaN(d) ? null : d;
};
const fmtWaktu = (s, opt) => {
  const d = tglISO(s);
  if (!d) return s || '–';
  return new Intl.DateTimeFormat('id-ID', Object.assign({ timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }, opt)).format(d);
};
const fmtTgl = (iso, opt) => {
  const d = new Date(iso + 'T00:00:00Z');
  return isNaN(d) ? iso : new Intl.DateTimeFormat('id-ID', Object.assign({ timeZone: 'UTC', day: 'numeric', month: 'short', year: '2-digit' }, opt)).format(d);
};
const hariIniJkt = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
const tambahHari = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
/* Angka untuk perintah Telegram: bot membaca titik sebagai ribuan dan koma sebagai desimal. */
const angkaCmd = (v) => {
  const x = Math.round(+v * 100) / 100;
  return Number.isInteger(x) ? String(x) : String(x).replace('.', ',');
};
/* Angka dari input pengguna: "1.375" = 1375, "1,5" = 1,5, "2499000" = 2499000 */
const parseNum = (s) => {
  s = String(s || '').trim().replace(/\s|Rp/gi, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const v = parseFloat(s);
  return isNaN(v) ? null : v;
};

const IC = {
  chev: '<path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z" fill="currentColor"/>',
  mata: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.8" fill="none" stroke="currentColor" stroke-width="2"/>',
  cek: '<path d="M5 12l5 5 9-10" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
};
const chev = () => sv('svg', { class: 'chev', viewBox: '0 0 24 24', svg: IC.chev });

/* ---------- toast ---------- */
let toastT;
function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), ms);
}

/* ---------- ambil data ---------- */
async function gh(path) {
  const url = `https://api.github.com/repos/${cfg.repo}/contents/${path}?ref=${encodeURIComponent(cfg.branch || 'main')}`;
  let r;
  try {
    r = await fetch(url, { cache: 'no-store', headers: { Authorization: 'Bearer ' + cfg.token.trim(), Accept: 'application/vnd.github.raw+json', 'X-GitHub-Api-Version': '2022-11-28' } });
  } catch (e) {
    throw new Error('Tidak bisa terhubung ke GitHub. Cek koneksi internet.');
  }
  if (r.status === 404) return null;
  if (r.status === 401) throw new Error('Token GitHub ditolak: salah atau sudah kedaluwarsa. Buat token baru di Pengaturan.');
  if (r.status === 403 || r.status === 429) {
    const sisa = r.headers.get('x-ratelimit-remaining');
    throw new Error(sisa === '0' ? 'Batas akses GitHub habis untuk sementara. Coba lagi beberapa menit lagi.' : 'Token tidak punya izin membaca repo ini (Contents: Read-only).');
  }
  if (!r.ok) throw new Error('GitHub menjawab HTTP ' + r.status + '.');
  return r.text();
}

/* ---------- enkripsi porto (pasangan publish_feed.py) ---------- */
const b64d = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
const b64e = (u) => btoa(String.fromCharCode(...u));
async function turunkanKunci(pin, p) {
  const dasar = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: b64d(p.salt), iterations: p.iter }, dasar, 256);
  return new Uint8Array(bits);
}
async function dekripsi(p, raw) {
  const k = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  const isi = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(p.iv) }, k, b64d(p.ct));
  return JSON.parse(new TextDecoder().decode(isi));
}

/** Pasang feed: buka porto bila kunci tersimpan di perangkat ini, kalau tidak pakai bagian publik. */
async function pakaiFeed(feed) {
  S.feed = feed;
  S.portoAda = !!feed.porto;
  S.promo = (feed.publik && feed.publik.promo) || null;
  const k = store.get(KEY.kunci);
  if (feed.porto && k && k.salt === feed.porto.salt) {
    try {
      const d = await dekripsi(feed.porto, b64d(k.k));
      S.raw = { latest: d.latest || {}, berita: d.berita, catatan: d.catatan || '', portfolio: d.portfolio };
      S.commute = d.commute || null;
      S.locked = false;
      return;
    } catch (e) { store.del(KEY.kunci); } // PIN diganti di bot: minta PIN lagi
  }
  const p = feed.publik || {};
  S.raw = { latest: p.latest || {}, berita: p.berita, catatan: p.catatan || '', portfolio: null };
  S.commute = null;
  S.locked = true;
}

async function load(manual) {
  if (S.loading) return;
  S.loading = true;
  setRefreshing(true);
  try {
    S.feedHilang = false;
    if (cfg.demo) {
      await pakaiDemo();
    } else if (cfg.token) {
      const [lt, br, ct, pf, pr, cm] = await Promise.all([
        gh('data/latest.json'),
        gh('data/berita.json').catch(() => null),
        gh('data/catatan_ai.md').catch(() => null),
        gh('data/portfolio.json').catch(() => null),
        gh('data/promo.json').catch(() => null),
        gh('data/commute.json').catch(() => null),
      ]);
      if (lt == null) throw new Error('data/latest.json tidak ditemukan. Cek nama repo, branch, dan akses token ke repo itu.');
      const parse = (t) => { try { return t ? JSON.parse(t) : null; } catch (e) { return null; } };
      S.raw = { latest: JSON.parse(lt), berita: parse(br), catatan: ct || '', portfolio: parse(pf) };
      S.promo = parse(pr);
      S.commute = parse(cm);
      S.src = 'live'; S.locked = false; S.portoAda = true;
      store.set(KEY.cache, { raw: S.raw, promo: S.promo, commute: S.commute, fetchedAt: new Date().toISOString(), repo: cfg.repo });
    } else {
      let r;
      try { r = await fetch('feed.json?t=' + Date.now(), { cache: 'no-store' }); } catch (e) { throw new Error('Tidak ada koneksi internet.'); }
      if (r.status === 404) { S.feedHilang = true; await pakaiDemo(); }
      else if (!r.ok) throw new Error('Server menjawab HTTP ' + r.status + '.');
      else {
        const feed = await r.json();
        await pakaiFeed(feed);
        S.src = 'feed';
        store.set(KEY.feed, { feed, fetchedAt: new Date().toISOString() });
      }
    }
    S.fetchedAt = new Date().toISOString();
    S.error = null;
    if (manual) toast('Data diperbarui');
  } catch (e) {
    S.error = e.message || String(e);
    if (!S.raw || S.src === 'demo') {
      if (cfg.token) {
        const c = store.get(KEY.cache);
        if (c && c.repo === cfg.repo && c.raw) { S.raw = c.raw; S.promo = c.promo || null; S.commute = c.commute || null; S.src = 'cache'; S.fetchedAt = c.fetchedAt; S.locked = false; }
      } else {
        const c = store.get(KEY.feed);
        if (c && c.feed) { await pakaiFeed(c.feed); S.src = 'cache'; S.fetchedAt = c.fetchedAt; }
      }
      if (!S.raw) S.src = 'none';
    } else if (S.src === 'live' || S.src === 'feed') S.src = 'cache';
    if (manual) toast(S.error, 4000);
  } finally {
    S.loading = false;
    setRefreshing(false);
    derive();
    renderAll();
  }
}

async function pakaiDemo() {
  const r = await fetch('demo.json', { cache: 'no-cache' });
  const d = await r.json();
  S.raw = { latest: d.latest, berita: d.berita, catatan: d.catatan, portfolio: null };
  // tanggal promo contoh relatif terhadap hari ini supaya demo selalu terisi
  const hi = hariIniJkt();
  S.promo = d.promo ? Object.assign({}, d.promo, { diperbarui: null, promo: (d.promo.promo || []).map((p) => Object.assign({}, p,
    { mulai: p.mulai_hari != null ? tambahHari(hi, p.mulai_hari) : p.mulai, sampai: p.sampai_hari != null ? tambahHari(hi, p.sampai_hari) : p.sampai })) }) : null;
  S.commute = d.commute ? Object.assign({}, d.commute, { tanggal: hi, diperbarui: null }) : null;
  S.src = 'demo'; S.locked = false; S.portoAda = false;
}

function setRefreshing(on) {
  $('#btn-refresh').classList.toggle('spin', on);
}

/* ---------- data turunan (setara dashboard_json.py + portfolio.nilai) ---------- */
function statusPosisi(h, sl, tp, hari) {
  if (sl && h <= sl) return '⛔ kena SL, disiplin jual';
  if (tp && h >= tp) return '🎯 sampai TP, amankan profit';
  if (sl && h <= sl * (1 + PERINGATAN_DEKAT_SL)) return '⚠️ dekat SL';
  if (hari != null && hari >= TIME_STOP_HARI) return `⏳ sudah ${Math.floor(hari / 7)} minggu belum sampai TP, evaluasi (time stop)`;
  return 'hold';
}

function derive() {
  derivePromo();
  if (!S.raw) { D = null; return; }
  const L = S.raw.latest || {};
  const port = L.portfolio || {};
  const conf = L.config || {};
  const kandidat = (L.kandidat || []).map((k) => Object.assign({}, k, {
    alasan: Array.isArray(k.alasan) ? k.alasan : String(k.alasan || '').split('; ').filter(Boolean),
    siap: k.konfirmasi === true || k.konfirmasi === 'siap',
  }));

  // grafik per kode → timeframe
  const grafik = {};
  for (const g of L.grafik || []) ((grafik[g.kode] = grafik[g.kode] || {})[g.tf] = grafik[g.kode][g.tf] || []).push(g);
  for (const k of Object.keys(grafik)) for (const tf of Object.keys(grafik[k])) grafik[k][tf].sort((a, b) => (a.tanggal < b.tanggal ? -1 : 1));

  const harga = {};
  for (const k of Object.keys(grafik)) { const hr = grafik[k].harian; if (hr && hr.length) harga[k] = hr[hr.length - 1].close; }
  for (const k of kandidat) harga[k.kode] = k.harga;
  for (const p of port.posisi || []) harga[p.kode] = p.harga;

  // Posisi: portfolio.json (langsung setelah perintah Telegram diproses) bila ada, dinilai dengan harga di latest.json
  let posisi = (port.posisi || []).map((p) => Object.assign({}, p));
  let kas = port.kas, modalAwal = port.modal_awal, terealisasi = port.terealisasi, belumDinilai = false;
  const PF = S.raw.portfolio;
  const hariIni = hariIniJkt();
  if (PF && PF.posisi) {
    const lama = Object.fromEntries(posisi.map((p) => [p.kode, p]));
    posisi = Object.entries(PF.posisi).map(([kode, pos]) => {
      const lp = lama[kode];
      const adaHarga = harga[kode] != null;
      const hg = adaHarga ? harga[kode] : pos.avg;
      const lembar = pos.lot * LEMBAR, nl = lembar * hg, modal = lembar * pos.avg;
      const pl = nl * (1 - FEE_JUAL) - modal;
      let hari = null;
      if (pos.tgl_beli) hari = Math.round((new Date(hariIni) - new Date(pos.tgl_beli)) / 864e5);
      if (!lp || lp.lot !== pos.lot || Math.abs(lp.avg - pos.avg) > 0.01) belumDinilai = true;
      return { kode, lot: pos.lot, avg: pos.avg, harga: hg, nilai: Math.round(nl), pl: Math.round(pl),
        pl_pct: modal ? Math.round((pl / modal) * 10000) / 100 : 0, sl: pos.sl, tp: pos.tp, hari,
        status: statusPosisi(hg, pos.sl, pos.tp, hari), tanpaHarga: !adaHarga, tgl_beli: pos.tgl_beli };
    });
    if (Object.keys(lama).some((k) => !PF.posisi[k])) belumDinilai = true;
    kas = PF.kas; modalAwal = PF.modal_awal; terealisasi = PF.terealisasi;
  }
  const nilaiSaham = posisi.reduce((a, p) => a + p.lot * LEMBAR * p.harga, 0);
  const ekuitas = (kas || 0) + nilaiSaham;
  const plTotal = ekuitas - (modalAwal || 0);

  // berita
  const urut = { tinggi: 0, sedang: 1, rendah: 2 };
  const berita = ((S.raw.berita && S.raw.berita.alert) || []).map((a) => ({
    waktu: String(a.waktu || ''), sentimen: String(a.sentimen || 'netral'), dampak: String(a.dampak || ''),
    kategori: String(a.kategori || ''), jenis: String(a.jenis || ''), terkait: String(a.terkait || ''), judul: String(a.judul || ''),
    ringkasan: String(a.ringkasan || ''), sumber: String(a.sumber || ''),
    url: /^https:\/\//.test(a.url || '') ? a.url : '',
    kode: (Array.isArray(a.kode) ? a.kode : String(a.kode || '').split(',')).map((x) => x.trim().toUpperCase()).filter(Boolean),
  })).sort((a, b) => (b.waktu.slice(0, 10).localeCompare(a.waktu.slice(0, 10)) || (urut[a.dampak] ?? 3) - (urut[b.dampak] ?? 3) || b.waktu.localeCompare(a.waktu)));
  const tglBeritaTerbaru = berita.length ? berita[0].waktu.slice(0, 10) : '';
  const negTinggi = berita.filter((b) => b.sentimen === 'negatif' && b.dampak === 'tinggi' && b.waktu.slice(0, 10) === tglBeritaTerbaru).length;

  // level per kode untuk grafik
  const level = {};
  for (const k of kandidat) level[k.kode] = { entry_bawah: k.entry_bawah, entry_atas: k.entry_atas, sl: k.sl, tp1: k.tp1, tp2: k.tp2 };
  for (const p of posisi) level[p.kode] = Object.assign({}, level[p.kode] || {}, { sl: p.sl, tp1: p.tp, avg: p.avg });
  const pantau = derivePantau(L);
  for (const x of pantau) {
    if (!level[x.kode] && (num(x.sl) != null || num(x.tp1) != null)) level[x.kode] = { sl: x.sl, tp1: x.tp1, tp2: x.tp2 };
    if (harga[x.kode] == null && num(x.harga) != null) harga[x.kode] = x.harga;
  }

  D = {
    locked: S.locked, L, kandidat, posisi, pantau, grafik, level, harga, berita, negTinggi, pasar: L.pasar || null,
    ringkasan: { modal_awal: modalAwal, kas, nilai_saham: nilaiSaham, ekuitas, pl_total: plTotal,
      pl_total_pct: modalAwal ? (plTotal / modalAwal) * 100 : 0, terealisasi, belumDinilai },
    emas: L.emas || null,
    watchlist: L.watchlist || [],
    maks: conf.maks_posisi || 3,
    risiko: conf.risiko_per_trade || 0.05,
    maMa: L.grafik_ma || {},
    catatan: String(S.raw.catatan || '').trim(),
    riwayat: (PF && PF.riwayat) || [],
  };
}

/* ---------- Pantau: saham yang kamu klik untuk dipantau (pasangan pokoknya/pantau.py) ---------- */
const ST_PANTAU = { layak: ['Layak dipantau', 'up'], waspada: ['Waspada', 'warn'], tidak: ['Tidak layak lagi', 'down'], menunggu: ['Menunggu acuan', ''] };
const SESI_NAMA = { I: 'Sesi I', II: 'Sesi II', luar: 'di luar jam bursa' };
const ACUAN_NAMA = { tutup_sesi1: 'penutupan sesi I', tutup_hari: 'penutupan hari' };
const JENIS_BERITA = { aksi_korporasi: 'Aksi korporasi', dividen: 'Dividen', kinerja: 'Kinerja keuangan', pemegang_saham: 'Pemegang saham',
  status_bursa: 'Status bursa & indeks', operasional: 'Operasional & kontrak', hukum_utang: 'Hukum & utang', analis: 'Rekomendasi analis' };

/** Waktu sekarang di WIB, format ISO menit: 2026-11-30T10:42+07:00 */
function isoWIB(d = new Date()) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d);
  const g = (t) => (p.find((x) => x.type === t) || {}).value;
  return `${g('year')}-${g('month')}-${g('day')}T${g('hour')}:${g('minute')}+07:00`;
}
/** Sama dengan pantau.sesi_klik di bot (tanpa daftar libur). */
function sesiKlik(iso) {
  const tgl = iso.slice(0, 10), jm = keMenit(iso.slice(11, 16));
  const hari = new Date(tgl + 'T00:00:00Z').getUTCDay();
  const berikut = () => { let t = tambahHari(tgl, 1); while ([0, 6].includes(new Date(t + 'T00:00:00Z').getUTCDay())) t = tambahHari(t, 1); return t; };
  if (hari >= 1 && hari <= 5) {
    if (jm < keMenit(hari === 5 ? '11:30' : '12:00')) return { sesi: 'I', tgl, jenis: 'tutup_sesi1' };
    if (jm < keMenit('16:15')) return { sesi: 'II', tgl, jenis: 'tutup_hari' };
  }
  return { sesi: 'luar', tgl: berikut(), jenis: 'tutup_sesi1' };
}
const teksAcuan = (s) => ACUAN_NAMA[s.jenis || s.acuan_jenis] + ' ' + fmtTgl(s.tgl || s.acuan_tanggal, { year: undefined });

function pantauLokal() { return store.get(KEY.pantau, []); }
/** Gabungkan daftar dari bot dengan klik di perangkat ini yang belum diproses bot. */
function derivePantau(L) {
  const bot = (L.pantau || []).map((x) => Object.assign({}, x, { pending: null }));
  const ada = new Set(bot.map((x) => x.kode));
  const batas = Date.now() - 3 * 864e5;
  const lokal = pantauLokal().filter((q) => {
    const t = tglISO(q.klik);
    if (!t || t < batas) return false;
    return q.aksi === 'tambah' ? !ada.has(q.kode) : ada.has(q.kode);
  });
  store.set(KEY.pantau, lokal);
  for (const q of lokal) {
    if (q.aksi === 'tambah') {
      const s = sesiKlik(q.klik);
      bot.push({ kode: q.kode, klik: q.klik, sesi: s.sesi, acuan_tanggal: s.tgl, acuan_jenis: s.jenis, sumber: q.sumber, status: 'menunggu', pending: 'tambah',
        ket: q.kirim === 'telegram' ? 'Menunggu bot membaca perintah Telegram-mu (jadwal berikutnya).' : 'Bot sedang mencatat, muncul ±2 menit lagi.' });
    } else { const x = bot.find((y) => y.kode === q.kode); if (x) x.pending = 'lepas'; }
  }
  const rank = { tidak: 0, waspada: 1, layak: 2, menunggu: 3 };
  return bot.sort((a, b) => (rank[a.status] ?? 4) - (rank[b.status] ?? 4) || (b.pct ?? -99) - (a.pct ?? -99));
}
const sedangDipantau = (kode) => !!(D && D.pantau.some((x) => x.kode === kode && x.pending !== 'lepas'));

function chipPantau(x) {
  if (x.pending === 'lepas') return h('span', { class: 'chip' }, 'Dilepas…');
  if (x.pending === 'tambah') return h('span', { class: 'chip gold' }, 'Dicatat…');
  const [t, c] = ST_PANTAU[x.status] || [x.status_teks || x.status || '–', ''];
  return h('span', { class: 'chip ' + c }, t);
}
function teksSejak(x) {
  const bagian = ['Dipantau ' + fmtWaktu(x.klik, { weekday: 'short', day: 'numeric', month: 'numeric', hour: undefined, minute: undefined }),
    SESI_NAMA[x.sesi] || ''];
  if (x.hari_bursa != null) bagian.push('hari ke-' + (x.hari_bursa + 1));
  return bagian.filter(Boolean).join(' · ');
}
function sparkPantau(x, w = 96, hgt = 36) {
  const seri = (x.seri || []).map((d) => d.c).filter((v) => num(v) != null);
  if (seri.length < 2 || num(x.acuan) == null) return null;
  const vals = seri.concat([x.acuan]);
  const lo = Math.min(...vals), hi = Math.max(...vals), r = hi - lo || 1;
  const y = (v) => (hgt - 4 - ((v - lo) / r) * (hgt - 8)).toFixed(1);
  const pts = seri.map((v, i) => ((i * w) / (seri.length - 1)).toFixed(1) + ',' + y(v)).join(' ');
  const col = seri[seri.length - 1] >= x.acuan ? 'var(--up)' : 'var(--down)';
  return sv('svg', { class: 'spark', viewBox: `0 0 ${w} ${hgt}`, width: w, height: hgt, role: 'img', 'aria-label': 'Pergerakan ' + x.kode + ' sejak dipantau ' + pct(x.pct, 1) },
    sv('line', { x1: 0, x2: w, y1: y(x.acuan), y2: y(x.acuan), stroke: 'var(--fg-3)', 'stroke-width': 1, 'stroke-dasharray': '3 3' }),
    sv('polyline', { points: pts, fill: 'none', stroke: col, 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
}

function kartuPantau(x) {
  const t = tone(x.pct);
  const adaAcuan = num(x.acuan) != null && x.pct != null;
  return h('div', { class: 'card tap pantau' + (x.pending === 'lepas' ? ' redup' : ''), onclick: () => openDetail(x.kode) },
    h('div', { class: 'row', style: 'gap:8px' }, h('span', { class: 'kode' }, x.kode),
      x.syariah ? h('span', { class: 'chip up' }, 'Syariah') : null,
      h('span', { class: 'chip' }, x.sumber === 'kandidat' ? 'dari Kandidat' : 'manual'),
      h('span', { style: 'margin-left:auto' }, chipPantau(x))),
    h('div', { class: 'cap', style: 'margin-top:4px' }, teksSejak(x)),
    adaAcuan ? h('div', { class: 'row', style: 'margin-top:10px;align-items:flex-end' },
      h('div', null, h('div', { class: 'cap' }, 'acuan ' + nf(x.acuan) + ' → kini'), h('div', { class: 'p-now' }, nf(x.harga))),
      h('div', { class: 'grow' }, h('div', { class: 'p-pct ' + t }, pct(x.pct, 1)), h('div', { class: 'cap' }, (x.rp_lot >= 0 ? '+' : '−') + 'Rp ' + nf(Math.abs(x.rp_lot || 0)) + '/lot')),
      sparkPantau(x))
      : h('div', { class: 'cap', style: 'margin-top:10px' }, 'Harga acuan: ' + teksAcuan(x) + (x.acuan_perkiraan ? ' (perkiraan)' : '')),
    x.ket ? h('div', { class: 'p-ket' }, x.ket) : null);
}

function ringkasPantau() {
  const ada = D.pantau.filter((x) => x.pct != null);
  const rata = ada.length ? ada.reduce((a, x) => a + x.pct, 0) / ada.length : null;
  const n = (s) => D.pantau.filter((x) => x.status === s).length;
  return h('div', { class: 'card' }, h('div', { class: 'kv', style: 'margin-top:0' },
    h('div', null, h('div', { class: 'v ' + tone(rata) }, rata == null ? '–' : pct(rata, 1)), h('div', { class: 'k' }, 'Rata-rata sejak dipantau')),
    h('div', null, h('div', { class: 'v up' }, nf(n('layak'))), h('div', { class: 'k' }, 'Layak dipantau')),
    h('div', null, h('div', { class: 'v ' + (n('tidak') ? 'down' : n('waspada') ? 'warn' : '') }, nf(n('waspada') + n('tidak'))), h('div', { class: 'k' }, n('waspada') + ' waspada · ' + n('tidak') + ' tidak layak'))));
}

function renderPantau(el) {
  if (!D) return noData(el, 'Pantau');
  el.replaceChildren(...pageHead('Pantau'));
  el.append(h('p', { class: 'muted', style: 'margin:-8px 4px 14px;font-size:14px' },
    'Saham yang kamu klik Pantau. Claude menilai ulang & menarik beritanya tiap laporan, walau sudah keluar dari kandidat.'));
  if (!D.pantau.length) {
    el.append(h('div', { class: 'card empty' }, h('div', { class: 'em' }, '👁️'), h('b', null, 'Belum ada saham dipantau'),
      'Ketuk Pantau di kartu kandidat atau di halaman detail saham. Harga saat kamu klik jadi titik awal hitungan.',
      h('div', { class: 'btn-row' }, h('button', { class: 'btn primary small', onclick: () => switchTab('kandidat') }, 'Lihat kandidat'))));
  } else {
    el.append(ringkasPantau());
    const F = [['semua', 'Semua'], ['layak', 'Layak'], ['waspada', 'Waspada'], ['tidak', 'Tidak layak']];
    const f = S.pantauF || 'semua';
    el.append(h('div', { class: 'chips', style: 'margin-top:14px' }, F.map(([k, t]) => {
      const n = k === 'semua' ? D.pantau.length : D.pantau.filter((x) => x.status === k).length;
      return h('button', { class: f === k ? 'on' : '', onclick: () => { S.pantauF = k; renderPantau(el); } }, t + ' ' + n);
    })));
    const rows = D.pantau.filter((x) => f === 'semua' || x.status === f);
    el.append(...(rows.length ? rows.map(kartuPantau) : [h('div', { class: 'card empty', style: 'padding:22px' }, 'Tidak ada saham di saringan ini.')]));
  }
  el.append(h('button', { class: 'btn ghost', style: 'width:100%;margin-top:16px', onclick: openAturanPantau }, 'Cara harga acuan dicatat'));
  el.append(h('p', { class: 'foot-note' }, 'Bukan nasihat keuangan. Status dihitung dari tren mingguan, MA harian, stop loss & berita.'));
}

function openAturanPantau() {
  const baris = (a, b, c) => h('div', { class: 'list-item', style: 'cursor:default;align-items:flex-start' },
    h('div', { class: 'grow' }, h('div', { style: 'font-weight:600' }, a), h('div', null, 'Acuan: ' + b), h('div', { class: 'cap' }, c)));
  openSheet('Cara harga acuan dicatat', [
    h('p', { class: 'group-note', style: 'margin-top:4px' }, 'Waktu klik dicatat sampai menit. Harga acuan diambil dari sesi yang sama supaya titik awal dekat dengan harga saat kamu memutuskan.'),
    h('div', { class: 'list' },
      baris('Klik sebelum 09.00 atau saat Sesi I', 'harga penutupan Sesi I hari itu', 'Sen–Kam 09.00–12.00, Jumat 09.00–11.30'),
      baris('Klik saat istirahat siang atau Sesi II', 'harga penutupan hari itu', 'Sesi II Sen–Kam 13.30–15.50, Jumat 14.00–15.50'),
      baris('Klik setelah bursa tutup, akhir pekan, atau libur', 'harga penutupan Sesi I hari bursa berikutnya', 'Contoh: Sabtu malam → Senin pukul 12.00')),
    h('div', { class: 'group-cap' }, 'Arti status'),
    h('div', { class: 'list' },
      baris('Layak dipantau', 'tren mingguan naik/pulih, di atas MA20 harian & SL', 'Tanpa berita negatif berdampak tinggi.'),
      baris('Waspada', 'tutup di bawah MA20 harian, dekat target, berita negatif, atau 5 minggu tanpa kemajuan', 'Cek ulang sebelum memutuskan.'),
      baris('Tidak layak lagi', 'tembus SL atau MA50 harian, tren mingguan berbalik turun, atau berita negatif berdampak tinggi', 'Sebaiknya berhenti dipantau.'))]);
}

/** Kirim klik Pantau / Berhenti pantau ke bot: langsung lewat GitHub (token) atau lewat perintah Telegram. */
async function kirimPantau(aksi, kode) {
  const klik = isoWIB(), s = sesiKlik(klik);
  const sumber = D && D.kandidat.some((k) => k.kode === kode) ? 'kandidat' : 'manual';
  const catat = (kirim) => {
    const l = pantauLokal().filter((q) => q.kode !== kode);
    l.push({ aksi, kode, klik, sumber, kirim });
    store.set(KEY.pantau, l);
    derive(); renderAll();
  };
  const pesanOk = aksi === 'tambah' ? `${kode} dipantau · ${SESI_NAMA[s.sesi]}. Acuan: ${teksAcuan(s)}.` : `${kode} dilepas dari Pantau.`;
  if (cfg.demo || S.src === 'demo') { toast('Mode demo: klik tidak dikirim ke bot.'); return; }
  if (cfg.token) {
    try {
      const cmd = aksi === 'tambah' ? `/pantau ${kode} ${klik}` : `/lepas ${kode}`;
      const r = await fetch(`https://api.github.com/repos/${cfg.repo}/actions/workflows/swing.yml/dispatches`, {
        method: 'POST', headers: { Authorization: 'Bearer ' + cfg.token.trim(), Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' },
        body: JSON.stringify({ ref: cfg.branch || 'main', inputs: { slot: 'cek', perintah: cmd } }) });
      if (r.status === 204) {
        catat('app'); toast(pesanOk, 3800);
        setTimeout(() => load(), 120000); setTimeout(() => load(), 240000);
        return;
      }
      toast(r.status === 403 || r.status === 404 ? 'Token belum punya izin Actions: Read and write. Kirim lewat Telegram.' : 'GitHub menjawab HTTP ' + r.status + '. Kirim lewat Telegram.', 4200);
    } catch (e) { toast('Tidak bisa terhubung ke GitHub. Kirim lewat Telegram.', 3500); }
  }
  const cmd = aksi === 'tambah' ? `/pantau ${kode}` : `/lepas ${kode}`;
  openSheet(aksi === 'tambah' ? 'Pantau ' + kode : 'Berhenti pantau ' + kode, [
    h('p', { class: 'group-note', style: 'margin-top:4px' }, aksi === 'tambah'
      ? 'Kirim perintah ini ke bot sekarang. Waktu kirim pesan dipakai sebagai waktu klik (' + SESI_NAMA[s.sesi] + ', acuan ' + teksAcuan(s) + ').'
      : 'Kirim perintah ini ke bot untuk mengeluarkan ' + kode + ' dari Pantau.'),
    h('div', { class: 'cmd' }, cmd),
    h('div', { class: 'btn-row', style: 'margin-top:16px' }, h('button', { class: 'btn primary', onclick: async () => {
      await salin(cmd); catat('telegram'); closeSheet(); toast('Perintah disalin. Tempel & kirim di chat bot.'); setTimeout(bukaTelegram, 300); } }, 'Salin & buka Telegram')),
    h('p', { class: 'group-note' }, 'Ingin langsung tercatat tanpa Telegram? Isi token GitHub (Actions: Read and write) di Pengaturan → Lanjutan.')]);
}

function tombolPantau(kode, kecil) {
  const on = sedangDipantau(kode);
  return h('button', { class: 'btn-pantau' + (on ? ' on' : '') + (kecil ? ' kecil' : ''), 'aria-pressed': String(on),
    onclick: (ev) => { ev.stopPropagation(); kirimPantau(on ? 'lepas' : 'tambah', kode); } },
  sv('svg', { viewBox: '0 0 24 24', width: 16, height: 16, 'aria-hidden': 'true', svg: on ? IC.cek : IC.mata }), on ? 'Dipantau' : 'Pantau');
}

/** Grafik garis sejak dipantau, dengan garis acuan, SL & TP1. */
function grafikPantau(box, x) {
  box.replaceChildren();
  const seri = (x.seri || []).filter((d) => num(d.c) != null);
  if (seri.length < 2) { box.append(h('div', { class: 'cap', style: 'padding:16px 0' }, 'Grafik muncul setelah ada 2 hari data sejak dipantau.')); return; }
  const W = Math.max(280, box.clientWidth || 320), H = 150, padR = 64;
  const lv = [['TP1', x.tp1, 'var(--up)'], ['Acuan', x.acuan, 'var(--fg-2)'], ['SL', x.sl, 'var(--down)']].filter((l) => num(l[1]) != null);
  const vals = seri.map((d) => d.c).concat(lv.map((l) => l[1]));
  let lo = Math.min(...vals), hi = Math.max(...vals); const pd = (hi - lo) * 0.08 || 1; lo -= pd; hi += pd;
  const y = (v) => 4 + ((hi - v) / (hi - lo)) * (H - 22);
  const xx = (i) => (i / (seri.length - 1)) * (W - padR);
  const col = seri[seri.length - 1].c >= x.acuan ? 'var(--up)' : 'var(--down)';
  const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, height: H, role: 'img', 'aria-label': 'Harga ' + x.kode + ' sejak dipantau' });
  for (const [n, v, c] of lv) {
    svg.append(sv('line', { x1: 0, x2: W - padR, y1: y(v), y2: y(v), stroke: c, 'stroke-dasharray': '4 3', 'stroke-width': 1 }));
    svg.append(sv('text', { x: W - padR + 6, y: y(v) + 3.5, style: 'fill:' + c }, n + ' ' + nf(v)));
  }
  svg.append(sv('polyline', { points: seri.map((d, i) => xx(i).toFixed(1) + ',' + y(d.c).toFixed(1)).join(' '), fill: 'none', stroke: col, 'stroke-width': 2.2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
  svg.append(sv('circle', { cx: 0, cy: y(seri[0].c), r: 4, fill: 'var(--card)', stroke: 'var(--gold)', 'stroke-width': 2 }));
  svg.append(sv('text', { x: 0, y: H - 4 }, fmtTgl(seri[0].t, { year: undefined })));
  svg.append(sv('text', { x: W - padR, y: H - 4, 'text-anchor': 'end' }, fmtTgl(seri[seri.length - 1].t, { year: undefined })));
  box.append(svg);
}

function bagianPantauDetail(body, x) {
  const adaAcuan = num(x.acuan) != null && x.pct != null;
  const box = h('div', { class: 'chart', style: 'margin-top:12px' });
  body.append(section('Sejak dipantau', null, null, h('div', { class: 'card' },
    h('div', { class: 'row' }, h('div', { class: 'grow' },
      h('div', { class: 'p-pct big ' + tone(x.pct) }, adaAcuan ? pct(x.pct, 1) : '–'),
      h('div', { class: 'cap' }, adaAcuan ? nf(x.acuan) + ' → ' + nf(x.harga) + ' · ' + (x.rp_lot >= 0 ? '+' : '−') + 'Rp ' + nf(Math.abs(x.rp_lot || 0)) + '/lot' : 'Harga acuan: ' + teksAcuan(x))),
    chipPantau(x)),
    adaAcuan ? box : null,
    h('div', { class: 'kv' },
      h('div', null, h('div', { class: 'v' }, fmtWaktu(x.klik, { day: 'numeric', month: 'numeric' })), h('div', { class: 'k' }, 'Diklik pantau')),
      h('div', null, h('div', { class: 'v' }, SESI_NAMA[x.sesi] || '–'), h('div', { class: 'k' }, 'Sesi bursa')),
      h('div', null, h('div', { class: 'v' }, adaAcuan ? nf(x.acuan) : '–'), h('div', { class: 'k' }, (ACUAN_NAMA[x.acuan_jenis] || 'acuan') + (x.acuan_perkiraan ? ' (perkiraan)' : ''))),
      h('div', null, h('div', { class: 'v down' }, num(x.sl) != null ? nf(x.sl) : '–'), h('div', { class: 'k' }, 'Stop loss')),
      h('div', null, h('div', { class: 'v up' }, num(x.tp1) != null ? nf(x.tp1) : '–'), h('div', { class: 'k' }, 'Target 1')),
      h('div', null, h('div', { class: 'v' }, x.hari_bursa != null ? (x.hari_bursa + 1) + ' hari' : '–'), h('div', { class: 'k' }, 'Dipantau'))),
    h('button', { class: 'link', style: 'margin-top:12px;color:var(--gold);font-size:15px', onclick: openAturanPantau }, 'Cara harga acuan dicatat ›'))));
  if (adaAcuan) requestAnimationFrame(() => grafikPantau(box, x));
  if (x.alasan && x.alasan.length) {
    const st = ST_PANTAU[x.status] || ['', ''];
    body.append(section('Analisa Claude', null, null, h('div', { class: 'card', style: 'padding:12px 16px' },
      h('div', { class: 'kode ' + st[1], style: 'font-size:16px;margin-bottom:4px' }, x.status === 'layak' ? 'Masih worth it dipantau' : st[0]),
      h('ul', { class: 'reasons' }, x.alasan.map((a) => {
        const m = a.slice(0, 1), cls = m === '✓' ? 'ok' : m === '✗' ? 'no' : 'warn';
        return h('li', null, h('span', { class: 'mk ' + cls }, m === '!' ? '!' : m), h('span', null, a.replace(/^[✓✗!]\s*/, '')));
      })),
      D.L.diperbarui ? h('div', { class: 'cap', style: 'margin-top:6px' }, 'Dicek ' + fmtWaktu(D.L.diperbarui) + ' WIB') : null)));
  }
  if (x.riwayat && x.riwayat.length) {
    body.append(section('Riwayat status', null, null, h('div', { class: 'list' }, x.riwayat.slice(-8).reverse().map((r) =>
      h('div', { class: 'list-item', style: 'cursor:default' }, h('div', { class: 'grow' }, fmtTgl(r.tgl, { weekday: 'short', year: undefined })),
        h('span', { class: 'cap' }, (ST_PANTAU[r.status] || [r.status])[0]), h('div', { class: 'right' }, h('div', { class: 'v ' + tone(r.pct) }, pct(r.pct, 1))))))));
  }
}

/* ---------- kerangka & navigasi ---------- */
const PAGES = { beranda: renderBeranda, home: renderHome, kandidat: renderKandidat, pantau: renderPantau, emas: renderEmas, berita: renderBerita,
  promo: renderPromo, minggu: renderMinggu, simpan: renderSimpan, kantor: renderKantor, rute: renderRute };
const TAB_PROMO = ['promo', 'minggu', 'simpan'];
const TAB_KANTOR = ['kantor', 'rute'];

function renderAll() {
  for (const [id, fn] of Object.entries(PAGES)) {
    const el = $('#page-' + id);
    const top = el.scrollTop;
    fn(el);
    el.scrollTop = top;
  }
  const b = $('#badge-berita');
  b.hidden = !(D && D.negTinggi > 0);
  if (D) b.textContent = D.negTinggi;
  const bs = $('#badge-simpan'), ns = promoTersimpan().filter((p) => p.sampai >= hariIniJkt()).length;
  bs.hidden = !ns; bs.textContent = ns;
  if (S.detail) renderDetail();
  if (S.promoDetail) renderPromoDetail();
  onScroll();
}

function switchTab(tab) {
  if (S.tab === tab) { const el = $('#page-' + tab); el.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  S.tab = tab;
  if (TAB_PROMO.includes(tab)) S.tabPromo = tab; else if (TAB_KANTOR.includes(tab)) S.tabKantor = tab; else if (tab !== 'beranda') S.tabInv = tab;
  document.querySelectorAll('.page').forEach((p) => p.classList.toggle('active', p.id === 'page-' + tab));
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === tab));
  onScroll();
}

/** Ruang app: beranda (pilihan), investasi (swing trade, emas, berita), promo (promo F&B) atau kantor (Go to Office). */
function switchSpace(sp) {
  S.space = sp;
  $('#app').dataset.space = sp;
  document.querySelectorAll('#space-seg button').forEach((b) => b.classList.toggle('on', b.dataset.space === sp));
  const tab = sp === 'promo' ? S.tabPromo : sp === 'investasi' ? S.tabInv : sp === 'kantor' ? S.tabKantor : 'beranda';
  if (S.tab === tab) onScroll(); else switchTab(tab);
}

function onScroll() {
  const el = $('#page-' + S.tab);
  $('#topbar').classList.toggle('solid', el.scrollTop > 36);
  $('#topbar-title').textContent = el.dataset.title;
}

function pageHead(title) {
  const sub = h('div', { class: 'page-sub' });
  if (D) {
    sub.append(h('span', null, 'Data ' + (D.L.tanggal_data || '–')));
    if (D.L.slot) sub.append(h('span', null, '· laporan ' + D.L.slot));
    if (D.L.diperbarui) sub.append(h('span', null, '· ' + fmtWaktu(D.L.diperbarui, { day: undefined, month: undefined }) + ' WIB'));
  } else if (S.loading) sub.append(h('span', null, 'Memuat…'));
  if (S.src === 'demo') sub.append(h('span', { class: 'pill-demo' }, 'DEMO'));
  if (S.src === 'cache') sub.append(h('span', { class: 'pill-stale' }, 'Offline'));
  return [h('h1', { class: 'large-title' }, title), sub];
}

function skeleton() { return [h('div', { class: 'skel', style: 'height:180px' }), h('div', { class: 'skel' }), h('div', { class: 'skel' })]; }

function noData(el, title) {
  el.replaceChildren(...pageHead(title));
  if (S.loading || S.src === 'none' && !S.error) { el.append(...skeleton()); return; }
  el.append(h('div', { class: 'card empty' }, h('div', { class: 'em' }, '📡'), h('b', null, 'Data belum bisa dimuat'),
    h('div', null, S.error || ''), h('div', { class: 'btn-row' }, h('button', { class: 'btn ghost small', onclick: () => openSettings() }, 'Pengaturan'),
      h('button', { class: 'btn primary small', onclick: () => load(true) }, 'Coba lagi'))));
}

function banners() {
  const out = [];
  if (S.src === 'demo') out.push(h('div', { class: 'banner info', onclick: () => openSettings() }, h('div', { class: 'ic' }, 'i'),
    h('div', null, h('b', null, 'Mode demo, angka contoh'), h('span', null, S.feedHilang
      ? 'Feed data dari bot belum tersedia. Muncul otomatis setelah workflow feed-app berjalan.'
      : 'Matikan Mode demo di Pengaturan untuk melihat data botmu.'))));
  if (S.error && S.src !== 'demo') out.push(h('div', { class: 'banner err', onclick: () => load(true) }, h('div', { class: 'ic' }, '!'),
    h('div', null, h('b', null, S.src === 'cache' ? 'Menampilkan data tersimpan' : 'Gagal memuat'), h('span', null, S.error + ' Ketuk untuk coba lagi.'))));
  return out;
}

/* ---------- komponen ---------- */
function scoreRing(skor) {
  const r = 19, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, +skor || 0));
  const col = v >= 75 ? 'var(--up)' : v >= 55 ? 'var(--gold)' : 'var(--fg-3)';
  return h('div', { class: 'score', 'aria-label': 'Skor ' + v },
    sv('svg', { viewBox: '0 0 44 44' },
      sv('circle', { cx: 22, cy: 22, r, fill: 'none', stroke: 'var(--line-2)', 'stroke-width': 3.5 }),
      sv('circle', { cx: 22, cy: 22, r, fill: 'none', stroke: col, 'stroke-width': 3.5, 'stroke-linecap': 'round', 'stroke-dasharray': `${(c * v) / 100} ${c}` })),
    String(v));
}

function chipSiap(k) {
  return k.siap ? h('span', { class: 'chip up' }, '✓ Siap') : h('span', { class: 'chip warn' }, '⏳ Tunggu');
}

function chipStatus(st) {
  st = String(st || '');
  if (st === 'hold') return h('span', { class: 'chip' }, 'Hold');
  const c = /SL/.test(st) ? 'down' : /TP/.test(st) ? 'up' : 'warn';
  return h('span', { class: 'chip ' + c }, st);
}

/** Bar rentang. segs: [[dari, sampai, warna, opacity]], marks: [[nilai, kelas]] */
function rangeBar(lo, hi, segs, marks, labels) {
  const span = hi - lo || 1;
  const pos = (v) => Math.max(0, Math.min(100, ((v - lo) / span) * 100));
  const track = h('div', { class: 'range-track' });
  for (const [a, b, col, op] of segs) {
    if (a == null || b == null) continue;
    track.append(h('div', { class: 'range-seg', style: `left:${pos(a)}%;width:${Math.max(0.6, pos(b) - pos(a))}%;background:${col};opacity:${op}` }));
  }
  for (const [v, c] of marks) if (v != null) track.append(h('div', { class: 'range-mark ' + (c || ''), style: `left:${pos(v)}%` }));
  return h('div', { class: 'range' }, track, h('div', { class: 'range-labels' },
    labels.map(([k, v, cl], i) => h('div', { class: cl || (i === 0 ? '' : i === labels.length - 1 ? 'r' : 'c') }, h('b', null, v), k))));
}

function rangeKandidat(k) {
  return rangeBar(Math.min(k.sl, k.harga), Math.max(k.tp2 || k.tp1, k.harga), [
    [k.sl, k.entry_bawah, 'var(--down)', 0.55], [k.entry_bawah, k.entry_atas, 'var(--blue)', 1],
    [k.entry_atas, k.tp1, 'var(--up)', 0.75], [k.tp1, k.tp2, 'var(--up)', 0.32]],
  [[k.harga]], [['SL', nf(k.sl)], ['Entry', nf(k.entry_bawah) + '–' + nf(k.entry_atas)], ['TP1', nf(k.tp1)], ['TP2', nf(k.tp2)]]);
}

function rangePosisi(p) {
  if (!p.sl && !p.tp) return null;
  const lo = Math.min(p.sl || p.avg * 0.9, p.harga, p.avg), hi = Math.max(p.tp || p.avg * 1.1, p.harga, p.avg);
  return rangeBar(lo, hi, [[p.sl || lo, p.avg, 'var(--down)', 0.5], [p.avg, p.tp || hi, 'var(--up)', 0.6]],
    [[p.avg, 'avg'], [p.harga]], [['SL', p.sl ? nf(p.sl) : '–'], ['Rata-rata', nf(p.avg)], ['TP', p.tp ? nf(p.tp) : '–']]);
}

function miniKandidat(k) {
  return h('div', { class: 'card tap mini', onclick: () => openDetail(k.kode) },
    h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'kode' }, k.kode), h('div', { class: 'cap' }, k.setup)), scoreRing(k.skor)),
    h('div', { class: 'kv two', style: 'margin-top:12px' },
      h('div', null, h('div', { class: 'v' }, nf(k.harga)), h('div', { class: 'k' }, 'Harga')),
      h('div', null, h('div', { class: 'v' }, nf(k.entry_bawah) + '–' + nf(k.entry_atas)), h('div', { class: 'k' }, 'Area entry'))),
    h('div', { class: 'row', style: 'margin-top:12px;gap:6px' }, chipSiap(k), h('span', { class: 'chip' }, 'R:R ' + nf(k.rr, 1))));
}

function kartuKandidat(k) {
  return h('div', { class: 'card tap', onclick: () => openDetail(k.kode) },
    h('div', { class: 'row' }, scoreRing(k.skor),
      h('div', { class: 'grow' }, h('div', { class: 'kode' }, k.kode, k.syariah ? h('span', { class: 'chip up', style: 'margin-left:6px;vertical-align:2px' }, 'Syariah') : null),
        h('div', { class: 'cap' }, k.setup)), tombolPantau(k.kode, true)),
    rangeKandidat(k),
    h('div', { class: 'kv' },
      h('div', null, h('div', { class: 'v' }, nf(k.harga)), h('div', { class: 'k' }, 'Harga terakhir')),
      h('div', null, h('div', { class: 'v' }, nf(k.rr, 1)), h('div', { class: 'k' }, 'Risk : reward')),
      k.lot != null ? h('div', null, h('div', { class: 'v' }, nf(k.lot) + ' lot'), h('div', { class: 'k' }, 'Risiko ' + rpK(k.risiko_rp)))
        : h('div', null, h('div', { class: 'v' }, nf(k.skor)), h('div', { class: 'k' }, 'Skor'))),
    h('div', { class: 'row', style: 'margin-top:12px;gap:6px;flex-wrap:wrap' }, chipSiap(k), k.status_entry ? h('span', { class: 'cap' }, k.status_entry.replace(/^[✅⏳]\s*/u, '')) : null));
}

function itemPosisi(p) {
  return h('div', { class: 'list-item', onclick: () => openDetail(p.kode) },
    h('div', { class: 'grow' }, h('div', { class: 'kode' }, p.kode), h('div', { class: 'cap' }, nf(p.lot) + ' lot · rata-rata ' + nf(p.avg))),
    h('div', { class: 'right' }, h('div', { class: 'v ' + tone(p.pl) }, pct(p.pl_pct, 1)), h('div', { class: 's muted' }, rpK(p.pl))),
    chev());
}

function kartuPosisi(p) {
  return h('div', { class: 'card tap', onclick: () => openDetail(p.kode) },
    h('div', { class: 'row' },
      h('div', { class: 'grow' }, h('div', { class: 'kode' }, p.kode), h('div', { class: 'cap' }, nf(p.lot) + ' lot' + (p.hari != null ? ' · ' + p.hari + ' hari' : ''))),
      h('div', { class: 'right', style: 'text-align:right' }, h('div', { class: 'kode ' + tone(p.pl) }, pct(p.pl_pct, 1)), h('div', { class: 'cap ' + tone(p.pl) }, rp(p.pl)))),
    rangePosisi(p),
    h('div', { class: 'row', style: 'margin-top:12px;justify-content:space-between' },
      h('span', { class: 'cap' }, 'Harga ' + (p.tanpaHarga ? 'belum ada' : nf(p.harga)) + ' · nilai ' + rpK(p.nilai)), chipStatus(p.status)));
}

function kartuBerita(b) {
  const ikon = { positif: ['▲ Positif', 'up'], negatif: ['▼ Negatif', 'down'], netral: ['● Netral', ''] }[b.sentimen] || [b.sentimen, ''];
  const card = h(b.url ? 'a' : 'div', { class: 'card news ' + (b.sentimen === 'negatif' ? 'neg' : b.sentimen === 'positif' ? 'pos' : '') + (b.url ? ' tap' : ''),
    href: b.url || null, target: b.url ? '_blank' : null, rel: b.url ? 'noopener noreferrer' : null, style: 'display:block' },
  h('div', { class: 'news-meta' }, h('span', { class: 'chip ' + ikon[1] }, ikon[0]),
    b.dampak ? h('span', { class: 'chip' + (b.dampak === 'tinggi' ? ' warn' : '') }, 'dampak ' + b.dampak) : null,
    JENIS_BERITA[b.jenis] ? h('span', { class: 'chip gold-t' }, JENIS_BERITA[b.jenis]) : b.kategori ? h('span', { class: 'chip' }, b.kategori) : null,
    b.kode.slice(0, 4).map((k) => h('span', { class: 'chip gold' }, k)),
    b.kode.length > 4 ? h('span', { class: 'chip' }, '+' + (b.kode.length - 4)) : null),
  h('div', { class: 'news-title' }, b.judul),
  b.ringkasan ? h('p', null, b.ringkasan) : null,
  h('div', { class: 'foot' }, h('span', null, [b.sumber, fmtWaktu(b.waktu)].filter(Boolean).join(' · ')), b.url ? h('span', { class: 'open' }, 'Buka ↗') : null));
  return card;
}

function section(title, linkText, onLink, ...kids) {
  return h('div', { class: 'section' }, h('div', { class: 'section-head' }, h('h2', null, title),
    linkText ? h('button', { class: 'link', onclick: onLink }, linkText) : null), ...kids);
}

function kategoriEmas(k) {
  return { beli_diskon: 'up', cicil: 'up', tunggu_koreksi: 'warn', hindari: 'down' }[k] || '';
}

function kartuKunci(judul, teks) {
  return h('div', { class: 'card empty lock' }, h('div', { class: 'em' }, '🔒'), h('b', null, judul), h('div', null, teks),
    S.portoAda ? h('div', { class: 'btn-row' }, h('button', { class: 'btn primary small', onclick: () => openUnlock() }, 'Buka dengan PIN'))
      : h('div', { class: 'cap', style: 'margin-top:8px' }, 'PIN porto belum diatur di bot (secret PORTO_PIN).'));
}

/* ---------- halaman: Ringkasan ---------- */
function heroPorto() {
  const r = D.ringkasan;
  const t = tone(r.pl_total);
  return h('div', { class: 'card hero' },
    h('div', { class: 'label' }, 'Ekuitas (kas + saham)'),
    h('div', { class: 'hero-big' }, rp(r.ekuitas)),
    h('span', { class: 'hero-pl ' + (t || 'flat') }, pct(r.pl_total_pct), h('span', { style: 'font-weight:500;opacity:.85' }, rp(r.pl_total))),
    h('span', { class: 'cap', style: 'margin-left:8px' }, 'sejak modal ' + rpK(r.modal_awal)),
    h('div', { class: 'stats' },
      h('div', { class: 'stat' }, h('div', { class: 'v' }, rpK(r.kas)), h('div', { class: 'k' }, 'Kas')),
      h('div', { class: 'stat' }, h('div', { class: 'v' }, rpK(r.nilai_saham)), h('div', { class: 'k' }, 'Nilai saham')),
      h('div', { class: 'stat' }, h('div', { class: 'v ' + tone(r.terealisasi) }, rpK(r.terealisasi)), h('div', { class: 'k' }, 'Terealisasi'))));
}

function heroPasar() {
  const p = D.pasar;
  if (!p || !p.status) return null;
  const st = { bullish: ['▲ Bullish', 'up'], netral: ['● Netral', 'warn'], bearish: ['▼ Bearish', 'down'] }[p.status] || [p.status, ''];
  return h('div', { class: 'card hero' },
    h('div', { class: 'label' }, 'Kondisi pasar (IHSG mingguan + berita)'),
    h('div', { class: 'hero-big ' + st[1] }, st[0]),
    h('div', { class: 'cap', style: 'font-size:13px;color:var(--fg-2)' }, p.ket || ''),
    h('div', { class: 'stats' },
      h('div', { class: 'stat' }, h('div', { class: 'v' }, nf(p.ihsg)), h('div', { class: 'k' }, 'IHSG')),
      h('div', { class: 'stat' }, h('div', { class: 'v ' + tone(p.perf_13w) }, p.perf_13w != null ? pct(p.perf_13w * 100, 1) : '–'), h('div', { class: 'k' }, '13 minggu')),
      h('div', { class: 'stat' }, h('div', { class: 'v' }, p.risiko_per_trade != null ? nf(p.risiko_per_trade * 100, 1) + '%' : '–'), h('div', { class: 'k' }, 'Risiko/trade'))));
}

function renderHome(el) {
  if (!D) return noData(el, 'Ringkasan');
  el.replaceChildren(...pageHead('Ringkasan'), ...[heroPasar()].filter(Boolean), ...banners());
  if (D.negTinggi > 0) el.append(h('div', { class: 'banner', onclick: () => switchTab('berita') }, h('div', { class: 'ic' }, '!'),
    h('div', null, h('b', null, D.negTinggi + ' berita negatif berdampak tinggi'), h('span', null, 'Baca dulu sebelum masuk posisi baru.'))));

  const top = D.kandidat.slice().sort((a, b) => b.skor - a.skor).slice(0, 6);
  el.append(section('Kandidat beli', D.kandidat.length ? 'Semua (' + D.kandidat.length + ')' : null, () => switchTab('kandidat'),
    top.length ? h('div', { class: 'hscroll' }, top.map(miniKandidat))
      : h('div', { class: 'card empty', style: 'padding:22px' }, h('b', null, 'Belum ada kandidat'), 'Tidak ada saham yang lolos kriteria. Tidak masuk juga keputusan yang baik.')));

  el.append(section('Pantau', D.pantau.length ? 'Semua (' + D.pantau.length + ')' : null, () => switchTab('pantau'),
    D.pantau.length ? h('div', { class: 'list' }, D.pantau.slice(0, 5).map((x) =>
      h('div', { class: 'list-item', onclick: () => openDetail(x.kode) }, h('div', { class: 'grow' }, h('div', { class: 'kode' }, x.kode), h('div', { class: 'cap' }, teksSejak(x))),
        h('div', { class: 'right' }, h('div', { class: 'v ' + tone(x.pct) }, x.pct != null ? pct(x.pct, 1) : '–'), chipPantau(x)), chev())))
      : h('div', { class: 'card empty', style: 'padding:22px' }, h('b', null, 'Belum ada saham dipantau'), 'Ketuk Pantau di kartu kandidat untuk mulai melacak.')));

  if (D.emas) {
    const e = D.emas;
    el.append(section('Emas Antam', 'Detail', () => switchTab('emas'),
      h('div', { class: 'card tap', onclick: () => switchTab('emas') },
        h('div', { class: 'kode ' + kategoriEmas(e.kategori_kunci), style: 'font-size:16px' }, e.kategori),
        h('div', { class: 'kv two' },
          h('div', null, h('div', { class: 'v' }, rp(e.harga_beli)), h('div', { class: 'k' }, 'Harga beli /gr')),
          h('div', null, h('div', { class: 'v' }, rp(e.buyback)), h('div', { class: 'k' }, 'Buyback /gr'))))));
  }

  if (D.watchlist.length) {
    el.append(section('Kandidat pagi', null, null, h('div', { class: 'list' }, D.watchlist.map((w) =>
      h('div', { class: 'list-item', onclick: () => openDetail(w.kode) }, h('div', { class: 'grow' }, h('div', { class: 'kode' }, w.kode), h('div', { class: 'cap' }, w.status)),
        h('div', { class: 'right' }, h('div', { class: 'v' }, nf(w.harga))), chev())))));
  }
  el.append(h('p', { class: 'foot-note' }, 'Hasil screening teknikal & berita, bukan nasihat keuangan. Selalu pakai stop loss.', h('br'),
    S.fetchedAt ? 'Dimuat ' + fmtWaktu(S.fetchedAt) + ' WIB' : ''));
}

/* ---------- halaman: Kandidat ---------- */
function renderKandidat(el) {
  if (!D) return noData(el, 'Kandidat');
  const minggu = D.kandidat[0] && D.kandidat[0].minggu_sinyal;
  el.replaceChildren(...pageHead('Kandidat'));
  el.append(h('p', { class: 'muted', style: 'margin:-8px 4px 14px;font-size:14px' },
    'Swing mingguan, pegang ' + ((D.kandidat[0] && D.kandidat[0].horizon) || '2–6 minggu') + (minggu ? '. Sinyal dari candle minggu ' + minggu + '.' : '.')));
  if (!D.kandidat.length) {
    el.append(h('div', { class: 'card empty' }, h('div', { class: 'em' }, '🧘'), h('b', null, 'Tidak ada kandidat hari ini'),
      'Tidak ada saham yang lolos kriteria. Tidak masuk juga keputusan yang baik.'));
    if (D.watchlist.length) el.append(section('Kandidat pagi', null, null, h('div', { class: 'list' }, D.watchlist.map((w) =>
      h('div', { class: 'list-item', onclick: () => openDetail(w.kode) }, h('div', { class: 'grow' }, h('div', { class: 'kode' }, w.kode), h('div', { class: 'cap' }, w.status)),
        h('div', { class: 'right' }, h('div', { class: 'v' }, nf(w.harga))), chev())))));
    return;
  }
  const seg = h('div', { class: 'seg', style: 'margin-bottom:14px' }, [['skor', 'Skor'], ['rr', 'R:R'], ['siap', 'Siap dulu']].map(([k, t]) =>
    h('button', { class: S.sortK === k ? 'on' : '', onclick: () => { S.sortK = k; renderKandidat(el); } }, t)));
  const rows = D.kandidat.slice().sort((a, b) => S.sortK === 'rr' ? b.rr - a.rr : S.sortK === 'siap' ? (b.siap - a.siap) || (b.skor - a.skor) : b.skor - a.skor);
  el.append(seg, ...rows.map(kartuKandidat));
  el.append(h('div', { class: 'legend', style: 'margin-top:14px' },
    h('span', null, h('i', { style: 'background:var(--down);opacity:.55' }), 'Ke SL'),
    h('span', null, h('i', { style: 'background:var(--blue)' }), 'Area entry'),
    h('span', null, h('i', { style: 'background:var(--up);opacity:.75' }), 'Ke TP1'),
    h('span', null, h('i', { style: 'background:var(--fg);width:3px;height:12px' }), 'Harga terakhir')));
}

/* ---------- halaman: Portofolio ---------- */
function renderPorto(el) {
  if (!D) return noData(el, 'Portofolio');
  if (D.locked) {
    el.replaceChildren(...pageHead('Portofolio'), kartuKunci('Portofolio terkunci', 'Masukkan PIN porto sekali di perangkat ini. Setelah itu app langsung terbuka seperti biasa.'));
    el.append(section('Perintah bot', null, null, daftarPerintah()));
    return;
  }
  el.replaceChildren(...pageHead('Portofolio'), heroPorto());
  if (D.ringkasan.belumDinilai) el.append(h('div', { class: 'banner info' }, h('div', { class: 'ic' }, '↻'),
    h('div', null, h('b', null, 'Ada transaksi baru'), h('span', null, 'Posisi sudah tercatat; harga terbaru masuk di laporan berikutnya.'))));
  el.append(section('Posisi', D.posisi.length ? nf(D.posisi.length) + ' / ' + D.maks + ' maks' : null, null,
    D.posisi.length ? D.posisi.map(kartuPosisi)
      : h('div', { class: 'card empty' }, h('div', { class: 'em' }, '💼'), h('b', null, 'Belum ada posisi'), 'Catat pembelian, lalu kirim perintahnya ke bot Telegram.',
        h('div', { class: 'btn-row' }, h('button', { class: 'btn buy small', onclick: () => openComposer('beli') }, 'Catat beli')))));
  el.append(section('Perintah bot', null, null, daftarPerintah()));
  if (cfg.token && !cfg.demo) {
    el.append(h('button', { class: 'btn ghost', style: 'width:100%;margin-top:10px', onclick: dispatchNow },
      sv('svg', { viewBox: '0 0 24 24', width: 18, height: 18, style: 'color:var(--gold)', svg: IC.bolt }), 'Proses perintah sekarang'));
    el.append(h('p', { class: 'group-note', style: 'text-align:center' }, 'Bot memproses perintah tiap jam (07:05–21:05 WIB). Tombol ini menjalankannya sekarang.'));
  }
  if (D.riwayat.length) {
    el.append(section('Riwayat transaksi', null, null, h('div', { class: 'list' }, D.riwayat.slice(-12).reverse().map((r) =>
      h('div', { class: 'list-item', style: 'cursor:default' },
        h('div', { class: 'grow' }, h('div', { style: 'font-weight:600' }, (r.aksi === 'jual' ? 'Jual ' : r.aksi === 'beli' ? 'Beli ' : (r.aksi || '') + ' ') + (r.kode || '')),
          h('div', { class: 'cap' }, [r.tgl, r.lot ? nf(r.lot) + ' lot @ ' + nf(r.harga) : ''].filter(Boolean).join(' · '))),
        h('div', { class: 'right' }, h('div', { class: 'v' }, rpK(r.nilai)), r.laba != null ? h('div', { class: 's ' + tone(r.laba) }, rpK(r.laba)) : null))))));
  }
}

function daftarPerintah() {
  const perintah = [
    ['beli', 'Catat beli saham', '/beli'], ['setor', 'Setor dana', '/setor'], ['tarik', 'Tarik dana', '/tarik'],
    ['modal', 'Atur modal awal', '/modal'], ['porto', 'Minta ringkasan di Telegram', '/porto'], ['bantuan', 'Daftar perintah bot', '/bantuan']];
  return h('div', { class: 'list' }, perintah.map(([t, label, c]) =>
    h('div', { class: 'list-item', onclick: () => openComposer(t) }, h('div', { class: 'grow' }, label), h('span', { class: 'cap', style: 'font-family:ui-monospace,monospace' }, c), chev())));
}

/* ---------- halaman: Emas ---------- */
function renderEmas(el) {
  if (!D) return noData(el, 'Emas Antam');
  el.replaceChildren(...pageHead('Emas Antam'));
  const e = D.emas;
  if (!e) { el.append(h('div', { class: 'card empty' }, h('b', null, 'Data emas belum ada'), 'Muncul setelah laporan berikutnya.')); return; }
  const alasan = Array.isArray(e.alasan) ? e.alasan : String(e.alasan || '').split(' · ').filter(Boolean);
  el.append(h('div', { class: 'card hero' },
    h('div', { class: 'label' }, 'Rekomendasi untuk yang ingin membeli'),
    h('div', { class: 'kode ' + kategoriEmas(e.kategori_kunci), style: 'font-size:22px;margin:6px 0 10px;line-height:1.25' }, e.kategori),
    h('ul', { class: 'reasons' }, alasan.map((a) => h('li', null, h('span', { class: 'mk' }, '•'), h('span', null, a))))));

  el.append(section('Harga resmi Logam Mulia', null, null, h('div', { class: 'card' },
    h('div', { class: 'kv two' },
      h('div', null, h('div', { class: 'v', style: 'font-size:18px' }, rp(e.harga_beli)), h('div', { class: 'k' }, 'Harga beli per gram')),
      h('div', null, h('div', { class: 'v', style: 'font-size:18px' }, rp(e.buyback)), h('div', { class: 'k' }, 'Buyback per gram')),
      h('div', null, h('div', { class: 'v' }, nf(e.spread_pct, 1) + '%'), h('div', { class: 'k' }, 'Selisih beli–buyback')),
      h('div', null, h('div', { class: 'v' }, pct(e.premium_pct, 1)), h('div', { class: 'k' }, 'Premium vs emas dunia'))),
    h('div', { class: 'cap', style: 'margin-top:12px' }, 'Per ' + (e.antam_tanggal || '–') + ' · ',
      /^https:\/\//.test(e.antam_url || '') ? h('a', { href: e.antam_url, target: '_blank', rel: 'noopener noreferrer', style: 'color:var(--gold)' }, e.antam_sumber || 'sumber') : (e.antam_sumber || '')),
    h('div', { class: 'cap', style: 'margin-top:6px' }, 'Selisih ' + nf(e.spread_pct, 1) + '% artinya harga harus naik segitu dulu supaya impas. Emas fisik tidak di-swing.'))));

  const seg = h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;margin-top:10px' },
    [['1 mgg', e.ubah_1m_pct], ['1 bln', e.ubah_1b_pct], ['3 bln', e.ubah_3b_pct]].map(([k, v]) => h('span', { class: 'chip ' + tone(v) }, k + ' ' + pct(v, 1))));
  const read = h('div', { class: 'chart-read' }), box = h('div', { class: 'chart' });
  el.append(section('Emas dunia', null, null, h('div', { class: 'card' },
    h('div', { class: 'label' }, 'Rp per gram (GC=F × kurs)'),
    h('div', { class: 'hero-big', style: 'font-size:28px;margin:2px 0 0' }, rp(e.spot_rp_gram)), seg,
    h('div', { class: 'chart-wrap', style: 'margin-top:12px' }, read, box),
    h('div', { class: 'legend' }, h('span', null, h('i', { style: 'background:var(--gold)' }), 'Penutupan mingguan'), h('span', null, h('i', { class: 'dash', style: 'border-color:var(--fg-3)' }), 'MA20 mingguan')),
    h('div', { class: 'kv' },
      h('div', null, h('div', { class: 'v' }, rpK(e.ma20_mingguan)), h('div', { class: 'k' }, 'MA20 mingguan')),
      h('div', null, h('div', { class: 'v' }, rpK(e.ma40_mingguan)), h('div', { class: 'k' }, 'MA40 mingguan')),
      h('div', null, h('div', { class: 'v' }, nf(e.rsi_mingguan, 1)), h('div', { class: 'k' }, 'RSI mingguan')),
      h('div', null, h('div', { class: 'v' }, rpK(e.puncak_52m)), h('div', { class: 'k' }, 'Puncak 52 mgg')),
      h('div', null, h('div', { class: 'v down' }, '−' + nf(e.turun_dari_puncak_pct, 1) + '%'), h('div', { class: 'k' }, 'Dari puncak')),
      h('div', null, h('div', { class: 'v' }, e.tanggal_spot || '–'), h('div', { class: 'k' }, 'Tanggal'))))));
  requestAnimationFrame(() => lineChart(box, read, e.seri || []));

  const punya = +e.gram > 0;
  if (D.locked) { el.append(section('Emasku', null, null, kartuKunci('Emasmu terkunci', 'Gram & untung/rugi emasmu ikut terbuka bersama portofolio.'))); return; }
  el.append(section('Emasku', null, null, h('div', { class: 'card' },
    punya ? h('div', { class: 'kv two' },
      h('div', null, h('div', { class: 'v' }, nf(e.gram, 2).replace(/,00$/, '') + ' gr'), h('div', { class: 'k' }, 'Dipegang')),
      h('div', null, h('div', { class: 'v' }, rp(e.modal_per_gram)), h('div', { class: 'k' }, 'Modal per gram')),
      h('div', null, h('div', { class: 'v' }, rp(e.nilai_buyback)), h('div', { class: 'k' }, 'Nilai buyback')),
      h('div', null, h('div', { class: 'v ' + tone(e.pl) }, rp(e.pl) + ' (' + pct(e.pl_pct, 1) + ')'), h('div', { class: 'k' }, 'Untung/rugi')))
      : h('div', { class: 'muted' }, 'Belum ada emas tercatat.'),
    punya && e.status_pemegang ? h('div', { class: 'cap', style: 'margin-top:10px' }, e.status_pemegang) : null,
    h('div', { class: 'btn-row' },
      h('button', { class: 'btn buy small', onclick: () => openComposer('beliemas', { harga: e.harga_beli }) }, 'Catat beli'),
      h('button', { class: 'btn ghost small', onclick: () => openComposer('jualemas', { harga: e.buyback, gram: punya ? e.gram : '' }) }, 'Catat jual')))));
}

/* ---------- halaman: Berita ---------- */
function renderBerita(el) {
  if (!D) return noData(el, 'Berita');
  el.replaceChildren(...pageHead('Berita'));
  const seg = h('div', { class: 'seg', style: 'margin-bottom:14px' }, [['alert', 'Alert berita'], ['catatan', 'Catatan Claude']].map(([k, t]) =>
    h('button', { class: S.newsView === k ? 'on' : '', onclick: () => { S.newsView = k; renderBerita(el); } }, t)));
  el.append(seg);
  if (S.newsView === 'catatan') {
    const c = h('div', { class: 'card md' });
    renderMd(c, D.catatan || 'Belum ada catatan analisa Claude.');
    el.append(c);
    return;
  }
  const milik = new Set([...D.kandidat.map((k) => k.kode), ...D.posisi.map((p) => p.kode)]);
  const f = S.newsFilter;
  const chips = h('div', { class: 'chips' }, [['semua', 'Semua'], ['negatif', 'Negatif'], ['positif', 'Positif'], ['milikku', 'Porto & kandidat']].map(([k, t]) =>
    h('button', { class: f === k ? 'on' : '', onclick: () => { S.newsFilter = k; renderBerita(el); } }, t)));
  const rows = D.berita.filter((b) => f === 'semua' || (f === 'milikku' ? (/portofolio|kandidat/.test(b.terkait) || b.kode.some((k) => milik.has(k))) : b.sentimen === f));
  el.append(chips);
  if (S.raw.berita && S.raw.berita.diperbarui) el.append(h('p', { class: 'cap', style: 'margin:-4px 4px 10px' }, 'Dibaca Claude ' + fmtWaktu(S.raw.berita.diperbarui) + ' WIB · jadwal 08:50, 12:50, 16:50'));
  if (!rows.length) el.append(h('div', { class: 'card empty' }, h('b', null, D.berita.length ? 'Tidak ada berita untuk saringan ini' : 'Belum ada alert berita'), D.berita.length ? '' : 'Terisi setelah jadwal analisa Claude berikutnya.'));
  else el.append(...rows.map(kartuBerita));
}

function renderMd(el, text) {
  const inline = (parent, t) => {
    t.split(/(\*\*[^*]+\*\*|`[^`]+`|_[^_]+_)/).forEach((part) => {
      if (!part) return;
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) parent.append(h('strong', null, part.slice(2, -2)));
      else if (part.startsWith('`') && part.endsWith('`') && part.length > 2) parent.append(h('code', null, part.slice(1, -1)));
      else if (part.startsWith('_') && part.endsWith('_') && part.length > 2) parent.append(h('em', null, part.slice(1, -1)));
      else parent.append(document.createTextNode(part));
    });
  };
  let ul = null;
  el.replaceChildren();
  text.split('\n').forEach((line) => {
    const t = line.trim();
    if (!t) { ul = null; return; }
    if (/^#{1,6}\s/.test(t)) { ul = null; const x = h('h3'); inline(x, t.replace(/^#+\s*/, '')); el.append(x); return; }
    if (/^[-*•]\s/.test(t)) { if (!ul) { ul = h('ul'); el.append(ul); } const li = h('li'); inline(li, t.replace(/^[-*•]\s+/, '')); ul.append(li); return; }
    ul = null; const p = h('p'); inline(p, t); el.append(p);
  });
}

/* ---------- Beranda ---------- */
const IC_SP = {
  investasi: '<path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/>',
  promo: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  setel: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
};
const ikon = (path, attrs) => sv('svg', Object.assign({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', svg: path }, attrs));

function renderBeranda(el) {
  const tgl = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
  // pagi hari kerja (sebelum 10.00 WIB): Go to Office paling atas
  const jkt = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Jakarta' }));
  const pagiKerja = jkt.getDay() >= 1 && jkt.getDay() <= 5 && jkt.getHours() < 10;
  const pertama = pagiKerja ? 'kantor' : 'investasi';
  const kartu = (sp, kelas, judul, desk) => h('button', { type: 'button', class: 'bcard' + (sp === pertama ? ' hero' + (sp === 'kantor' ? ' teal' : '') : ''), onclick: () => switchSpace(sp) },
    h('div', { class: 'bic ' + kelas }, ikon(IC_SP[sp])),
    h('div', { class: 'grow', style: 'flex:1;min-width:0' }, h('div', { class: 'bt' }, judul), h('div', { class: 'bd' }, desk)),
    chev());
  el.replaceChildren(
    h('div', { class: 'brand-row' }, h('span', { class: 'brand' }, 'POKOKNYA APP!'),
      h('button', { class: 'icon-btn', 'aria-label': 'Pengaturan', onclick: () => openSettings() }, ikon(IC_SP.setel))),
    h('h1', { class: 'beranda-title' }, 'Mau buka apa', h('br'), 'hari ini?'),
    h('p', { class: 'page-sub', style: 'font-size:14px;margin-bottom:22px' }, tgl),
    ...(pagiKerja ? [kartu('kantor', 'teal', 'Go to Office', infoKantor())] : []),
    kartu('investasi', 'gold', 'Investasi', 'Swing trade saham IDX, emas Antam, berita pasar'),
    kartu('promo', 'blue', 'Promo', 'Promo F&B hari ini dari bank, e-wallet & brand'),
    ...(pagiKerja ? [] : [kartu('kantor', 'teal', 'Go to Office', infoKantor())]),
    h('div', { class: 'group-cap', style: 'margin:28px 4px 8px' }, 'Tampilan'),
    h('div', { class: 'seg', role: 'group', 'aria-label': 'Tema tampilan' }, [['light', 'Terang'], ['dark', 'Gelap'], ['auto', 'Ikut iPhone']].map(([k, t]) =>
      h('button', { class: (cfg.theme || 'light') === k ? 'on' : '', 'aria-pressed': String((cfg.theme || 'light') === k),
        onclick: () => { cfg.theme = k; applyTheme(); renderBeranda(el); } }, t))),
    ...(cfg.theme === 'auto' ? [h('p', { class: 'cap', style: 'margin:8px 4px 0' }, 'Ikut iPhone: app ikut gelap saat iPhone memakai mode gelap (misalnya otomatis malam hari).')] : []));
}

/* ---------- Promo F&B (data/promo.json ditulis jadwal Claude, disaring publish_feed.py) ---------- */
const HARI = ['min', 'sen', 'sel', 'rab', 'kam', 'jum', 'sab'];
const HARI_NAMA = { sen: 'Sen', sel: 'Sel', rab: 'Rab', kam: 'Kam', jum: 'Jum', sab: 'Sab', min: 'Min' };
const FILTER_PROMO = [['semua', 'Semua'], ['habis', 'Berakhir hari ini'], ['kopi', 'Kopi & minuman'], ['makan', 'Makan'], ['delivery', 'Delivery'], ['bank', 'Kartu bank'], ['ewallet', 'E-wallet']];
const IC_PROMO = {
  rcpt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  pct: '<path d="M19 5 5 19"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  bag: '<path d="M5 8h14l-1 12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  card: '<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M2.5 10h19M6.5 15h4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
};
const httpsOk = (u) => (/^https:\/\/[^\s"'<>]+$/.test(String(u || '')) ? String(u) : '');
const hariDari = (iso) => HARI[new Date(iso + 'T00:00:00Z').getUTCDay()];
const berlakuPada = (p, iso) => (!p.mulai || p.mulai <= iso) && p.sampai >= iso && (!p.hari || p.hari.includes(hariDari(iso)));
const tglPendek = (iso) => fmtTgl(iso, { weekday: 'short', day: 'numeric', month: 'short', year: undefined });

function derivePromo() {
  const src = S.promo && Array.isArray(S.promo.promo) ? S.promo : null;
  if (!src) { P = null; return; }
  const str = (v) => (v == null ? '' : String(v).trim());
  const list = src.promo.map((p, i) => ({
    id: str(p.id) || 'p' + i, merchant: str(p.merchant), domain: str(p.domain).replace(/[^a-z0-9.-]/gi, ''), logo: httpsOk(p.logo), logoLokal: /^logos\/[a-z0-9._-]+\.png$/.test(p.logo_lokal || '') ? p.logo_lokal : '',
    instagram: str(p.instagram).replace(/^@/, '').replace(/[^a-z0-9._]/gi, ''),
    judul: str(p.judul), ringkasan: str(p.ringkasan), nilai: str(p.nilai), awalan: str(p.nilai_awalan), satuan: str(p.nilai_satuan),
    bobot: num(p.bobot) || 0, kategori: (p.kategori || []).map((k) => str(k).toLowerCase()), metode: str(p.metode), metodeJenis: str(p.metode_jenis).toLowerCase(),
    layanan: str(p.layanan), minTrx: num(p.min_transaksi), maksDiskon: num(p.maks_diskon), hari: Array.isArray(p.hari) && p.hari.length ? p.hari.map((x) => str(x).toLowerCase().slice(0, 3)) : null,
    mulai: /^\d{4}-\d\d-\d\d$/.test(p.mulai || '') ? p.mulai : '', sampai: str(p.sampai), jam: str(p.jam_selesai), dicek: str(p.dicek),
    syarat: (p.syarat || []).map(str).filter(Boolean),
    sumber: (p.sumber || []).map((s) => ({ nama: str(s && s.nama), url: httpsOk(s && s.url), jenis: s && s.jenis === 'resmi' ? 'resmi' : 'berita' })).filter((s) => s.url),
  })).filter((p) => p.merchant && p.judul && p.nilai && /^\d{4}-\d\d-\d\d$/.test(p.sampai) && p.sumber.length);
  P = { diperbarui: src.diperbarui, list };
}

function promoTersimpan() { return store.get(KEY.simpan, []); }
function cariPromo(id) { return (P && P.list.find((p) => p.id === id)) || promoTersimpan().find((p) => p.id === id) || null; }
function sudahSimpan(id) { return promoTersimpan().some((p) => p.id === id); }
function toggleSimpan(p) {
  const s = promoTersimpan();
  const ada = s.some((x) => x.id === p.id);
  store.set(KEY.simpan, ada ? s.filter((x) => x.id !== p.id) : [p].concat(s).slice(0, 60));
  toast(ada ? 'Dihapus dari Tersimpan' : 'Disimpan');
  renderAll();
}

/** Logo merchant: coba beberapa sumber berurutan (logo dari feed, logo situs, profil Instagram, favicon), inisial bila semua gagal. */
function logoPromo(p, besar) {
  const ini = p.merchant.split(/[\s·&.'-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const box = h('div', { class: 'plogo' + (besar ? ' big' : ''), role: 'img', 'aria-label': 'Logo ' + p.merchant }, ini);
  const src = [p.logoLokal, p.logo,
    p.domain && 'https://unavatar.io/' + encodeURIComponent(p.domain) + '?fallback=false',
    p.instagram && 'https://unavatar.io/instagram/' + encodeURIComponent(p.instagram) + '?fallback=false',
    p.domain && 'https://www.google.com/s2/favicons?domain=' + encodeURIComponent(p.domain) + '&sz=128'].filter(Boolean);
  let i = 0;
  const img = h('img', { alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
  const lanjut = () => { if (i < src.length) img.src = src[i++]; else img.remove(); };
  img.addEventListener('error', lanjut);
  img.addEventListener('load', () => { if (img.naturalWidth < 24) lanjut(); else box.classList.add('has-img'); }); // ikon bawaan kecil: coba sumber berikutnya
  if (src.length) { box.append(img); lanjut(); }
  return box;
}

function chipSampai(p, hi) {
  if (p.sampai < hi) return h('span', { class: 'chip' }, 'Sudah berakhir');
  if (p.sampai === hi) return h('span', { class: 'chip warn' }, p.jam ? 'Berakhir ' + p.jam.replace(':', '.') : 'Berakhir hari ini');
  return h('span', { class: 'chip' }, 's.d. ' + tglPendek(p.sampai));
}

function kartuPromo(p, hi) {
  return h('div', { class: 'card tap prow' + (p.sampai < hi ? ' ended' : ''), role: 'button', tabindex: '0', onclick: () => openPromo(p.id),
    onkeydown: (e) => { if (e.key === 'Enter') openPromo(p.id); } },
  logoPromo(p),
  h('div', { class: 'grow' }, h('div', { class: 'label' }, p.merchant), h('div', { class: 'pt' }, p.judul),
    h('div', { class: 'chips-in' }, chipSampai(p, hi), p.metode ? h('span', { class: 'chip blue-t' }, p.metode) : null)),
  h('div', { class: 'pval' }, h('b', null, p.nilai), p.satuan || p.awalan ? h('span', null, p.satuan || p.awalan) : null));
}

function promoHead(title) {
  const sub = h('div', { class: 'page-sub' });
  sub.append(h('span', null, new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'short' }).format(new Date())));
  if (P && P.diperbarui) sub.append(h('span', null, '· diperbarui ' + fmtWaktu(P.diperbarui)));
  if (S.src === 'demo') sub.append(h('span', { class: 'pill-demo' }, 'DEMO'));
  if (S.src === 'cache') sub.append(h('span', { class: 'pill-stale' }, 'Offline'));
  return [h('h1', { class: 'large-title' }, title), sub];
}

function promoKosong(el) {
  if (S.loading && !P) { el.append(...skeleton()); return true; }
  if (!P) {
    el.append(h('div', { class: 'card empty' }, h('b', null, 'Promo belum tersedia'),
      S.error && S.src !== 'feed' ? S.error : 'Daftar promo F&B dirangkum Claude setiap pagi dan muncul di sini setelah bot mengirim feed.'));
    return true;
  }
  return false;
}

const urutPromo = (a, b) => b.bobot - a.bobot || a.sampai.localeCompare(b.sampai);
const cocokFilter = (p, f, hi) => f === 'semua' || (f === 'habis' ? p.sampai === hi : f === 'bank' || f === 'ewallet' ? p.metodeJenis === f : p.kategori.includes(f));

function renderPromo(el) {
  el.replaceChildren(...promoHead('Promo hari ini'), ...banners().filter(() => S.src !== 'demo'));
  if (promoKosong(el)) return;
  const hi = hariIniJkt();
  const aktif = P.list.filter((p) => berlakuPada(p, hi)).sort(urutPromo);
  if (!aktif.length) {
    el.append(h('div', { class: 'card empty' }, h('b', null, 'Tidak ada promo untuk hari ini'), 'Cek tab Minggu ini untuk promo hari lain.'));
    return;
  }
  const top = aktif[0];
  if (top.bobot > 0) {
    el.append(h('div', { class: 'card tap hero', role: 'button', tabindex: '0', onclick: () => openPromo(top.id) },
      h('div', { class: 'row', style: 'justify-content:space-between' }, h('span', { class: 'label' }, 'Diskon terbesar hari ini'), chipSampai(top, hi)),
      h('div', { class: 'phero-val' }, top.awalan ? h('span', null, top.awalan) : null, h('b', null, top.nilai)),
      h('div', { class: 'ptitle' }, top.merchant + ' · ' + top.judul),
      top.ringkasan ? h('div', { class: 'muted', style: 'font-size:14px;margin-top:2px' }, top.ringkasan) : null));
  }
  const chips = h('div', { class: 'chips', style: 'margin-top:18px' }, FILTER_PROMO.map(([k, t]) =>
    h('button', { class: S.promoFilter === k ? 'on' : '', onclick: () => { S.promoFilter = k; renderPromo(el); } }, t)));
  el.append(chips);
  const f = S.promoFilter;
  const tampil = (p) => cocokFilter(p, f, hi) && !(f === 'semua' && top.bobot > 0 && p.id === top.id); // promo di kartu atas tidak diulang
  const habis = aktif.filter((p) => p.sampai === hi && tampil(p));
  const lain = f === 'habis' ? [] : aktif.filter((p) => p.sampai !== hi && tampil(p));
  if (habis.length) el.append(section('Berakhir hari ini', null, null, ...habis.map((p) => kartuPromo(p, hi))));
  if (lain.length) el.append(section('Masih berlaku', null, null, ...lain.map((p) => kartuPromo(p, hi))));
  if (!habis.length && !lain.length) el.append(h('div', { class: 'card empty', style: 'padding:22px' }, h('b', null, 'Tidak ada promo di kategori ini'), 'Coba kategori lain.'));
  el.append(h('p', { class: 'foot-note' }, 'Dirangkum Claude dari berita, situs bank, e-wallet & brand.', h('br'), 'Syarat bisa berubah, cek lagi sebelum bayar.'));
}

function renderMinggu(el) {
  el.replaceChildren(...promoHead('Minggu ini'));
  if (promoKosong(el)) return;
  const hi = hariIniJkt();
  const hari = Array.from({ length: 7 }, (_, i) => tambahHari(hi, i));
  if (!hari.includes(S.promoHari)) S.promoHari = hi;
  el.append(h('div', { class: 'days' }, hari.map((d, i) => {
    const n = P.list.filter((p) => berlakuPada(p, d)).length;
    return h('button', { class: S.promoHari === d ? 'on' : '', 'aria-label': tglPendek(d) + ', ' + n + ' promo', onclick: () => { S.promoHari = d; renderMinggu(el); } },
      i === 0 ? 'Hari ini' : HARI_NAMA[hariDari(d)], h('b', null, d.slice(8).replace(/^0/, '')), h('i', null, n + ' promo'));
  })));
  const list = P.list.filter((p) => berlakuPada(p, S.promoHari)).sort(urutPromo);
  if (!list.length) el.append(h('div', { class: 'card empty', style: 'padding:22px' }, h('b', null, 'Belum ada promo untuk hari ini'), 'Promo baru ditambahkan tiap pagi.'));
  else el.append(...list.map((p) => kartuPromo(p, hi)));
}

function renderSimpan(el) {
  el.replaceChildren(...promoHead('Tersimpan'));
  const hi = hariIniJkt();
  const s = promoTersimpan().slice().sort((a, b) => (a.sampai < hi) - (b.sampai < hi) || a.sampai.localeCompare(b.sampai));
  if (!s.length) {
    el.append(h('div', { class: 'card empty' }, h('b', null, 'Belum ada promo tersimpan'), 'Buka promo, lalu ketuk Simpan supaya tidak lupa.'));
    return;
  }
  el.append(...s.map((p) => kartuPromo(p, hi)));
  if (s.some((p) => p.sampai < hi)) el.append(h('div', { class: 'btn-row' }, h('button', { class: 'btn ghost small', onclick: () => {
    store.set(KEY.simpan, promoTersimpan().filter((p) => p.sampai >= hariIniJkt())); renderAll(); toast('Promo yang sudah berakhir dihapus'); } }, 'Hapus yang sudah berakhir')));
}

/* ---------- Go to Office (data/commute.json dari bot; ikut bagian porto yang dikunci PIN karena memakai lokasi rumah) ---------- */
IC_SP.kantor = '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M10 21v-4h4v4"/>';
const IC_KANTOR = {
  lalin: '<path d="M5 17h14M7 17l1.5-6h7L17 17"/><circle cx="8" cy="19" r="1.5"/><circle cx="16" cy="19" r="1.5"/><path d="M9.5 11 11 6h2l1.5 5"/>',
  berita: '<path d="M12 3 2 20h20L12 3z"/><path d="M12 10v4M12 17v.5"/>',
  cerah: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  berawan: '<path d="M7 18a4 4 0 1 1 .8-7.9A5 5 0 0 1 17.5 12 3 3 0 0 1 17 18H7z"/>',
  hujan: '<path d="M7 15a4 4 0 1 1 .8-7.9A5 5 0 0 1 17.5 9 3.5 3.5 0 0 1 17 16H7"/><path d="M9 19l-1 2M13 19l-1 2M17 19l-1 2"/>',
  payung: '<path d="M12 3v1M5 12a7 7 0 0 1 14 0H5z"/><path d="M12 12v6a2 2 0 0 0 4 0"/>',
};
const RISIKO = { aman: ['Aman', 'teal'], mepet: ['Mepet', 'warn'], berisiko: ['Berisiko telat', 'down'] };
const STATUS_RUAS = { lancar: ['Lancar', 'teal'], ramai: ['Ramai', ''], padat: ['Padat', 'warn'], macet: ['Macet', 'down'] };
const DAMPAK = { tinggi: ['Dampak tinggi', 'down'], sedang: ['Dampak sedang', 'warn'], rendah: ['Info', ''] };
const RUAS_NAMA = { jagorawi: 'Tol Jagorawi', jorr: 'Tol JORR', raya_bogor: 'Jl Raya Bogor', ciledug: 'Ciledug Raya', lrt: 'LRT Jabodebek', gatsu: 'Gatot Subroto', tj13b: 'TJ koridor 13' };
const jm = (s) => String(s || '–').replace(':', '.');
const keMenit = (s) => { const [a, b] = String(s || '0:0').split(':'); return +a * 60 + +b; };
const keJam = (m) => { m = Math.round(m) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
const durasi = (m) => (m >= 60 ? Math.floor(m / 60) + ' j ' : '') + (m % 60) + ' m';
const chipDari = (pasangan, cadangan) => { const [t, c] = pasangan || [cadangan, '']; return h('span', { class: 'chip ' + c }, t); };
const pJam = (o, jam) => o.per_jam.find((p) => p.jam === jam) || o.per_jam[0];
const namaPendek = (o) => (o.jenis === 'transum' ? 'Transum' : o.nama.replace(/^Mobil · /, ''));

function infoKantor() {
  const c = S.commute;
  if (c && c.tanggal === hariIniJkt() && c.status === 'ok') {
    const r = c.rekomendasi;
    return ['Hari ini: ', h('b', { class: 'teal-t' }, r.nama), r.paling_lambat ? ', berangkat paling lambat ' + jm(r.paling_lambat) : ', berangkat secepatnya'];
  }
  if (c && c.tanggal === hariIniJkt() && c.status === 'libur') return 'Hari ini libur. Rekomendasi muncul lagi pagi hari kerja.';
  if (S.locked && S.portoAda) return 'Rekomendasi berangkat kerja, dibuka dengan PIN';
  return 'Rekomendasi berangkat kerja: transum atau mobil';
}

function kantorHead(title) {
  const sub = h('div', { class: 'page-sub' });
  const c = S.commute;
  sub.append(h('span', null, new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'short' }).format(new Date())));
  if (c && c.diperbarui) sub.append(h('span', null, '· diperbarui ' + fmtWaktu(c.diperbarui, { day: undefined, month: undefined })));
  if (c && c.masuk) sub.append(h('span', null, '· masuk ' + jm(c.masuk)));
  if (S.src === 'demo') sub.append(h('span', { class: 'pill-demo' }, 'DEMO'));
  if (S.src === 'cache') sub.append(h('span', { class: 'pill-stale' }, 'Offline'));
  return [h('h1', { class: 'large-title' }, title), sub];
}

function kantorKosong(el) {
  const c = S.commute;
  if (!c && S.loading && !S.raw) { el.append(...skeleton()); return true; }
  if (!c && S.locked && S.portoAda) {
    el.append(kartuKunci('Go to Office terkunci', 'Rekomendasi ini memakai lokasi rumahmu, jadi ikut dikunci PIN seperti portofolio. Cukup sekali di perangkat ini.'));
    return true;
  }
  if (!c) {
    el.append(h('div', { class: 'card empty' }, h('div', { class: 'em' }, '🏢'), h('b', null, 'Belum ada rekomendasi'),
      'Bot menghitung rekomendasi setiap pagi hari kerja (±04.40–06.10 WIB). Muncul di sini setelah feed berikutnya.'));
    return true;
  }
  if (c.status === 'libur' && c.tanggal === hariIniJkt()) {
    el.append(h('div', { class: 'card empty' }, h('div', { class: 'em' }, '🌤️'), h('b', null, 'Hari ini libur'), c.pesan || ''));
    return true;
  }
  if (c.status !== 'ok') {
    el.append(h('div', { class: 'card empty' }, h('b', null, c.status === 'libur' ? 'Belum ada rekomendasi hari ini' : 'Rekomendasi belum bisa dihitung'),
      c.status === 'libur' ? 'Bot menghitung rekomendasi setiap pagi hari kerja mulai ±04.40 WIB.' : (c.pesan || '')));
    return true;
  }
  if (c.tanggal !== hariIniJkt()) {
    el.append(h('div', { class: 'banner err' }, h('div', { class: 'ic' }, '!'),
      h('div', null, h('b', null, 'Ini rekomendasi ' + fmtTgl(c.tanggal, { weekday: 'long', year: undefined })),
        h('span', null, 'Rekomendasi hari ini dihitung bot setiap pagi hari kerja mulai ±04.40 WIB.'))));
  }
  return false;
}

function kartuKejadian(k, c) {
  const kena = (k.kena || []).map((id) => namaPendek(c.opsi.find((o) => o.id === id) || { nama: id })).join(', ');
  return h('div', { class: 'card news ' + (k.serius ? 'neg' : '') },
    h('div', { class: 'news-meta' }, h('span', { class: 'chip ' + (k.serius ? 'down' : 'warn') }, k.jenis), kena ? h('span', { class: 'chip' }, kena) : null),
    h('div', { class: 'news-title' }, k.lokasi || k.jalan || 'Di rute'),
    k.desk && k.desk.toLowerCase() !== k.jenis.toLowerCase() ? h('p', null, k.desk) : null,
    h('div', { class: 'foot' }, h('span', null, 'TomTom, saat dicek' + (k.tunda_menit ? ' · tunda ±' + k.tunda_menit + ' mnt' : ''))));
}

function kartuBeritaRute(b) {
  const ruas = (b.ruas || []).map((r) => RUAS_NAMA[r] || r).join(', ');
  return h('div', { class: 'card news ' + (b.dampak === 'tinggi' ? 'neg' : '') },
    h('div', { class: 'news-meta' }, chipDari(DAMPAK[b.dampak], b.dampak), ruas ? h('span', { class: 'chip' }, ruas) : null),
    h('div', { class: 'news-title' }, b.judul),
    b.ringkasan ? h('p', null, b.ringkasan) : null,
    h('div', { class: 'foot' }, h('span', null, [b.sumber, b.waktu ? fmtWaktu(b.waktu) : null].filter(Boolean).join(' · ')),
      b.url ? h('a', { class: 'open', href: b.url, target: '_blank', rel: 'noopener' }, 'Buka ›') : null));
}

function ikonCuaca(jenis) { return ikon(IC_KANTOR[jenis] || IC_KANTOR.berawan, { class: 'wx-ic wx-' + jenis, role: 'img', 'aria-label': jenis, 'aria-hidden': null }); }

function renderKantor(el) {
  el.replaceChildren(...kantorHead('Go to Office'), ...banners().filter(() => S.src !== 'demo'));
  if (kantorKosong(el)) return;
  const c = S.commute, rek = c.rekomendasi, target = keMenit(c.target);
  const deps = c.berangkat || [];
  if (!deps.includes(S.kantorDep)) S.kantorDep = rek.jam;
  const dep = S.kantorDep, d0 = keMenit(dep);
  el.append(h('div', { class: 'group-cap', style: 'margin:2px 4px 8px' }, c.terlambat ? 'Berangkat sekarang' : 'Kalau berangkat jam'),
    h('div', { class: 'deps', role: 'group', 'aria-label': 'Jam berangkat', style: 'grid-template-columns:repeat(' + Math.max(deps.length, 1) + ',minmax(0,1fr))' },
      deps.map((j) => h('button', { class: j === dep ? 'on' : '', 'aria-pressed': String(j === dep), onclick: () => { S.kantorDep = j; renderKantor(el); } }, jm(j)))));

  const kunci = (o) => (c.mode === 'cepat' ? pJam(o, dep).menit : pJam(o, dep).hi);
  const urut = c.opsi.slice().sort((a, b) => kunci(a) - kunci(b));
  const best = dep === rek.jam ? (c.opsi.find((o) => o.id === rek.id) || urut[0]) : urut[0];
  const pb = pJam(best, dep);
  el.append(h('div', { class: 'card hero kantor-hero' },
    h('div', { class: 'row', style: 'justify-content:space-between' }, h('span', { class: 'label' }, 'Rekomendasi berangkat ' + jm(dep)), chipDari(RISIKO[pb.risiko], pb.risiko)),
    h('div', { class: 'kantor-pilih' }, best.nama),
    h('div', { class: 'label' }, best.rute),
    h('div', { class: 'stats' },
      h('div', { class: 'stat' }, h('div', { class: 'v' }, jm(pb.tiba)), h('div', { class: 'k' }, 'Perkiraan tiba')),
      h('div', { class: 'stat' }, h('div', { class: 'v' }, durasi(pb.menit)), h('div', { class: 'k' }, 'Pintu ke pintu')),
      h('div', { class: 'stat' }, h('div', { class: 'v' }, best.paling_lambat ? jm(best.paling_lambat) : '–'), h('div', { class: 'k' }, 'Berangkat paling lambat'))),
    h('p', { class: 'kantor-alasan' }, dep === rek.jam ? rek.alasan
      : `Perkiraan tiba ${jm(pb.tiba)}, paling lambat ${jm(pb.tiba_hi)} (target tiba ${jm(c.target)}).`),
    h('button', { class: 'btn teal', onclick: () => { S.ruteOpsi = best.id; switchTab('rute'); } }, 'Lihat rute per ruas')));

  // kenapa: lalu lintas, berita, cuaca
  const mobil = c.opsi.filter((o) => o.jenis === 'mobil').map((o) => pJam(o, dep));
  const naik = Math.max(0, ...mobil.map((p) => p.menit - p.biasanya));
  const nKej = (c.kejadian || []).filter((k) => k.serius).length + (c.berita || []).filter((b) => b.dampak !== 'rendah').length;
  const slotR = ((c.cuaca || {}).rumah || {}).slot || [];
  const pagi = slotR.slice().sort((a, b) => Math.abs(keMenit(a.jam) - d0) - Math.abs(keMenit(b.jam) - d0))[0];
  const hujanNanti = slotR.find((s) => s.hujan && keMenit(s.jam) > d0 + 60);
  const tile = (ic, warna, k, v) => h('div', { class: 'ftile' }, ikon(IC_KANTOR[ic], { class: 'ft-ic ' + warna }), h('div', { class: 'k' }, k), h('div', { class: 'v' }, v));
  el.append(section('Kenapa?', null, null, h('div', { class: 'ftiles' },
    tile('lalin', naik >= 5 ? 'warn-t' : 'teal-t', 'Lalu lintas', naik >= 5 ? `Mobil +${naik} mnt dari biasa` : 'Mobil seperti biasa'),
    tile('berita', nKej ? 'down-t' : 'teal-t', 'Kejadian & berita', nKej ? `${nKej} di rutemu` : 'Tidak ada yang penting'),
    tile(pagi && pagi.hujan ? 'hujan' : 'cerah', 'blue-t2', 'Cuaca', (pagi ? pagi.desk + ' saat berangkat' : 'Belum ada data') + (hujanNanti ? `, hujan mulai ${jm(hujanNanti.jam)}` : '')))));

  // tiga pilihan dengan rentang tiba
  const semua = c.opsi.map((o) => pJam(o, dep));
  const axLo = Math.min(target - 20, ...semua.map((p) => d0 + p.lo)), axHi = Math.max(target + 15, ...semua.map((p) => d0 + p.hi));
  const pos = (m) => ((m - axLo) / (axHi - axLo) * 100).toFixed(1) + '%';
  const kartu = (o) => {
    const p = pJam(o, dep);
    const kej = (o.kejadian || []).map((i) => c.kejadian[i]).filter((k) => k && k.serius);
    const ber = (o.berita || []).map((i) => c.berita[i]).filter((b) => b && b.dampak !== 'rendah');
    const catatan = kej.length ? `${kej[0].jenis} di ${kej[0].lokasi || kej[0].jalan || 'rute'}` + (kej.length > 1 ? ` (+${kej.length - 1} lagi)` : '')
      : ber.length && p.tambah_berita ? ber[0].judul : p.menit - p.biasanya >= 5 ? `+${p.menit - p.biasanya} mnt dari biasanya` : 'Tidak ada kejadian di rute.';
    return h('div', { class: 'card tap opsi', role: 'button', tabindex: '0', onclick: () => { S.ruteOpsi = o.id; switchTab('rute'); } },
      h('div', { class: 'row', style: 'align-items:flex-start' },
        h('div', { class: 'grow' }, h('div', { class: 'row', style: 'gap:6px' }, h('b', { class: 'opsi-nama' }, o.nama),
          o.id === best.id ? h('span', { class: 'chip teal-solid' }, 'TERBAIK') : null), h('div', { class: 'label' }, o.rute)),
        h('div', { class: 'right' }, h('div', { class: 'opsi-tiba' }, jm(p.tiba)), h('div', { class: 'cap' }, durasi(p.menit) + ' ±' + Math.round((p.hi - p.lo) / 2)))),
      h('div', { class: 'crange', 'aria-hidden': 'true' },
        h('div', { class: 'crange-track' }),
        h('div', { class: 'crange-bar ' + (d0 + p.hi <= target ? 'ok' : 'late'), style: `left:${pos(d0 + p.lo)};width:calc(${pos(d0 + p.hi)} - ${pos(d0 + p.lo)})` }),
        h('div', { class: 'crange-dot', style: `left:${pos(d0 + p.menit)}` }),
        h('div', { class: 'crange-target', style: `left:${pos(target)}` })),
      h('div', { class: 'range-labels' }, h('span', null, jm(keJam(axLo))), h('span', { class: 'c' }, 'target ' + jm(c.target)), h('span', { class: 'r' }, jm(keJam(axHi)))),
      h('div', { class: 'chips-in' }, chipDari(RISIKO[p.risiko], p.risiko), h('span', { class: 'chip' }, 'paling lambat ' + (o.paling_lambat ? jm(o.paling_lambat) : '–'))),
      h('div', { class: 'opsi-cat' }, catatan));
  };
  el.append(section('Tiga pilihan', null, null, h('p', { class: 'cap', style: 'margin:-4px 4px 10px' }, 'Bar = rentang perkiraan tiba, titik = paling mungkin, garis = target tiba.'),
    ...urut.map(kartu)));

  // kejadian & berita
  const kej = (c.kejadian || []).slice(0, 6), ber = c.berita || [];
  el.append(section('Kejadian & berita di rutemu', null, null,
    ...(kej.length || ber.length ? [...ber.map(kartuBeritaRute), ...kej.map((k) => kartuKejadian(k, c))]
      : [h('div', { class: 'card empty', style: 'padding:20px' }, h('b', null, 'Tidak ada yang penting'), 'Tidak ada kecelakaan, perbaikan jalan, atau berita yang menyentuh rutemu saat dicek.')])));

  // cuaca
  const cu = c.cuaca || {};
  el.append(section('Cuaca sampai sore', null, null, h('div', { class: 'card wx' }, ['rumah', 'kantor'].filter((k) => cu[k]).map((k) =>
    h('div', { class: 'wx-row' }, h('div', { class: 'wx-nama' }, (k === 'rumah' ? 'Rumah · ' : 'Kantor · ') + cu[k].nama),
      cu[k].slot && cu[k].slot.length ? h('div', { class: 'wx-grid' }, cu[k].slot.map((s) => h('div', { class: 'wx-slot' + (s.hujan ? ' rain' : '') },
        h('div', { class: 'cap' }, jm(s.jam)), ikonCuaca(s.jenis), h('b', null, (s.suhu != null ? s.suhu : '–') + '°'), h('span', null, s.desk))))
        : h('div', { class: 'cap' }, 'Prakiraan BMKG belum tersedia.'))))));

  if (c.pulang) {
    const pl = c.pulang;
    el.append(h('div', { class: 'card pulang' }, ikon(IC_KANTOR.payung, { class: 'ft-ic blue-t2' }),
      h('div', null, h('b', null, 'Untuk pulang ' + jm(pl.jam)), h('div', null, `Mobil ±${pl.mobil_menit} mnt, transum ±${pl.transum_menit} mnt.` + (pl.saran ? ' ' + pl.saran : '')))));
  }
  el.append(h('p', { class: 'foot-note' }, 'Lalu lintas & kejadian dari TomTom, cuaca dari BMKG, berita dirangkum Claude.', h('br'),
    'Perkiraan, bukan jaminan. Cek lagi sebelum berangkat.'));
}

function renderRute(el) {
  el.replaceChildren(...kantorHead('Rute per ruas'));
  if (kantorKosong(el)) return;
  const c = S.commute;
  if (!c.opsi.some((o) => o.id === S.ruteOpsi)) S.ruteOpsi = c.rekomendasi.id;
  const o = c.opsi.find((x) => x.id === S.ruteOpsi), p = pJam(o, o.ruas_jam);
  el.append(h('div', { class: 'seg seg-lg', role: 'group', 'aria-label': 'Pilih rute' }, c.opsi.map((x) =>
    h('button', { class: x.id === o.id ? 'on' : '', 'aria-pressed': String(x.id === o.id), onclick: () => { S.ruteOpsi = x.id; renderRute(el); } }, namaPendek(x)))));
  el.append(h('div', { class: 'card', style: 'margin-top:14px' },
    h('div', { class: 'row', style: 'justify-content:space-between' }, h('span', { class: 'label' }, 'Berangkat ' + jm(o.ruas_jam)), chipDari(RISIKO[p.risiko], p.risiko)),
    h('div', { class: 'kantor-pilih', style: 'font-size:24px' }, o.nama),
    h('div', { class: 'stats' },
      h('div', { class: 'stat' }, h('div', { class: 'v' }, jm(p.tiba)), h('div', { class: 'k' }, 'Tiba')),
      h('div', { class: 'stat' }, h('div', { class: 'v' }, p.menit + ' m'), h('div', { class: 'k' }, 'Hari ini')),
      h('div', { class: 'stat' }, h('div', { class: 'v' }, p.biasanya + ' m'), h('div', { class: 'k' }, 'Biasanya')))));
  let t = keMenit(o.ruas_jam);
  const items = (o.ruas || []).map((r) => {
    const mulai = keJam(t); t += r.menit;
    const [st, kl] = STATUS_RUAS[r.status] || ['', ''];
    return h('li', { class: 'tl-item' }, h('div', { class: 'tl-time' }, jm(mulai)), h('div', { class: 'tl-dot ' + kl }),
      h('div', { class: 'grow' }, h('div', { class: 'tl-title' }, r.nama),
        h('div', { class: 'chips-in' }, st ? h('span', { class: 'chip ' + kl }, st) : null, h('span', { class: 'cap' }, `${r.menit} mnt` + (r.biasanya ? ` · biasanya ${r.biasanya}` : ''))),
        r.info ? h('div', { class: 'tl-info' }, r.info) : null));
  });
  items.push(h('li', { class: 'tl-item' }, h('div', { class: 'tl-time', style: 'font-weight:700' }, jm(keJam(t))), h('div', { class: 'tl-dot end' }),
    h('div', { class: 'grow tl-title' }, 'Tiba di kantor')));
  el.append(section('Per ruas', null, null, h('ol', { class: 'card tl' }, items)));
  const kej = (o.kejadian || []).map((i) => c.kejadian[i]).filter(Boolean), ber = (o.berita || []).map((i) => c.berita[i]).filter(Boolean);
  if (kej.length || ber.length) el.append(section('Di rute ini', null, null, ...ber.map(kartuBeritaRute), ...kej.slice(0, 6).map((k) => kartuKejadian(k, c))));
  const target = keMenit(c.target);
  el.append(section('Kalau berangkat jam lain', null, null, h('div', { class: 'card' },
    h('div', { class: 'jam-grid', style: 'grid-template-columns:repeat(' + o.per_jam.length + ',minmax(0,1fr))' }, o.per_jam.map((x) =>
      h('button', { class: 'jam-cell ' + (RISIKO[x.risiko] || ['', ''])[1], onclick: () => { S.kantorDep = x.jam; switchTab('kantor'); } },
        h('span', null, jm(x.jam)), h('b', null, jm(x.tiba_hi)))))),
    h('p', { class: 'cap', style: 'margin:8px 4px 0' }, `Atas: jam berangkat. Bawah: perkiraan tiba paling lambat (target ${jm(keJam(target))}).`)));
  el.append(h('p', { class: 'foot-note' }, o.jenis === 'transum'
    ? 'Waktu LRT, TJ, tunggu & jalan kaki memakai angka perkiraan di commute_config.json. Kabari kalau berbeda dari pengalamanmu.'
    : 'Waktu per ruas dihitung dari lalu lintas TomTom. "Biasanya" = median 10 hari kerja terakhir (setelah data cukup).'));
}

function openPromo(id) {
  if (!cariPromo(id)) return;
  S.detail = null;
  S.promoDetail = id;
  renderPromoDetail();
  $('#screen-body').scrollTop = 0;
  requestAnimationFrame(() => $('#screen').classList.add('open'));
}

function renderPromoDetail() {
  const p = cariPromo(S.promoDetail);
  if (!p) return;
  const hi = hariIniJkt();
  $('#screen-title').textContent = 'Detail promo';
  const body = $('#screen-body');
  body.replaceChildren();
  const hariIni = berlakuPada(p, hi);
  const jenis = [p.kategori.includes('delivery') ? 'Delivery' : null, p.metodeJenis === 'bank' ? 'Kartu bank' : p.metodeJenis === 'ewallet' ? 'E-wallet' : null].filter(Boolean).join(' · ');
  body.append(h('div', { class: 'card hero' },
    h('div', { class: 'row' }, logoPromo(p, true), h('div', { class: 'grow' }, h('div', { style: 'font-weight:700;font-size:17px' }, p.merchant), jenis ? h('div', { class: 'label' }, jenis) : null)),
    h('div', { class: 'phero-val', style: 'margin-top:16px' }, p.awalan ? h('span', null, p.awalan) : null, h('b', null, p.nilai)),
    h('div', { class: 'ptitle', style: 'font-size:16px' }, p.judul),
    p.ringkasan ? h('div', { class: 'muted', style: 'font-size:14px;margin-top:2px' }, p.ringkasan) : null,
    h('div', { class: 'chips-in', style: 'display:flex;flex-wrap:wrap;gap:6px;margin-top:12px' }, chipSampai(p, hi),
      p.sampai >= hi ? h('span', { class: 'chip ' + (hariIni ? 'up' : '') }, hariIni ? 'Berlaku hari ini' : 'Tidak berlaku hari ini') : null)));

  const kv = (ic, v, k, wide) => h('div', { class: wide ? 'wide' : null }, h('div', { class: 'ic' }, ikon(IC_PROMO[ic], { 'stroke-width': 1.9 })),
    h('div', { style: 'min-width:0' }, h('div', { class: 'v' }, v), h('div', { class: 'k' }, k)));
  const periode = (p.mulai && p.mulai !== p.sampai ? tglPendek(p.mulai) + ' – ' : '') + tglPendek(p.sampai) + (p.jam ? ', ' + p.jam.replace(':', '.') : '');
  const isi = [
    p.minTrx != null ? kv('rcpt', p.minTrx ? rpK(p.minTrx) : 'Tanpa minimum', 'Min. transaksi') : null,
    p.maksDiskon ? kv('pct', rpK(p.maksDiskon), 'Maks. diskon') : null,
    kv('cal', p.hari ? p.hari.map((x) => HARI_NAMA[x] || x).join(', ') : 'Setiap hari', 'Hari berlaku'),
    p.layanan ? kv('bag', p.layanan, 'Layanan') : null,
    kv('clock', periode, 'Periode', true),
    p.metode ? kv('card', p.metode, 'Metode bayar', true) : null,
  ].filter(Boolean);
  body.append(h('div', { class: 'card', style: 'margin-top:10px' }, h('div', { class: 'kvi' }, isi)));

  if (p.syarat.length) body.append(section('Syarat', null, null, h('div', { class: 'card', style: 'padding:6px 16px' }, h('ul', { class: 'reasons' },
    p.syarat.map((t, i) => h('li', null, h('span', { class: 'mk ok' }, String(i + 1)), h('span', null, t)))))));

  body.append(section('Sumber', null, null,
    h('div', { class: 'list' }, p.sumber.map((s) => h('a', { class: 'src-item', href: s.url, target: '_blank', rel: 'noopener noreferrer' },
      h('span', { class: 'chip ' + (s.jenis === 'resmi' ? 'up' : '') }, s.jenis === 'resmi' ? 'Resmi' : 'Berita'),
      h('div', { class: 'grow' }, h('b', null, s.nama || s.url.replace(/^https:\/\/(www\.)?/, '').split('/')[0]), h('span', null, s.jenis === 'resmi' ? 'Halaman resmi promo' : 'Artikel rangkuman promo')),
      chev())))));
  body.append(h('p', { class: 'foot-note' }, 'Dirangkum otomatis oleh Claude' + (p.dicek ? ', dicek ' + fmtWaktu(p.dicek) + ' WIB' : '') + '.', h('br'),
    'Syarat bisa berubah, cek lagi di kasir atau aplikasinya.'));

  const foot = $('#screen-foot');
  const ada = sudahSimpan(p.id);
  foot.replaceChildren(
    h('button', { class: 'btn ' + (ada ? 'save-on' : 'ghost'), onclick: () => toggleSimpan(p) }, ada ? 'Tersimpan' : 'Simpan'),
    h('a', { class: 'btn primary', href: p.sumber[0].url, target: '_blank', rel: 'noopener noreferrer' }, 'Buka sumber'));
  foot.hidden = false;
}

/* ---------- layar detail saham ---------- */
function openDetail(kode) {
  S.promoDetail = null;
  S.detail = kode;
  renderDetail();
  $('#screen-body').scrollTop = 0;
  requestAnimationFrame(() => $('#screen').classList.add('open'));
}
function closeDetail() {
  $('#screen').classList.remove('open');
  $('#screen').style.transform = '';
  S.detail = null;
  S.promoDetail = null;
}

function renderDetail() {
  const kode = S.detail;
  if (!D || !kode) return;
  const k = D.kandidat.find((x) => x.kode === kode);
  const p = D.posisi.find((x) => x.kode === kode);
  const w = D.watchlist.find((x) => x.kode === kode);
  const pt = D.pantau.find((x) => x.kode === kode);
  const g = D.grafik[kode] || {};
  const hr = g.harian || [];
  const harga = D.harga[kode] ?? (w && w.harga);
  const chg = hr.length > 1 ? (hr[hr.length - 1].close / hr[hr.length - 2].close - 1) * 100 : null;
  $('#screen-title').textContent = kode;
  const body = $('#screen-body');
  body.replaceChildren();

  body.append(h('div', { class: 'price-head' },
    h('div', null, h('div', { class: 'label' }, k ? k.setup : pt ? 'Dipantau' : p ? 'Di portofolio' : 'Saham'), h('div', { class: 'p' }, nf(harga)),
      chg != null ? h('div', { class: tone(chg), style: 'font-weight:600;margin-top:6px;font-variant-numeric:tabular-nums' }, pct(chg) + ' hari ini') : null),
    k ? scoreRing(k.skor) : p ? chipStatus(p.status) : null));

  // grafik
  const tfs = [['harian', 'Harian'], ['mingguan', 'Mingguan'], ['bulanan', 'Bulanan']];
  const read = h('div', { class: 'chart-read' }), box = h('div', { class: 'chart' }), legend = h('div', { class: 'legend' });
  const seg = h('div', { class: 'seg' }, tfs.map(([t, l]) => h('button', { class: S.tf === t ? 'on' : '', onclick: (ev) => {
    S.tf = t; seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === ev.currentTarget)); draw(); } }, l)));
  const draw = () => candleChart(box, read, legend, g[S.tf] || [], D.level[kode] || {}, (D.maMa[S.tf] || []));
  body.append(h('div', { class: 'card', style: 'padding:12px' }, seg, h('div', { class: 'chart-wrap', style: 'margin-top:10px' }, read, box), legend));
  requestAnimationFrame(draw);

  if (pt) bagianPantauDetail(body, pt);

  if (p) {
    body.append(section('Posisimu', null, null, h('div', { class: 'card' },
      h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'kode ' + tone(p.pl), style: 'font-size:22px' }, rp(p.pl)), h('div', { class: 'cap ' + tone(p.pl) }, pct(p.pl_pct) + ' setelah fee jual')), chipStatus(p.status)),
      rangePosisi(p),
      h('div', { class: 'kv' },
        h('div', null, h('div', { class: 'v' }, nf(p.lot)), h('div', { class: 'k' }, 'Lot')),
        h('div', null, h('div', { class: 'v' }, nf(p.avg)), h('div', { class: 'k' }, 'Rata-rata')),
        h('div', null, h('div', { class: 'v' }, rpK(p.nilai)), h('div', { class: 'k' }, 'Nilai')),
        h('div', null, h('div', { class: 'v down' }, p.sl ? nf(p.sl) : '–'), h('div', { class: 'k' }, 'Stop loss')),
        h('div', null, h('div', { class: 'v up' }, p.tp ? nf(p.tp) : '–'), h('div', { class: 'k' }, 'Target')),
        h('div', null, h('div', { class: 'v' }, p.hari != null ? p.hari + ' hari' : '–'), h('div', { class: 'k' }, 'Dipegang'))))));
  }

  if (k) {
    const dari = (v) => pct((v / ((k.entry_bawah + k.entry_atas) / 2) - 1) * 100, 1);
    body.append(section('Rencana trading', null, null, h('div', { class: 'card' },
      h('div', { class: 'row' }, chipSiap(k), h('span', { class: 'cap' }, k.siap ? 'Grafik harian sudah mengonfirmasi' : 'Tunggu konfirmasi grafik harian')),
      rangeKandidat(k),
      h('div', { class: 'kv' },
        h('div', null, h('div', { class: 'v' }, nf(k.entry_bawah) + '–' + nf(k.entry_atas)), h('div', { class: 'k' }, 'Area entry')),
        h('div', null, h('div', { class: 'v down' }, nf(k.sl)), h('div', { class: 'k' }, 'SL ' + dari(k.sl))),
        h('div', null, h('div', { class: 'v' }, nf(k.rr, 1)), h('div', { class: 'k' }, 'Risk : reward')),
        h('div', null, h('div', { class: 'v up' }, nf(k.tp1)), h('div', { class: 'k' }, 'TP1 ' + dari(k.tp1))),
        h('div', null, h('div', { class: 'v up' }, nf(k.tp2)), h('div', { class: 'k' }, 'TP2 ' + dari(k.tp2))),
        h('div', null, h('div', { class: 'v' }, k.horizon || '–'), h('div', { class: 'k' }, 'Lama pegang')),
        k.lot != null ? [
          h('div', null, h('div', { class: 'v' }, nf(k.lot) + ' lot'), h('div', { class: 'k' }, 'Ukuran (risiko 5%)')),
          h('div', null, h('div', { class: 'v' }, nf(k.lot_2persen) + ' lot'), h('div', { class: 'k' }, 'Versi hati-hati 2%')),
          h('div', null, h('div', { class: 'v' }, rpK(k.risiko_rp)), h('div', { class: 'k' }, 'Risiko ke SL'))]
          : h('div', { style: 'grid-column:1/-1', class: 'cap' }, '🔒 Ukuran lot dihitung dari modalmu: buka porto dengan PIN untuk melihatnya.')))));
    body.append(section('Alasan', null, null, h('div', { class: 'card', style: 'padding:6px 16px' }, h('ul', { class: 'reasons' },
      k.alasan.map((a) => { const ok = a.startsWith('✓'), no = a.startsWith('✗');
        return h('li', null, h('span', { class: 'mk ' + (ok ? 'ok' : no ? 'no' : '') }, ok ? '✓' : no ? '✗' : '•'), h('span', null, a.replace(/^[✓✗]\s*/, ''))); })))));
    body.append(section('Indikator', null, null, h('div', { class: 'card' }, h('div', { class: 'kv', style: 'margin-top:0' },
      h('div', null, h('div', { class: 'v' }, nf(k.rsi, 1)), h('div', { class: 'k' }, 'RSI mingguan')),
      h('div', null, h('div', { class: 'v' }, nf(k.vol_x, 2) + '×'), h('div', { class: 'k' }, 'Volume vs rata-rata')),
      h('div', null, h('div', { class: 'v' }, nf(k.atr)), h('div', { class: 'k' }, 'ATR mingguan')),
      h('div', null, h('div', { class: 'v' }, rpK(k.nilai_transaksi)), h('div', { class: 'k' }, 'Transaksi/hari')),
      h('div', null, h('div', { class: 'v' }, k.minggu_sinyal || '–'), h('div', { class: 'k' }, 'Minggu sinyal')),
      h('div', null, h('div', { class: 'v' }, nf(k.skor)), h('div', { class: 'k' }, 'Skor'))))));
  }
  if (w && !k && !p) body.append(h('div', { class: 'card', style: 'margin-top:12px' }, h('div', { class: 'label' }, 'Status pantauan'), h('div', { style: 'margin-top:4px;font-weight:600' }, w.status)));

  const terkait = D.berita.filter((b) => b.kode.includes(kode));
  if (terkait.length) body.append(section('Berita perusahaan', null, null, ...terkait.slice(0, 6).map(kartuBerita)));
  else if (pt) body.append(section('Berita perusahaan', null, null, h('div', { class: 'card empty', style: 'padding:18px' }, 'Belum ada berita perusahaan yang material. Claude mengecek lagi tiap laporan.')));

  const foot = $('#screen-foot');
  foot.replaceChildren();
  const on = sedangDipantau(kode);
  foot.append(h('button', { class: 'btn ' + (on ? 'sell' : 'buy'), onclick: () => kirimPantau(on ? 'lepas' : 'tambah', kode) }, on ? 'Berhenti pantau' : 'Pantau ' + kode));
  foot.hidden = !foot.childElementCount;
}

/* ---------- grafik candlestick ---------- */
function ticks(lo, hi, n) {
  const span = hi - lo || 1, step0 = span / n, mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) || step0;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

function candleChart(box, read, legend, rows, lv, maNames) {
  box.replaceChildren(); read.replaceChildren(); legend.replaceChildren();
  if (!rows.length) {
    box.append(h('div', { class: 'empty', style: 'padding:40px 10px' }, 'Belum ada data grafik untuk saham ini.', h('br'), h('span', { class: 'cap' }, 'Grafik tersedia untuk kandidat & posisi di laporan terakhir.')));
    return;
  }
  const W = Math.max(280, box.clientWidth || 340), narrow = W < 420;
  const Hp = narrow ? 230 : 300, Hv = 44, gap = 8, bot = 18, padL = 2, padR = 54;
  const H = Hp + gap + Hv + bot;
  const levels = [['SL', lv.sl, 'var(--down)'], ['TP1', lv.tp1, 'var(--up)'], ['TP2', lv.tp2, 'var(--up)'], ['Avg', lv.avg, 'var(--fg-2)']].filter((x) => num(x[1]) != null);
  const vals = rows.flatMap((d) => [d.low, d.high]);
  // level hanya diperluas bila tidak terlalu jauh (agar candle tetap terbaca)
  let lo = Math.min(...vals), hi = Math.max(...vals);
  for (const [, v] of levels) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  if (num(lv.entry_bawah) != null) { lo = Math.min(lo, lv.entry_bawah); hi = Math.max(hi, lv.entry_atas); }
  const padY = (hi - lo) * 0.04; lo -= padY; hi += padY;
  const y = (v) => 4 + ((hi - v) / (hi - lo)) * (Hp - 8);
  const n = rows.length, step = (W - padL - padR) / n, bw = Math.max(1, Math.min(10, step * 0.66));
  const cx = (i) => padL + step * (i + 0.5);
  const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, height: H, role: 'img', 'aria-label': 'Grafik candlestick ' + rows[0].kode });

  for (const t of ticks(lo, hi, 4)) {
    svg.append(sv('line', { x1: padL, x2: W - padR, y1: y(t), y2: y(t), stroke: 'var(--line)', 'stroke-width': 1 }));
    if (!levels.some(([, v]) => Math.abs(y(v) - y(t)) < 13)) svg.append(sv('text', { x: W - padR + 6, y: y(t) + 3 }, nf(t)));
  }
  if (num(lv.entry_bawah) != null) svg.append(sv('rect', { x: padL, width: W - padL - padR, y: y(lv.entry_atas), height: Math.max(1, y(lv.entry_bawah) - y(lv.entry_atas)), fill: 'var(--blue)', opacity: 0.16 }));
  const ma = ['ma_a', 'ma_b', 'ma_c'], maCol = ['var(--gold)', 'var(--blue)', '#b18cff'];
  ma.forEach((m, j) => {
    if (!maNames[j]) return;
    let d = '';
    rows.forEach((r, i) => { if (r[m] != null) d += (d ? 'L' : 'M') + cx(i).toFixed(1) + ',' + y(r[m]).toFixed(1); });
    if (d) svg.append(sv('path', { d, fill: 'none', stroke: maCol[j], 'stroke-width': 1.4, opacity: 0.9 }));
  });
  const yv = (v, mx) => Hp + gap + Hv - (v / mx) * Hv;
  const vmax = Math.max(...rows.map((r) => r.volume || 0)) || 1;
  rows.forEach((r, i) => {
    const up = r.close >= r.open, col = up ? 'var(--up)' : 'var(--down)';
    svg.append(sv('line', { x1: cx(i), x2: cx(i), y1: y(r.high), y2: y(r.low), stroke: col, 'stroke-width': 1 }));
    svg.append(sv('rect', { x: cx(i) - bw / 2, width: bw, y: y(Math.max(r.open, r.close)), height: Math.max(1, Math.abs(y(r.open) - y(r.close))), fill: col, rx: 0.5 }));
    svg.append(sv('rect', { x: cx(i) - bw / 2, width: bw, y: yv(r.volume || 0, vmax), height: Hp + gap + Hv - yv(r.volume || 0, vmax), fill: col, opacity: 0.35 }));
  });
  for (const [nama, v, col] of levels) {
    svg.append(sv('line', { x1: padL, x2: W - padR, y1: y(v), y2: y(v), stroke: col, 'stroke-dasharray': '4 3', 'stroke-width': 1.2 }));
    const tag = sv('g', null, sv('rect', { x: W - padR + 2, y: y(v) - 8, width: padR - 2, height: 16, rx: 4, fill: col }),
      sv('text', { x: W - padR + 6, y: y(v) + 3.5, style: 'fill:var(--bg);font-weight:600' }, nama + ' ' + nf(v)));
    svg.append(tag);
  }
  const last = rows[n - 1];
  svg.append(sv('line', { x1: padL, x2: W - padR, y1: y(last.close), y2: y(last.close), stroke: 'var(--fg-2)', 'stroke-width': 0.6, 'stroke-dasharray': '1 2' }));
  const tf = last.tf;
  const fmtX = (s) => fmtTgl(s, tf === 'bulanan' ? { day: undefined } : tf === 'harian' ? { year: undefined } : {});
  const nl = narrow ? 3 : 5;
  for (let j = 0; j < nl; j++) {
    const i = Math.round((j * (n - 1)) / (nl - 1));
    svg.append(sv('text', { x: cx(i), y: H - 4, 'text-anchor': j === 0 ? 'start' : j === nl - 1 ? 'end' : 'middle' }, fmtX(rows[i].tanggal)));
  }
  const cross = sv('g', { opacity: 0 }, sv('line', { y1: 0, y2: Hp + gap + Hv, stroke: 'var(--fg-2)', 'stroke-width': 0.8 }), sv('circle', { r: 3.5, fill: 'var(--fg)' }));
  svg.append(cross);
  box.append(svg);

  const tampil = (i) => {
    const r = rows[i], up = r.close >= r.open;
    read.replaceChildren(h('b', null, fmtTgl(r.tanggal, tf === 'bulanan' ? { day: undefined, month: 'long', year: 'numeric' } : { year: 'numeric' })),
      h('span', null, 'B ' + nf(r.open)), h('span', null, 'T ' + nf(r.high)), h('span', null, 'R ' + nf(r.low)),
      h('span', { class: up ? 'up' : 'down', style: 'font-weight:600' }, 'C ' + nf(r.close)), h('span', null, 'Vol ' + rpK(r.volume / LEMBAR).replace('Rp ', '') + ' lot'));
  };
  tampil(n - 1);
  const at = (ev) => {
    const rect = svg.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / rect.width) * W;
    const i = Math.max(0, Math.min(n - 1, Math.floor((x - padL) / step)));
    cross.setAttribute('opacity', 1);
    cross.firstChild.setAttribute('x1', cx(i)); cross.firstChild.setAttribute('x2', cx(i));
    cross.lastChild.setAttribute('cx', cx(i)); cross.lastChild.setAttribute('cy', y(rows[i].close));
    tampil(i);
  };
  const end = () => { cross.setAttribute('opacity', 0); tampil(n - 1); };
  svg.addEventListener('pointerdown', at); svg.addEventListener('pointermove', at);
  svg.addEventListener('pointerup', end); svg.addEventListener('pointerleave', end); svg.addEventListener('pointercancel', end);

  legend.append(h('span', null, h('i', { style: 'background:var(--up)' }), 'Naik'), h('span', null, h('i', { style: 'background:var(--down)' }), 'Turun'));
  maNames.forEach((m, j) => { if (m && rows.some((r) => r[ma[j]] != null)) legend.append(h('span', null, h('i', { style: 'background:' + maCol[j] }), m)); });
  if (num(lv.entry_bawah) != null) legend.append(h('span', null, h('i', { style: 'background:var(--blue);opacity:.4;height:8px' }), 'Area entry'));
}

/* ---------- grafik garis emas ---------- */
function lineChart(box, read, seri) {
  box.replaceChildren(); read.replaceChildren();
  const rows = seri.filter((d) => num(d.spot) != null);
  if (!rows.length) { box.append(h('div', { class: 'empty', style: 'padding:30px' }, 'Belum ada seri harga.')); return; }
  const W = Math.max(280, box.clientWidth || 340), H = 190, padR = 50, bot = 18;
  const vals = rows.flatMap((d) => [d.spot, d.ma20]).filter((v) => num(v) != null);
  let lo = Math.min(...vals), hi = Math.max(...vals); const pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
  const y = (v) => 4 + ((hi - v) / (hi - lo)) * (H - bot - 8);
  const n = rows.length, x = (i) => (i / (n - 1 || 1)) * (W - padR);
  const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, height: H, role: 'img', 'aria-label': 'Harga emas dunia Rp per gram, 52 minggu' });
  const defs = sv('defs', null, sv('linearGradient', { id: 'gfill', x1: 0, x2: 0, y1: 0, y2: 1 },
    sv('stop', { offset: '0%', 'stop-color': 'var(--gold)', 'stop-opacity': 0.28 }), sv('stop', { offset: '100%', 'stop-color': 'var(--gold)', 'stop-opacity': 0 })));
  svg.append(defs);
  for (const t of ticks(lo, hi, 4)) {
    svg.append(sv('line', { x1: 0, x2: W - padR, y1: y(t), y2: y(t), stroke: 'var(--line)' }));
    svg.append(sv('text', { x: W - padR + 6, y: y(t) + 3 }, nf(t / 1e6, 2) + ' jt'));
  }
  const path = (f) => rows.reduce((d, r, i) => (r[f] == null ? d : d + (d ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(r[f]).toFixed(1)), '');
  const pSpot = path('spot');
  svg.append(sv('path', { d: pSpot + `L${x(n - 1)},${H - bot}L0,${H - bot}Z`, fill: 'url(#gfill)' }));
  svg.append(sv('path', { d: path('ma20'), fill: 'none', stroke: 'var(--fg-3)', 'stroke-width': 1.4, 'stroke-dasharray': '4 3' }));
  svg.append(sv('path', { d: pSpot, fill: 'none', stroke: 'var(--gold)', 'stroke-width': 2, 'stroke-linejoin': 'round' }));
  [0, Math.floor((n - 1) / 2), n - 1].forEach((i, j) => svg.append(sv('text', { x: x(i), y: H - 4, 'text-anchor': ['start', 'middle', 'end'][j] }, fmtTgl(rows[i].minggu, { day: undefined }))));
  const cross = sv('g', { opacity: 0 }, sv('line', { y1: 0, y2: H - bot, stroke: 'var(--fg-2)', 'stroke-width': 0.8 }), sv('circle', { r: 4, fill: 'var(--gold)' }));
  svg.append(cross);
  box.append(svg);
  const tampil = (i) => {
    const r = rows[i];
    read.replaceChildren(h('b', null, 'Minggu ' + fmtTgl(r.minggu, { year: 'numeric' })), h('span', null, rp(r.spot) + '/gr'), r.ma20 != null ? h('span', { class: 'faint' }, 'MA20 ' + rpK(r.ma20)) : null);
  };
  tampil(n - 1);
  const at = (ev) => {
    const rect = svg.getBoundingClientRect();
    const px = ((ev.clientX - rect.left) / rect.width) * W;
    const i = Math.max(0, Math.min(n - 1, Math.round((px / (W - padR)) * (n - 1))));
    cross.setAttribute('opacity', 1);
    cross.firstChild.setAttribute('x1', x(i)); cross.firstChild.setAttribute('x2', x(i));
    cross.lastChild.setAttribute('cx', x(i)); cross.lastChild.setAttribute('cy', y(rows[i].spot));
    tampil(i);
  };
  const end = () => { cross.setAttribute('opacity', 0); tampil(n - 1); };
  svg.addEventListener('pointerdown', at); svg.addEventListener('pointermove', at);
  svg.addEventListener('pointerup', end); svg.addEventListener('pointerleave', end); svg.addEventListener('pointercancel', end);
}

/* ---------- sheet ---------- */
let sheetOnClose = null;
function openSheet(title, content, onClose) {
  $('#sheet-title').textContent = title;
  $('#sheet-body').replaceChildren(...[].concat(content));
  $('#sheet-body').scrollTop = 0;
  sheetOnClose = onClose || null;
  $('#scrim').classList.add('open');
  $('#sheet').classList.add('open');
}
function closeSheet() {
  if (sheetOnClose) { const f = sheetOnClose; sheetOnClose = null; f(); }
  $('#scrim').classList.remove('open');
  $('#sheet').classList.remove('open');
  $('#sheet').style.transform = '';
  document.activeElement && document.activeElement.blur && document.activeElement.blur();
}

function field(label, attrs, unit) {
  const inp = h('input', Object.assign({ autocomplete: 'off', autocorrect: 'off', spellcheck: 'false' }, attrs));
  return { el: h('label', { class: 'field' }, h('label', null, label), inp, unit ? h('span', { class: 'unit' }, unit) : null), inp };
}

/* ---------- penyusun perintah Telegram ---------- */
const SPEK = {
  beli: { judul: 'Catat beli', f: [['kode', 'Kode saham', 'text'], ['lot', 'Lot', 'int'], ['harga', 'Harga beli', 'num'], ['sl', 'Stop loss', 'num', true], ['tp', 'Target', 'num', true]] },
  jual: { judul: 'Catat jual', f: [['kode', 'Kode saham', 'text'], ['lot', 'Lot', 'int'], ['harga', 'Harga jual', 'num']] },
  sl: { judul: 'Ubah stop loss', f: [['kode', 'Kode saham', 'text'], ['harga', 'SL baru', 'num']] },
  tp: { judul: 'Ubah target', f: [['kode', 'Kode saham', 'text'], ['harga', 'TP baru', 'num']] },
  setor: { judul: 'Setor dana', f: [['jumlah', 'Jumlah', 'num']] },
  tarik: { judul: 'Tarik dana', f: [['jumlah', 'Jumlah', 'num']] },
  modal: { judul: 'Atur modal awal', f: [['jumlah', 'Modal awal', 'num']] },
  beliemas: { judul: 'Catat beli emas', f: [['gram', 'Gram', 'dec'], ['harga', 'Harga/gram', 'num']] },
  jualemas: { judul: 'Catat jual emas', f: [['gram', 'Gram', 'dec'], ['harga', 'Buyback/gram', 'num']] },
  porto: { judul: 'Ringkasan portofolio', f: [] },
  bantuan: { judul: 'Daftar perintah', f: [] },
};

function openComposer(type, preset = {}) {
  const sp = SPEK[type];
  const inputs = {};
  const group = h('div', { class: 'form-group' });
  for (const [key, label, kind, opsional] of sp.f) {
    const isText = kind === 'text';
    const { el, inp } = field(label, {
      type: 'text', inputmode: isText ? 'text' : kind === 'int' ? 'numeric' : 'decimal',
      autocapitalize: isText ? 'characters' : 'off', placeholder: opsional ? 'opsional' : isText ? 'BBRI' : '0',
      value: preset[key] != null && preset[key] !== '' ? (isText ? preset[key] : kind === 'dec' ? String(preset[key]).replace('.', ',') : nf(Math.round(preset[key]))) : '',
    }, key === 'lot' ? 'lot' : key === 'gram' ? 'gr' : (key === 'kode' ? null : 'Rp'));
    inputs[key] = inp;
    group.append(el);
  }
  const cmdEl = h('div', { class: 'cmd' });
  const calc = h('div', { class: 'calc' });
  const alerts = h('div', { class: 'alerts' });
  const btnKirim = h('button', { class: 'btn primary' }, 'Salin & buka Telegram');
  const btnSalin = h('button', { class: 'btn ghost small' }, 'Salin saja');
  const btnProses = cfg.token && !cfg.demo ? h('button', { class: 'btn ghost small' }, sv('svg', { viewBox: '0 0 24 24', width: 16, height: 16, style: 'color:var(--gold)', svg: IC.bolt }), 'Proses sekarang') : null;

  const val = (k) => (inputs[k] ? (k === 'kode' ? inputs[k].value.trim().toUpperCase() : parseNum(inputs[k].value)) : null);
  let cmd = '';
  const update = () => {
    const v = Object.fromEntries(Object.keys(inputs).map((k) => [k, val(k)]));
    const errs = [], warns = [];
    calc.replaceChildren();
    const row = (k, x, c) => calc.append(h('span', { class: 'muted' }, k), h('span', { class: c || '' }, x));
    let ok = true;
    for (const [key, label, , opsional] of sp.f) if (!opsional && (v[key] == null || v[key] === '')) ok = false;
    if (v.kode != null && v.kode && !/^[A-Z]{4}$/.test(v.kode)) warns.push('Kode saham IDX biasanya 4 huruf.');
    const pos = v.kode ? D && D.posisi.find((p) => p.kode === v.kode) : null;
    const r = D ? D.ringkasan : {};
    if (type === 'beli') {
      cmd = ['/beli', v.kode, v.lot != null ? Math.round(v.lot) : '', v.harga != null ? angkaCmd(v.harga) : ''].join(' ');
      if (v.sl != null) cmd += ' ' + angkaCmd(v.sl); else if (v.tp != null) cmd += ' 0';
      if (v.tp != null) cmd += ' ' + angkaCmd(v.tp);
      if (v.lot && v.harga) {
        const nilai = v.lot * LEMBAR * v.harga, biaya = nilai * (1 + FEE_BELI);
        row('Biaya (termasuk fee)', rp(biaya));
        if (r.kas != null) { row('Sisa kas', rp(r.kas - biaya), r.kas - biaya < 0 ? 'down' : ''); if (r.kas - biaya < 0) errs.push('Kas tidak cukup untuk pembelian ini.'); }
        if (v.sl != null) {
          if (v.sl >= v.harga) errs.push('Stop loss harus di bawah harga beli.');
          const risk = (v.harga - v.sl) * v.lot * LEMBAR;
          row('Risiko ke SL', rp(risk) + (r.ekuitas ? ' (' + nf((risk / r.ekuitas) * 100, 1) + '%)' : ''), 'down');
          if (r.ekuitas && risk / r.ekuitas > D.risiko + 1e-9) warns.push('Risiko melebihi ' + nf(D.risiko * 100) + '% ekuitas. Kurangi lot.');
        } else warns.push('Tanpa stop loss. Set nanti dengan /sl.');
        if (v.tp != null && v.tp > v.harga) row('Potensi ke target', rp((v.tp - v.harga) * v.lot * LEMBAR), 'up');
        if (v.sl == null && v.tp != null) warns.push('Target tanpa SL: perintah memakai SL 0 (tidak aktif).');
      }
      if (D && !D.locked && !pos && D.posisi.length >= D.maks) warns.push('Sudah ' + D.posisi.length + ' posisi terbuka (maks ' + D.maks + ').');
    } else if (type === 'jual') {
      cmd = ['/jual', v.kode, v.lot != null ? Math.round(v.lot) : '', v.harga != null ? angkaCmd(v.harga) : ''].join(' ');
      if (v.kode && D && !D.locked && !pos) errs.push(v.kode + ' tidak ada di portofolio.');
      if (pos && v.lot > pos.lot) errs.push('Kamu hanya pegang ' + pos.lot + ' lot ' + pos.kode + '.');
      if (v.lot && v.harga) {
        const hasil = v.lot * LEMBAR * v.harga * (1 - FEE_JUAL);
        row('Uang diterima', rp(hasil));
        if (pos) { const laba = hasil - v.lot * LEMBAR * pos.avg; row('Untung/rugi', rp(laba) + ' (' + pct((laba / (v.lot * LEMBAR * pos.avg)) * 100, 1) + ')', tone(laba)); }
      }
    } else if (type === 'sl' || type === 'tp') {
      cmd = '/' + type + ' ' + v.kode + ' ' + (v.harga != null ? angkaCmd(v.harga) : '');
      if (v.kode && D && !D.locked && !pos) errs.push(v.kode + ' tidak ada di portofolio.');
      if (pos && v.harga != null) {
        const ch = (v.harga / pos.avg - 1) * 100;
        row(type === 'sl' ? 'Dari harga rata-rata' : 'Dari harga rata-rata', pct(ch, 1), tone(ch));
        row(type === 'sl' ? 'Risiko/untung bila kena' : 'Untung bila tercapai', rp((v.harga * (1 - FEE_JUAL) - pos.avg) * pos.lot * LEMBAR), tone(v.harga - pos.avg));
        if (type === 'sl' && v.harga >= pos.harga) warns.push('SL di atas harga terakhir: bot langsung menandai kena SL.');
        if (type === 'tp' && v.harga <= pos.harga) warns.push('Target di bawah harga terakhir: bot langsung menandai sampai TP.');
      }
    } else if (['setor', 'tarik', 'modal'].includes(type)) {
      cmd = '/' + type + ' ' + (v.jumlah != null ? angkaCmd(Math.round(v.jumlah)) : '');
      if (v.jumlah) row('Jumlah', rp(v.jumlah));
      if (type === 'modal' && D && !D.locked && D.posisi.length) errs.push('Masih ada posisi terbuka. Pakai setor atau tarik.');
      if (type === 'tarik' && v.jumlah && r.kas != null && v.jumlah > r.kas) warns.push('Lebih besar dari kas (' + rp(r.kas) + ').');
    } else if (type === 'beliemas' || type === 'jualemas') {
      cmd = '/' + type + ' ' + (v.gram != null ? angkaCmd(v.gram) : '') + ' ' + (v.harga != null ? angkaCmd(v.harga) : '');
      if (v.gram && v.harga) row(type === 'beliemas' ? 'Total bayar' : 'Total diterima', rp(v.gram * v.harga));
      if (type === 'jualemas' && D && !D.locked && D.emas && v.gram > (D.emas.gram || 0)) errs.push('Emas tercatat hanya ' + nf(D.emas.gram, 2) + ' gr.');
    } else {
      cmd = '/' + type;
    }
    cmd = cmd.replace(/ +/g, ' ').trim();
    cmdEl.textContent = cmd;
    alerts.replaceChildren(...errs.map((t) => h('div', { class: 'bad' }, t)), ...warns.map((t) => h('div', null, t)));
    btnKirim.disabled = !ok; btnSalin.disabled = !ok;
  };
  Object.values(inputs).forEach((i) => i.addEventListener('input', update));
  update();

  btnKirim.onclick = async () => { const okc = await salin(cmd); toast(okc ? 'Perintah disalin. Tempel & kirim ke bot.' : 'Salin manual perintahnya ya.'); setTimeout(bukaTelegram, 350); };
  btnSalin.onclick = async () => { toast((await salin(cmd)) ? 'Disalin' : 'Tidak bisa menyalin otomatis'); };
  if (btnProses) btnProses.onclick = dispatchNow;

  const langkah = h('div', { class: 'group-note' }, h('ol', null,
    h('li', null, 'Ketuk ', h('b', null, 'Salin & buka Telegram'), '.'),
    h('li', null, 'Di chat bot, tempel lalu kirim.'),
    h('li', null, btnProses ? 'Kembali ke sini dan ketuk Proses sekarang, atau tunggu jadwal bot (tiap jam 07:05–21:05 WIB).' : 'Bot memprosesnya di jadwal berikutnya (tiap jam 07:05–21:05 WIB).')));

  const judul = sp.judul + (preset.kode ? ' ' + preset.kode : '');
  let pilih = null;
  if (type === 'sl' || type === 'tp') {
    const pos = D && D.posisi.find((p) => p.kode === preset.kode);
    pilih = h('div', { class: 'seg', style: 'margin-bottom:12px' }, [['sl', 'Stop loss'], ['tp', 'Target']].map(([t, l]) =>
      h('button', { class: t === type ? 'on' : '', onclick: () => { if (t !== type) openComposer(t, { kode: preset.kode, harga: pos ? pos[t] : null }); } }, l)));
  }
  openSheet(judul, [pilih, sp.f.length ? group : null, h('div', { class: 'group-cap' }, 'Perintah untuk bot'), cmdEl, calc, alerts,
    h('div', { class: 'btn-row', style: 'margin-top:16px' }, btnKirim), h('div', { class: 'btn-row', style: 'margin-top:8px' }, btnSalin, btnProses), langkah].filter(Boolean));
  if (!preset.kode && inputs.kode) setTimeout(() => inputs.kode.focus(), 350);
}

async function salin(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch (e) {
    const ta = h('textarea', { style: 'position:fixed;top:-100px;opacity:0' }); ta.value = t; document.body.append(ta);
    ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e2) { ok = false; } ta.remove(); return ok;
  }
}

function bukaTelegram() {
  const bot = (cfg.bot || '').replace(/^@/, '').trim();
  window.location.href = bot ? 'tg://resolve?domain=' + encodeURIComponent(bot) : 'tg://';
}

async function dispatchNow() {
  if (!cfg.token) { openSettings(); return; }
  try {
    const r = await fetch(`https://api.github.com/repos/${cfg.repo}/actions/workflows/swing.yml/dispatches`, {
      method: 'POST', headers: { Authorization: 'Bearer ' + cfg.token.trim(), Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' },
      body: JSON.stringify({ ref: cfg.branch || 'main', inputs: { slot: 'cek' } }) });
    if (r.status === 204) {
      toast('Bot dijalankan. Data diperbarui ±2 menit lagi.', 3500);
      setTimeout(() => load(), 120000);
      setTimeout(() => load(), 240000);
    } else if (r.status === 403 || r.status === 404) toast('Token belum punya izin Actions: Read and write.', 4000);
    else toast('GitHub menjawab HTTP ' + r.status, 3500);
  } catch (e) { toast('Tidak bisa terhubung ke GitHub.', 3000); }
}

/* ---------- buka porto dengan PIN ---------- */
function openUnlock() {
  if (!S.feed || !S.feed.porto) { toast('Data porto belum tersedia di feed.'); return; }
  const { el, inp } = field('PIN', { type: 'password', autocomplete: 'current-password', autocapitalize: 'off', placeholder: 'PIN porto', name: 'pin' });
  inp.style.textAlign = 'left';
  const status = h('div', { class: 'group-note' });
  const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Buka portofolio');
  const form = h('form', { onsubmit: async (ev) => {
    ev.preventDefault();
    const pin = inp.value;
    if (!pin) { status.textContent = 'Isi PIN dulu.'; return; }
    btn.disabled = true; status.textContent = 'Membuka…';
    try {
      const raw = await turunkanKunci(pin, S.feed.porto);
      const d = await dekripsi(S.feed.porto, raw);
      store.set(KEY.kunci, { salt: S.feed.porto.salt, k: b64e(raw) });
      S.raw = { latest: d.latest || {}, berita: d.berita, catatan: d.catatan || '', portfolio: d.portfolio };
      S.commute = d.commute || null;
      S.locked = false;
      derive(); renderAll(); closeSheet();
      toast('Portofolio terbuka di perangkat ini');
    } catch (e) {
      status.textContent = '✗ PIN salah.'; btn.disabled = false; inp.select();
    }
  } }, h('div', { class: 'form-group' }, el), h('div', { class: 'btn-row' }, btn), status);
  openSheet('Buka portofolio', [
    h('p', { class: 'group-note', style: 'margin-top:4px' }, 'Masukkan PIN yang kamu simpan di bot (secret PORTO_PIN). Cukup sekali di perangkat ini.'),
    form,
    h('p', { class: 'group-note' }, 'PIN tidak dikirim ke mana pun: portofolio dibuka langsung di perangkat ini.')]);
  setTimeout(() => inp.focus(), 350);
}

async function kunciLagi() {
  store.del(KEY.kunci);
  if (S.feed) { await pakaiFeed(S.feed); derive(); renderAll(); }
  toast('Portofolio dikunci lagi di perangkat ini');
}

/* ---------- pengaturan ---------- */
function openSettings() {
  const fRepo = field('Repo', { type: 'text', value: cfg.repo, autocapitalize: 'off', placeholder: 'pemilik/repo' });
  const fBranch = field('Branch', { type: 'text', value: cfg.branch, autocapitalize: 'off', placeholder: 'main' });
  const fToken = field('Token', { type: 'password', value: cfg.token, autocapitalize: 'off', placeholder: 'kosongkan (tidak perlu)' });
  const fBot = field('Bot', { type: 'text', value: cfg.bot, autocapitalize: 'off', placeholder: 'nama_bot (tanpa @)' });
  const demo = h('input', { type: 'checkbox' }); demo.checked = !!cfg.demo;
  const tema = h('div', { class: 'seg' }, [['light', 'Terang'], ['dark', 'Gelap'], ['auto', 'Ikut iPhone']].map(([k, t]) =>
    h('button', { class: cfg.theme === k ? 'on' : '', onclick: (ev) => { cfg.theme = k; applyTheme(); tema.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === ev.currentTarget)); } }, t)));
  const status = h('div', { class: 'group-note' });
  const simpan = () => {
    const before = JSON.stringify([cfg.repo, cfg.branch, cfg.token, cfg.demo]);
    cfg.repo = fRepo.inp.value.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, '') || DEF_CFG.repo;
    cfg.branch = fBranch.inp.value.trim() || 'main';
    cfg.token = fToken.inp.value.trim();
    cfg.bot = fBot.inp.value.trim().replace(/^@/, '');
    cfg.demo = demo.checked;
    store.set(KEY.cfg, cfg);
    return before !== JSON.stringify([cfg.repo, cfg.branch, cfg.token, cfg.demo]);
  };
  const tes = h('button', { class: 'btn ghost small', onclick: async () => {
    simpan();
    if (!cfg.token) { status.textContent = 'Token kosong: app memakai feed (tanpa token).'; load(); return; }
    status.textContent = 'Menghubungi GitHub…';
    try { const t = await gh('data/latest.json'); status.textContent = t ? '✓ Terhubung langsung ke repo.' : '✗ File data/latest.json tidak ditemukan. Cek repo, branch, dan akses token.'; if (t) load(); }
    catch (e) { status.textContent = '✗ ' + e.message; }
  } }, 'Simpan & tes token');

  const terbuka = !S.locked && (S.src === 'feed' || S.src === 'cache') && S.portoAda;
  const portoGroup = S.src === 'live' ? h('div', { class: 'group-note' }, 'Terbuka lewat token GitHub (Lanjutan).')
    : !S.portoAda ? h('div', { class: 'group-note' }, S.src === 'demo' ? 'Tidak tersedia di mode demo.' : 'PIN porto belum diatur di bot (secret PORTO_PIN), jadi hanya rekomendasi yang tampil.')
      : h('div', { class: 'list' }, terbuka
        ? h('div', { class: 'list-item', onclick: () => { closeSheet(); kunciLagi(); } }, h('div', { class: 'grow' }, '🔓 Terbuka di perangkat ini'), h('span', { class: 'cap' }, 'Kunci lagi'), chev())
        : h('div', { class: 'list-item', onclick: () => { closeSheet(); setTimeout(openUnlock, 350); } }, h('div', { class: 'grow' }, '🔒 Terkunci'), h('span', { class: 'cap', style: 'color:var(--gold)' }, 'Buka dengan PIN'), chev()));

  openSheet('Pengaturan', [
    h('div', { class: 'group-cap' }, 'Portofolio'),
    portoGroup,
    h('div', { class: 'group-note' }, 'Rekomendasi, emas & berita terbuka di perangkat mana pun tanpa login. Portofolio dibuka dengan PIN, sekali per perangkat.'),
    h('div', { class: 'group-cap' }, 'Telegram'),
    h('div', { class: 'form-group' }, fBot.el),
    h('div', { class: 'group-note' }, 'Username bot dari BotFather. Dipakai tombol "Salin & buka Telegram" untuk langsung membuka chat bot.'),
    h('div', { class: 'group-cap' }, 'Tampilan'),
    h('div', { class: 'form-group', style: 'padding:8px' }, tema),
    h('details', { class: 'lanjutan' }, h('summary', { class: 'group-cap', style: 'cursor:pointer' }, 'Lanjutan (opsional) ›'),
      h('div', { class: 'group-note' }, 'Token GitHub (Actions: Read and write) membuat tombol Pantau langsung tercatat di bot, tanpa lewat Telegram. Juga untuk membaca repo langsung tanpa menunggu feed.'),
      h('div', { class: 'form-group' }, fRepo.el, fBranch.el, fToken.el),
      h('div', { class: 'btn-row', style: 'margin-top:4px' }, tes), status,
      h('div', { class: 'form-group' }, h('label', { class: 'field' }, h('label', { style: 'width:auto' }, 'Mode demo'), h('span', { class: 'toggle' }, demo, h('span'))))),
    h('div', { class: 'group-cap' }, 'Lainnya'),
    h('div', { class: 'list' },
      h('div', { class: 'list-item', onclick: () => { store.del(KEY.cache); store.del(KEY.feed); toast('Data tersimpan dihapus'); } }, h('div', { class: 'grow' }, 'Hapus data tersimpan')),
      h('div', { class: 'list-item', style: 'color:var(--down)', onclick: () => {
        [KEY.cache, KEY.cfg, KEY.feed, KEY.kunci].forEach((k) => store.del(k)); cfg = Object.assign({}, DEF_CFG); applyTheme(); S.raw = null; closeSheet(); load(); toast('Kunci porto, token & data dihapus dari perangkat'); } },
      h('div', { class: 'grow' }, 'Keluar: hapus kunci porto & data'))),
    h('p', { class: 'foot-note' }, 'Pokoknya App! v' + VERSION),
  ], () => { if (simpan()) { S.raw = null; load(); } });
}

function applyTheme() {
  document.documentElement.dataset.theme = cfg.theme || 'light';
  store.set(KEY.cfg, cfg);
}

/* ---------- gestur ---------- */
function setupGestures() {
  // tarik untuk muat ulang
  const ptr = $('#ptr');
  let y0 = null, dy = 0;
  document.querySelectorAll('.page').forEach((pg) => {
    pg.addEventListener('scroll', onScroll, { passive: true });
    pg.addEventListener('touchstart', (e) => { y0 = pg.scrollTop <= 0 ? e.touches[0].clientY : null; dy = 0; }, { passive: true });
    pg.addEventListener('touchmove', (e) => {
      if (y0 == null) return;
      dy = e.touches[0].clientY - y0;
      if (dy > 0) { const t = Math.min(dy / 2.2, 70); ptr.style.opacity = Math.min(1, dy / 120); ptr.style.transform = `translateY(${t}px) rotate(${dy * 2}deg)`; }
    }, { passive: true });
    pg.addEventListener('touchend', () => {
      if (y0 != null && dy > 110) load(true);
      y0 = null; ptr.style.transition = 'opacity .2s, transform .2s'; ptr.style.opacity = 0; ptr.style.transform = '';
      setTimeout(() => { ptr.style.transition = ''; }, 220);
    });
  });
  // geser dari tepi kiri untuk kembali
  const sc = $('#screen');
  let x0 = null, dx = 0;
  sc.addEventListener('touchstart', (e) => { const t = e.touches[0]; x0 = t.clientX < 28 ? t.clientX : null; dx = 0; }, { passive: true });
  sc.addEventListener('touchmove', (e) => { if (x0 == null) return; dx = Math.max(0, e.touches[0].clientX - x0); sc.style.transition = 'none'; sc.style.transform = `translateX(${dx}px)`; }, { passive: true });
  sc.addEventListener('touchend', () => { if (x0 == null) return; sc.style.transition = ''; if (dx > 90) closeDetail(); else sc.style.transform = ''; x0 = null; });
  // tarik sheet ke bawah untuk menutup
  const sh = $('#sheet');
  let s0 = null, sd = 0;
  const startSheet = (e) => { s0 = e.touches[0].clientY; sd = 0; };
  [$('.sheet-grab'), $('.sheet-head')].forEach((el) => el.addEventListener('touchstart', startSheet, { passive: true }));
  sh.addEventListener('touchmove', (e) => { if (s0 == null) return; sd = Math.max(0, e.touches[0].clientY - s0); sh.style.transition = 'none'; sh.style.transform = `translateY(${sd}px)`; }, { passive: true });
  sh.addEventListener('touchend', () => { if (s0 == null) return; sh.style.transition = ''; if (sd > 110) closeSheet(); else sh.style.transform = ''; s0 = null; });
}

/* ---------- mulai ---------- */
function init() {
  applyTheme();
  document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => switchTab(t.dataset.tab)));
  $('#btn-refresh').addEventListener('click', () => load(true));
  $('#btn-settings').addEventListener('click', openSettings);
  $('#screen-back').addEventListener('click', closeDetail);
  $('#btn-beranda').addEventListener('click', () => switchSpace('beranda'));
  document.querySelectorAll('#space-seg button').forEach((b) => b.addEventListener('click', () => switchSpace(b.dataset.space)));
  switchSpace('beranda');
  $('#scrim').addEventListener('click', closeSheet);
  $('#sheet-done').addEventListener('click', closeSheet);
  setupGestures();

  // tampilkan cache dulu supaya app langsung terisi, lalu ambil data baru
  const mulai = async () => {
    const c = store.get(KEY.cache), f = store.get(KEY.feed);
    if (!cfg.demo && cfg.token && c && c.repo === cfg.repo && c.raw) { S.raw = c.raw; S.promo = c.promo || null; S.commute = c.commute || null; S.src = 'cache'; S.fetchedAt = c.fetchedAt; S.locked = false; S.portoAda = true; }
    else if (!cfg.demo && !cfg.token && f && f.feed) { try { await pakaiFeed(f.feed); S.src = 'cache'; S.fetchedAt = f.fetchedAt; } catch (e) { S.raw = null; } }
    derive();
    renderAll();
    load();
  };
  mulai();

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && (!S.fetchedAt || Date.now() - new Date(S.fetchedAt) > 5 * 60e3)) load();
  });
  let lebar = window.innerWidth;
  window.addEventListener('resize', () => { if (Math.abs(window.innerWidth - lebar) > 40) { lebar = window.innerWidth; renderAll(); } });

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').then((reg) => {
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw && nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) toast('Versi baru terpasang. Tutup & buka lagi app-nya.', 5000);
        });
      });
    }).catch(() => { /* tanpa offline */ });
  }
}

init();
