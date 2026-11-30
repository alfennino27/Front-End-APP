// Tab "📝 Draft Threads" di menu Marketing: draft utas otomatis dari invoice selesai →
// edit (teks, foto, urutan) → approve → langsung terbit di Threads.
// Backend: KLF-Server-main/routes/marketing/marketing.js (+ utils/marketing/threadsDraft.js,
// threadsPublish.js). Customer disamarkan kecuali toggle "customer setuju".
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { getApiBaseUrl } from '../../Config/APIurl';
import useIsMobile from '../../Utils/useIsMobile';

const MAKS = 500;
const STATUS = {
  baru: ['Draft baru', '#EAF3FB', '#1f6fbf', '#22304d', '#8fb4ff'],
  edit: ['Diedit', '#FDF3E3', '#a36200', '#3a2a10', '#f3c77a'],
  memposting: ['Memposting…', '#EEEDFE', '#5b52c9', '#2d1f4a', '#c4a5ff'],
  gagal: ['Gagal posting', '#FDEEEE', '#a32d2d', '#2a1717', '#f19a9a'],
  terbit: ['Terbit', '#EDF5E1', '#3f6d10', '#16291a', '#9bd16a'],
  tolak: ['Ditolak', '#f2f2f2', '#888', '#2a2a2a', '#aaa'],
};
const GAYA = [['cerita', 'Cerita proyek'], ['edukasi', 'Edukasi material'], ['bts', 'Behind the scene'], ['singkat', 'Singkat (1–2 post)']];
const esc = (s) => String(s || '');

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
  useEffect(() => { onJumlah?.(list.filter((d) => ['baru', 'edit', 'gagal'].includes(d.status)).length); }, [list, onJumlah]);

  const buka = (d) => { setBukaId(d.id); setEd(JSON.parse(JSON.stringify(d))); setKotor(false); setMView('edit'); setPesan(null); window.scrollTo(0, 0); };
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
      const d = await panggil(`/marketing/threads-draft/${ed.id}`, { method: 'PUT', body: JSON.stringify({ posts: ed.posts, setuju_customer: ed.setuju_customer, gaya: ed.gaya }) });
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
  async function posting(abaikan) {
    setSheet(null); setProses('post'); setPesan(null);
    try {
      if (kotor) await simpan(true);
      const d = await panggil(`/marketing/threads-draft/${ed.id}/post`, { method: 'POST', body: JSON.stringify({ abaikan_peringatan: abaikan }) });
      ganti(d);
      setPesan({ ok: true, t: '✅ Utas sudah terbit di Threads' });
    } catch (e) {
      setPesan({ ok: false, t: e.message });
      try { const l = await panggil('/marketing/threads-draft'); setList(l); const x = l.find((y) => y.id === ed.id); if (x) setEd(x); } catch { /* abaikan */ }
    }
    setProses(null);
  }
  async function uploadFoto(files) {
    if (!files?.length) return;
    setProses('upload');
    try {
      const fd = new FormData();
      [...files].forEach((f) => fd.append('files', f));
      const j = await panggil(`/marketing/threads-draft/${ed.id}/foto`, { method: 'POST', body: fd });
      setEd((x) => ({ ...x, galeri: j.draft.galeri }));
      setSheet((s) => (s ? { ...s, sel: [...(s.sel || []), ...j.baru.map((f) => f.id)] } : s));
    } catch (e) { alert(e.message); }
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
  async function bukaPilihInvoice(q = '') {
    setSheet({ jenis: 'invoice', q, rows: null });
    try { const rows = await panggil(`/marketing/threads-draft/invoice-selesai?q=${encodeURIComponent(q)}`); setSheet((s) => (s?.jenis === 'invoice' ? { ...s, rows } : s)); } catch (e) { setSheet((s) => ({ ...s, rows: [], err: e.message })); }
  }

  const galeri = useMemo(() => Object.fromEntries((ed?.galeri || []).map((f) => [f.id, f])), [ed]);
  const flags = useMemo(() => (ed ? cekPrivasi(ed.posts, ed.setuju_customer, ed.nama_terlarang) : []), [ed]);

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

  const renderSheet = () => {
    if (!sheet) return null;
    if (sheet.jenis === 'foto') {
      const dipakai = new Set(ed.posts.flatMap((p) => p.f));
      const sel = sheet.sel || [];
      return Sheet({ children: <>
          <div style={{ fontSize: 18, fontWeight: 800 }}>Pilih foto untuk post {sheet.i + 1}</div>
          <div style={{ fontSize: 12, color: T.muted, margin: '4px 0 12px' }}>Dari foto item, progres per category, Barang Jadi & foto WhatsApp invoice ini. Bisa juga upload baru.</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(105px,1fr))', gap: 8 }}>
            {(ed.galeri || []).map((f) => {
              const on = sel.includes(f.id);
              return (
                <div key={f.id} onClick={() => setSheet({ ...sheet, sel: on ? sel.filter((x) => x !== f.id) : [...sel, f.id] })} style={{ aspectRatio: '1/1', borderRadius: 8, position: 'relative', cursor: 'pointer', overflow: 'hidden', border: `3px solid ${on ? '#2e7d32' : 'transparent'}`, background: dark ? '#2a2a2a' : '#eee' }}>
                  <img src={img(f.url)} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  <span style={{ position: 'absolute', top: 4, left: 4, fontSize: 9, background: 'rgba(0,0,0,.6)', color: '#fff', padding: '1px 5px', borderRadius: 4, maxWidth: '85%', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{f.sumber}{dipakai.has(f.id) ? ' · dipakai' : ''}</span>
                  {on && <span style={{ position: 'absolute', top: 4, right: 4, width: 20, height: 20, borderRadius: '50%', background: '#2e7d32', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12 }}>✓</span>}
                  <span title={f.label} style={{ position: 'absolute', bottom: 0, left: 0, right: 0, fontSize: 9, background: 'linear-gradient(transparent,rgba(0,0,0,.7))', color: '#fff', padding: '10px 4px 3px', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{f.label}</span>
                </div>
              );
            })}
            <label style={{ aspectRatio: '1/1', borderRadius: 8, border: `2px dashed ${dark ? '#444' : '#ccc'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: T.muted, cursor: 'pointer', fontSize: 13, textAlign: 'center' }}>
              {proses === 'upload' ? 'Mengupload…' : '⬆️ Upload'}
              <input type="file" accept="image/*" multiple hidden onChange={(e) => uploadFoto(e.target.files)} />
            </label>
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 14 }}>
            <button className="no-active" style={btn()} onClick={() => setSheet(null)}>Batal</button>
            <button className="no-active" style={btn('primary')} onClick={() => { ubah((x) => { x.posts[sheet.i].f = [...x.posts[sheet.i].f, ...sel.filter((id) => !x.posts[sheet.i].f.includes(id))].slice(0, 10); }); setSheet(null); }}>Tambahkan {sel.length || ''} foto</button>
          </div>
        </> });
    }
    if (sheet.jenis === 'post') {
      const lebih = ed.posts.findIndex((p) => esc(p.t).length > MAKS);
      const kosong = ed.posts.findIndex((p) => !esc(p.t).trim());
      const blok = lebih >= 0 || kosong >= 0;
      return Sheet({ children: <>
          <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 8 }}>Posting ke Threads?</div>
          <div style={{ fontSize: 13, color: T.muted }}>Utas {ed.posts.length} post · {ed.posts.reduce((s, p) => s + p.f.length, 0)} foto akan langsung terbit di akun Threads KLF. Post yang sudah terbit tidak bisa diedit dari ERP. Proses ±10–60 detik.</div>
          {lebih >= 0 && <Flag>⛔ Post {lebih + 1} lebih dari {MAKS} karakter — perpendek dulu.</Flag>}
          {kosong >= 0 && <Flag>⛔ Post {kosong + 1} masih kosong.</Flag>}
          {flags.map((f) => <Flag key={f}>⚠️ {f}</Flag>)}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 14, flexWrap: 'wrap' }}>
            <button className="no-active" style={btn()} onClick={() => setSheet(null)}>Batal</button>
            <button className="no-active" disabled={blok} style={{ ...btn('green'), opacity: blok ? 0.5 : 1 }} onClick={() => posting(flags.length > 0)}>{flags.length ? 'Tetap posting' : '✅ Posting sekarang'}</button>
          </div>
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
    const grup = { menunggu: ['baru', 'edit', 'gagal', 'memposting'], terbit: ['terbit'], tolak: ['tolak'] };
    const n = (k) => (k === 'semua' ? list.length : list.filter((d) => grup[k].includes(d.status)).length);
    const tampil = list.filter((d) => filter === 'semua' || grup[filter].includes(d.status));
    return (
      <>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
          <div style={{ display: 'inline-flex', border: T.border, borderRadius: 8, overflow: 'hidden' }}>
            {[['menunggu', 'Menunggu'], ['terbit', 'Terbit'], ['tolak', 'Ditolak'], ['semua', 'Semua']].map(([k, l]) => (
              <button key={k} className="no-active" onClick={() => setFilter(k)} style={{ border: 'none', background: filter === k ? '#013175' : T.card, color: filter === k ? '#fff' : T.muted, padding: '7px 12px', fontSize: 12, cursor: 'pointer', fontWeight: filter === k ? 600 : 400 }}>{l} ({n(k)})</button>
            ))}
          </div>
          <button className="no-active" style={btnSm()} onClick={() => bukaPilihInvoice('')}>＋ Buat dari invoice</button>
        </div>
        <div style={{ fontSize: 12, color: T.muted, marginBottom: 12 }}>Draft dibuat otomatis saat semua item satu invoice selesai (Completed). Customer otomatis disamarkan.</div>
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
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}><Pill s={d.status} /><span style={{ fontSize: 11, color: T.muted }}>{d.kode_invoice}</span></div>
                          <div style={{ fontWeight: 700, lineHeight: 1.35, margin: '4px 0', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{esc(d.posts[0]?.t).split('\n')[0]}</div>
                          <div style={{ fontSize: 12, color: T.muted }}>🧾 {d.ringkas}</div>
                          <div style={{ fontSize: 12, color: T.muted, marginTop: 4, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            <span>🧵 {d.posts.length} post</span>
                            {d.status === 'terbit' ? <span>{d.statistik ? `👁 ${d.statistik.views.toLocaleString('id-ID')} views · ER ${String(d.statistik.er).replace('.', ',')}%` : 'statistik muncul setelah sync harian'} · terbit {String(d.terbit_at).slice(0, 10)}</span>
                              : d.status === 'tolak' ? <span>{d.alasan_tolak || ''}</span>
                                : d.status === 'gagal' ? <span style={{ color: '#a32d2d' }}>⚠️ {String(d.error || '').slice(0, 80)}</span>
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
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}><Pill s={ed.status} /><span style={{ fontSize: 12, color: T.muted }}>{ed.kode_invoice} · {ed.ringkas}</span>{kotor && <span style={{ fontSize: 11, color: '#a36200' }}>● belum disimpan</span>}</div>
      </div>
      {isMobile && (
        <div style={{ display: 'inline-flex', border: T.border, borderRadius: 8, overflow: 'hidden', marginBottom: 12 }}>
          {[['edit', '✏️ Edit'], ['prev', '👁 Preview']].map(([k, l]) => <button key={k} className="no-active" onClick={() => setMView(k)} style={{ border: 'none', background: mView === k ? '#013175' : T.card, color: mView === k ? '#fff' : T.muted, padding: '8px 16px', fontSize: 13, cursor: 'pointer' }}>{l}</button>)}
        </div>
      )}
      {pesan && <Flag ok={pesan.ok}>{pesan.t}</Flag>}
      {ed.status === 'gagal' && ed.error && <Flag>⚠️ Posting gagal: {ed.error}. Post yang sudah terbit tidak akan diposting ulang — perbaiki lalu klik Approve & Post lagi.</Flag>}

      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(0,1.25fr) minmax(0,1fr)', gap: 16, alignItems: 'start', marginTop: 10 }}>
        {tampilEdit && (
          <div>
            <details open={!isMobile} style={{ ...card, padding: 0, marginBottom: 12 }}>
              <summary style={{ padding: '12px 14px', fontWeight: 700, cursor: 'pointer' }}>📚 Bahan cerita (dibaca AI)</summary>
              <div style={{ padding: '0 14px 14px', fontSize: 13, lineHeight: 1.6 }}>
                {ed.sumber?.wa?.length > 0 && <><div style={{ fontSize: 12, color: T.muted }}>Ringkasan chat WhatsApp</div>{ed.sumber.wa.map((x) => <div key={x} style={{ padding: '6px 0', borderBottom: `1px solid ${T.row}` }}>💬 {x}</div>)}</>}
                <div style={{ fontSize: 12, color: T.muted, marginTop: 8 }}>Item invoice</div>
                {(ed.sumber?.item || []).map((x) => <div key={x} style={{ padding: '6px 0', borderBottom: `1px solid ${T.row}` }}>🪑 {x}</div>)}
                <div style={{ fontSize: 12, color: T.muted, marginTop: 8 }}>Produksi</div>
                {(ed.sumber?.prod || []).map((x) => <div key={x} style={{ padding: '6px 0', borderBottom: `1px solid ${T.row}` }}>🛠️ {x}</div>)}
              </div>
            </details>

            <div style={{ ...card, padding: '10px 14px', display: 'flex', gap: 12, alignItems: 'center', marginBottom: 12 }}>
              <div onClick={() => !kunci && ubah((x) => { x.setuju_customer = !x.setuju_customer; })} style={{ width: 44, height: 26, borderRadius: 13, background: ed.setuju_customer ? '#2e7d32' : '#bbb', position: 'relative', cursor: kunci ? 'default' : 'pointer', flexShrink: 0 }}>
                <div style={{ position: 'absolute', top: 3, left: ed.setuju_customer ? 21 : 3, width: 20, height: 20, borderRadius: '50%', background: '#fff', transition: '.2s' }} />
              </div>
              <div><b>Customer setuju namanya disebut</b><div style={{ fontSize: 12, color: T.muted }}>{ed.setuju_customer ? 'Nama customer boleh tampil.' : 'Mati = customer disamarkan. Harga, alamat & nomor WA tidak pernah ditampilkan.'}</div></div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', margin: '16px 0 10px' }}>
              <b>🧵 Utas — {ed.posts.length} post · {totalFoto} foto</b>
              {!kunci && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <select value={ed.gaya || 'cerita'} onChange={(e) => ubah((x) => { x.gaya = e.target.value; })} style={{ ...btnSm(), fontWeight: 400 }}>
                    {GAYA.map(([k, l]) => <option key={k} value={k}>Gaya: {l}</option>)}
                  </select>
                  <button className="no-active" disabled={!!proses} style={btnSm()} onClick={tulisUlang}>{proses === 'ulang' ? 'Menulis… (±20 dtk)' : '✨ Tulis ulang'}</button>
                </div>
              )}
            </div>

            {ed.posts.map((p, i) => {
              const terkunci = kunci || !!p.threads_id;
              return (
                <div key={i} style={{ ...card, padding: 12, marginBottom: 10 }}>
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
                  <div style={{ fontSize: 11, textAlign: 'right', marginTop: 2, color: esc(p.t).length > MAKS ? '#a32d2d' : T.muted, fontWeight: esc(p.t).length > MAKS ? 700 : 400 }}>{esc(p.t).length}/{MAKS}</div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                    {p.f.map((id, j) => (
                      <div key={id} style={{ width: 76, height: 76, borderRadius: 8, position: 'relative', flexShrink: 0, background: dark ? '#2a2a2a' : '#eee' }}>
                        <img src={img(galeri[id]?.url)} alt="" title={galeri[id]?.label} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 8 }} />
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
                </div>
              );
            })}
            {!kunci && <button className="no-active" style={btnSm()} onClick={() => ubah((x) => { x.posts.push({ t: '', f: [] }); })}>＋ Tambah post ke utas</button>}

            <div style={{ marginTop: 14 }}>
              {flags.length ? flags.map((f) => <Flag key={f}>⚠️ {f}</Flag>) : <Flag ok>🔒 Cek privasi lolos: tidak ada nama customer, harga, alamat, atau nomor telepon.</Flag>}
            </div>

            {ed.status === 'terbit' ? (
              <Flag ok>✅ Terbit {String(ed.terbit_at).slice(0, 16).replace('T', ' ')}{ed.permalink && <> — <a href={ed.permalink} target="_blank" rel="noreferrer">lihat di Threads ↗</a></>}</Flag>
            ) : (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end', marginTop: 14 }}>
                <button className="no-active" disabled={!!proses} style={btn('danger')} onClick={tolak}>Tolak</button>
                <button className="no-active" disabled={!!proses || !kotor} style={{ ...btn(), opacity: kotor ? 1 : 0.6 }} onClick={() => simpan()}>{proses === 'simpan' ? 'Menyimpan…' : '💾 Simpan draft'}</button>
                <button className="no-active" disabled={!!proses} style={btn('green')} onClick={() => setSheet({ jenis: 'post' })}>{proses === 'post' ? 'Memposting… jangan tutup' : '✅ Approve & Post ke Threads'}</button>
              </div>
            )}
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
                        {p.f.map((id) => <img key={id} src={img(galeri[id]?.url)} alt="" style={{ width: p.f.length === 1 ? '100%' : 150, height: p.f.length === 1 ? 'auto' : 190, maxHeight: 360, objectFit: 'cover', borderRadius: 10, flexShrink: 0 }} />)}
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
    </>
  );
}
