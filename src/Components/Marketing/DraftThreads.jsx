// Tab "📝 Draft Threads" di menu Marketing: draft utas otomatis dari invoice selesai →
// edit (teks, foto, urutan) → approve → langsung terbit di Threads.
// Backend: KLF-Server-main/routes/marketing/marketing.js (+ utils/marketing/threadsDraft.js,
// threadsPublish.js). Customer disamarkan kecuali toggle "customer setuju".
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { getApiBaseUrl } from '../../Config/APIurl';
import useIsMobile from '../../Utils/useIsMobile';
import { heicToJpegAll } from '../../Utils/heic';

const SITE_URL = 'https://karyalogamfurniture.com';

const MAKS = 500;
const STATUS = {
  baru: ['Draft baru', '#EAF3FB', '#1f6fbf', '#22304d', '#8fb4ff'],
  edit: ['Diedit', '#FDF3E3', '#a36200', '#3a2a10', '#f3c77a'],
  terjadwal: ['Terjadwal', '#E6F4F1', '#0f6b5c', '#12302b', '#7fd6c4'],
  memposting: ['Memposting…', '#EEEDFE', '#5b52c9', '#2d1f4a', '#c4a5ff'],
  gagal: ['Gagal posting', '#FDEEEE', '#a32d2d', '#2a1717', '#f19a9a'],
  terbit: ['Terbit', '#EDF5E1', '#3f6d10', '#16291a', '#9bd16a'],
  tolak: ['Ditolak', '#f2f2f2', '#888', '#2a2a2a', '#aaa'],
};
const GAYA = [['kronologi', 'Kronologi proyek (awal–akhir)'], ['cerita', 'Cerita proyek'], ['edukasi', 'Edukasi material'], ['bts', 'Behind the scene'], ['singkat', 'Singkat (1–2 post)']];
const esc = (s) => String(s || '');
const fmtJadwal = (iso) => (iso ? new Date(iso).toLocaleString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(/\./g, ':') : '-');
// Date → nilai <input type="datetime-local"> (jam lokal perangkat)
const keInputLokal = (dt) => { const d = new Date(dt); const z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`; };
const besokJam = (h) => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(h, 0, 0, 0); return d; };
const isGambar = (f) => /^image\//.test(f.type) || /\.(heic|heif)$/i.test(f.name || '');
const DRAG_KEY = 'application/x-klf-foto';

// Mirror cekPrivasi server (utils/marketing/threadsDraft.js) supaya peringatan langsung muncul saat mengetik.
function cekPrivasi(posts, setuju, terlarang = []) {
  const flags = [];
  posts.forEach((p, i) => {
    const t = esc(p.t);
    const low = t.toLowerCase();
    if (!setuju) {
      const n = terlarang.find((w) => new RegExp(`(^|[^a-z0-9])${w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(low));
      if (n) flags.push(`Post ${i + 1}: menyebut "${n}" — customer belum menyetujui namanya ditampilkan`);
    }
    if (/rp\.?\s?\d|\d[\d.,]*\s?(jt|juta|rb|ribu|k)\b/i.test(t)) flags.push(`Post ${i + 1}: ada nominal harga — sebaiknya tidak ditampilkan`);
    if (/(\+?62|0)8\d{7,}/.test(t.replace(/[\s-]/g, ''))) flags.push(`Post ${i + 1}: ada nomor telepon`);
    if (/\b(jl\.?|jalan|gg\.?|gang|rt\s?\d|rw\s?\d|no\.\s?\d)\b/i.test(t)) flags.push(`Post ${i + 1}: sepertinya ada alamat`);
  });
  return flags;
}

