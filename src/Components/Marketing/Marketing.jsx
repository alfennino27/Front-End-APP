// Dashboard Marketing (organik) — TERPISAH dari CRM. CRM tidak diubah; angka iklan Meta
// hanya dibaca dari data CRM. Backend: KLF-Server-main/routes/marketing/marketing.js
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import Chart from 'chart.js/auto';
import { getApiBaseUrl } from '../../Config/APIurl';
import { useTheme } from '../../ThemeContext';
import KoneksiMarketing from './KoneksiMarketing';
import DraftThreads from './DraftThreads';
import ArtikelSeo from './ArtikelSeo';

const NAMA_BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const NAMA_BLN_PANJANG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const lbl = (m) => `${NAMA_BLN[+m.slice(5) - 1]} ${m.slice(2, 4)}`;
const lblPanjang = (m) => `${NAMA_BLN_PANJANG[+m.slice(5) - 1]} ${m.slice(0, 4)}`;
const nf = new Intl.NumberFormat('id-ID');
const fmt = (v) => (v == null ? '—' : nf.format(Math.round(v)));
const fmtK = (v) => (v == null ? '—' : v >= 1e6 ? `${(v / 1e6).toFixed(1).replace('.', ',')} jt` : v >= 1e4 ? `${(v / 1e3).toFixed(1).replace('.', ',')} rb` : nf.format(Math.round(v)));
const fmtRp = (v) => `Rp${nf.format(Math.round(v || 0))}`;
const pctTxt = (v) => (v == null ? '—' : `${String(v).replace('.', ',')}%`);
const koma = (v) => (v == null ? '—' : String(v).replace('.', ','));

const WARNA = { navy: '#013175', blue: '#378ADD', orange: '#EF9F27', purple: '#7c3aed', green: '#639922', red: '#a32d2d', meta: '#1877F2' };
const CH = {
  seo: { nama: 'Website & SEO', ikon: '🔎', warna: '#378ADD' },
  threads: { nama: 'Threads', ikon: '🧵', warna: '#333333' },
  linkedin: { nama: 'LinkedIn', ikon: '💼', warna: '#0A66C2' },
  instagram: { nama: 'Instagram', ikon: '📸', warna: '#C13584' },
  tiktok: { nama: 'TikTok', ikon: '🎵', warna: '#00b2a9' },
};
const TABS = [['ringkasan', 'Ringkasan'], ['organikads', 'Organik vs Ads'], ['seo', '🔎 Website & SEO'], ['threads', '🧵 Threads'], ['draft', '📝 Draft Threads'], ['linkedin', '💼 LinkedIn'], ['instagram', '📸 Instagram'], ['tiktok', '🎵 TikTok']];

function bulanMundur(akhir, n) {
  const [y, m] = akhir.split('-').map(Number);
  const out = [];
  for (let i = 0; i < n; i++) out.push(new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7));
  return out;
}
const bulanIni = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 7);

// ── Periode (berlaku untuk semua tab kecuali Draft Threads) ──
const PERIODE = [['7', '7 hari'], ['30', '30 hari'], ['bulan', 'Bulan'], ['90', '90 hari'], ['bebas', 'Pilih tanggal'], ['12', '12 bulan']];
const hariIni = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const geser = (t, n) => new Date(Date.parse(`${t}T00:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);
const selisihHari = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400e3);
const lblTgl = (t) => `${+t.slice(8)} ${NAMA_BLN[+t.slice(5, 7) - 1]}`;
const lblRentang = (a, b) => (a === b ? lblTgl(a) : `${lblTgl(a)}${a.slice(0, 4) !== b.slice(0, 4) ? ` ${a.slice(0, 4)}` : ''} – ${lblTgl(b)}`);
// Rentang + pembandingnya: bulan → tanggal yang sama di bulan sebelumnya; lainnya → sejumlah hari yang sama tepat sebelumnya.
function rentangPeriode(periode, bulan, bebas) {
  const kini = hariIni();
  if (periode === 'bulan') {
    const akhir = (b) => { const [y, m] = b.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
    const lalu = bulanMundur(bulan, 2)[1];
    const berjalan = bulan === kini.slice(0, 7);
    const samaTgl = `${lalu}-${kini.slice(8)}`;
    return { dari: `${bulan}-01`, sampai: berjalan ? kini : akhir(bulan), dari2: `${lalu}-01`, sampai2: berjalan && samaTgl < akhir(lalu) ? samaTgl : akhir(lalu) };
  }
  const dari = periode === 'bebas' ? bebas.dari : geser(kini, 1 - Number(periode));
  const sampai = periode === 'bebas' ? bebas.sampai : kini;
  if (!dari || !sampai || dari > sampai) return null;
  const n = selisihHari(dari, sampai) + 1;
  return { dari, sampai, dari2: geser(dari, -n), sampai2: geser(dari, -1) };
}

// Perubahan vs bulan lalu. abs = selisih poin (persen/posisi), lowerBetter = makin kecil makin baik.
function Delta({ cur, prev, abs, lowerBetter, unit = '' }) {
  if (cur == null || prev == null) return <span style={{ color: '#999', fontWeight: 700 }}>—</span>;
  const naik = { color: WARNA.green, fontWeight: 700 };
  const turun = { color: WARNA.red, fontWeight: 700 };
  const tetap = { color: '#999', fontWeight: 700 };
  if (abs) {
    const d = Math.round((cur - prev) * 100) / 100;
    if (Math.abs(d) < 0.01) return <span style={tetap}>● tetap</span>;
    const baik = lowerBetter ? d < 0 : d > 0;
    return <span style={baik ? naik : turun}>{d > 0 ? '▲' : '▼'} {koma(Math.abs(d))}{unit}</span>;
  }
  if (!prev) return <span style={tetap}>— baru</span>;
  const p = ((cur - prev) / prev) * 100;
  if (Math.abs(p) < 0.5) return <span style={tetap}>● 0%</span>;
  const baik = lowerBetter ? p < 0 : p > 0;
  return <span style={baik ? naik : turun}>{p > 0 ? '▲' : '▼'} {Math.abs(p).toFixed(0)}%</span>;
}

const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  if (!s.length) return 0;
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
};
// 🏆 views ≥ 1,8× median (atau ≥ median dan ER ≥ 1,5× median ER) · ⚠️ ≤ ½ median
function labelKonten(p, posts) {
  if (posts.length < 3) return null;
  const md = median(posts.map((x) => x.views || 0));
  const mer = median(posts.map((x) => x.er || 0));
  if (p.views >= md * 1.8 || (p.views >= md && p.er >= mer * 1.5 && mer > 0)) return 'win';
  if (p.views <= md * 0.5) return 'low';
  return 'mid';
}
function Tag({ jenis, dark }) {
  if (!jenis) return null;
  const s = {
    win: [dark ? '#16291a' : '#EDF5E1', dark ? '#9bd16a' : '#3f6d10', '🏆 Winning'],
    low: [dark ? '#2a1717' : '#F8E1E1', dark ? '#f19a9a' : '#a32d2d', '⚠️ Kurang'],
    mid: [dark ? '#2a2a2a' : '#f2f2f2', dark ? '#aaa' : '#777', 'Normal'],
  }[jenis];
  return <span style={{ display: 'inline-block', fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 5, whiteSpace: 'nowrap', background: s[0], color: s[1] }}>{s[2]}</span>;
}

/** Canvas + siklus hidup Chart.js */
const Grafik = ({ config, tinggi = 250 }) => {
  const ref = useRef(null);
  useEffect(() => {
    if (!ref.current) return undefined;
    const inst = new Chart(ref.current.getContext('2d'), config);
    return () => inst.destroy();
  }, [config]);
  return <div style={{ position: 'relative', height: tinggi, width: '100%' }}><canvas ref={ref} /></div>;
};

export default function Marketing() {
  const baseUrl = getApiBaseUrl();
  const { globalTheme } = useTheme();
  const dark = globalTheme === 'dark';
  const [tab, setTab] = useState(() => { try { return localStorage.getItem('marketing.tab') || 'ringkasan'; } catch { return 'ringkasan'; } });
  const [bulan, setBulan] = useState(bulanIni);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState(null);
  const [showKoneksi, setShowKoneksi] = useState(false);
  const [seoDim, setSeoDim] = useState('query');
  const [sort, setSort] = useState({});
  const [jmlDraft, setJmlDraft] = useState(0);

  const [periode, setPeriode] = useState(() => { try { const p = localStorage.getItem('marketing.periode'); return PERIODE.some(([k]) => k === p) ? p : '30'; } catch { return '30'; } });
  const [bebas, setBebas] = useState(() => ({ dari: geser(hariIni(), -13), sampai: hariIni() }));
  const [analisa, setAnalisa] = useState(null);
  const [errAnalisa, setErrAnalisa] = useState(null);
  const [seoRentang, setSeoRentang] = useState(null); // {rows} | {err} | null = memuat
  const rentang = useMemo(() => (periode === '12' ? null : rentangPeriode(periode, bulan, bebas)), [periode, bulan, bebas]);
  useEffect(() => { try { localStorage.setItem('marketing.periode', periode); } catch { /* abaikan */ } }, [periode]);

  const T = {
    card: dark ? '#1e1e2e' : '#fff', border: dark ? '1px solid #333' : '1px solid #e8e8e8', text: dark ? 'white' : '#1a1a1a',
    muted: dark ? '#aaa' : '#666', soft: dark ? '#252535' : '#fafafa', row: dark ? '#2a2a2a' : '#f0f0f0',
    hl: dark ? '#1a2438' : '#f0f6ff', hlb: dark ? '1px solid #2a4a7a' : '1px solid #bcd6ff', navy: dark ? '#8fb4ff' : WARNA.navy,
  };

  const muat = useCallback(async () => {
    setLoading(true); setErr(null);
    try {
      const r = await fetch(`${baseUrl}/marketing/dashboard?bulan=${bulan}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.message || `HTTP ${r.status}`);
      setData(j);
    } catch (e) { setErr(e.message); }
    setLoading(false);
  }, [baseUrl, bulan]);
  useEffect(() => { muat(); }, [muat]);
  useEffect(() => {
    if (!rentang) return undefined;
    let batal = false;
    setErrAnalisa(null); setAnalisa(null);
    fetch(`${baseUrl}/marketing/analisa?${new URLSearchParams(rentang)}`)
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.message || `HTTP ${r.status}`); return j; })
      .then((j) => { if (!batal) setAnalisa(j); })
      .catch((e) => { if (!batal) setErrAnalisa(e.message); });
    return () => { batal = true; };
  }, [baseUrl, rentang, data]);
  // Kata kunci rentang bebas diambil langsung dari Google, jadi hanya saat tab SEO dibuka
  useEffect(() => {
    if (tab !== 'seo' || !rentang) return undefined;
    let batal = false;
    setSeoRentang(null);
    fetch(`${baseUrl}/marketing/analisa-seo?${new URLSearchParams(rentang)}`)
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.message || `HTTP ${r.status}`); return j; })
      .then((j) => { if (!batal) setSeoRentang({ rows: j }); })
      .catch((e) => { if (!batal) setSeoRentang({ err: e.message }); });
    return () => { batal = true; };
  }, [baseUrl, tab, rentang, data]);
  // Kembali dari login TikTok (callback server → /marketing?tiktok=ok|gagal: …)
  const [infoTiktok, setInfoTiktok] = useState(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('tiktok');
    if (!q) return;
    setTab('tiktok');
    setInfoTiktok(q === 'ok' ? { ok: true, t: '✅ TikTok terhubung. Video sedang ditarik — muat ulang halaman ini dalam ±1 menit.' } : { ok: false, t: `TikTok ${q}` });
    window.history.replaceState({}, '', window.location.pathname);
  }, []);
  // Jumlah draft Threads yang menunggu (badge tab), tanpa harus membuka tabnya dulu
  useEffect(() => {
    fetch(`${baseUrl}/marketing/threads-draft`).then((r) => (r.ok ? r.json() : [])).then((l) => {
      if (Array.isArray(l)) setJmlDraft(l.filter((d) => ['baru', 'edit', 'gagal'].includes(d.status)).length);
    }).catch(() => {});
  }, [baseUrl]);
  useEffect(() => { try { localStorage.setItem('marketing.tab', tab); } catch { /* abaikan */ } }, [tab]);

  const pilihanBulan = useMemo(() => bulanMundur(bulanIni(), 16), []);
  const prev = useMemo(() => bulanMundur(bulan, 2)[1], [bulan]);
  const kon = data?.koneksi || {};
  // Satu bentuk data untuk dua mode: K = periode ini, P = pembanding, deret = titik-titik grafik/tabel.
  const harian = periode !== '12';
  // Tabel artikel selalu per rentang tanggal; mode 12 bulan memakai bulan yang dipilih
  const rentangArtikel = useMemo(() => rentang || (periode === '12' ? rentangPeriode('bulan', bulan) : null), [rentang, periode, bulan]);
  const judulPeriode = harian ? (rentang ? lblRentang(rentang.dari, rentang.sampai) : '') : lblPanjang(bulan);
  const { K, P, deret, lebar } = useMemo(() => {
    const chs = ['seo', 'website', 'threads', 'instagram', 'tiktok', 'linkedin', 'ads'];
    const per = (fn) => Object.fromEntries(chs.map((ch) => [ch, fn(ch)]));
    if (!harian) {
      const bl = data?.bulanan || {};
      const list = data?.bulanList || [];
      return { K: per((ch) => bl[ch]?.[bulan]), P: per((ch) => bl[ch]?.[prev]), lebar: 0, deret: list.map((m) => ({ label: lbl(m), aktif: m === bulan, o: per((ch) => bl[ch]?.[m]) })) };
    }
    if (!analisa) return { K: {}, P: {}, deret: [], lebar: 1 };
    const C = analisa.channel;
    const total = selisihHari(analisa.dari, analisa.sampai) + 1;
    const w = total > 100 ? 7 : 1; // rentang panjang → per minggu
    const titik = [];
    for (let i = 0; i < total; i += w) {
      const a = geser(analisa.dari, i);
      const b = geser(analisa.dari, Math.min(i + w, total) - 1);
      titik.push({
        label: lblRentang(a, b),
        o: per((ch) => {
          let o;
          for (let t = a; t <= b; t = geser(t, 1)) {
            const h = C[ch]?.harian?.[t];
            if (h) { o = o || {}; for (const [k, v] of Object.entries(h)) o[k] = (o[k] || 0) + (v || 0); }
          }
          return o;
        }),
        posts: Object.fromEntries(['threads', 'instagram', 'tiktok', 'linkedin'].map((ch) => [ch, (C[ch]?.posts || []).filter((p) => p.tanggal >= a && p.tanggal <= b)])),
      });
    }
    return { K: per((ch) => C[ch]?.ringkas), P: per((ch) => C[ch]?.lalu), deret: titik, lebar: w };
  }, [harian, data, analisa, bulan, prev]);
  const judulTren = harian ? `Per ${lebar === 7 ? 'minggu' : 'hari'} · ${judulPeriode}` : 'Tren 12 bulan';
  const postsCh = (ch) => (harian ? analisa?.channel?.[ch]?.posts : data?.posts?.[ch]) || [];

  // ── komponen kecil ──────────────────────────────────────────────────────────
  const card = { background: T.card, border: T.border, borderRadius: 12, padding: 16 };
  const grid = (min) => ({ display: 'grid', gap: 12, gridTemplateColumns: `repeat(auto-fit,minmax(${min}px,1fr))` });
  const Sec = ({ children, kanan }) => (
    <div style={{ fontSize: 15, fontWeight: 700, margin: '22px 0 10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', color: T.text }}>
      <span>{children}</span>{kanan}
    </div>
  );
  const Kpi = ({ l, v, d, warna, hl }) => (
    <div style={{ ...card, borderRadius: 10, padding: '14px 16px', ...(hl ? { background: T.hl, border: T.hlb } : {}) }}>
      <div style={{ fontSize: 12, color: T.muted, marginBottom: 4 }}>{l}</div>
      <div style={{ fontSize: 22, fontWeight: 800, color: warna || T.text }}>{v}</div>
      <div style={{ fontSize: 12, marginTop: 4, color: T.muted }}>{d}</div>
    </div>
  );
  const Note = ({ children, style }) => (
    <div style={{ fontSize: 12, color: T.muted, background: T.soft, border: `1px dashed ${dark ? '#333' : '#ddd'}`, borderRadius: 10, padding: '10px 12px', lineHeight: 1.5, ...style }}>{children}</div>
  );
  const vsLalu = <span> vs {harian ? (rentang ? lblRentang(rentang.dari2, rentang.sampai2) : '') : lbl(prev)}</span>;
  const Seg = ({ opsi, nilai, onPilih }) => (
    <div style={{ display: 'inline-flex', border: T.border, borderRadius: 8, overflow: 'hidden' }}>
      {opsi.map(([k, l]) => (
        <button key={k} onClick={() => onPilih(k)} className="no-active" style={{ border: 'none', background: nilai === k ? WARNA.navy : T.card, color: nilai === k ? '#fff' : T.muted, padding: '6px 12px', fontSize: 12, cursor: 'pointer', fontWeight: nilai === k ? 600 : 400 }}>{l}</button>
      ))}
    </div>
  );
  const th = { fontSize: 11, color: T.muted, textAlign: 'right', padding: '8px 6px', borderBottom: T.border, fontWeight: 600, whiteSpace: 'nowrap' };
  const td = { padding: '9px 6px', borderBottom: `1px solid ${T.row}`, textAlign: 'right', verticalAlign: 'top', fontSize: 13 };
  const ThSort = ({ id, k, children, kiri }) => {
    const s = sort[id] || {};
    return <th onClick={() => setSort({ ...sort, [id]: s.k === k ? { k, d: -s.d } : { k, d: -1 } })} style={{ ...th, cursor: 'pointer', userSelect: 'none', textAlign: kiri ? 'left' : 'right' }}>{children}{s.k === k ? (s.d < 0 ? ' ▾' : ' ▴') : ''}</th>;
  };
  const urut = (id, list, def) => {
    const s = sort[id] || { k: def, d: -1 };
    return [...list].sort((a, b) => (typeof a[s.k] === 'string' ? String(a[s.k]).localeCompare(String(b[s.k])) : (a[s.k] || 0) - (b[s.k] || 0)) * s.d);
  };
  const SumberInfo = ({ ch, jenis, extra }) => {
    const k = kon[ch] || {};
    const terhubung = ch === 'seo' ? k.punya_service_account : ch === 'linkedin' ? !!k.last_sync : k.punya_token;
    const pill = jenis === 'csv'
      ? { bg: dark ? '#3a2a10' : '#fdf3e3', c: dark ? '#f3c77a' : '#a36200', t: '📄 Upload export' }
      : terhubung ? { bg: dark ? '#22304d' : '#e7efff', c: dark ? '#8fb4ff' : WARNA.navy, t: '⚡ Otomatis (API)' }
        : { bg: dark ? '#333' : '#eee', c: '#888', t: 'Belum terhubung' };
    return (
      <div style={{ fontSize: 12, color: T.muted, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
        <span style={{ fontSize: 10, padding: '2px 7px', borderRadius: 5, fontWeight: 700, background: pill.bg, color: pill.c }}>{pill.t}</span>
        {k.username && <span>@{k.username}</span>}
        {k.last_sync && <span>· Sinkron terakhir: {new Date(k.last_sync).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>}
        {k.last_error && <span style={{ color: WARNA.red }}>· ⚠️ {k.last_error}</span>}
        {extra}
      </div>
    );
  };
  const Kosong = ({ ch, pesan }) => (
    <div style={{ textAlign: 'center', padding: '44px 20px', border: `1px dashed ${dark ? '#333' : '#ddd'}`, borderRadius: 12, color: T.muted }}>
      <div style={{ fontSize: 40 }}>{CH[ch].ikon}</div>
      <div style={{ fontWeight: 700, color: T.text, margin: '6px 0' }}>{pesan}</div>
      <button onClick={() => setShowKoneksi(true)} className="no-active" style={{ marginTop: 10, background: WARNA.navy, color: '#fff', border: 'none', borderRadius: 8, padding: '10px 18px', fontWeight: 600, cursor: 'pointer' }}>⚙️ Buka Koneksi</button>
    </div>
  );

  // ── konfigurasi grafik ──────────────────────────────────────────────────────
  const baseOpt = useMemo(() => ({
    responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
    plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, boxHeight: 10, color: dark ? '#aaa' : '#666' } } },
  }), [dark]);
  const sumbu = useMemo(() => ({ ticks: { color: dark ? '#aaa' : '#666', maxRotation: 0, autoSkipPadding: 14 }, grid: { color: dark ? '#2a2a2a' : '#eee' } }), [dark]);

  const cfgRingkasan = useMemo(() => ({
    type: 'bar',
    data: { labels: deret.map((x) => x.label), datasets: [
      { label: 'Google (impresi)', data: deret.map((x) => x.o.seo?.impressions || 0), backgroundColor: CH.seo.warna, stack: 's' },
      { label: 'Threads (views)', data: deret.map((x) => x.o.threads?.views || 0), backgroundColor: dark ? '#cfcfcf' : '#333', stack: 's' },
      { label: 'LinkedIn (impresi)', data: deret.map((x) => x.o.linkedin?.views || 0), backgroundColor: '#0A66C2aa', stack: 's' },
      { label: 'Instagram (views)', data: deret.map((x) => x.o.instagram?.views || 0), backgroundColor: CH.instagram.warna, stack: 's' },
      { label: 'TikTok (views)', data: deret.map((x) => x.o.tiktok?.views || 0), backgroundColor: CH.tiktok.warna, stack: 's' },
    ] },
    options: { ...baseOpt, scales: { x: { ...sumbu, stacked: true, grid: { display: false } }, y: { ...sumbu, stacked: true, ticks: { ...sumbu.ticks, callback: (v) => fmtK(v) } } } },
  }), [deret, dark, baseOpt, sumbu]);

  // o = objek per channel (K, P, atau satu titik deret)
  const jangkauan = (o) => (o.seo?.impressions || 0) + (o.threads?.views || 0) + (o.linkedin?.views || 0) + (o.instagram?.views || 0) + (o.tiktok?.views || 0);
  const interaksi = (o) => (o.threads?.interactions || 0) + (o.linkedin?.interactions || 0) + (o.instagram?.interactions || 0) + (o.tiktok?.interactions || 0);
  const klik = (o) => (o.seo?.clicks || 0) + (o.linkedin?.clicks || 0);
  const follower = (o) => {
    const v = [o.threads?.followers, o.instagram?.followers, o.tiktok?.followers];
    return v.every((x) => x == null) ? null : v.reduce((t, x) => t + (x || 0), 0);
  };

  const cfgOA = useMemo(() => ({
    type: 'line',
    data: { labels: deret.map((x) => x.label), datasets: [
      { label: 'Organik (jangkauan)', data: deret.map((x) => jangkauan(x.o)), borderColor: WARNA.green, backgroundColor: '#63992222', fill: true, tension: 0.3 },
      { label: 'Iklan Meta (impresi)', data: deret.map((x) => x.o.ads?.impressions || 0), borderColor: WARNA.meta, backgroundColor: '#1877F222', fill: true, tension: 0.3 },
    ] },
    options: { ...baseOpt, scales: { x: { ...sumbu, grid: { display: false } }, y: { ...sumbu, ticks: { ...sumbu.ticks, callback: (v) => fmtK(v) } } } },
  }), [deret, baseOpt, sumbu]);

  const cfgSeo = useMemo(() => ({
    type: 'bar',
    data: { labels: deret.map((x) => x.label), datasets: [
      { type: 'bar', label: 'Impresi', data: deret.map((x) => x.o.seo?.impressions ?? null), backgroundColor: '#378ADD55', yAxisID: 'y' },
      { type: 'line', label: 'Klik', data: deret.map((x) => x.o.seo?.clicks ?? null), borderColor: dark ? '#8fb4ff' : WARNA.navy, backgroundColor: dark ? '#8fb4ff' : WARNA.navy, yAxisID: 'y1', tension: 0.3 },
      { type: 'line', label: 'Pengunjung website', data: deret.map((x) => x.o.website?.visitors ?? null), borderColor: WARNA.green, backgroundColor: WARNA.green, yAxisID: 'y1', tension: 0.3, borderDash: [4, 4] },
    ] },
    options: { ...baseOpt, scales: { x: { ...sumbu, grid: { display: false } }, y: { ...sumbu, ticks: { ...sumbu.ticks, callback: (v) => fmtK(v) } }, y1: { ...sumbu, position: 'right', grid: { display: false } } } },
  }), [deret, dark, baseOpt, sumbu]);

  const cfgSosmed = (ch) => {
    const warna = ch === 'threads' ? (dark ? '#e0e0e0' : '#1a1a1a') : CH[ch].warna;
    const list = deret.filter((x) => x.o[ch]);
    return {
      type: 'bar',
      data: { labels: list.map((x) => x.label), datasets: [
        { type: 'bar', label: ch === 'linkedin' ? 'Impresi' : 'Views', data: list.map((x) => x.o[ch].views || 0), backgroundColor: `${warna}66`, yAxisID: 'y' },
        { type: 'line', label: 'Engagement rate %', data: list.map((x) => x.o[ch].er || 0), borderColor: WARNA.purple, backgroundColor: WARNA.purple, yAxisID: 'y1', tension: 0.3 },
      ] },
      options: { ...baseOpt, scales: { x: { ...sumbu, grid: { display: false } }, y: { ...sumbu, ticks: { ...sumbu.ticks, callback: (v) => fmtK(v) } }, y1: { ...sumbu, position: 'right', grid: { display: false }, ticks: { ...sumbu.ticks, callback: (v) => `${v}%` } } } },
    };
  };
  // Sosmed harian: batang = views per hari/minggu, titik oranye = ada post baru
  const cfgHarian = (ch) => {
    const warna = ch === 'threads' ? (dark ? '#8fb4ff' : WARNA.navy) : CH[ch].warna;
    const namaViews = ch === 'linkedin' ? 'Impresi' : 'Views';
    return {
      type: 'bar',
      data: { labels: deret.map((x) => x.label), datasets: [
        { type: 'line', label: 'Ada post baru', data: deret.map((x) => (x.posts[ch].length ? x.o[ch]?.views || 0 : null)), showLine: false, pointStyle: 'circle', pointRadius: 5, pointHoverRadius: 7, borderColor: T.card, borderWidth: 2, backgroundColor: WARNA.orange, clip: false },
        { type: 'bar', label: `${namaViews} per ${lebar === 7 ? 'minggu' : 'hari'}`, data: deret.map((x) => x.o[ch]?.views ?? null), backgroundColor: `${warna}99`, borderRadius: 3 },
      ] },
      options: {
        ...baseOpt,
        layout: { padding: { top: 8 } },
        plugins: { ...baseOpt.plugins,
          legend: { ...baseOpt.plugins.legend, labels: { ...baseOpt.plugins.legend.labels, usePointStyle: true } },
          tooltip: { filter: (i) => i.dataset.type === 'bar', callbacks: { afterBody: (it) => {
            const ps = deret[it[0]?.dataIndex]?.posts[ch] || [];
            return ps.length ? ['', ...ps.slice(0, 6).map((p) => `• ${p.judul.replace(/\s+/g, ' ').slice(0, 45)}… (${fmt(p.views)} views)`), ...(ps.length > 6 ? [`+ ${ps.length - 6} post lain`] : [])] : [];
          } } } },
        scales: { x: { ...sumbu, grid: { display: false } }, y: { ...sumbu, beginAtZero: true, ticks: { ...sumbu.ticks, precision: 0, callback: (v) => fmtK(v) } } },
      },
    };
  };
  // Hanya grafik sosmed di tab yang sedang dibuka
  const cfgCh = useMemo(() => {
    if (!['threads', 'instagram', 'tiktok', 'linkedin'].includes(tab)) return null;
    return harian ? cfgHarian(tab) : cfgSosmed(tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, harian, deret, lebar, dark, baseOpt, sumbu]);
  const catatanHarian = (ch) => {
    const nama = CH[ch].nama;
    const akun = analisa?.channel?.[ch]?.dari_akun;
    const v = ch === 'linkedin' ? 'Impresi' : 'Views';
    return (
      <Note style={{ marginTop: 10 }}>
        {akun
          ? <><b>{v}</b> = semua {v.toLowerCase()} akun di periode ini, termasuk dari post lama{ch === 'threads' ? ' dan sambungan utas' : ch === 'instagram' ? ' dan story; iklan tidak dihitung' : ''}. </>
          : <><b>{v}</b> dihitung dari post yang diposting di periode ini dan ditaruh di tanggal postingnya, karena {nama} belum memberi angka per hari. </>}
        {ch === 'linkedin' && akun ? '' : 'Interaksi, engagement rate & rata-rata views dihitung dari post yang diposting di periode ini. '}
        {ch === 'threads' && 'Reply hanya dari orang lain; sambungan utas kita sendiri tidak dihitung. '}
        {akun && (ch === 'threads' || ch === 'instagram') && `Hari versi ${nama} berganti sekitar jam 14–15 WIB, jadi views post pagi bisa masuk ke batang sehari sebelumnya.`}
      </Note>
    );
  };

  // ── VIEW: Ringkasan ─────────────────────────────────────────────────────────
  const KartuChannel = ({ ch, rows, kosong }) => (
    <div onClick={() => setTab(ch)} style={{ ...card, cursor: 'pointer', borderLeft: `4px solid ${ch === 'threads' && dark ? '#ddd' : CH[ch].warna}` }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <span style={{ fontWeight: 700, fontSize: 14 }}>{CH[ch].ikon} {CH[ch].nama}</span>
        <span style={{ fontSize: 12, color: T.muted }}>detail ›</span>
      </div>
      {kosong ? <div style={{ fontSize: 12, color: T.muted }}>{kosong}</div> : (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px 12px' }}>
          {rows.map((r) => (
            <div key={r[0]}>
              <div style={{ fontSize: 11, color: T.muted }}>{r[0]}</div>
              <div style={{ fontSize: 17, fontWeight: 700 }}>{r[1]}</div>
              <div style={{ fontSize: 11 }}>{r[2]}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const vRingkasan = () => {
    const s = K.seo; const sp = P.seo;
    const t = K.threads; const tp = P.threads;
    const l = K.linkedin; const lp = P.linkedin;
    const i = K.instagram; const ip = P.instagram;
    const adaPrev = (fn) => (Object.values(P).some(Boolean) ? fn(P) : null);
    return (
      <>
        <div style={grid(150)}>
          <Kpi l="Total Jangkauan Organik" v={fmtK(jangkauan(K))} d={<><Delta cur={jangkauan(K)} prev={adaPrev(jangkauan)} />{vsLalu}</>} warna={T.navy} hl />
          <Kpi l="Total Interaksi" v={fmtK(interaksi(K))} d={<><Delta cur={interaksi(K)} prev={adaPrev(interaksi)} />{vsLalu}</>} warna={WARNA.purple} />
          <Kpi l="Klik ke Website" v={fmt(klik(K))} d={<><Delta cur={klik(K)} prev={adaPrev(klik)} />{vsLalu}</>} warna={WARNA.blue} />
          <Kpi l="Follower Threads + IG + TikTok" v={fmt(follower(K))} d={<><Delta cur={follower(K)} prev={follower(P)} />{vsLalu}</>} warna={WARNA.green} />
        </div>
        <Note style={{ marginTop: 10 }}>Jangkauan organik = impresi Google + views Threads + impresi LinkedIn + views Instagram + views TikTok. Klik = klik dari Google + klik LinkedIn. {harian ? 'Views Threads & Instagram = semua views akun di periode ini (Instagram tanpa iklan); interaksi dari konten yang diposting di periode ini.' : 'Threads, Instagram & TikTok dihitung dari konten yang diposting di bulan itu.'}</Note>

        <Sec kanan={<span style={{ fontSize: 12, color: T.muted, fontWeight: 400 }}>klik kartu untuk detail</span>}>Per channel — {judulPeriode}</Sec>
        <div style={grid(300)}>
          <KartuChannel ch="seo" kosong={!s && 'Belum ada data. Hubungkan Search Console di ⚙️ Koneksi.'} rows={s ? [
            ['Impresi Google', fmtK(s.impressions), <Delta cur={s.impressions} prev={sp?.impressions} />],
            ['Klik', fmt(s.clicks), <Delta cur={s.clicks} prev={sp?.clicks} />],
            ['CTR', pctTxt(s.ctr), <Delta cur={s.ctr} prev={sp?.ctr} abs unit=" poin" />],
            ['Posisi rata-rata', koma(s.position), <Delta cur={s.position} prev={sp?.position} abs lowerBetter />],
          ] : []} />
          <KartuChannel ch="threads" kosong={!t && 'Belum ada data periode ini.'} rows={t ? [
            ['Views', fmtK(t.views), <Delta cur={t.views} prev={tp?.views} />],
            ['Engagement rate', pctTxt(t.er), <Delta cur={t.er} prev={tp?.er} abs unit=" poin" />],
            ['Interaksi', fmt(t.interactions), <Delta cur={t.interactions} prev={tp?.interactions} />],
            ['Follower', fmt(t.followers), <Delta cur={t.followers} prev={tp?.followers} />],
          ] : []} />
          <KartuChannel ch="linkedin" kosong={!l && 'Belum ada data periode ini. Upload export LinkedIn di ⚙️ Koneksi.'} rows={l ? [
            ['Impresi', fmtK(l.views), <Delta cur={l.views} prev={lp?.views} />],
            ['CTR', pctTxt(l.ctr), <Delta cur={l.ctr} prev={lp?.ctr} abs unit=" poin" />],
            ['Engagement rate', pctTxt(l.er), <Delta cur={l.er} prev={lp?.er} abs unit=" poin" />],
            ['Follower baru', fmt(l.followers_gained), <Delta cur={l.followers_gained} prev={lp?.followers_gained} />],
          ] : []} />
          <KartuChannel ch="instagram" kosong={!i && 'Belum ada data periode ini.'} rows={i ? [
            ['Views', fmtK(i.views), <Delta cur={i.views} prev={ip?.views} />],
            ['Reach', fmtK(i.reach), <Delta cur={i.reach} prev={ip?.reach} />],
            ['Engagement rate', pctTxt(i.er), <Delta cur={i.er} prev={ip?.er} abs unit=" poin" />],
            ['Follower', fmt(i.followers), <Delta cur={i.followers} prev={ip?.followers} />],
          ] : []} />
          <KartuChannel ch="tiktok" kosong={!K.tiktok && (kon.tiktok?.punya_token ? 'Belum ada video periode ini.' : 'Belum terhubung — hubungkan akun TikTok di ⚙️ Koneksi.')} rows={K.tiktok ? [
            ['Views', fmtK(K.tiktok.views), <Delta cur={K.tiktok.views} prev={P.tiktok?.views} />],
            ['Engagement rate', pctTxt(K.tiktok.er), <Delta cur={K.tiktok.er} prev={P.tiktok?.er} abs unit=" poin" />],
            ['Video', fmt(K.tiktok.posts), <Delta cur={K.tiktok.posts} prev={P.tiktok?.posts} />],
            ['Follower', fmt(K.tiktok.followers), <Delta cur={K.tiktok.followers} prev={P.tiktok?.followers} />],
          ] : []} />
        </div>

        <Sec>{judulTren} — jangkauan per channel</Sec>
        <div style={card}><Grafik config={cfgRingkasan} /></div>

        <Sec>Tabel perbandingan {harian ? (lebar === 7 ? 'mingguan' : 'harian') : 'bulanan'}</Sec>
        <div style={{ ...card, overflow: 'auto', maxHeight: harian ? 460 : undefined }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>{[harian ? 'Tanggal' : 'Bulan', 'Impresi Google', 'Klik Google', 'Views Threads', 'Impresi LinkedIn', 'Views IG', 'Views TikTok', 'Total', harian ? 'vs sebelumnya' : 'vs bln lalu'].map((h, k) => <th key={h} style={{ ...th, textAlign: k ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
            <tbody>
              {[...deret].reverse().map((x, k, arr) => (
                <tr key={x.label} style={{ background: x.aktif ? T.hl : '' }}>
                  <td style={{ ...td, textAlign: 'left', fontWeight: 700, whiteSpace: 'nowrap' }}>{x.label}</td>
                  <td style={td}>{fmt(x.o.seo?.impressions)}</td>
                  <td style={td}>{fmt(x.o.seo?.clicks)}</td>
                  <td style={td}>{fmt(x.o.threads?.views)}</td>
                  <td style={td}>{fmt(x.o.linkedin?.views)}</td>
                  <td style={td}>{fmt(x.o.instagram?.views)}</td>
                  <td style={td}>{fmt(x.o.tiktok?.views)}</td>
                  <td style={{ ...td, fontWeight: 700 }}>{fmt(jangkauan(x.o))}</td>
                  <td style={td}>{arr[k + 1] ? <Delta cur={jangkauan(x.o)} prev={jangkauan(arr[k + 1].o)} /> : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    );
  };

  // ── VIEW: Organik vs Ads ────────────────────────────────────────────────────
  const vOrgAds = () => {
    const o = { imp: jangkauan(K), klik: klik(K), inter: interaksi(K) };
    const op = { imp: jangkauan(P), klik: klik(P), inter: interaksi(P) };
    const a = K.ads || {}; const ap = P.ads || {};
    const total = o.imp + (a.impressions || 0);
    const Row = ({ l, v, d }) => (
      <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: `1px solid ${T.row}`, fontSize: 13, gap: 8 }}>
        <span>{l}</span><span style={{ fontWeight: 700, textAlign: 'right' }}>{v} <span style={{ fontWeight: 400, fontSize: 11 }}>{d}</span></span>
      </div>
    );
    return (
      <>
        <div style={grid(150)}>
          <Kpi l="Jangkauan Organik" v={fmtK(o.imp)} d={<><Delta cur={o.imp} prev={op.imp} />{vsLalu}</>} warna={WARNA.green} />
          <Kpi l="Impresi Iklan (Meta)" v={fmtK(a.impressions || 0)} d={<><Delta cur={a.impressions} prev={ap.impressions} />{vsLalu}</>} warna={WARNA.meta} />
          <Kpi l="Porsi organik" v={total ? `${Math.round((o.imp / total) * 100)}%` : '—'} d="dari total jangkauan" warna={T.navy} hl />
          <Kpi l="Spend iklan" v={fmtRp(a.spend)} d={<><Delta cur={a.spend} prev={ap.spend} lowerBetter />{vsLalu}</>} warna={WARNA.orange} />
        </div>
        <Sec>{judulPeriode} — berdampingan</Sec>
        <div style={grid(280)}>
          <div style={card}>
            <h3 style={{ margin: '0 0 10px', fontSize: 14, color: WARNA.green }}>🌱 Organik</h3>
            <Row l="Jangkauan (impresi + views)" v={fmt(o.imp)} d={<Delta cur={o.imp} prev={op.imp} />} />
            <Row l="Klik" v={fmt(o.klik)} d={<Delta cur={o.klik} prev={op.klik} />} />
            <Row l="CTR" v={o.imp ? pctTxt(((o.klik / o.imp) * 100).toFixed(2)) : '—'} />
            <Row l="Interaksi" v={fmt(o.inter)} d={<Delta cur={o.inter} prev={op.inter} />} />
            <Row l="Biaya iklan" v="Rp0" />
          </div>
          <div style={card}>
            <h3 style={{ margin: '0 0 10px', fontSize: 14, color: WARNA.meta }}>📢 Iklan Meta</h3>
            <Row l="Impresi" v={fmt(a.impressions || 0)} d={<Delta cur={a.impressions} prev={ap.impressions} />} />
            <Row l="Klik" v={fmt(a.clicks || 0)} d={<Delta cur={a.clicks} prev={ap.clicks} />} />
            <Row l="CTR" v={pctTxt(a.ctr ?? 0)} />
            <Row l="Chat WA (hasil)" v={fmt(a.leads || 0)} d={<Delta cur={a.leads} prev={ap.leads} />} />
            <Row l="Spend" v={fmtRp(a.spend)} />
          </div>
        </div>
        <Sec>{judulTren}</Sec>
        <div style={card}><Grafik config={cfgOA} /></div>
        <Note style={{ marginTop: 12 }}>Angka iklan hanya dibaca dari data Meta Ads di CRM (tidak ada input dobel, CRM tidak diubah). ROAS, lead &amp; deal tetap dilihat di menu <b>CRM</b>.</Note>
      </>
    );
  };

  // ── VIEW: Website & SEO ─────────────────────────────────────────────────────
  const vSeo = () => {
    const s = K.seo; const sp = P.seo;
    const w = K.website || {}; const wp = P.website;
    const rows = urut(`seo-${seoDim}`, (harian ? seoRentang?.rows : data?.seo_rows)?.[seoDim] || [], 'clicks');
    return (
      <>
        <SumberInfo ch="seo" />
        <Sec>🔎 Google Search</Sec>
        {s ? (
          <div style={grid(150)}>
            <Kpi l="Impresi" v={fmt(s.impressions)} d={<><Delta cur={s.impressions} prev={sp?.impressions} />{vsLalu}</>} warna={WARNA.blue} hl />
            <Kpi l="Klik" v={fmt(s.clicks)} d={<><Delta cur={s.clicks} prev={sp?.clicks} />{vsLalu}</>} warna={T.navy} />
            <Kpi l="CTR" v={pctTxt(s.ctr)} d={<><Delta cur={s.ctr} prev={sp?.ctr} abs unit=" poin" />{vsLalu}</>} warna={WARNA.purple} />
            <Kpi l="Posisi rata-rata" v={koma(s.position)} d={<><Delta cur={s.position} prev={sp?.position} abs lowerBetter /> <span>(makin kecil makin baik)</span></>} warna={WARNA.orange} />
          </div>
        ) : <Kosong ch="seo" pesan={kon.seo?.punya_service_account ? 'Belum ada data Search Console untuk periode ini' : 'Search Console belum dihubungkan'} />}
        <Sec>🌐 Pengunjung website</Sec>
        <div style={grid(150)}>
          <Kpi l="Pengunjung" v={fmt(w.visitors || 0)} d={<><Delta cur={w.visitors} prev={wp?.visitors} />{vsLalu}</>} warna={WARNA.green} />
          <Kpi l="Halaman dilihat" v={fmt(w.pageviews || 0)} d={<><Delta cur={w.pageviews} prev={wp?.pageviews} />{vsLalu}</>} />
          <Kpi l="Artikel terbit" v={fmt(w.artikel || 0)} d={harian ? 'periode ini' : 'bulan ini'} />
          <Kpi l="Klik tombol WA" v={fmt(w.wa_click || 0)} d={<><Delta cur={w.wa_click} prev={wp?.wa_click} />{vsLalu}</>} />
        </div>
        <Sec>{judulTren}</Sec>
        <div style={card}><Grafik config={cfgSeo} /></div>
        {rentangArtikel && <ArtikelSeo baseUrl={baseUrl} rentang={rentangArtikel} judul={lblRentang(rentangArtikel.dari, rentangArtikel.sampai)} T={T} dark={dark} />}
        <Sec kanan={<Seg opsi={[['query', 'Kata kunci'], ['page', 'Halaman']]} nilai={seoDim} onPilih={setSeoDim} />}>Detail {judulPeriode}</Sec>
        <div style={{ ...card, overflowX: 'auto' }}>
          {rows.length ? (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>
                <ThSort id={`seo-${seoDim}`} k="key" kiri>{seoDim === 'query' ? 'Kata kunci' : 'Halaman'}</ThSort>
                <ThSort id={`seo-${seoDim}`} k="impressions">Impresi</ThSort>
                <ThSort id={`seo-${seoDim}`} k="clicks">Klik</ThSort>
                <ThSort id={`seo-${seoDim}`} k="ctr">CTR</ThSort>
                <ThSort id={`seo-${seoDim}`} k="position">Posisi</ThSort>
                <th style={th}>{seoDim === 'query' ? `Posisi vs ${harian ? 'sebelumnya' : 'bln lalu'}` : `Klik vs ${harian ? 'sebelumnya' : 'bln lalu'}`}</th>
              </tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key}>
                    <td style={{ ...td, textAlign: 'left', wordBreak: 'break-word', maxWidth: 320 }}>{r.key}</td>
                    <td style={td}>{fmt(r.impressions)}</td>
                    <td style={{ ...td, fontWeight: 700 }}>{fmt(r.clicks)}</td>
                    <td style={td}>{pctTxt(r.ctr)}</td>
                    <td style={td}>{koma(r.position)}</td>
                    <td style={td}>{seoDim === 'query'
                      ? (r.d_position == null ? <span style={{ color: '#999' }}>baru</span> : r.d_position < 0 ? <span style={{ color: WARNA.green, fontWeight: 700 }}>▲ naik {koma(-r.d_position)}</span> : r.d_position > 0 ? <span style={{ color: WARNA.red, fontWeight: 700 }}>▼ turun {koma(r.d_position)}</span> : '●')
                      : (r.d_clicks == null ? <span style={{ color: '#999' }}>baru</span> : r.d_clicks > 0 ? <span style={{ color: WARNA.green, fontWeight: 700 }}>▲ {r.d_clicks}</span> : r.d_clicks < 0 ? <span style={{ color: WARNA.red, fontWeight: 700 }}>▼ {-r.d_clicks}</span> : '●')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <div style={{ color: T.muted, fontSize: 13, textAlign: 'center', padding: 20 }}>{harian && !seoRentang ? 'Mengambil data dari Google…' : harian && seoRentang.err ? `Gagal: ${seoRentang.err}` : 'Belum ada data kata kunci/halaman untuk periode ini.'}</div>}
        </div>
        <Note style={{ marginTop: 12 }}>💡 Kata kunci dengan impresi tinggi tapi posisi 8–20 = peluang: perbaiki/tambah artikel supaya naik ke halaman 1. Data Search Console telat ±2–3 hari.</Note>
      </>
    );
  };

  // ── VIEW: Threads / LinkedIn ────────────────────────────────────────────────
  const pilihPeriode = () => {
    const tgl = { fontSize: 16, padding: '8px 10px', borderRadius: 8, border: T.border, background: T.card, color: T.text, colorScheme: dark ? 'dark' : 'light', minWidth: 0 };
    return (
      <div style={{ marginBottom: 12 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {PERIODE.map(([k, l]) => (
            <button key={k} onClick={() => setPeriode(k)} aria-pressed={periode === k} className="no-active" style={{ border: periode === k ? `1px solid ${WARNA.navy}` : T.border, background: periode === k ? WARNA.navy : T.card, color: periode === k ? '#fff' : T.text, borderRadius: 20, padding: '9px 14px', fontSize: 13, fontWeight: periode === k ? 700 : 500, cursor: 'pointer' }}>{k === 'bulan' ? lblPanjang(bulan) : l}</button>
          ))}
        </div>
        {periode === 'bebas' && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10, flexWrap: 'wrap' }}>
            <input type="date" aria-label="Dari tanggal" value={bebas.dari} max={hariIni()} onChange={(e) => setBebas({ ...bebas, dari: e.target.value })} style={tgl} />
            <span style={{ color: T.muted }}>s/d</span>
            <input type="date" aria-label="Sampai tanggal" value={bebas.sampai} max={hariIni()} onChange={(e) => setBebas({ ...bebas, sampai: e.target.value })} style={tgl} />
            {!rentang && <span style={{ fontSize: 12, color: WARNA.red }}>Tanggal awal harus sebelum tanggal akhir.</span>}
          </div>
        )}
      </div>
    );
  };
  const kpiHarian = (ch) => {
    const r = K[ch] || {}; const l = P[ch] || {};
    const isi2 = [
      ['Views', fmt(r.views), <Delta cur={r.views} prev={l.views} />, T.navy],
      ['Rata-rata views per post', fmt(r.views_per_post), <Delta cur={r.views_per_post} prev={l.views_per_post} />, WARNA.orange],
      ...(ch === 'instagram' ? [['Reach post', fmt(r.reach), <Delta cur={r.reach} prev={l.reach} />, WARNA.blue]] : []),
      ['Engagement rate', pctTxt(r.er), <Delta cur={r.er} prev={l.er} abs unit=" poin" />, WARNA.purple],
      ['Interaksi', fmt(r.interactions), <Delta cur={r.interactions} prev={l.interactions} />, WARNA.blue],
      [ch === 'tiktok' ? 'Video' : 'Post', fmt(r.posts), <Delta cur={r.posts} prev={l.posts} />, T.text],
      ['Follower', fmt(r.followers), <Delta cur={r.followers} prev={l.followers} />, WARNA.green],
    ];
    return <div style={grid(150)}>{isi2.map(([l2, v, d, w], i) => <Kpi key={l2} l={l2} v={v} d={<>{d}{vsLalu}</>} warna={w} hl={!i} />)}</div>;
  };

  const vSosmed = (ch) => {
    const isLi = ch === 'linkedin';
    const d = K[ch]; const dp = P[ch];
    const posts = postsCh(ch);
    const k = kon[ch] || {};
    const belumAda = isLi ? !k.last_sync : !k.punya_token;
    const kolom = isLi ? [['reactions', 'Reaksi'], ['comments', 'Komentar'], ['shares', 'Repost'], ['clicks', 'Klik']] : [['likes', 'Like'], ['replies', 'Reply'], ['reposts', 'Repost'], ['shares', 'Share']];
    const uploadBtn = isLi && <button onClick={() => setShowKoneksi(true)} className="no-active" style={{ background: WARNA.navy, color: '#fff', border: 'none', borderRadius: 8, padding: '6px 12px', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>📄 Upload export LinkedIn</button>;
    if (belumAda) return <><SumberInfo ch={ch} jenis={isLi ? 'csv' : 'api'} /><Kosong ch={ch} pesan={isLi ? 'Belum ada data — upload file export LinkedIn' : 'Threads belum dihubungkan'} /></>;
    const top = [...posts].sort((a, b) => b.views - a.views).slice(0, 3);
    const list = urut(ch, posts, 'views');
    return (
      <>
        <SumberInfo ch={ch} jenis={isLi ? 'csv' : 'api'} extra={uploadBtn} />
        {harian && !isLi && d ? kpiHarian(ch) : d ? (
          <div style={grid(150)}>
            <Kpi l={isLi ? 'Impresi' : 'Views'} v={fmt(d.views)} d={<><Delta cur={d.views} prev={dp?.views} />{vsLalu}</>} warna={T.navy} hl />
            <Kpi l="Engagement rate" v={pctTxt(d.er)} d={<><Delta cur={d.er} prev={dp?.er} abs unit=" poin" />{vsLalu}</>} warna={WARNA.purple} />
            {isLi
              ? <Kpi l="Klik · CTR" v={`${fmt(d.clicks)} · ${pctTxt(d.ctr)}`} d={<><Delta cur={d.clicks} prev={dp?.clicks} />{vsLalu}</>} warna={WARNA.blue} />
              : <Kpi l="Interaksi" v={fmt(d.interactions)} d={<><Delta cur={d.interactions} prev={dp?.interactions} />{vsLalu}</>} warna={WARNA.blue} />}
            {isLi
              ? <Kpi l="Follower baru" v={fmt(d.followers_gained)} d={<><Delta cur={d.followers_gained} prev={dp?.followers_gained} />{vsLalu} · {d.posts} post</>} warna={WARNA.green} />
              : <Kpi l="Follower" v={fmt(d.followers)} d={<><Delta cur={d.followers} prev={dp?.followers} />{vsLalu} · {d.posts} post</>} warna={WARNA.green} />}
          </div>
        ) : <Note>Belum ada data di {judulPeriode}.</Note>}
        {harian ? catatanHarian(ch) : <Note style={{ marginTop: 10 }}>Engagement rate = ({isLi ? 'reaksi + komentar + repost' : 'like + reply + repost + share'}) ÷ {isLi ? 'impresi' : 'views'}. Rumus sama di semua channel supaya bisa dibandingkan.{!isLi && ' Views & interaksi dihitung dari post yang diposting di bulan itu (total sampai hari ini). Reply dari akun sendiri tidak dihitung.'}</Note>}
        <Sec>{judulTren}</Sec>
        <div style={card}>{cfgCh && <Grafik config={cfgCh} tinggi={280} />}</div>
        {top.length > 0 && <>
          <Sec>🏆 Top 3 · {judulPeriode}</Sec>
          <div style={grid(240)}>
            {top.map((p, n) => (
              <div key={p.post_id} style={{ ...card, borderLeft: `4px solid ${['#EF9F27', '#9aa4b1', '#b87333'][n]}` }}>
                <div style={{ fontSize: 12, color: T.muted }}>#{n + 1} · {p.tanggal}</div>
                <div style={{ fontWeight: 600, margin: '4px 0 8px', lineHeight: 1.35, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{p.judul}</div>
                <div style={{ display: 'flex', gap: 16 }}>
                  <div><div style={{ fontSize: 11, color: T.muted }}>{isLi ? 'Impresi' : 'Views'}</div><div style={{ fontSize: 17, fontWeight: 700 }}>{fmt(p.views)}</div></div>
                  <div><div style={{ fontSize: 11, color: T.muted }}>ER</div><div style={{ fontSize: 17, fontWeight: 700 }}>{pctTxt(p.er)}</div></div>
                </div>
              </div>
            ))}
          </div>
        </>}
        <Sec kanan={<span style={{ fontSize: 11, color: T.muted, fontWeight: 400 }}>🏆 ≥ 1,8× median views · ⚠️ ≤ ½ median</span>}>Semua post · {judulPeriode} ({posts.length})</Sec>
        <div style={{ ...card, overflowX: 'auto' }}>
          {posts.length ? (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>
                <ThSort id={ch} k="tanggal" kiri>Post</ThSort><th style={th}>Label</th>
                <ThSort id={ch} k="views">{isLi ? 'Impresi' : 'Views'}</ThSort><ThSort id={ch} k="er">ER</ThSort>
                {kolom.map(([kk, l]) => <ThSort key={kk} id={ch} k={kk}>{l}</ThSort>)}
              </tr></thead>
              <tbody>
                {list.map((p) => (
                  <tr key={p.post_id}>
                    <td style={{ ...td, textAlign: 'left', minWidth: 200, maxWidth: 380, lineHeight: 1.35 }}>
                      {p.permalink ? <a href={p.permalink} target="_blank" rel="noreferrer" style={{ color: T.text, textDecoration: 'none' }}>{p.judul}</a> : p.judul}
                      <div style={{ fontSize: 11, color: T.muted, marginTop: 2 }}>{p.tanggal}{p.waktu ? ` · ${new Date(p.waktu).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })} WIB` : ''}</div>
                    </td>
                    <td style={td}><Tag jenis={labelKonten(p, posts)} dark={dark} /></td>
                    <td style={{ ...td, fontWeight: 700 }}>{fmt(p.views)}</td>
                    <td style={td}>{pctTxt(p.er)}</td>
                    {kolom.map(([kk]) => <td key={kk} style={td}>{fmt(p[kk])}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <div style={{ color: T.muted, fontSize: 13, textAlign: 'center', padding: 20 }}>Belum ada post di {harian ? 'periode' : 'bulan'} ini.</div>}
        </div>
      </>
    );
  };

  // ── VIEW: Instagram ─────────────────────────────────────────────────────────
  const [igSort, setIgSort] = useState('views');
  const vInstagram = () => {
    const d = K.instagram; const dp = P.instagram;
    const posts = postsCh('instagram');
    if (!kon.instagram?.punya_token) return <><SumberInfo ch="instagram" /><Kosong ch="instagram" pesan="Instagram belum dihubungkan" /></>;
    const perTipe = (t) => {
      const a = posts.filter((p) => p.tipe === t);
      return a.length ? { n: a.length, v: a.reduce((s, p) => s + p.views, 0) / a.length, er: a.reduce((s, p) => s + p.er, 0) / a.length } : null;
    };
    const list = [...posts].sort((a, b) => (b[igSort] || 0) - (a[igSort] || 0));
    return (
      <>
        <SumberInfo ch="instagram" />
        {harian && d ? kpiHarian('instagram') : d ? (
          <div style={grid(150)}>
            <Kpi l="Views" v={fmt(d.views)} d={<><Delta cur={d.views} prev={dp?.views} />{vsLalu}</>} warna={T.navy} hl />
            <Kpi l="Reach" v={fmt(d.reach)} d={<><Delta cur={d.reach} prev={dp?.reach} />{vsLalu}</>} warna={WARNA.blue} />
            <Kpi l="Engagement rate" v={pctTxt(d.er)} d={<><Delta cur={d.er} prev={dp?.er} abs unit=" poin" />{vsLalu}</>} warna={WARNA.purple} />
            <Kpi l="Follower" v={fmt(d.followers)} d={<><Delta cur={d.followers} prev={dp?.followers} />{vsLalu} · {d.posts} post</>} warna={WARNA.green} />
          </div>
        ) : <Note>Belum ada data di {judulPeriode}.</Note>}
        {harian && catatanHarian('instagram')}
        <Sec>Rata-rata per format — {judulPeriode}</Sec>
        <div style={grid(150)}>
          {[['Reel', '🎬'], ['Carousel', '🗂️'], ['Foto', '🖼️']].map(([t, ik]) => {
            const x = perTipe(t);
            return <Kpi key={t} l={`${ik} ${t}${x ? ` · ${x.n} post` : ''}`} v={x ? fmtK(x.v) : '—'} d={x ? `rata-rata views · ER ${koma(x.er.toFixed(1))}%` : 'tidak ada'} />;
          })}
        </div>
        <Sec>{judulTren}</Sec>
        <div style={card}>{cfgCh && <Grafik config={cfgCh} />}</div>
        <Sec kanan={<Seg opsi={[['views', 'Views'], ['er', 'ER'], ['saves', 'Disimpan']]} nilai={igSort} onPilih={setIgSort} />}>Konten {judulPeriode} ({posts.length})</Sec>
        {list.length ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 10 }}>
            {list.map((p) => (
              <a key={p.post_id} href={p.permalink || undefined} target="_blank" rel="noreferrer" style={{ border: T.border, borderRadius: 10, overflow: 'hidden', background: T.card, color: T.text, textDecoration: 'none' }}>
                <div style={{ aspectRatio: '1/1', position: 'relative', background: dark ? '#2a2a2a' : '#eee', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: T.muted, padding: 8, textAlign: 'center' }}>
                  {p.thumbnail ? <img src={p.thumbnail} alt="" loading="lazy" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} onError={(e) => { e.currentTarget.style.display = 'none'; }} /> : null}
                  <span>{p.judul}</span>
                  <span style={{ position: 'absolute', top: 6, left: 6, fontSize: 10, background: 'rgba(0,0,0,.55)', color: '#fff', padding: '2px 6px', borderRadius: 4 }}>{p.tipe === 'Reel' ? '🎬 Reel' : p.tipe === 'Carousel' ? '🗂️' : '🖼️'}</span>
                  <span style={{ position: 'absolute', top: 6, right: 6 }}><Tag jenis={labelKonten(p, posts)} dark={dark} /></span>
                  {p.dipakai_iklan && <span title={`Juga dipakai di ${p.dipakai_iklan.iklan} iklan Meta (${fmt(p.dipakai_iklan.impresi)} impresi iklan). Angka di kartu ini = organik saja.`} style={{ position: 'absolute', bottom: 6, left: 6, fontSize: 10, fontWeight: 700, background: '#1877F2', color: '#fff', padding: '2px 6px', borderRadius: 4 }}>📢 Iklan</span>}
                </div>
                <div style={{ padding: '8px 10px', fontSize: 12 }}>
                  <b style={{ fontSize: 15 }}>{fmtK(p.views)}</b> views · ER {pctTxt(p.er)}
                  <div style={{ color: T.muted }}>❤️ {fmt(p.likes)} · 💬 {fmt(p.comments)} · 🔖 {fmt(p.saves)} · {p.tanggal.slice(8)}/{p.tanggal.slice(5, 7)}</div>
                  {p.dipakai_iklan && <div style={{ color: '#1877F2', marginTop: 2 }}>📢 juga iklan: {fmtK(p.dipakai_iklan.impresi)} impresi (tidak dihitung)</div>}
                </div>
              </a>
            ))}
          </div>
        ) : <Note>Belum ada konten di periode ini.</Note>}
        <Note style={{ marginTop: 12 }}>Semua angka Instagram di sini <b>organik saja</b>. Konten bertanda 📢 Iklan juga dipakai sebagai materi iklan Meta — impresi iklannya tidak ikut dihitung (lihat di menu CRM). Iklan yang tidak tampil di profil tidak masuk ke sini sama sekali.</Note>
      </>
    );
  };

  const [ttSort, setTtSort] = useState('views');
  const vTiktok = () => {
    const d = K.tiktok; const dp = P.tiktok;
    const posts = postsCh('tiktok');
    if (!kon.tiktok?.punya_token) return <><SumberInfo ch="tiktok" /><Kosong ch="tiktok" pesan="TikTok belum dihubungkan" /></>;
    const list = [...posts].sort((a, b) => (b[ttSort] || 0) - (a[ttSort] || 0));
    return (
      <>
        <SumberInfo ch="tiktok" />
        {harian && d ? kpiHarian('tiktok') : d ? (
          <div style={grid(150)}>
            <Kpi l="Views" v={fmt(d.views)} d={<><Delta cur={d.views} prev={dp?.views} />{vsLalu}</>} warna={T.navy} hl />
            <Kpi l="Engagement rate" v={pctTxt(d.er)} d={<><Delta cur={d.er} prev={dp?.er} abs unit=" poin" />{vsLalu}</>} warna={WARNA.purple} />
            <Kpi l="Interaksi" v={fmt(d.interactions)} d={<><Delta cur={d.interactions} prev={dp?.interactions} />{vsLalu} · {d.posts} video</>} warna={WARNA.blue} />
            <Kpi l="Follower" v={fmt(d.followers)} d={<><Delta cur={d.followers} prev={dp?.followers} />{vsLalu}</>} warna={WARNA.green} />
          </div>
        ) : <Note>Belum ada video di {judulPeriode}.</Note>}
        {harian ? catatanHarian('tiktok') : <Note style={{ marginTop: 10 }}>Engagement rate = (like + komentar + share) ÷ views. Views & interaksi dihitung dari video yang diposting di bulan itu (total sampai hari ini).</Note>}
        <Sec>{judulTren}</Sec>
        <div style={card}>{cfgCh && <Grafik config={cfgCh} />}</div>
        <Sec kanan={<Seg opsi={[['views', 'Views'], ['er', 'ER'], ['shares', 'Share']]} nilai={ttSort} onPilih={setTtSort} />}>Video {judulPeriode} ({posts.length})</Sec>
        {list.length ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(140px,1fr))', gap: 10 }}>
            {list.map((p) => (
              <a key={p.post_id} href={p.permalink || undefined} target="_blank" rel="noreferrer" style={{ border: T.border, borderRadius: 10, overflow: 'hidden', background: T.card, color: T.text, textDecoration: 'none' }}>
                <div style={{ aspectRatio: '9/14', position: 'relative', background: dark ? '#2a2a2a' : '#eee', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: T.muted, padding: 8, textAlign: 'center' }}>
                  {p.thumbnail ? <img src={p.thumbnail} alt="" loading="lazy" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} onError={(e) => { e.currentTarget.style.display = 'none'; }} /> : null}
                  <span>{p.judul}</span>
                  <span style={{ position: 'absolute', top: 6, right: 6 }}><Tag jenis={labelKonten(p, posts)} dark={dark} /></span>
                </div>
                <div style={{ padding: '8px 10px', fontSize: 12 }}>
                  <b style={{ fontSize: 15 }}>{fmtK(p.views)}</b> views · ER {pctTxt(p.er)}
                  <div style={{ color: T.muted }}>❤️ {fmt(p.likes)} · 💬 {fmt(p.comments)} · ↗ {fmt(p.shares)} · {p.tanggal.slice(8)}/{p.tanggal.slice(5, 7)}</div>
                </div>
              </a>
            ))}
          </div>
        ) : <Note>Belum ada video di periode ini.</Note>}
      </>
    );
  };

  const isi = () => {
    if (loading && !data) return <div style={{ textAlign: 'center', padding: 60, color: T.muted }}>Memuat…</div>;
    if (err) return <div style={{ ...card, color: WARNA.red }}>Gagal memuat: {err} <button onClick={muat} className="no-active" style={{ marginLeft: 8 }}>Coba lagi</button></div>;
    if (tab !== 'draft' && harian) {
      if (!rentang) return <Note>Pilih tanggal awal dan akhir dulu.</Note>;
      if (errAnalisa) return <div style={{ ...card, color: WARNA.red }}>Gagal memuat analisa: {errAnalisa} <button onClick={muat} className="no-active" style={{ marginLeft: 8 }}>Coba lagi</button></div>;
      if (!analisa) return <div style={{ textAlign: 'center', padding: 60, color: T.muted }}>Memuat…</div>;
    }
    switch (tab) {
      case 'organikads': return vOrgAds();
      case 'seo': return vSeo();
      case 'threads': return vSosmed('threads');
      case 'linkedin': return vSosmed('linkedin');
      case 'instagram': return vInstagram();
      case 'tiktok': return vTiktok();
      case 'draft': return <DraftThreads dark={dark} T={T} onJumlah={setJmlDraft} />;
      default: return vRingkasan();
    }
  };

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '16px 12px 60px', color: T.text }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
        <div>
          <h2 style={{ fontSize: 22, margin: 0, fontWeight: 800, color: T.navy }}>📣 Marketing</h2>
          <div style={{ fontSize: 12, color: T.muted }}>Kinerja channel organik &amp; iklan, dibandingkan dengan periode sebelumnya</div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <select value={bulan} onChange={(e) => { setBulan(e.target.value); if (harian) setPeriode('bulan'); }} style={{ fontSize: 14, padding: '8px 10px', borderRadius: 8, border: T.border, background: T.card, color: T.text }}>
            {pilihanBulan.map((m) => <option key={m} value={m}>{lblPanjang(m)}{m === bulanIni() ? ' (berjalan)' : ''}</option>)}
          </select>
          <button onClick={() => setShowKoneksi(true)} className="no-active" style={{ fontSize: 14, padding: '8px 12px', borderRadius: 8, border: T.border, background: T.card, color: T.text, cursor: 'pointer' }}>⚙️ Koneksi</button>
        </div>
      </div>
      <div style={{ display: 'flex', borderBottom: `2px solid ${dark ? '#333' : '#e8e8e8'}`, overflowX: 'auto', marginBottom: 16, WebkitOverflowScrolling: 'touch' }}>
        {TABS.map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className="no-active" style={{ padding: '10px 14px', border: 'none', background: 'none', cursor: 'pointer', fontWeight: tab === k ? 700 : 400, color: tab === k ? T.navy : T.muted, borderBottom: tab === k ? `2px solid ${T.navy}` : '2px solid transparent', marginBottom: -2, whiteSpace: 'nowrap', fontSize: 14 }}>
            {l}{k === 'draft' && jmlDraft > 0 && <span style={{ marginLeft: 5, background: '#2e7d32', color: '#fff', borderRadius: 9, padding: '0 6px', fontSize: 11, fontWeight: 700 }}>{jmlDraft}</span>}{k === 'tiktok' && !kon.tiktok?.punya_token && <span style={{ fontSize: 10, background: dark ? '#333' : '#eee', color: '#888', borderRadius: 4, padding: '1px 5px', marginLeft: 5 }}>belum terhubung</span>}
          </button>
        ))}
      </div>
      {infoTiktok && (
        <div onClick={() => setInfoTiktok(null)} style={{ fontSize: 13, borderRadius: 10, padding: '10px 12px', marginBottom: 12, cursor: 'pointer', background: infoTiktok.ok ? (dark ? '#16291a' : '#edf7ee') : (dark ? '#2a1717' : '#fdeeee'), color: infoTiktok.ok ? (dark ? '#9bd16a' : '#2e6b23') : '#a32d2d' }}>{infoTiktok.t} <span style={{ opacity: 0.6 }}>(tutup)</span></div>
      )}
      {tab !== 'draft' && pilihPeriode()}
      {isi()}
      {showKoneksi && <KoneksiMarketing dark={dark} koneksi={kon} onClose={() => setShowKoneksi(false)} onChanged={muat} />}
    </div>
  );
}