// Mirror cek gaya & keyword server (utils/marketing/threadsGaya.js)
const FRASA_AI = [/dimensi,\s*konstruksi,\s*kerapian/i, /punya kebutuhan furnitur/i, /ceritakan (rencana|kebutuhan|pada|ke) /i, /kami bantu (cari|bahas|diskusi|wujud)/i, /ini cerita (proses|di balik)/i, /\bmelalui (proses|tahap|pengecekan)/i, /^(tantangannya|kebutuhan utamanya|hasilnya|hasil akhirnya)\s*[:,]/im, /tidak hanya .{3,40}, tetapi juga/i, /\b(sempurna|memukau|elegan nan|menghadirkan|mewujudkan impian|solusi terbaik|tak lekang)\b/i];
const RE_EMOJI = /\p{Extended_Pictographic}/u;
function keywordDalam(teks, list) {
  const t = ` ${esc(teks).toLowerCase().replace(/\s+/g, ' ')} `;
  return list.map((b) => b.split('|').map((x) => x.trim().toLowerCase()).filter(Boolean))
    .filter((v) => v.some((k) => new RegExp(`(^|[^a-z0-9])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(t)))
    .map((v) => v[0]);
}
function cekGaya(posts, list) {
  const out = [];
  posts.forEach((p, i) => {
    const f = FRASA_AI.find((re) => re.test(esc(p.t)));
    if (f) out.push(`Post ${i + 1}: kalimat template/khas AI ("${(esc(p.t).match(f) || [''])[0].trim()}")`);
    if (RE_EMOJI.test(esc(p.t))) out.push(`Post ${i + 1}: ada emoji`);
    if (/[—–]/.test(esc(p.t))) out.push(`Post ${i + 1}: ada tanda pisah panjang (—)`);
    if (i === 0 && list.length && !keywordDalam(p.t, list).length) out.push('Post 1: belum ada keyword utama');
  });
  const adaKw = posts.filter((p) => keywordDalam(p.t, list).length).length;
  const minimal = Math.ceil(posts.length / 3);
  if (list.length && posts.length >= 3 && adaKw < minimal) out.push(`Baru ${adaKw} post yang memuat keyword, minimal ${minimal} (sepertiga utas)`);
  const hit = {};
  posts.forEach((p) => keywordDalam(p.t, list).forEach((k) => { hit[k] = (hit[k] || 0) + 1; }));
  Object.entries(hit).filter(([, n]) => n > 2).forEach(([k, n]) => out.push(`Keyword "${k}" muncul di ${n} post — terasa dipaksa, maks 2`));
  return out;
}

export default function DraftThreads({ dark, T, onJumlah }) {
  const baseUrl = getApiBaseUrl();
  const isMobile = useIsMobile(860);
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState(null);
  const [filter, setFilter] = useState('menunggu');
  const [bukaId, setBukaId] = useState(null);
  const [ed, setEd] = useState(null); // salinan draft yang sedang diedit
  const [kotor, setKotor] = useState(false);
  const [mView, setMView] = useState('edit');
  const [proses, setProses] = useState(null);
  const [pesan, setPesan] = useState(null);
  const [sheet, setSheet] = useState(null); // {jenis:'foto'|'post'|'invoice', ...}
  const [dropKe, setDropKe] = useState(null);
  const [lihat, setLihat] = useState(null); // lightbox: {list:[{url,label}], idx}
  const sentuhX = useRef(null);
  const [progres, setProgres] = useState(null); // {selesai,total,label} saat memposting (dari server)
  const [liKotor, setLiKotor] = useState(false); // versi LinkedIn belum disimpan
  const [keywords, setKeywords] = useState([]); // index post yang sedang disorot saat drag

  const img = (u) => (u && u.startsWith('/') ? baseUrl + u : u);
  const btn = (jenis) => ({
    fontSize: 14, padding: '9px 14px', borderRadius: 8, cursor: 'pointer', fontWeight: 600, minHeight: 40,
    border: jenis === 'primary' ? 'none' : jenis === 'green' ? 'none' : T.border,
    background: jenis === 'primary' ? '#013175' : jenis === 'green' ? '#2e7d32' : jenis === 'ghost' ? 'none' : T.card,
    color: jenis === 'primary' || jenis === 'green' ? '#fff' : jenis === 'danger' ? '#a32d2d' : T.text,
  });
  const btnSm = (jenis) => ({ ...btn(jenis), fontSize: 12, padding: '5px 10px', minHeight: 30 });
  const card = { background: T.card, border: T.border, borderRadius: 12, padding: 16 };
  const Pill = ({ s }) => { const x = STATUS[s] || STATUS.baru; return <span style={{ fontSize: 10, padding: '2px 8px', borderRadius: 5, fontWeight: 700, whiteSpace: 'nowrap', background: dark ? x[3] : x[1], color: dark ? x[4] : x[2] }}>{x[0]}</span>; };

  const muat = useCallback(async () => {
    setLoading(true); setErr(null);
    try {
      const r = await fetch(`${baseUrl}/marketing/threads-draft`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.message || `HTTP ${r.status}`);
      setList(j);
    } catch (e) { setErr(e.message); }
    setLoading(false);
  }, [baseUrl]);
  useEffect(() => { muat(); }, [muat]);
  useEffect(() => {
    fetch(`${baseUrl}/marketing/threads-keywords`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j?.list) setKeywords(j.list); }).catch(() => {});
  }, [baseUrl]);
  async function simpanKeywords(teks) {
    setProses('keyword');
    try {
      const j = await panggil('/marketing/threads-keywords', { method: 'PUT', body: JSON.stringify({ list: teks.split('\n') }) });
      setKeywords(j.list); setSheet(null);
    } catch (e) { alert(e.message); }
    setProses(null);
  }
  useEffect(() => { onJumlah?.(list.filter((d) => ['baru', 'edit', 'gagal'].includes(d.status)).length); }, [list, onJumlah]);

  // File yang dijatuhkan di luar area post jangan membuka gambar di tab (edit yang belum disimpan hilang)
  useEffect(() => {
    if (!bukaId) return undefined;
    const cegah = (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); };
    const lepas = () => setDropKe(null);
    window.addEventListener('dragover', cegah);
    window.addEventListener('drop', cegah);
    window.addEventListener('dragend', lepas);
    return () => { window.removeEventListener('dragover', cegah); window.removeEventListener('drop', cegah); window.removeEventListener('dragend', lepas); };
  }, [bukaId]);

  const buka = (d) => { setBukaId(d.id); setEd(JSON.parse(JSON.stringify(d))); setKotor(false); setLiKotor(false); setMView('edit'); setPesan(null); window.scrollTo(0, 0); };
  const tutupEditor = () => {
    if (kotor && !window.confirm('Ada perubahan yang belum disimpan. Tetap keluar?')) return;
    setBukaId(null); setEd(null); muat();
  };
  const ubah = (fn) => { setEd((x) => { const y = JSON.parse(JSON.stringify(x)); fn(y); return y; }); setKotor(true); };
  const ganti = (d) => { setEd(JSON.parse(JSON.stringify(d))); setList((l) => l.map((x) => (x.id === d.id ? { ...x, ...d } : x))); setKotor(false); };

  async function panggil(url, opsi = {}) {
    const r = await fetch(baseUrl + url, { headers: opsi.body instanceof FormData ? undefined : { 'Content-Type': 'application/json' }, ...opsi });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.message || `HTTP ${r.status}`);
    return j;
  }
  async function simpan(diam = false) {
    setProses('simpan');
    try {
      const d = await panggil(`/marketing/threads-draft/${ed.id}`, { method: 'PUT', body: JSON.stringify({ posts: ed.posts, setuju_customer: ed.setuju_customer, gaya: ed.gaya, topik: ed.topik || '' }) });
      ganti(d);
      if (!diam) setPesan({ ok: true, t: '💾 Draft tersimpan' });
      setProses(null);
      return d;
    } catch (e) { setPesan({ ok: false, t: e.message }); setProses(null); throw e; }
  }
  async function tulisUlang() {
    const label = GAYA.find((g) => g[0] === ed.gaya)?.[1];
    if (!window.confirm(`Tulis ulang utas dengan gaya "${label}"? Teks saat ini akan diganti.`)) return;
    setProses('ulang'); setPesan(null);
    try {
      if (kotor) await simpan(true);
      ganti(await panggil(`/marketing/threads-draft/${ed.id}/tulis-ulang`, { method: 'POST', body: JSON.stringify({ gaya: ed.gaya }) }));
      setPesan({ ok: true, t: '✨ Utas ditulis ulang' });
    } catch (e) { setPesan({ ok: false, t: e.message }); }
    setProses(null);
  }
  async function tolak() {
    const a = window.prompt('Alasan ditolak (opsional):', 'Kurang menarik untuk diceritakan');
    if (a === null) return;
    try {
      await panggil(`/marketing/threads-draft/${ed.id}/tolak`, { method: 'POST', body: JSON.stringify({ alasan: a }) });
      setKotor(false); setBukaId(null); setEd(null); muat();
    } catch (e) { setPesan({ ok: false, t: e.message }); }
  }
  // Pantau progres posting dari server tiap 1,5 dtk (juga kalau draft dibuka saat masih memposting,
  // mis. posting terjadwal / halaman di-refresh) → progress bar di bawah tombol.
  const edId = ed?.id;
  // 'memposting' > 10 menit = macet (server juga mengizinkan posting ulang) → jangan kunci tombol
  const postServer = ed?.status === 'memposting' && Date.now() - Date.parse(ed.posting_mulai || 0) < 10 * 60 * 1000;
  const sedangPost = proses === 'post' || postServer;
  useEffect(() => {
    if (!edId || !sedangPost) { setProgres(null); return undefined; }
    let hidup = true;
    const cek = async () => {
      try {
        const r = await fetch(`${baseUrl}/marketing/threads-draft/${edId}/progres`);
        const j = await r.json();
        if (!hidup || !r.ok) return;
        if (j.status === 'memposting' && j.posting_progres) setProgres(j.posting_progres);
        else if (proses !== 'post' && j.status !== 'memposting') {
          // posting oleh server (jadwal) selesai → muat ulang draft
          const l = await panggil('/marketing/threads-draft'); setList(l);
          const x = l.find((y) => y.id === edId); if (x && hidup) setEd(JSON.parse(JSON.stringify(x)));
        }
      } catch { /* abaikan, coba lagi */ }
    };
    cek();
    const t = setInterval(cek, 1500);
    return () => { hidup = false; clearInterval(t); };
  }, [edId, sedangPost, proses, baseUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  async function posting(abaikan) {
    setSheet(null); setProses('post'); setPesan(null); setProgres(null);
    try {
      if (kotor) await simpan(true);
      const d = await panggil(`/marketing/threads-draft/${ed.id}/post`, { method: 'POST', body: JSON.stringify({ abaikan_peringatan: abaikan }) });
      ganti(d);
      setPesan(d.jenis === 'edukasi' ? { ok: true, t: '✅ Utas edukasi sudah terbit di Threads' } : d.cerita_slug ? { ok: true, t: '✅ Utas sudah terbit di Threads dan website (Proyek)' } : { ok: false, t: `✅ Terbit di Threads, tapi belum masuk website: ${d.website_error || 'coba tombol Salin ke website'}` });
    } catch (e) {
      setPesan({ ok: false, t: e.message });
      try { const l = await panggil('/marketing/threads-draft'); setList(l); const x = l.find((y) => y.id === ed.id); if (x) setEd(x); } catch { /* abaikan */ }
    }
    setProses(null);
  }
  async function keWebsite() {
    setProses('website'); setPesan(null);
    try {
      const r = await panggil(`/marketing/threads-draft/${ed.id}/ke-website`, { method: 'POST' });
      ganti({ ...ed, cerita_id: r.cerita_id, cerita_slug: r.cerita_slug, website_error: null });
      setPesan({ ok: true, t: r.ditautkan ? '🌐 Sudah ada cerita proyek untuk invoice ini, ditautkan' : '🌐 Sudah tampil di website (Proyek)' });
    } catch (e) {
      ganti({ ...ed, website_error: e.message });
      setPesan({ ok: false, t: e.message });
    }
    setProses(null);
  }
  // keIndex = index post → foto hasil upload langsung ditempel ke post itu (drag & drop file)
  async function uploadFoto(files, keIndex = null) {
    const daftar = [...(files || [])].filter(isGambar);
    if (!daftar.length) { if (files?.length) alert('Hanya file gambar yang bisa ditambahkan.'); return; }
    setProses('upload');
    try {
      const fd = new FormData();
      // HEIC (iPhone / app Foto Mac) → JPEG di browser dulu; server juga punya jaring pengaman
      (await heicToJpegAll(daftar.slice(0, 10))).forEach((f) => fd.append('files', f));
      const j = await panggil(`/marketing/threads-draft/${ed.id}/foto`, { method: 'POST', body: fd });
      const idBaru = j.baru.map((f) => f.id);
      if (keIndex === null) {
        setEd((x) => ({ ...x, galeri: j.draft.galeri }));
        setSheet((s) => (s ? { ...s, sel: [...(s.sel || []), ...idBaru] } : s));
      } else {
        let lebih = 0;
        ubah((x) => {
          x.galeri = j.draft.galeri;
          const f = x.posts[keIndex].f;
          idBaru.forEach((id) => { if (f.length < 10) f.push(id); else lebih++; });
        });
        if (lebih) alert(`Maksimal 10 foto per post — ${lebih} foto masuk galeri saja.`);
      }
    } catch (e) { alert(e.message); }
    setProses(null);
  }

  // ── Drag & drop foto: file dari komputer, foto antar post / urutan, atau dari galeri ──
  function mulaiSeret(e, data) {
    e.dataTransfer.setData(DRAG_KEY, JSON.stringify(data));
    e.dataTransfer.effectAllowed = data.dari === null ? 'copy' : 'move';
  }
  function bolehDrop(e, i) {
    const t = [...(e.dataTransfer.types || [])];
    if (!t.includes('Files') && !t.includes(DRAG_KEY)) return;
    if (ed.status === 'terbit' || ed.status === 'memposting' || ed.posts[i]?.threads_id) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = t.includes('Files') ? 'copy' : 'move';
    if (dropKe !== i) setDropKe(i);
  }
  // sebelum = index foto tujuan (sisipkan sebelum foto itu); null = taruh di akhir
  function jatuhkan(e, i, sebelum = null) {
    e.preventDefault(); e.stopPropagation();
    setDropKe(null);
    if (ed.posts[i]?.threads_id || ['terbit', 'memposting'].includes(ed.status)) return;
    if (e.dataTransfer.files?.length) { uploadFoto(e.dataTransfer.files, i); return; }
    let data;
    try { data = JSON.parse(e.dataTransfer.getData(DRAG_KEY) || 'null'); } catch { data = null; }
    if (!data?.id) return;
    const { id, dari, j } = data;
    if (dari !== null && dari !== undefined && ed.posts[dari]?.threads_id) return;
    const tujuan = ed.posts[i].f;
    if (dari !== i && tujuan.includes(id)) { // sudah ada di post tujuan
      if (dari !== null && dari !== undefined) ubah((x) => { x.posts[dari].f.splice(j, 1); });
      return;
    }
    if (dari !== i && tujuan.length >= 10) { alert('Maksimal 10 foto per post.'); return; }
    ubah((x) => {
      let pos = sebelum === null ? x.posts[i].f.length : sebelum;
      if (dari !== null && dari !== undefined) {
        x.posts[dari].f.splice(j, 1);
        if (dari === i && j < pos) pos -= 1;
      }
      x.posts[i].f.splice(pos, 0, id);
    });
  }
  async function segarkanGaleri() {
    setProses('galeri');
    try {
      const j = await panggil(`/marketing/threads-draft/${ed.id}/segarkan-galeri`, { method: 'POST' });
      setEd((x) => ({ ...x, galeri: j.draft.galeri }));
      setList((l) => l.map((x) => (x.id === ed.id ? { ...x, galeri: j.draft.galeri } : x)));
      alert(j.tambah > 0 ? `${j.tambah} foto baru ditambahkan ke galeri.` : 'Galeri sudah lengkap — tidak ada foto baru.');
    } catch (e) { alert(e.message); }
    setProses(null);
  }
  async function jadwalkan(abaikan) {
    const t = new Date(sheet?.jadwal || '');
    if (Number.isNaN(t.getTime())) { alert('Isi tanggal & jam dulu.'); return; }
    if (t.getTime() < Date.now() + 60 * 1000) { alert('Waktu jadwal harus di masa depan.'); return; }
    setSheet(null); setProses('jadwal'); setPesan(null);
    try {
      if (kotor) await simpan(true);
      const d = await panggil(`/marketing/threads-draft/${ed.id}/jadwal`, { method: 'POST', body: JSON.stringify({ jadwal_at: t.toISOString(), abaikan_peringatan: abaikan }) });
      ganti(d);
      setPesan({ ok: true, t: `🗓 Dijadwalkan terbit ${fmtJadwal(d.jadwal_at)}. Draft masih bisa diedit — yang terbit versi tersimpan.` });
    } catch (e) { setPesan({ ok: false, t: e.message }); }
    setProses(null);
  }
  async function batalkanJadwal() {
    if (!window.confirm('Batalkan jadwal posting ini?')) return;
    setProses('jadwal');
    try {
      ganti(await panggil(`/marketing/threads-draft/${ed.id}/jadwal`, { method: 'DELETE' }));
      setPesan({ ok: true, t: 'Jadwal dibatalkan' });
    } catch (e) { setPesan({ ok: false, t: e.message }); }
    setProses(null);
  }
  async function buatDariInvoice(kode) {
    setProses(`buat-${kode}`);
    try {
      const j = await panggil('/marketing/threads-draft/buat', { method: 'POST', body: JSON.stringify({ kode_invoice: kode }) });
      setSheet(null); await muat(); buka(j.draft);
    } catch (e) { alert(e.message); }
    setProses(null);
  }
  // ── Edukasi: AI cari ide → tulis draft (tidak terkait order, tidak ke website) ──
  async function cariIdeEdukasi(arah = '') {
    setSheet({ jenis: 'edukasi', arah, ide: null, cari: true });
    try {
      const j = await panggil('/marketing/threads-edukasi/ide', { method: 'POST', body: JSON.stringify({ arah }) });
      setSheet((s) => (s?.jenis === 'edukasi' ? { ...s, ide: j.ide, cari: false } : s));
    } catch (e) { setSheet((s) => (s?.jenis === 'edukasi' ? { ...s, ide: [], cari: false, err: e.message } : s)); }
  }
  async function buatEdukasi(body, kunciProses) {
    setProses(kunciProses);
    try {
      const j = await panggil('/marketing/threads-edukasi/buat', { method: 'POST', body: JSON.stringify(body) });
      setSheet(null); await muat(); buka(j.draft);
    } catch (e) { alert(e.message); }
    setProses(null);
  }
  async function gambarAi(prompt) {
    setProses('gambar-ai');
    try {
      const j = await panggil(`/marketing/threads-draft/${ed.id}/gambar-ai`, { method: 'POST', body: JSON.stringify({ prompt }) });
      setEd((x) => ({ ...x, galeri: j.draft.galeri, biaya_gambar_usd: j.draft.biaya_gambar_usd }));
      setSheet((s) => (s ? { ...s, sel: [...(s.sel || []), j.item.id] } : s));
    } catch (e) { alert(e.message); }
    setProses(null);
  }
  async function fotoInternet(q) {
    setProses('internet');
    try {
      const j = await panggil(`/marketing/threads-draft/${ed.id}/foto-internet`, { method: 'POST', body: JSON.stringify({ q }) });
      setEd((x) => ({ ...x, galeri: j.draft.galeri }));
      if (!j.baru.length) alert('Tidak ada foto baru untuk kata kunci itu. Coba kata kunci bahasa Inggris lain.');
      else setSheet((s) => (s ? { ...s, grup: 'Internet' } : s));
    } catch (e) { alert(e.message); }
    setProses(null);
  }
  // ── Versi LinkedIn: utas → 1 post panjang + foto terbaik; salin & posting manual ──
  const ubahLi = (patch) => { setEd((x) => ({ ...x, linkedin: { ...(x.linkedin || { teks: '', foto: [] }), ...patch } })); setLiKotor(true); };
  async function buatLinkedin() {
    if (ed.linkedin?.teks && !window.confirm('Tulis ulang versi LinkedIn? Teks LinkedIn saat ini akan diganti.')) return;
    setProses('linkedin');
    try {
      if (kotor) await simpan(true);
      const li = await panggil(`/marketing/threads-draft/${ed.id}/linkedin`, { method: 'POST' });
      setEd((x) => ({ ...x, linkedin: li })); setLiKotor(false);
    } catch (e) { alert(e.message); }
    setProses(null);
  }
  async function simpanLinkedin() {
    setProses('linkedin-simpan');
    try {
      const li = await panggil(`/marketing/threads-draft/${ed.id}/linkedin`, { method: 'PUT', body: JSON.stringify({ teks: ed.linkedin?.teks || '', foto: ed.linkedin?.foto || [] }) });
      setEd((x) => ({ ...x, linkedin: li })); setLiKotor(false);
    } catch (e) { alert(e.message); }
    setProses(null);
  }
  async function salinLinkedin() {
    try { await navigator.clipboard.writeText(ed.linkedin?.teks || ''); setPesan({ ok: true, t: '📋 Teks LinkedIn disalin. Tempel di LinkedIn, lalu tambahkan foto dari zip.' }); }
    catch { alert('Gagal menyalin. Blok teksnya lalu salin manual.'); }
  }
  async function unduhFotoLinkedin() {
    setProses('linkedin-zip');
    try {
      if (liKotor) await simpanLinkedin();
      const r = await fetch(`${baseUrl}/marketing/threads-draft/${ed.id}/linkedin/foto.zip`);
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || `Gagal (${r.status})`);
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement('a');
      a.href = url; a.download = `linkedin-${(ed.topik || ed.kode_invoice || 'foto').replace(/[^\w-]+/g, '-')}.zip`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) { alert(e.message); }
    setProses(null);
  }
  async function bukaPilihInvoice(q = '') {
    setSheet({ jenis: 'invoice', q, rows: null });
    try { const rows = await panggil(`/marketing/threads-draft/invoice-selesai?q=${encodeURIComponent(q)}`); setSheet((s) => (s?.jenis === 'invoice' ? { ...s, rows } : s)); } catch (e) { setSheet((s) => ({ ...s, rows: [], err: e.message })); }
  }

  const galeri = useMemo(() => Object.fromEntries((ed?.galeri || []).map((f) => [f.id, f])), [ed]);
  const flags = useMemo(() => (ed ? cekPrivasi(ed.posts, ed.setuju_customer, ed.nama_terlarang) : []), [ed]);
  const flagsGaya = useMemo(() => (ed ? cekGaya(ed.posts, keywords) : []), [ed, keywords]);

  // ── Sheet bawah (pilih foto / konfirmasi post / pilih invoice) ─────────────
  const Sheet = ({ children }) => (
    <div onClick={() => setSheet(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 2000, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: T.card, color: T.text, width: '100%', maxWidth: 680, maxHeight: '88vh', overflowY: 'auto', borderRadius: '16px 16px 0 0', padding: '14px 16px 24px' }}>
        <div style={{ width: 40, height: 4, background: dark ? '#444' : '#ddd', borderRadius: 2, margin: '0 auto 12px' }} />
        {children}
      </div>
    </div>
  );
  const Flag = ({ children, ok }) => (
    <div style={{ fontSize: 12, borderRadius: 8, padding: '8px 10px', marginTop: 8, background: ok ? (dark ? '#16291a' : '#edf7ee') : (dark ? '#2a1717' : '#fdeeee'), color: ok ? (dark ? '#9bd16a' : '#2e6b23') : (dark ? '#f19a9a' : '#a32d2d'), border: `1px solid ${ok ? (dark ? '#2a5a2a' : '#c9e5c4') : (dark ? '#5a2a2a' : '#f3c1c1')}`, wordBreak: 'break-word' }}>{children}</div>
  );

  // ── Lightbox: klik thumbnail → lihat foto besar (◀ ▶ / swipe / Esc) ─────────
  const bukaLihat = (list, idx) => { const l = list.filter((f) => f && f.url); if (l.length) setLihat({ list: l, idx: Math.max(0, Math.min(idx, l.length - 1)) }); };
  const geserLihat = (d) => setLihat((x) => (x ? { ...x, idx: (x.idx + d + x.list.length) % x.list.length } : x));
  useEffect(() => {
    if (!lihat) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setLihat(null);
      else if (e.key === 'ArrowLeft') geserLihat(-1);
      else if (e.key === 'ArrowRight') geserLihat(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [!!lihat]); // eslint-disable-line react-hooks/exhaustive-deps
  const renderLihat = () => {
    if (!lihat) return null;
    const f = lihat.list[lihat.idx];
    const banyak = lihat.list.length > 1;
    const navBtn = { position: 'absolute', top: '50%', transform: 'translateY(-50%)', width: 48, height: 48, borderRadius: '50%', border: 'none', background: 'rgba(255,255,255,.18)', color: '#fff', fontSize: 22, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' };
    return (
      <div onClick={() => setLihat(null)}
        onTouchStart={(e) => { sentuhX.current = e.touches[0].clientX; }}
        onTouchEnd={(e) => { const x0 = sentuhX.current; sentuhX.current = null; if (x0 == null || !banyak) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 50) geserLihat(dx < 0 ? 1 : -1); }}
        style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.9)', zIndex: 2100, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: isMobile ? '56px 8px 16px' : '56px 72px 24px' }}>
        <div style={{ position: 'absolute', top: 10, left: 14, right: 64, color: '#fff', fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {banyak && <b style={{ marginRight: 8 }}>{lihat.idx + 1}/{lihat.list.length}</b>}{f.label || ''}
        </div>
        <button className="no-active" title="Tutup" onClick={() => setLihat(null)} style={{ position: 'absolute', top: 6, right: 10, width: 44, height: 44, borderRadius: '50%', border: 'none', background: 'rgba(255,255,255,.18)', color: '#fff', fontSize: 22, cursor: 'pointer' }}>✕</button>
        <img src={img(f.url)} alt={f.label || ''} onClick={(e) => e.stopPropagation()} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', borderRadius: 6, userSelect: 'none' }} />
        {banyak && <>
          <button className="no-active" title="Sebelumnya" onClick={(e) => { e.stopPropagation(); geserLihat(-1); }} style={{ ...navBtn, left: isMobile ? 6 : 14 }}>◀</button>
          <button className="no-active" title="Berikutnya" onClick={(e) => { e.stopPropagation(); geserLihat(1); }} style={{ ...navBtn, right: isMobile ? 6 : 14 }}>▶</button>
        </>}
        <a href={img(f.url)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} style={{ position: 'absolute', bottom: 10, right: 14, color: '#ddd', fontSize: 12 }}>Buka ukuran asli ↗</a>
      </div>
    );
  };

  const renderSheet = () => {
    if (!sheet) return null;
    if (sheet.jenis === 'foto') {
      const dipakai = new Set(ed.posts.flatMap((p) => p.f));
      const sel = sheet.sel || [];
      // filter per grup sumber (Barang Jadi, Progres, WA, …)
      const grupDari = (src) => (/^Progres/.test(src) ? 'Progres' : /^WA/.test(src) ? 'WhatsApp' : /^Referensi/.test(src) ? 'Referensi' : src || 'Lain');
      const semuaGrup = [...new Set((ed.galeri || []).map((f) => grupDari(f.sumber)))];
      const nGrup = (g) => (ed.galeri || []).filter((f) => grupDari(f.sumber) === g).length;
      const tampilGaleri = (ed.galeri || []).filter((f) => !sheet.grup || grupDari(f.sumber) === sheet.grup);
      return Sheet({ children: <>
          <div style={{ fontSize: 18, fontWeight: 800 }}>{sheet.i === 'li' ? 'Pilih foto untuk versi LinkedIn' : `Pilih foto untuk post ${sheet.i + 1}`}</div>
          <div style={{ fontSize: 12, color: T.muted, margin: '4px 0 10px', display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span>{ed.jenis === 'edukasi' ? 'Foto katalog & Barang Jadi ERP yang cocok dengan topik, foto internet bebas lisensi, dan gambar AI. Bisa juga upload baru.' : 'Semua foto invoice ini: Barang Jadi, progres & balasan komentar, foto item, referensi, WhatsApp. Bisa juga upload baru.'}</span>
            <button className="no-active" disabled={!!proses} style={btnSm()} onClick={segarkanGaleri}>{proses === 'galeri' ? 'Memuat…' : '🔄 Tarik ulang foto dari ERP'}</button>
          </div>
          {ed.jenis === 'edukasi' && (
            <div style={{ display: 'grid', gap: 8, gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', marginBottom: 10 }}>
              <div style={{ border: T.border, borderRadius: 8, padding: 8 }}>
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>✨ Buat gambar AI</div>
                <textarea id="prompt-ai" rows={3} defaultValue={(ed.saran_gambar_ai || []).find((g) => g.post === sheet.i + 1)?.prompt || ed.saran_gambar_ai?.[0]?.prompt || ''} placeholder="Deskripsi gambar (bahasa Inggris lebih akurat)" style={{ width: '100%', border: T.border, borderRadius: 6, padding: 6, fontSize: 14, background: T.soft, color: T.text, boxSizing: 'border-box', fontFamily: 'inherit' }} />
                <button className="no-active" disabled={!!proses} style={{ ...btnSm('primary'), marginTop: 4 }} onClick={() => gambarAi(document.getElementById('prompt-ai').value)}>{proses === 'gambar-ai' ? 'Membuat… (±20 dtk)' : 'Buat gambar'}</button>
                <div style={{ fontSize: 11, color: T.muted, marginTop: 4 }}>Berbayar per gambar (Gemini).{ed.biaya_gambar_usd ? ` Draft ini: $${Number(ed.biaya_gambar_usd).toFixed(2)}` : ''}</div>
              </div>
              <div style={{ border: T.border, borderRadius: 8, padding: 8 }}>
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>🔎 Cari foto internet</div>
                <input id="q-internet" defaultValue={ed.ide?.cari_internet?.[0] || ''} placeholder="mis. teak wood grain" onKeyDown={(e) => { if (e.key === 'Enter') fotoInternet(e.currentTarget.value); }} style={{ width: '100%', border: T.border, borderRadius: 6, padding: '7px 8px', fontSize: 16, background: T.soft, color: T.text, boxSizing: 'border-box' }} />
                <button className="no-active" disabled={!!proses} style={{ ...btnSm(), marginTop: 4 }} onClick={() => fotoInternet(document.getElementById('q-internet').value)}>{proses === 'internet' ? 'Mencari…' : 'Cari'}</button>
                <div style={{ fontSize: 11, color: T.muted, marginTop: 4 }}>Hanya foto berlisensi bebas untuk komersial. Kredit fotografer ditempel otomatis saat posting.</div>
              </div>
            </div>
          )}
          <div style={{ display: 'flex', gap: 6, overflowX: 'auto', marginBottom: 10, paddingBottom: 2 }}>
            {[['', `Semua (${(ed.galeri || []).length})`], ...semuaGrup.map((g) => [g, `${g} (${nGrup(g)})`])].map(([g, l]) => (
              <button key={g || 'semua'} className="no-active" onClick={() => setSheet({ ...sheet, grup: g })} style={{ ...btnSm(), whiteSpace: 'nowrap', flexShrink: 0, ...((sheet.grup || '') === g ? { background: '#013175', color: '#fff', border: 'none' } : {}) }}>{l}</button>
            ))}
          </div>
          <div onDragOver={(e) => { if ([...(e.dataTransfer.types || [])].includes('Files')) e.preventDefault(); }} onDrop={(e) => { if (e.dataTransfer.files?.length) { e.preventDefault(); uploadFoto(e.dataTransfer.files); } }} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(105px,1fr))', gap: 8 }}>
            {tampilGaleri.map((f) => {
              const on = sel.includes(f.id);
              return (
                <div key={f.id} onClick={() => setSheet({ ...sheet, sel: on ? sel.filter((x) => x !== f.id) : [...sel, f.id] })} style={{ aspectRatio: '1/1', borderRadius: 8, position: 'relative', cursor: 'pointer', overflow: 'hidden', border: `3px solid ${on ? '#2e7d32' : 'transparent'}`, background: dark ? '#2a2a2a' : '#eee' }}>
                  <img src={img(f.url)} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  <span style={{ position: 'absolute', top: 4, left: 4, fontSize: 9, background: 'rgba(0,0,0,.6)', color: '#fff', padding: '1px 5px', borderRadius: 4, maxWidth: '85%', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{f.sumber}{f.lisensi ? ` · ${f.lisensi}` : ''}{dipakai.has(f.id) ? ' · dipakai' : ''}</span>
                  {on && <span style={{ position: 'absolute', top: 4, right: 4, width: 20, height: 20, borderRadius: '50%', background: '#2e7d32', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12 }}>✓</span>}
                  <span title={f.label} style={{ position: 'absolute', bottom: 0, left: 0, right: 0, fontSize: 9, background: 'linear-gradient(transparent,rgba(0,0,0,.7))', color: '#fff', padding: '10px 4px 3px', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{f.label}</span>
                </div>
              );
            })}
            <label style={{ aspectRatio: '1/1', borderRadius: 8, border: `2px dashed ${dark ? '#444' : '#ccc'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: T.muted, cursor: 'pointer', fontSize: 13, textAlign: 'center' }}>
              {proses === 'upload' ? 'Mengupload…' : isMobile ? '⬆️ Upload' : '⬆️ Upload / seret file ke sini'}
              <input type="file" accept="image/*,.heic,.heif" multiple hidden onChange={(e) => uploadFoto(e.target.files)} />
            </label>
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 14 }}>
            <button className="no-active" style={btn()} onClick={() => setSheet(null)}>Batal</button>
            <button className="no-active" style={btn('primary')} onClick={() => { if (sheet.i === 'li') { const lama = ed.linkedin?.foto || []; ubahLi({ foto: [...lama, ...sel.filter((id) => !lama.includes(id))].slice(0, 20) }); } else ubah((x) => { x.posts[sheet.i].f = [...x.posts[sheet.i].f, ...sel.filter((id) => !x.posts[sheet.i].f.includes(id))].slice(0, 10); }); setSheet(null); }}>Tambahkan {sel.length || ''} foto</button>
          </div>
        </> });
    }
    if (sheet.jenis === 'post') {
      const lebih = ed.posts.findIndex((p) => esc(p.t).length > MAKS);
      const kosong = ed.posts.findIndex((p) => !esc(p.t).trim());
      const blok = lebih >= 0 || kosong >= 0;
      return Sheet({ children: <>
          <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 8 }}>Posting ke Threads?</div>
          <div style={{ fontSize: 13, color: T.muted }}>Utas {ed.posts.length} post · {ed.posts.reduce((s, p) => s + p.f.length, 0)} foto terbit di akun Threads KLF — sekarang atau terjadwal. Post yang sudah terbit tidak bisa diedit dari ERP. Proses ±10–60 detik.</div>
          {lebih >= 0 && <Flag>⛔ Post {lebih + 1} lebih dari {MAKS} karakter — perpendek dulu.</Flag>}
          {kosong >= 0 && <Flag>⛔ Post {kosong + 1} masih kosong.</Flag>}
          {flags.map((f) => <Flag key={f}>⚠️ {f}</Flag>)}
          <div style={{ marginTop: 14, padding: 12, borderRadius: 10, border: T.border, background: T.soft }}>
            <div style={{ fontWeight: 700, marginBottom: 8 }}>🗓 Jadwalkan</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
              {[['Besok 09.00', besokJam(9)], ['Besok 12.00', besokJam(12)], ['Besok 19.00', besokJam(19)]].map(([l, d]) => (
                <button key={l} className="no-active" style={{ ...btnSm(), ...(sheet.jadwal === keInputLokal(d) ? { background: '#013175', color: '#fff', border: 'none' } : {}) }} onClick={() => setSheet({ ...sheet, jadwal: keInputLokal(d) })}>{l}</button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input type="datetime-local" value={sheet.jadwal || ''} min={keInputLokal(Date.now() + 2 * 60 * 1000)} onChange={(e) => setSheet({ ...sheet, jadwal: e.target.value })} style={{ flex: '1 1 200px', padding: '9px 10px', borderRadius: 8, border: T.border, background: T.card, color: T.text, fontSize: 16, minHeight: 40, boxSizing: 'border-box' }} />
              <button className="no-active" disabled={blok || !sheet.jadwal} style={{ ...btn('primary'), opacity: blok || !sheet.jadwal ? 0.5 : 1 }} onClick={() => jadwalkan(flags.length > 0)}>{ed.status === 'terjadwal' ? 'Ubah jadwal' : 'Jadwalkan'}</button>
            </div>
            <div style={{ fontSize: 11, color: T.muted, marginTop: 6 }}>Server memposting otomatis pada jam itu (selisih ±1 menit). Draft tetap bisa diedit sampai waktunya.</div>
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 14, flexWrap: 'wrap' }}>
            <button className="no-active" style={btn()} onClick={() => setSheet(null)}>Batal</button>
            <button className="no-active" disabled={blok} style={{ ...btn('green'), opacity: blok ? 0.5 : 1 }} onClick={() => posting(flags.length > 0)}>{flags.length ? 'Tetap posting sekarang' : '✅ Posting sekarang'}</button>
          </div>
        </> });
    }
    if (sheet.jenis === 'keyword') {
      return Sheet({ children: <>
          <div style={{ fontSize: 18, fontWeight: 800 }}>Keyword SEO Threads</div>
          <div style={{ fontSize: 12, color: T.muted, margin: '4px 0 10px', lineHeight: 1.5 }}>Satu baris = satu keyword. Varian ditulis dalam baris yang sama dipisah <b>|</b> (mis. <i>custom kursi makan | kursi makan custom</i>). Post 1 wajib keyword utama (dipakai sebagai topic tag); post lain hanya kalau alami, sekitar sepertiga utas.</div>
          <textarea id="kw-threads" defaultValue={keywords.join('\n')} rows={14} style={{ width: '100%', border: T.border, borderRadius: 8, padding: 10, fontSize: 15, lineHeight: 1.6, background: T.soft, color: T.text, boxSizing: 'border-box', fontFamily: 'inherit' }} />
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
            <button className="no-active" style={btn()} onClick={() => setSheet(null)}>Batal</button>
            <button className="no-active" disabled={proses === 'keyword'} style={btn('primary')} onClick={() => simpanKeywords(document.getElementById('kw-threads').value)}>{proses === 'keyword' ? 'Menyimpan…' : 'Simpan keyword'}</button>
          </div>
        </> });
    }
    if (sheet.jenis === 'edukasi') {
      return Sheet({ children: <>
          <div style={{ fontSize: 18, fontWeight: 800 }}>🎓 Draft edukasi</div>
          <div style={{ fontSize: 12, color: T.muted, margin: '4px 0 10px' }}>Utas edukasi (bahan, ukuran, perawatan, tips pesan custom). AI mencari ide, menulis utas, dan mengumpulkan foto ERP, foto internet & gambar AI. Tidak ikut ke website. AI juga membuat 1 draft edukasi otomatis tiap 2 hari (berhenti kalau sudah ada 5 yang belum disentuh).</div>
          <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
            <input id="topik-edu" placeholder="Tulis topik sendiri, mis. cara merawat meja marmer" onKeyDown={(e) => { if (e.key === 'Enter' && e.currentTarget.value.trim()) buatEdukasi({ topik: e.currentTarget.value }, 'edu-topik'); }} style={{ flex: 1, minWidth: 0, padding: '10px 12px', borderRadius: 8, border: T.border, background: T.soft, color: T.text, fontSize: 16 }} />
            <button className="no-active" disabled={!!proses} style={btnSm('primary')} onClick={() => { const v = document.getElementById('topik-edu').value.trim(); if (v) buatEdukasi({ topik: v }, 'edu-topik'); }}>{proses === 'edu-topik' ? 'Menulis… (±40 dtk)' : 'Tulis'}</button>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 6 }}>
            <b style={{ fontSize: 13 }}>Atau pilih ide dari AI</b>
            <button className="no-active" disabled={!!proses || sheet.cari} style={btnSm()} onClick={() => cariIdeEdukasi(document.getElementById('arah-edu')?.value || '')}>{sheet.cari ? 'Mencari…' : '🔄 Ide lain'}</button>
          </div>
          <input id="arah-edu" defaultValue={sheet.arah || ''} placeholder="Arahan opsional, mis. fokus perawatan / untuk cafe" onKeyDown={(e) => { if (e.key === 'Enter') cariIdeEdukasi(e.currentTarget.value); }} style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: T.border, background: T.soft, color: T.text, fontSize: 16, marginBottom: 8, boxSizing: 'border-box' }} />
          {sheet.cari && !sheet.ide ? <div style={{ color: T.muted, padding: 16, textAlign: 'center' }}>AI sedang mencari ide… (±15 dtk)</div>
            : (sheet.ide || []).map((ide, k) => (
              <div key={k} style={{ padding: '10px 0', borderBottom: `1px solid ${T.row}`, display: 'flex', gap: 10, justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{ide.judul}</div>
                  <div style={{ fontSize: 12, color: T.muted }}>{ide.sudut}</div>
                  {ide.keyword && <div style={{ fontSize: 11, color: dark ? '#9bd16a' : '#3f6d10', marginTop: 2 }}>🔑 {ide.keyword}</div>}
                </div>
                <button className="no-active" disabled={!!proses} style={{ ...btnSm('primary'), flexShrink: 0 }} onClick={() => buatEdukasi({ ide }, `edu-${k}`)}>{proses === `edu-${k}` ? 'Menulis… (±40 dtk)' : 'Tulis draft'}</button>
              </div>
            ))}
          {sheet.err && <div style={{ color: '#a32d2d', padding: 8 }}>{sheet.err}</div>}
        </> });
    }
    if (sheet.jenis === 'invoice') {
      return Sheet({ children: <>
          <div style={{ fontSize: 18, fontWeight: 800 }}>Buat draft dari invoice</div>
          <div style={{ fontSize: 12, color: T.muted, margin: '4px 0 10px' }}>Invoice yang semua itemnya sudah selesai — termasuk order lama yang bagus untuk diceritakan.</div>
          <input defaultValue={sheet.q} placeholder="Cari kode invoice / nama barang…" onKeyDown={(e) => { if (e.key === 'Enter') bukaPilihInvoice(e.currentTarget.value); }} style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: T.border, background: T.soft, color: T.text, fontSize: 16, marginBottom: 10, boxSizing: 'border-box' }} />
          {!sheet.rows ? <div style={{ color: T.muted, padding: 16, textAlign: 'center' }}>Memuat…</div> : sheet.rows.map((r) => (
            <div key={r.kode} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '10px 0', borderBottom: `1px solid ${T.row}` }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 13 }}>{r.kode}</div>
                <div style={{ fontSize: 12, color: T.muted }}>{r.item.join(', ')}{r.selesai ? ` · selesai ${r.selesai}` : ''}</div>
              </div>
              {r.ada_draft ? <span style={{ fontSize: 11, color: T.muted, whiteSpace: 'nowrap' }}>sudah ada draft</span>
                : <button className="no-active" disabled={!!proses} style={btnSm('primary')} onClick={() => buatDariInvoice(r.kode)}>{proses === `buat-${r.kode}` ? 'Menulis… (±20 dtk)' : 'Buat'}</button>}
            </div>
          ))}
          {sheet.rows && !sheet.rows.length && <div style={{ color: T.muted, padding: 16, textAlign: 'center' }}>{sheet.err || 'Tidak ada invoice.'}</div>}
        </> });
    }
    return null;
  };

  // ── DAFTAR ─────────────────────────────────────────────────────────────────
  if (!ed) {
    const grup = { menunggu: ['baru', 'edit', 'gagal', 'memposting'], terjadwal: ['terjadwal'], terbit: ['terbit'], tolak: ['tolak'] };
    const n = (k) => (k === 'semua' ? list.length : list.filter((d) => grup[k].includes(d.status)).length);
    const tampil = list.filter((d) => filter === 'semua' || grup[filter].includes(d.status));
    return (
      <>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
          <div style={{ display: 'inline-flex', border: T.border, borderRadius: 8, overflow: 'hidden', maxWidth: '100%', overflowX: 'auto' }}>
            {[['menunggu', 'Menunggu'], ['terjadwal', 'Terjadwal'], ['terbit', 'Terbit'], ['tolak', 'Ditolak'], ['semua', 'Semua']].map(([k, l]) => (
              <button key={k} className="no-active" onClick={() => setFilter(k)} style={{ border: 'none', background: filter === k ? '#013175' : T.card, color: filter === k ? '#fff' : T.muted, padding: '7px 12px', fontSize: 12, cursor: 'pointer', fontWeight: filter === k ? 600 : 400 }}>{l} ({n(k)})</button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button className="no-active" style={btnSm()} onClick={() => setSheet({ jenis: 'keyword' })}>🔑 Keyword SEO ({keywords.length})</button>
            <button className="no-active" style={btnSm()} onClick={() => bukaPilihInvoice('')}>＋ Buat dari invoice</button>
            <button className="no-active" style={btnSm('primary')} onClick={() => cariIdeEdukasi('')}>🎓 Draft edukasi</button>
          </div>
        </div>
        <div style={{ fontSize: 12, color: T.muted, marginBottom: 12 }}>Draft cerita order dibuat otomatis saat semua item satu invoice selesai (Completed), customer disamarkan, dan ikut terbit di website. Draft edukasi dibuat AI otomatis tiap 2 hari atau lewat “🎓 Draft edukasi”, dan hanya ke Threads.</div>
        {loading && !list.length ? <div style={{ textAlign: 'center', padding: 40, color: T.muted }}>Memuat…</div>
          : err ? <div style={{ ...card, color: '#a32d2d' }}>Gagal memuat: {err}</div>
            : !tampil.length ? <div style={{ textAlign: 'center', padding: '40px 20px', border: `1px dashed ${dark ? '#333' : '#ddd'}`, borderRadius: 12, color: T.muted }}>Belum ada draft di sini. Draft baru muncul otomatis saat ada invoice yang selesai, atau klik “＋ Buat dari invoice”.</div>
              : (
                <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))' }}>
                  {tampil.map((d) => {
                    const f = d.posts.flatMap((p) => p.f);
                    const g = Object.fromEntries((d.galeri || []).map((x) => [x.id, x]));
                    const sampul = g[f[0]]?.url;
                    return (
                      <div key={d.id} onClick={() => buka(d)} style={{ ...card, cursor: 'pointer', display: 'flex', gap: 12 }}>
                        <div style={{ width: 78, height: 78, borderRadius: 10, flexShrink: 0, position: 'relative', overflow: 'hidden', background: dark ? '#2a2a2a' : '#eee' }}>
                          {sampul && <img src={img(sampul)} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                          {f.length > 0 && <span style={{ position: 'absolute', bottom: 4, right: 4, fontSize: 10, background: 'rgba(0,0,0,.55)', color: '#fff', padding: '1px 5px', borderRadius: 4 }}>📷 {f.length}</span>}
                        </div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}><Pill s={d.status} />{d.jenis === 'edukasi' ? <span style={{ fontSize: 11, fontWeight: 700, color: dark ? '#c9b3ff' : '#5b3aa8' }}>🎓 Edukasi{d.dibuat_oleh === 'otomatis' ? ' · 🤖 otomatis' : ''}</span> : <span style={{ fontSize: 11, color: T.muted }}>{d.kode_invoice}</span>}</div>
                          <div style={{ fontWeight: 700, lineHeight: 1.35, margin: '4px 0', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{esc(d.posts[0]?.t).split('\n')[0]}</div>
                          <div style={{ fontSize: 12, color: T.muted }}>🧾 {d.ringkas}</div>
                          <div style={{ fontSize: 12, color: T.muted, marginTop: 4, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            <span>🧵 {d.posts.length} post</span>
                            {d.status === 'terbit' && d.jenis !== 'edukasi' && <span title={d.cerita_slug ? 'Sudah di website' : 'Belum di website'}>{d.cerita_slug ? '🌐 web' : '🌐 belum di web'}</span>}
                            {d.status === 'terbit' ? <span>{d.statistik ? `👁 ${d.statistik.views.toLocaleString('id-ID')} views · ER ${String(d.statistik.er).replace('.', ',')}%` : 'statistik muncul setelah sync harian'} · terbit {String(d.terbit_at).slice(0, 10)}</span>
                              : d.status === 'tolak' ? <span>{d.alasan_tolak || ''}</span>
                                : d.status === 'gagal' ? <span style={{ color: '#a32d2d' }}>⚠️ {String(d.error || '').slice(0, 80)}</span>
                                  : d.status === 'terjadwal' ? <span style={{ color: dark ? '#7fd6c4' : '#0f6b5c', fontWeight: 600 }}>🗓 terbit {fmtJadwal(d.jadwal_at)}</span>
                                  : d.jenis === 'edukasi' ? <span>dibuat {String(d.created_at || '').slice(0, 10)}</span>
                                  : <span>✅ invoice selesai {d.invoice_selesai || '-'}</span>}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
        {renderSheet()}
      </>
    );
  }

  // ── EDITOR ─────────────────────────────────────────────────────────────────
  const kunci = ['terbit', 'memposting'].includes(ed.status);
  const totalFoto = ed.posts.reduce((s, p) => s + p.f.length, 0);
  const tampilEdit = !isMobile || mView === 'edit';
  const tampilPrev = !isMobile || mView === 'prev';
  const ta = { width: '100%', border: T.border, borderRadius: 8, padding: 10, font: 'inherit', fontSize: 15, lineHeight: 1.5, background: T.soft, color: T.text, resize: 'vertical', boxSizing: 'border-box' };

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <button className="no-active" style={btnSm('ghost')} onClick={tutupEditor}>‹ Kembali ke daftar</button>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}><Pill s={ed.status} /><span style={{ fontSize: 12, color: T.muted }}>{ed.jenis === 'edukasi' ? '🎓 Edukasi' : ed.kode_invoice} · {ed.ringkas}</span>{kotor && <span style={{ fontSize: 11, color: '#a36200' }}>● belum disimpan</span>}</div>
      </div>
      {isMobile && (
        <div style={{ display: 'inline-flex', border: T.border, borderRadius: 8, overflow: 'hidden', marginBottom: 12 }}>
          {[['edit', '✏️ Edit'], ['prev', '👁 Preview']].map(([k, l]) => <button key={k} className="no-active" onClick={() => setMView(k)} style={{ border: 'none', background: mView === k ? '#013175' : T.card, color: mView === k ? '#fff' : T.muted, padding: '8px 16px', fontSize: 13, cursor: 'pointer' }}>{l}</button>)}
        </div>
      )}
      {pesan && <Flag ok={pesan.ok}>{pesan.t}</Flag>}
      {ed.status === 'terjadwal' && (
        <Flag ok>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span>🗓 Terjadwal terbit <b>{fmtJadwal(ed.jadwal_at)}</b>. Perubahan yang disimpan sebelum jam itu ikut terbit.</span>
            <button className="no-active" disabled={!!proses} style={btnSm('danger')} onClick={batalkanJadwal}>Batalkan jadwal</button>
          </div>
        </Flag>
      )}
      {ed.status === 'gagal' && ed.error && <Flag>⚠️ Posting gagal: {ed.error}. Post yang sudah terbit tidak akan diposting ulang — perbaiki lalu klik Approve & Post lagi.</Flag>}

      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(0,1.25fr) minmax(0,1fr)', gap: 16, alignItems: 'start', marginTop: 10 }}>
        {tampilEdit && (
          <div>
            <details open={!isMobile} style={{ ...card, padding: 0, marginBottom: 12 }}>
              <summary style={{ padding: '12px 14px', fontWeight: 700, cursor: 'pointer' }}>{ed.jenis === 'edukasi' ? '🎓 Ide edukasi (dibaca AI)' : '📚 Bahan cerita (dibaca AI)'}</summary>
              {ed.jenis === 'edukasi' ? (
                <div style={{ padding: '0 14px 14px', fontSize: 13, lineHeight: 1.6 }}>
                  <div style={{ fontWeight: 700 }}>{ed.ide?.judul}</div>
                  <div style={{ color: T.muted }}>{ed.ide?.sudut}</div>
                  {(ed.saran_gambar_ai || []).length > 0 && <div style={{ fontSize: 12, color: T.muted, marginTop: 6 }}>Saran gambar AI: {(ed.saran_gambar_ai || []).map((g) => `post ${g.post}: ${g.prompt}`).join(' · ')}</div>}
                </div>
              ) : (
              <div style={{ padding: '0 14px 14px', fontSize: 13, lineHeight: 1.6 }}>
                {ed.sumber?.wa?.length > 0 && <><div style={{ fontSize: 12, color: T.muted }}>Ringkasan chat WhatsApp</div>{ed.sumber.wa.map((x) => <div key={x} style={{ padding: '6px 0', borderBottom: `1px solid ${T.row}` }}>💬 {x}</div>)}</>}
                <div style={{ fontSize: 12, color: T.muted, marginTop: 8 }}>Item invoice</div>
                {(ed.sumber?.item || []).map((x) => <div key={x} style={{ padding: '6px 0', borderBottom: `1px solid ${T.row}` }}>🪑 {x}</div>)}
                <div style={{ fontSize: 12, color: T.muted, marginTop: 8 }}>Produksi</div>
                {(ed.sumber?.prod || []).map((x) => <div key={x} style={{ padding: '6px 0', borderBottom: `1px solid ${T.row}` }}>🛠️ {x}</div>)}
              </div>
              )}
            </details>

            {ed.jenis !== 'edukasi' && <div style={{ ...card, padding: '10px 14px', display: 'flex', gap: 12, alignItems: 'center', marginBottom: 12 }}>
              <div onClick={() => !kunci && ubah((x) => { x.setuju_customer = !x.setuju_customer; })} style={{ width: 44, height: 26, borderRadius: 13, background: ed.setuju_customer ? '#2e7d32' : '#bbb', position: 'relative', cursor: kunci ? 'default' : 'pointer', flexShrink: 0 }}>
                <div style={{ position: 'absolute', top: 3, left: ed.setuju_customer ? 21 : 3, width: 20, height: 20, borderRadius: '50%', background: '#fff', transition: '.2s' }} />
              </div>
              <div><b>Customer setuju namanya disebut</b><div style={{ fontSize: 12, color: T.muted }}>{ed.setuju_customer ? 'Nama customer boleh tampil.' : 'Mati = customer disamarkan. Harga, alamat & nomor WA tidak pernah ditampilkan.'}</div></div>
            </div>}

            <div style={{ ...card, padding: '10px 14px', marginBottom: 12 }}>
              <b>Topic tag Threads</b>
              <div style={{ fontSize: 12, color: T.muted, margin: '2px 0 6px' }}>Ditempel ke post 1 supaya algoritma Threads tahu topiknya. Isi dari keyword utama.</div>
              <input value={ed.topik || ''} readOnly={kunci} maxLength={50} list="kw-topik" placeholder="mis. Meja Makan Marmer" onChange={(e) => { const v = e.target.value.replace(/[.&#]/g, ''); ubah((x) => { x.topik = v; }); }} style={{ width: '100%', padding: '9px 10px', borderRadius: 8, border: T.border, background: T.soft, color: T.text, fontSize: 16, boxSizing: 'border-box' }} />
              <datalist id="kw-topik">{keywords.map((k) => { const v = k.split('|')[0].trim(); return <option key={v} value={v.replace(/\b\w/g, (c) => c.toUpperCase())} />; })}</datalist>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', margin: '16px 0 10px' }}>
              <b>🧵 Utas — {ed.posts.length} post · {totalFoto} foto</b>
              {!kunci && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {ed.jenis !== 'edukasi' && <select value={ed.gaya || 'kronologi'} onChange={(e) => ubah((x) => { x.gaya = e.target.value; })} style={{ ...btnSm(), fontWeight: 400 }}>
                    {GAYA.map(([k, l]) => <option key={k} value={k}>Gaya: {l}</option>)}
                  </select>}
                  <button className="no-active" disabled={!!proses} style={btnSm()} onClick={tulisUlang}>{proses === 'ulang' ? 'Menulis… (±20 dtk)' : '✨ Tulis ulang'}</button>
                </div>
              )}
            </div>

            {!kunci && !isMobile && (ed.galeri || []).length > 0 && (
              <details style={{ ...card, padding: 0, marginBottom: 10 }}>
                <summary style={{ padding: '10px 14px', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}>🖼 Galeri foto ({ed.galeri.length}) — seret ke post</summary>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', padding: '0 14px 12px', maxHeight: 260, overflowY: 'auto' }}>
                  {ed.galeri.map((f) => (
                    <div key={f.id} draggable onDragStart={(e) => mulaiSeret(e, { id: f.id, dari: null })} onDragEnd={() => setDropKe(null)} title={`${f.sumber || ''} · ${f.label || ''}`}
                      style={{ width: 64, height: 64, borderRadius: 6, overflow: 'hidden', cursor: 'grab', flexShrink: 0, position: 'relative', background: dark ? '#2a2a2a' : '#eee', outline: ed.posts.some((p) => p.f.includes(f.id)) ? '2px solid #2e7d32' : 'none', outlineOffset: -2 }}>
                      <img src={img(f.url)} alt="" loading="lazy" draggable={false} onClick={() => bukaLihat(ed.galeri, ed.galeri.indexOf(f))} style={{ width: '100%', height: '100%', objectFit: 'cover', cursor: 'zoom-in' }} />
                    </div>
                  ))}
                </div>
              </details>
            )}
            {ed.posts.map((p, i) => {
              const terkunci = kunci || !!p.threads_id;
              return (
                <div key={i} onDragOver={(e) => bolehDrop(e, i)} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDropKe((x) => (x === i ? null : x)); }} onDrop={(e) => jatuhkan(e, i)}
                  style={{ ...card, padding: 12, marginBottom: 10, ...(dropKe === i ? { outline: '3px dashed #2e7d32', outlineOffset: -3, background: dark ? '#16291a' : '#f1f8ef' } : {}) }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: T.muted, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                    <span>POST {i + 1}{i === 0 ? ' · pembuka (hook)' : ''}{p.threads_id ? ' · ✅ sudah terbit' : ''}</span>
                    {!terkunci && (
                      <span style={{ display: 'flex', gap: 4 }}>
                        {i > 0 && !ed.posts[i - 1].threads_id && <button className="no-active" title="Naik" style={btnSm('ghost')} onClick={() => ubah((x) => { [x.posts[i - 1], x.posts[i]] = [x.posts[i], x.posts[i - 1]]; })}>↑</button>}
                        {i < ed.posts.length - 1 && <button className="no-active" title="Turun" style={btnSm('ghost')} onClick={() => ubah((x) => { [x.posts[i + 1], x.posts[i]] = [x.posts[i], x.posts[i + 1]]; })}>↓</button>}
                        {ed.posts.length > 1 && <button className="no-active" style={btnSm('danger')} onClick={() => window.confirm(`Hapus post ${i + 1}?`) && ubah((x) => { x.posts.splice(i, 1); })}>Hapus</button>}
                      </span>
                    )}
                  </div>
                  <textarea value={p.t} readOnly={terkunci} onChange={(e) => { const v = e.target.value; ubah((x) => { x.posts[i].t = v; }); }} rows={Math.min(9, Math.max(3, Math.ceil(esc(p.t).length / 50)))} style={ta} />
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 11, marginTop: 2 }}>
                    {(() => { const kw = keywordDalam(p.t, keywords); return keywords.length ? <span style={{ color: kw.length ? (dark ? '#9bd16a' : '#3f6d10') : i === 0 ? '#a36200' : T.muted }}>{kw.length ? `🔑 ${kw.join(', ')}` : i === 0 ? '🔑 belum ada keyword utama' : '🔑 tanpa keyword (boleh)'}</span> : <span />; })()}
                    <span style={{ color: esc(p.t).length > MAKS ? '#a32d2d' : T.muted, fontWeight: esc(p.t).length > MAKS ? 700 : 400 }}>{esc(p.t).length}/{MAKS}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                    {p.f.map((id, j) => (
                      <div key={id} draggable={!terkunci} onDragStart={(e) => mulaiSeret(e, { id, dari: i, j })} onDragEnd={() => setDropKe(null)} onDragOver={(e) => bolehDrop(e, i)} onDrop={(e) => jatuhkan(e, i, j)}
                        style={{ width: 76, height: 76, borderRadius: 8, position: 'relative', flexShrink: 0, background: dark ? '#2a2a2a' : '#eee', cursor: terkunci ? 'default' : 'grab' }}>
                        <img src={img(galeri[id]?.url)} alt="" title={galeri[id]?.label} draggable={false} onClick={() => bukaLihat(p.f.map((x) => galeri[x]), j)} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 8, cursor: 'zoom-in' }} />
                        {!terkunci && <>
                          <div onClick={() => ubah((x) => { x.posts[i].f.splice(j, 1); })} style={{ position: 'absolute', top: -7, right: -7, width: 24, height: 24, borderRadius: '50%', background: '#a32d2d', color: '#fff', border: `2px solid ${T.card}`, fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>×</div>
                          {p.f.length > 1 && <div style={{ position: 'absolute', bottom: 3, left: 3, display: 'flex', gap: 3 }}>
                            {j > 0 && <span onClick={() => ubah((x) => { const f = x.posts[i].f; [f[j - 1], f[j]] = [f[j], f[j - 1]]; })} style={{ background: 'rgba(0,0,0,.6)', color: '#fff', borderRadius: 3, padding: '1px 5px', cursor: 'pointer', fontSize: 11 }}>◀</span>}
                            {j < p.f.length - 1 && <span onClick={() => ubah((x) => { const f = x.posts[i].f; [f[j + 1], f[j]] = [f[j], f[j + 1]]; })} style={{ background: 'rgba(0,0,0,.6)', color: '#fff', borderRadius: 3, padding: '1px 5px', cursor: 'pointer', fontSize: 11 }}>▶</span>}
                          </div>}
                        </>}
                      </div>
                    ))}
                    {!terkunci && p.f.length < 10 && <button className="no-active" title="Tambah foto" onClick={() => setSheet({ jenis: 'foto', i, sel: [] })} style={{ width: 76, height: 76, borderRadius: 8, border: `2px dashed ${dark ? '#444' : '#ccc'}`, background: 'none', color: T.muted, fontSize: 24, cursor: 'pointer' }}>＋</button>}
                  </div>
                  {!terkunci && !isMobile && <div style={{ fontSize: 11, color: dropKe === i ? '#2e7d32' : T.muted, marginTop: 6, fontWeight: dropKe === i ? 700 : 400 }}>{dropKe === i ? (proses === 'upload' ? 'Mengupload…' : 'Lepaskan untuk menambahkan ke post ini') : 'Seret file foto dari komputer, foto dari galeri, atau foto dari post lain ke sini'}</div>}
                </div>
              );
            })}
            {!kunci && <button className="no-active" style={btnSm()} onClick={() => ubah((x) => { x.posts.push({ t: '', f: [] }); })}>＋ Tambah post ke utas</button>}

            <div style={{ ...card, padding: 12, marginBottom: 10, borderLeft: '4px solid #0a66c2' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <b>💼 Versi LinkedIn</b>
                <button className="no-active" disabled={!!proses} style={btnSm(ed.linkedin?.teks ? undefined : 'primary')} onClick={buatLinkedin}>{proses === 'linkedin' ? 'Menulis… (±20 dtk)' : ed.linkedin?.teks ? '✨ Tulis ulang' : '✨ Buat versi LinkedIn'}</button>
              </div>
              <div style={{ fontSize: 12, color: T.muted, margin: '4px 0 8px' }}>Utas digabung jadi 1 post LinkedIn (nada profesional untuk pembaca B2B) + foto terbaik. Salin teks & unduh foto, lalu posting manual di LinkedIn. 2 baris pertama = yang terlihat sebelum “lihat lainnya”.</div>
              {ed.linkedin?.teks !== undefined && ed.linkedin?.teks !== '' && (
                <>
                  <textarea value={ed.linkedin.teks} onChange={(e) => ubahLi({ teks: e.target.value.slice(0, 3000) })} rows={12} style={ta} />
                  <div style={{ fontSize: 11, color: (ed.linkedin.teks || '').length > 3000 ? '#a32d2d' : T.muted, textAlign: 'right' }}>{(ed.linkedin.teks || '').length}/3000</div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '6px 0' }}>
                    {(ed.linkedin.foto || []).map((fid, k) => galeri[fid] && (
                      <div key={fid} style={{ width: 64, height: 64, borderRadius: 6, overflow: 'hidden', position: 'relative', background: dark ? '#2a2a2a' : '#eee' }}>
                        <img src={img(galeri[fid].url)} alt="" loading="lazy" onClick={() => bukaLihat((ed.linkedin.foto || []).map((x) => galeri[x]), k)} style={{ width: '100%', height: '100%', objectFit: 'cover', cursor: 'zoom-in' }} />
                        <span style={{ position: 'absolute', top: 2, left: 3, fontSize: 9, background: 'rgba(0,0,0,.6)', color: '#fff', padding: '0 4px', borderRadius: 3 }}>{k + 1}</span>
                        <button className="no-active" title="Buang dari LinkedIn" onClick={() => ubahLi({ foto: ed.linkedin.foto.filter((x) => x !== fid) })} style={{ position: 'absolute', top: 2, right: 2, width: 18, height: 18, borderRadius: '50%', border: 'none', background: '#a32d2d', color: '#fff', fontSize: 11, lineHeight: '18px', padding: 0, cursor: 'pointer' }}>×</button>
                      </div>
                    ))}
                    <button className="no-active" title="Tambah foto" onClick={() => setSheet({ jenis: 'foto', i: 'li', sel: [] })} style={{ width: 64, height: 64, borderRadius: 6, border: `2px dashed ${dark ? '#444' : '#ccc'}`, background: 'none', color: T.muted, fontSize: 22, cursor: 'pointer' }}>＋</button>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    {liKotor && <button className="no-active" disabled={!!proses} style={btnSm()} onClick={simpanLinkedin}>{proses === 'linkedin-simpan' ? 'Menyimpan…' : '💾 Simpan'}</button>}
                    <button className="no-active" style={btnSm()} onClick={salinLinkedin}>📋 Salin teks</button>
                    <button className="no-active" disabled={!!proses || !(ed.linkedin.foto || []).length} style={btnSm('primary')} onClick={unduhFotoLinkedin}>{proses === 'linkedin-zip' ? 'Menyiapkan…' : `⬇️ Unduh foto (${(ed.linkedin.foto || []).length})`}</button>
                  </div>
                </>
              )}
            </div>

            <div style={{ marginTop: 14 }}>
              {flags.length ? flags.map((f) => <Flag key={f}>⚠️ {f}</Flag>) : <Flag ok>🔒 Cek privasi lolos: tidak ada nama customer, harga, alamat, atau nomor telepon.</Flag>}
              {flagsGaya.length ? flagsGaya.map((f) => <div key={f} style={{ fontSize: 12, borderRadius: 8, padding: '8px 10px', marginTop: 8, background: dark ? '#3a2a10' : '#FDF3E3', color: dark ? '#f3c77a' : '#a36200', border: `1px solid ${dark ? '#5a4520' : '#f0d9ad'}` }}>✍️ {f}</div>) : <Flag ok>✍️ Gaya & keyword oke: post 1 ada keyword utama, tanpa emoji & kalimat template.</Flag>}
            </div>

            {ed.status === 'terbit' ? (
              <>
                <Flag ok>✅ Terbit {String(ed.terbit_at).slice(0, 16).replace('T', ' ')}{ed.permalink && <> — <a href={ed.permalink} target="_blank" rel="noreferrer">lihat di Threads ↗</a></>}</Flag>
                {ed.jenis === 'edukasi' ? null : ed.cerita_slug ? (
                  <Flag ok>🌐 Tampil di website — <a href={`${SITE_URL}/proyek/${ed.cerita_slug}`} target="_blank" rel="noreferrer">lihat di Proyek ↗</a> · judul & isi bisa diedit di Dashboard website › Cerita Project</Flag>
                ) : (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', marginTop: 10 }}>
                    {ed.website_error && <span style={{ fontSize: 12, color: '#a32d2d' }}>⚠️ {ed.website_error}</span>}
                    <button className="no-active" disabled={!!proses} style={btn('green')} onClick={keWebsite}>{proses === 'website' ? 'Menyalin…' : '🌐 Salin ke website'}</button>
                  </div>
                )}
              </>
            ) : (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end', marginTop: 14 }}>
                <button className="no-active" disabled={!!proses} style={btn('danger')} onClick={tolak}>Tolak</button>
                <button className="no-active" disabled={!!proses || !kotor} style={{ ...btn(), opacity: kotor ? 1 : 0.6 }} onClick={() => simpan()}>{proses === 'simpan' ? 'Menyimpan…' : '💾 Simpan draft'}</button>
                <button className="no-active" disabled={!!proses || postServer} style={btn('green')} onClick={() => setSheet({ jenis: 'post', jadwal: ed.jadwal_at ? keInputLokal(ed.jadwal_at) : '' })}>{sedangPost ? 'Memposting… jangan tutup' : proses === 'jadwal' ? 'Menyimpan jadwal…' : ed.status === 'terjadwal' ? '🗓 Ubah jadwal / Post sekarang' : '✅ Approve & Post / Jadwalkan'}</button>
              </div>
            )}
            {sedangPost && ed.status !== 'terbit' && (() => {
              const pct = progres?.total ? Math.round((progres.selesai / progres.total) * 100) : 0;
              return (
                <div style={{ marginTop: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, color: T.muted, marginBottom: 5 }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{progres?.label || (proses === 'post' && kotor ? 'Menyimpan draft…' : 'Menyiapkan…')}</span>
                    <b style={{ color: T.text }}>{pct}%</b>
                  </div>
                  <div style={{ height: 10, borderRadius: 5, background: dark ? '#2a2a2a' : '#e8e8e8', overflow: 'hidden' }}>
                    <div style={{ width: `${Math.max(pct, 3)}%`, height: '100%', borderRadius: 5, background: '#2e7d32', transition: 'width .6s ease' }} />
                  </div>
                  <div style={{ fontSize: 11, color: T.muted, marginTop: 5 }}>Threads butuh ±5 detik per foto. Jangan tutup halaman ini sampai selesai.</div>
                </div>
              );
            })()}
          </div>
        )}

        {tampilPrev && (
          <div style={{ position: isMobile ? 'static' : 'sticky', top: 12 }}>
            <div style={{ fontSize: 12, color: T.muted, textAlign: 'center', marginBottom: 8 }}>Preview tampilan di Threads</div>
            <div style={{ background: '#fff', color: '#000', borderRadius: 22, border: '8px solid #111', maxWidth: 390, margin: '0 auto', overflow: 'hidden' }}>
              <div style={{ padding: '10px 14px', fontWeight: 700, borderBottom: '1px solid #eee', textAlign: 'center', fontSize: 15 }}>Utas</div>
              {ed.posts.map((p, i) => (
                <div key={i} style={{ display: 'flex', gap: 10, padding: '12px 14px 4px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    <div style={{ width: 34, height: 34, borderRadius: '50%', background: '#013175', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 12, flexShrink: 0 }}>KLF</div>
                    {i < ed.posts.length - 1 && <div style={{ width: 2, background: '#ddd', flex: 1, minHeight: 20, marginTop: 4 }} />}
                  </div>
                  <div style={{ flex: 1, minWidth: 0, paddingBottom: 10 }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>karyalogamfurniture</div>
                    <div style={{ fontSize: 14, lineHeight: 1.45, whiteSpace: 'pre-wrap', wordWrap: 'break-word', marginTop: 2 }}>{p.t}</div>
                    {p.f.length > 0 && (
                      <div style={{ display: 'flex', gap: 6, overflowX: 'auto', marginTop: 8 }}>
                        {p.f.map((id, j) => <img key={id} src={img(galeri[id]?.url)} alt="" onClick={() => bukaLihat(p.f.map((x) => galeri[x]), j)} style={{ cursor: 'zoom-in', width: p.f.length === 1 ? '100%' : 150, height: p.f.length === 1 ? 'auto' : 190, maxHeight: 360, objectFit: 'cover', borderRadius: 10, flexShrink: 0 }} />)}
                      </div>
                    )}
                    <div style={{ color: '#555', fontSize: 16, marginTop: 8, letterSpacing: 10 }}>♡ 💬 🔁 ➤</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      {renderSheet()}
      {renderLihat()}
    </>
  );
}
