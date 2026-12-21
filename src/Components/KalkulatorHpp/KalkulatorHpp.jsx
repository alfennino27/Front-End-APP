import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { message, Image, Popconfirm } from 'antd';
import { getApiBaseUrl } from '../../Config/APIurl';
import { useTheme } from '../../ThemeContext';
import { getImageUrl } from '../../Utils/image';
import useIsMobile from '../../Utils/useIsMobile';

/**
 * Kalkulator HPP (/kalkulator-hpp, /kalkulator-hpp/:id, /kalkulator-hpp/baru?quoteId=&idx=).
 * Barang → AI memahami konstruksi → per kategori: rumus (server), histori SPK mirip, usulan AI,
 * koreksi owner → HPP → % margin → harga jual → Quote.
 * Backend: KLF-Server-main/routes/kalkulatorHpp/kalkulatorHpp.js (semua hitungan di server).
 * Menu & izin: User Management → "Kalkulator HPP". Spek: docs/specs/2026-12-22-kalkulator-hpp-design.md
 */

const KATEGORI = ['Besi', 'Kayu', 'Jok', 'Rotan', 'Finishing', 'Marmer', 'Kaca', 'Fiber', 'Veneer'];
const BERUMUS = ['Besi', 'Kayu', 'Finishing'];
const rp = (n) => `Rp ${Math.round(Number(n) || 0).toLocaleString('id-ID')}`;
const ribuan = (v) => { const n = String(v ?? '').replace(/\D/g, ''); return n ? Number(n).toLocaleString('id-ID') : ''; };
const angka = (v) => Number(String(v ?? '').replace(/\D/g, '')) || 0;
const desimal = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const LABEL_SUMBER = { koreksi: 'koreksi Anda', ai: 'usulan AI', rumus: 'rumus', histori: 'median histori' };
const LABEL_STATUS = { draf: 'Draf', final: 'Final', quote: 'Sudah di Quote' };

const BENTUK_KAYU = { balok: ['p', 'l', 't'], silinder: ['d', 'tinggi'], pipa: ['d', 'tebalDinding', 'tinggi'], frustum: ['dAtas', 'dBawah', 'tinggi'], frustum_kotak: ['aAtas', 'bAtas', 'aBawah', 'bBawah', 'tinggi'], fluted: ['dCore', 'tebalDinding', 'tinggi', 'lebarKayu', 'tebalKayu', 'gap'] };
const LABEL_DIM = { p: 'P', l: 'L', t: 'T', d: 'Ø', tinggi: 'Tinggi', tebalDinding: 'Tebal dinding', dAtas: 'Ø atas', dBawah: 'Ø bawah', aAtas: 'a atas', bAtas: 'b atas', aBawah: 'a bawah', bBawah: 'b bawah', dCore: 'Ø core', lebarKayu: 'Lebar kayu', tebalKayu: 'Tebal kayu', gap: 'Gap', panjang: 'Panjang', a: 'a', b: 'b', qty: 'Qty' };

const LABEL_PARAM = {
  Besi: { faktor: 'Faktor (harga bahan × habis × faktor)', panjangBatang: 'Panjang 1 batang (cm)', ekorBending: 'Ekor bending per potong (cm)', sisaMepet: 'Sisa dianggap mepet (cm)', minPotongMepet: 'Aturan mepet berlaku mulai … potong' },
  Kayu: { waste: 'Waste (0,2 = 20%)', rateMeja: 'Rate meja default (Rp/m³)', rateMejaMin: 'Rate meja minimum', rateMejaMaks: 'Rate meja maksimum', rateKursi: 'Rate kursi makan/bar (Rp/m³)' },
  Finishing: { tarifNC: 'Tarif NC (Rp/m²)', tarifPU: 'Tarif PU (Rp/m²)', faktorLurus: 'Faktor kaki lurus', faktorDefault: 'Faktor default', faktorRumit: 'Faktor rumit/ukir/fluted' },
};

function useTh() {
  const { globalTheme } = useTheme();
  const dark = globalTheme !== 'light';
  return {
    dark,
    text: dark ? '#fff' : '#111', muted: dark ? '#9aa3b2' : '#667085', border: dark ? '#313a51' : '#e4e7ec',
    card: dark ? '#1e1e2d' : '#fff', bg: dark ? '#151521' : '#f8fafc', input: dark ? '#151521' : '#fff',
    accent: '#3b5bdb', soft: dark ? '#252a3d' : '#eef2ff', warn: dark ? '#3a2e12' : '#fff7e6', ok: dark ? '#12301f' : '#ecfdf3',
  };
}

const KalkulatorHpp = () => {
  const baseUrl = getApiBaseUrl();
  const th = useTh();
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const { id: routeId } = useParams();

  const [akses, setAkses] = useState(null);
  const [tab, setTab] = useState('hitungan');
  const [list, setList] = useState([]);
  const [cari, setCari] = useState('');
  const [doc, setDoc] = useState(null);
  const [bahan, setBahan] = useState([]);
  const [busy, setBusy] = useState('');
  const [baru, setBaru] = useState(null); // form barang baru

  const s = useMemo(() => ({
    card: { background: th.card, border: `1px solid ${th.border}`, borderRadius: 12, padding: isMobile ? 12 : 16, marginBottom: 12, color: th.text },
    input: { background: th.input, color: th.text, border: `1px solid ${th.border}`, borderRadius: 8, padding: '8px 10px', fontSize: 15, width: '100%' },
    btn: { background: th.accent, color: '#fff', border: 'none', borderRadius: 8, padding: '10px 14px', fontSize: 15, fontWeight: 600, cursor: 'pointer' },
    ghost: { background: 'transparent', color: th.text, border: `1px solid ${th.border}`, borderRadius: 8, padding: '9px 12px', fontSize: 14, cursor: 'pointer' },
    label: { fontSize: 12, color: th.muted, marginBottom: 2, display: 'block' },
    chip: (aktif) => ({ padding: '7px 12px', borderRadius: 18, border: `1px solid ${aktif ? th.accent : th.border}`, background: aktif ? th.accent : 'transparent', color: aktif ? '#fff' : th.text, fontSize: 14, cursor: 'pointer' }),
  }), [th, isMobile]);

  const api = async (path, opt = {}) => {
    const r = await fetch(`${baseUrl}${path}`, opt.body && !(opt.body instanceof FormData)
      ? { ...opt, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(opt.body) } : opt);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.message || `Gagal (${r.status})`);
    return d;
  };

  useEffect(() => { api('/kalkulator-hpp/akses').then((d) => setAkses(!!d.akses)).catch(() => setAkses(false)); }, []);
  useEffect(() => { if (akses) api('/kalkulator-hpp/harga-bahan').then(setBahan).catch(() => {}); }, [akses, tab]);

  const muatList = () => api(`/kalkulator-hpp/list${cari ? `?q=${encodeURIComponent(cari)}` : ''}`).then(setList).catch((e) => message.error(e.message));
  useEffect(() => { if (akses && !routeId) muatList(); }, [akses, routeId]);

  // Buka detail / form baru dari Quote
  useEffect(() => {
    if (!akses || !routeId) { setDoc(null); return; }
    if (routeId === 'baru') {
      const qs = new URLSearchParams(window.location.search);
      const quoteId = qs.get('quoteId'); const idx = Number(qs.get('idx') || 0);
      const kosong = { judul: '', jenisProduk: '', deskripsi: '', ukuran: '', bahan: '', qty: 1, files: [], fotoUrl: [], quoteRef: null };
      if (!quoteId) { setBaru(kosong); return; }
      api(`/quotation/${quoteId}`).then((q) => {
        const it = (q.items || [])[idx] || {};
        setBaru({ ...kosong, judul: it.judul || '', deskripsi: it.details || '', qty: it.qty || 1, fotoUrl: it.images || [], quoteRef: { quoteId, idx }, quoteLabel: `${q.kodeInvoice || ''} · ${q.customer || ''} · item #${idx + 1}` });
      }).catch(() => setBaru(kosong));
      return;
    }
    api(`/kalkulator-hpp/${routeId}`).then(setDoc).catch((e) => { message.error(e.message); navigate('/kalkulator-hpp'); });
  }, [akses, routeId]);

  // ---------- autosave (debounce) — server menghitung ulang rumus/final/HPP ----------
  const kotor = useRef(false);
  const timer = useRef(null);
  const ubah = (fn) => { kotor.current = true; setDoc((d) => (d ? fn(d) : d)); };
  const payload = (d) => ({
    judul: d.judul, jenisProduk: d.jenisProduk, deskripsi: d.deskripsi, ukuran: d.ukuran, bahan: d.bahan, qty: d.qty,
    persen: d.persen, modeHarga: d.modeHarga, hargaJualManual: d.hargaJualManual, lain: d.lain, status: d.status,
    analisa: d.analisa ? { ringkasan: d.analisa.ringkasan, jenisProduk: d.analisa.jenisProduk, ukuranUtama: d.analisa.ukuranUtama } : undefined,
    kategori: (d.kategori || []).map((k) => ({ nama: k.nama, konstruksi: k.konstruksi, komponen: k.komponen, opsi: k.opsi, koreksi: k.koreksi || null })),
  });
  const gabungHitungan = (res) => setDoc((cur) => (cur ? {
    ...cur, hpp: res.hpp, hargaJualHitung: res.hargaJualHitung, hargaJual: res.hargaJual, marginAktual: res.marginAktual, updated_at: res.updated_at,
    kategori: (cur.kategori || []).map((k) => { const x = (res.kategori || []).find((y) => y.nama === k.nama); return x ? { ...k, rumus: x.rumus, final: x.final, sumberFinal: x.sumberFinal } : k; }),
  } : cur));
  const docRef = useRef(doc); docRef.current = doc;
  const simpanSekarang = async () => {
    clearTimeout(timer.current);
    if (!kotor.current || !docRef.current) return;
    kotor.current = false;
    try { gabungHitungan(await api(`/kalkulator-hpp/${docRef.current.id}`, { method: 'PUT', body: payload(docRef.current) })); }
    catch (e) { kotor.current = true; message.error(`Gagal simpan: ${e.message}`); }
  };
  useEffect(() => {
    if (!kotor.current || !doc) return undefined;
    clearTimeout(timer.current);
    timer.current = setTimeout(simpanSekarang, 900);
    return () => clearTimeout(timer.current);
  }, [doc]);

  const aksi = async (nama, path, body) => {
    await simpanSekarang();
    setBusy(nama);
    try { setDoc(await api(`/kalkulator-hpp/${doc.id}${path}`, { method: 'POST', body: body || {} })); return true; } catch (e) { message.error(e.message); return false; } finally { setBusy(''); }
  };

  // ---------- buat baru ----------
  const buat = async () => {
    if (!baru.judul.trim() && !baru.deskripsi.trim() && !baru.files.length && !baru.fotoUrl.length) { message.warning('Isi judul/deskripsi atau foto dulu'); return; }
    setBusy('buat');
    try {
      const fd = new FormData();
      ['judul', 'jenisProduk', 'deskripsi', 'ukuran', 'bahan', 'qty'].forEach((k) => fd.append(k, baru[k] ?? ''));
      fd.append('fotoUrl', JSON.stringify(baru.fotoUrl || []));
      if (baru.quoteRef) fd.append('quoteRef', JSON.stringify(baru.quoteRef));
      baru.files.forEach((f) => fd.append('foto', f));
      const d = await api('/kalkulator-hpp/create', { method: 'POST', body: fd });
      setBaru(null);
      navigate(`/kalkulator-hpp/${d.id}`, { replace: routeId === 'baru' });
      setDoc(d);
      setBusy('analisa');
      try { setDoc(await api(`/kalkulator-hpp/${d.id}/analisa`, { method: 'POST', body: {} })); } catch (e) { message.error(`Analisa AI gagal: ${e.message}`); }
    } catch (e) { message.error(e.message); } finally { setBusy(''); }
  };

  const pasteFoto = (e) => {
    const files = [...(e.clipboardData?.items || [])].filter((i) => i.type.startsWith('image/')).map((i) => i.getAsFile()).filter(Boolean);
    if (files.length) setBaru((b) => ({ ...b, files: [...b.files, ...files] }));
  };

  if (akses === false) return <div style={{ padding: 24, color: th.text }}>Tidak punya akses Kalkulator HPP. Minta owner mencentang "Kalkulator HPP" di User Management.</div>;
  if (akses === null) return <div style={{ padding: 24, color: th.muted }}>Memuat…</div>;

  const wrap = { maxWidth: 960, margin: '0 auto', padding: isMobile ? '12px 10px 120px' : '20px 16px 120px', color: th.text };

  // ===================== FORM BARU =====================
  if (baru) {
    return (
      <div style={wrap}>
        <button style={s.ghost} onClick={() => { setBaru(null); if (routeId === 'baru') navigate('/kalkulator-hpp'); }}>← Kembali</button>
        <h4 style={{ margin: '12px 0 4px' }}>Hitung barang baru</h4>
        {baru.quoteLabel && <div style={{ fontSize: 13, color: th.muted, marginBottom: 8 }}>Dari Quote: {baru.quoteLabel}</div>}
        <div style={s.card} onPaste={pasteFoto}>
          <label style={s.label}>Foto / gambar (bisa beberapa, atau tempel dengan Cmd/Ctrl+V)</label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
            {baru.fotoUrl.map((u) => (
              <div key={u} style={{ position: 'relative' }}>
                <img src={getImageUrl(u)} alt="" style={{ width: 84, height: 84, objectFit: 'cover', borderRadius: 8 }} />
                <button style={{ position: 'absolute', top: 2, right: 2, ...s.ghost, padding: '0 6px', background: '#000a', color: '#fff' }} onClick={() => setBaru((b) => ({ ...b, fotoUrl: b.fotoUrl.filter((x) => x !== u) }))}>×</button>
              </div>
            ))}
            {baru.files.map((f, i) => (
              <div key={`${f.name}-${i}`} style={{ position: 'relative' }}>
                <img src={URL.createObjectURL(f)} alt="" style={{ width: 84, height: 84, objectFit: 'cover', borderRadius: 8 }} />
                <button style={{ position: 'absolute', top: 2, right: 2, ...s.ghost, padding: '0 6px', background: '#000a', color: '#fff' }} onClick={() => setBaru((b) => ({ ...b, files: b.files.filter((_, j) => j !== i) }))}>×</button>
              </div>
            ))}
            <label style={{ ...s.ghost, width: 84, height: 84, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28 }}>
              +<input type="file" accept="image/*,.heic,.heif" multiple hidden onChange={(e) => { const fs = [...(e.target.files || [])]; setBaru((b) => ({ ...b, files: [...b.files, ...fs] })); e.target.value = ''; }} />
            </label>
          </div>
          <Field s={s} label="Judul barang"><input style={s.input} value={baru.judul} onChange={(e) => setBaru({ ...baru, judul: e.target.value })} placeholder="mis. Meja makan marmer kaki besi" /></Field>
          <Field s={s} label="Deskripsi (permintaan customer, model, detail)"><textarea style={{ ...s.input, minHeight: 110 }} value={baru.deskripsi} onChange={(e) => setBaru({ ...baru, deskripsi: e.target.value })} /></Field>
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : '2fr 2fr 1fr', gap: 8 }}>
            <Field s={s} label="Ukuran"><input style={s.input} value={baru.ukuran} onChange={(e) => setBaru({ ...baru, ukuran: e.target.value })} placeholder="180×90×75 cm" /></Field>
            <Field s={s} label="Bahan"><input style={s.input} value={baru.bahan} onChange={(e) => setBaru({ ...baru, bahan: e.target.value })} placeholder="besi hollow, marmer…" /></Field>
            <Field s={s} label="Qty"><input style={s.input} inputMode="numeric" value={baru.qty} onChange={(e) => setBaru({ ...baru, qty: e.target.value.replace(/\D/g, '') })} /></Field>
          </div>
          <button style={{ ...s.btn, width: '100%', marginTop: 8 }} disabled={!!busy} onClick={buat}>{busy ? 'Memproses…' : 'Buat & minta AI memahami barang'}</button>
        </div>
      </div>
    );
  }

  // ===================== DETAIL =====================
  if (routeId && doc) return <Detail {...{ doc, ubah, aksi, busy, s, th, isMobile, wrap, bahan, navigate, api, simpanSekarang, setDoc }} />;
  if (routeId) return <div style={{ padding: 24, color: th.muted }}>Memuat…</div>;

  // ===================== DAFTAR =====================
  return (
    <div style={wrap}>
      <h4 style={{ marginBottom: 2 }}>Kalkulator HPP</h4>
      <div style={{ fontSize: 13, color: th.muted, marginBottom: 12 }}>Foto + deskripsi → AI memahami konstruksi → HPP per kategori (rumus, histori SPK, usulan AI, koreksi Anda) → harga jual → Quote.</div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        {[['hitungan', 'Hitungan'], ['harga', 'Repo Harga Bahan'], ['rumus', 'Rumus']].map(([k, l]) => <button key={k} style={s.chip(tab === k)} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === 'harga' && <DaftarHarga {...{ s, th, api, bahan, setBahan, isMobile }} />}
      {tab === 'rumus' && <RumusParam {...{ s, th, api }} />}
      {tab === 'hitungan' && (
        <>
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <input style={s.input} placeholder="Cari judul / deskripsi…" value={cari} onChange={(e) => setCari(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && muatList()} />
            <button style={{ ...s.btn, whiteSpace: 'nowrap' }} onClick={() => setBaru({ judul: '', jenisProduk: '', deskripsi: '', ukuran: '', bahan: '', qty: 1, files: [], fotoUrl: [], quoteRef: null })}>+ Barang</button>
          </div>
          {!list.length && <div style={{ color: th.muted, padding: 16 }}>Belum ada hitungan.</div>}
          {list.map((r) => (
            <div key={r.id} style={{ ...s.card, display: 'flex', gap: 12, cursor: 'pointer', alignItems: 'center' }} onClick={() => navigate(`/kalkulator-hpp/${r.id}`)}>
              {r.foto && r.foto[0] ? <img src={getImageUrl(r.foto[0])} alt="" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8, flexShrink: 0 }} /> : <div style={{ width: 64, height: 64, borderRadius: 8, background: th.soft, flexShrink: 0 }} />}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.judul}</div>
                <div style={{ fontSize: 12, color: th.muted }}>{(r.kategori || []).map((k) => k.nama).join(' · ') || 'belum dianalisa'} · qty {r.qty}</div>
                <div style={{ fontSize: 12, color: th.muted }}>{LABEL_STATUS[r.status] || r.status} · {String(r.updated_at || '').slice(0, 10)}</div>
              </div>
              <div style={{ textAlign: 'right', fontSize: 13 }}>
                <div>HPP <b>{rp(r.hpp)}</b></div>
                {r.hargaJual > 0 && <div style={{ color: th.muted }}>Jual {rp(r.hargaJual)}</div>}
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
};

const Field = ({ s, label, children, style }) => (<div style={{ marginBottom: 8, ...style }}><label style={s.label}>{label}</label>{children}</div>);

// ======================================================================
function Detail({ doc, ubah, aksi, busy, s, th, isMobile, wrap, bahan, navigate, api, simpanSekarang, setDoc }) {
  const [bukaData, setBukaData] = useState(false);
  const [koreksiPaham, setKoreksiPaham] = useState('');
  const [tambahKat, setTambahKat] = useState(false);
  const [pilihQuote, setPilihQuote] = useState(null); // daftar quote untuk "tambah ke quote"
  const setKat = (nama, fn) => ubah((d) => ({ ...d, kategori: d.kategori.map((k) => (k.nama === nama ? fn(k) : k)) }));
  const a = doc.analisa;

  const tambahFoto = async (files) => {
    if (!files.length) return;
    await simpanSekarang();
    const fd = new FormData(); files.forEach((f) => fd.append('foto', f));
    try { setDoc(await api(`/kalkulator-hpp/${doc.id}/foto`, { method: 'POST', body: fd })); } catch (e) { message.error(e.message); }
  };

  const keQuote = async (url) => { await simpanSekarang(); navigate(url); };
  const bukaPilihQuote = async () => {
    try {
      const arr = await api('/quotation/get');
      setPilihQuote((Array.isArray(arr) ? arr : []).filter((q) => q.status !== 'deal' && !q.invoiceId).slice(0, 80));
    } catch (e) { message.error(e.message); }
  };

  return (
    <div style={wrap}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}>
        <button style={s.ghost} onClick={async () => { await simpanSekarang(); navigate('/kalkulator-hpp'); }}>← Daftar</button>
        <div style={{ flex: 1, fontWeight: 700, fontSize: 18, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{doc.judul}</div>
        <select style={{ ...s.input, width: 'auto' }} value={doc.status || 'draf'} onChange={(e) => ubah((d) => ({ ...d, status: e.target.value }))}>
          {Object.entries(LABEL_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>

      {/* Foto + data barang */}
      <div style={s.card}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Image.PreviewGroup>
            {(doc.foto || []).map((u) => <Image key={u} src={getImageUrl(u)} width={isMobile ? 72 : 96} height={isMobile ? 72 : 96} style={{ objectFit: 'cover', borderRadius: 8 }} />)}
          </Image.PreviewGroup>
          <label style={{ ...s.ghost, width: isMobile ? 72 : 96, height: isMobile ? 72 : 96, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 26 }}>
            +<input type="file" accept="image/*,.heic,.heif" multiple hidden onChange={(e) => { tambahFoto([...(e.target.files || [])]); e.target.value = ''; }} />
          </label>
        </div>
        <button style={{ ...s.ghost, width: '100%', marginTop: 10, textAlign: 'left' }} onClick={() => setBukaData(!bukaData)}>{bukaData ? '▾' : '▸'} Data barang (judul, deskripsi, ukuran, bahan, qty {doc.qty})</button>
        {bukaData && (
          <div style={{ marginTop: 10 }}>
            <Field s={s} label="Judul"><input style={s.input} value={doc.judul || ''} onChange={(e) => ubah((d) => ({ ...d, judul: e.target.value }))} /></Field>
            <Field s={s} label="Deskripsi"><textarea style={{ ...s.input, minHeight: 90 }} value={doc.deskripsi || ''} onChange={(e) => ubah((d) => ({ ...d, deskripsi: e.target.value }))} /></Field>
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : '2fr 2fr 1fr', gap: 8 }}>
              <Field s={s} label="Ukuran"><input style={s.input} value={doc.ukuran || ''} onChange={(e) => ubah((d) => ({ ...d, ukuran: e.target.value }))} /></Field>
              <Field s={s} label="Bahan"><input style={s.input} value={doc.bahan || ''} onChange={(e) => ubah((d) => ({ ...d, bahan: e.target.value }))} /></Field>
              <Field s={s} label="Qty"><input style={s.input} inputMode="numeric" value={doc.qty || ''} onChange={(e) => ubah((d) => ({ ...d, qty: e.target.value.replace(/\D/g, '') }))} /></Field>
            </div>
          </div>
        )}
      </div>

      {/* Pemahaman AI */}
      <div style={{ ...s.card, background: th.soft }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
          <div style={{ fontWeight: 700, flex: 1 }}>🧠 Pemahaman AI</div>
          {a && <span style={{ fontSize: 11, color: th.muted }}>{String(a.dibuat || '').slice(0, 16).replace('T', ' ')}</span>}
        </div>
        {!a && <div style={{ color: th.muted, marginBottom: 8 }}>{busy === 'analisa' ? 'AI sedang melihat foto & memahami konstruksi… (±30–60 detik)' : 'Belum dianalisa.'}</div>}
        {a && (
          <>
            <Field s={s} label="Barang ini maunya seperti apa (bisa diedit)"><textarea style={{ ...s.input, minHeight: 70 }} value={a.ringkasan || ''} onChange={(e) => ubah((d) => ({ ...d, analisa: { ...d.analisa, ringkasan: e.target.value } }))} /></Field>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <Field s={s} label="Jenis produk"><input style={s.input} value={a.jenisProduk || ''} onChange={(e) => ubah((d) => ({ ...d, analisa: { ...d.analisa, jenisProduk: e.target.value } }))} /></Field>
              <Field s={s} label="Ukuran utama"><input style={s.input} value={a.ukuranUtama || ''} onChange={(e) => ubah((d) => ({ ...d, analisa: { ...d.analisa, ukuranUtama: e.target.value } }))} /></Field>
            </div>
            <Daftar judul="Asumsi" isi={a.asumsiUmum} th={th} />
            <Daftar judul="Perlu dikonfirmasi" isi={a.pertanyaan} th={th} warna={th.warn} />
          </>
        )}
        <Field s={s} label={a ? 'Pemahaman salah? Tulis koreksinya, lalu Analisa ulang (koreksi biaya per kategori tetap dipertahankan)' : 'Catatan tambahan untuk AI (opsional)'}>
          <textarea style={{ ...s.input, minHeight: 50 }} value={koreksiPaham} onChange={(e) => setKoreksiPaham(e.target.value)} placeholder="mis. kakinya stainless bukan besi; top marmer 2 cm; tidak ada laci" />
        </Field>
        <button style={{ ...s.btn, width: isMobile ? '100%' : 'auto' }} disabled={!!busy} onClick={() => aksi('analisa', '/analisa', { catatanAnalisa: koreksiPaham })}>
          {busy === 'analisa' ? 'Menganalisa…' : a ? '↻ Analisa ulang' : 'Analisa dengan AI'}
        </button>
      </div>

      {(doc.catatanAgen || []).map((c) => (
        <div key={c.sumber} style={{ ...s.card, fontSize: 14 }}>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>🤖 Catatan {c.sumber === 'codex' ? 'Codex' : c.sumber === 'claude' ? 'Claude' : c.sumber} <span style={{ fontSize: 11, color: th.muted, fontWeight: 400 }}>{String(c.waktu || '').slice(0, 16).replace('T', ' ')}</span></div>
          <div style={{ whiteSpace: 'pre-wrap' }}>{c.teks}</div>
        </div>
      ))}

      {/* Kategori */}
      {(doc.kategori || []).map((k) => <KartuKategori key={k.nama} {...{ k, setKat, s, th, isMobile, bahan, ubah }} />)}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        {(doc.kategori || []).length > 0 && <button style={s.btn} disabled={!!busy} onClick={() => aksi('usulan', '/usulan')}>{busy === 'usulan' ? 'AI menimbang…' : '✨ Minta usulan AI semua kategori'}</button>}
        <button style={s.ghost} disabled={!!busy} onClick={() => aksi('histori', '/histori')}>{busy === 'histori' ? 'Mencari…' : '↻ Cari ulang histori SPK'}</button>
        <button style={s.ghost} onClick={() => setTambahKat(!tambahKat)}>+ Kategori</button>
      </div>
      {tambahKat && (
        <div style={{ ...s.card, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {KATEGORI.filter((n) => !(doc.kategori || []).some((k) => k.nama === n)).map((n) => (
            <button key={n} style={s.chip(false)} onClick={async () => { setTambahKat(false); await aksi('kategori', '/kategori', { nama: n }); }}>{n}</button>
          ))}
        </div>
      )}

      {/* Lain-lain */}
      <div style={s.card}>
        <div style={{ fontWeight: 600, marginBottom: 6 }}>Biaya lain per unit (packing, hardware, ongkir ke tukang, dll)</div>
        {(doc.lain || []).map((r, i) => (
          <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
            <input style={{ ...s.input, flex: 2 }} placeholder="keterangan" value={r.ket} onChange={(e) => ubah((d) => ({ ...d, lain: d.lain.map((x, j) => (j === i ? { ...x, ket: e.target.value } : x)) }))} />
            <input style={{ ...s.input, flex: 1 }} inputMode="numeric" placeholder="Rp" value={ribuan(r.nominal)} onChange={(e) => ubah((d) => ({ ...d, lain: d.lain.map((x, j) => (j === i ? { ...x, nominal: angka(e.target.value) } : x)) }))} />
            <button style={s.ghost} onClick={() => ubah((d) => ({ ...d, lain: d.lain.filter((_, j) => j !== i) }))}>×</button>
          </div>
        ))}
        <button style={s.ghost} onClick={() => ubah((d) => ({ ...d, lain: [...(d.lain || []), { ket: '', nominal: 0 }] }))}>+ Baris</button>
      </div>

      {/* Ke Quote */}
      <div style={s.card}>
        <div style={{ fontWeight: 600, marginBottom: 8 }}>Jadikan Quote</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {doc.quoteRef && <button style={s.btn} onClick={() => keQuote(`/quote/${doc.quoteRef.quoteId}?hitungan=${doc.id}&idx=${doc.quoteRef.idx}`)}>Terapkan ke item #{doc.quoteRef.idx + 1} quote asal</button>}
          <button style={doc.quoteRef ? s.ghost : s.btn} onClick={() => keQuote(`/quote?hitungan=${doc.id}`)}>Quote baru</button>
          <button style={s.ghost} onClick={bukaPilihQuote}>Tambah ke quote yang ada…</button>
        </div>
        {pilihQuote && (
          <div style={{ marginTop: 10, maxHeight: 280, overflowY: 'auto', border: `1px solid ${th.border}`, borderRadius: 8 }}>
            {pilihQuote.map((q) => (
              <div key={q.id} style={{ padding: '10px 12px', borderBottom: `1px solid ${th.border}`, cursor: 'pointer' }} onClick={() => keQuote(`/quote/${q.id}?hitungan=${doc.id}`)}>
                <b>{q.kodeInvoice || '(tanpa kode)'}</b> · {q.customer || '-'} <span style={{ color: th.muted, fontSize: 12 }}>{q.tanggal || ''}</span>
              </div>
            ))}
            {!pilihQuote.length && <div style={{ padding: 12, color: th.muted }}>Tidak ada quote aktif.</div>}
          </div>
        )}
        {(doc.quoteDipakai || []).length > 0 && <div style={{ fontSize: 12, color: th.muted, marginTop: 8 }}>Sudah dipakai di {doc.quoteDipakai.length} quote.</div>}
      </div>

      <Popconfirm title="Hapus hitungan ini?" onConfirm={async () => { await api(`/kalkulator-hpp/${doc.id}`, { method: 'DELETE' }); navigate('/kalkulator-hpp'); }}>
        <button style={{ ...s.ghost, color: '#e5484d' }}>Hapus hitungan</button>
      </Popconfirm>

      {/* Ringkasan menempel di bawah */}
      <Ringkasan {...{ doc, ubah, s, th, isMobile }} />
    </div>
  );
}

const Daftar = ({ judul, isi, th, warna }) => (isi && isi.length ? (
  <div style={{ background: warna || 'transparent', borderRadius: 8, padding: warna ? '6px 10px' : 0, margin: '6px 0', fontSize: 13 }}>
    <div style={{ fontWeight: 600, fontSize: 12, color: th.muted }}>{judul}</div>
    <ul style={{ margin: 0, paddingLeft: 18 }}>{isi.map((x, i) => <li key={i}>{x}</li>)}</ul>
  </div>
) : null);

// ======================================================================
function KartuKategori({ k, setKat, s, th, isMobile, bahan, ubah }) {
  const [bukaKomp, setBukaKomp] = useState(false);
  const [bukaHist, setBukaHist] = useState(!isMobile);
  const berumus = BERUMUS.includes(k.nama);
  const h = k.histori || {};
  const u = k.usulanAI;
  const kor = k.koreksi || {};
  const setKomp = (i, patch) => setKat(k.nama, (x) => ({ ...x, komponen: x.komponen.map((c, j) => (j === i ? { ...c, ...patch } : c)) }));
  const setOpsi = (patch) => setKat(k.nama, (x) => ({ ...x, opsi: { ...(x.opsi || {}), ...patch } }));
  const kotak = { border: `1px solid ${th.border}`, borderRadius: 10, padding: 10, marginTop: 8 };

  return (
    <div style={s.card}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{ fontWeight: 700, fontSize: 17, flex: 1 }}>{k.nama}</div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontWeight: 700, fontSize: 17 }}>{rp(k.final)}</div>
          <div style={{ fontSize: 11, color: th.muted }}>{k.sumberFinal ? `dari ${LABEL_SUMBER[k.sumberFinal]}` : 'belum ada angka'}</div>
        </div>
        <Popconfirm title={`Hapus kategori ${k.nama}?`} onConfirm={() => ubah((d) => ({ ...d, kategori: d.kategori.filter((x) => x.nama !== k.nama) }))}>
          <button style={{ ...s.ghost, padding: '4px 8px' }}>×</button>
        </Popconfirm>
      </div>
      <textarea style={{ ...s.input, minHeight: 54, marginTop: 8, fontSize: 14 }} placeholder="Konstruksi bagian ini" value={k.konstruksi || ''} onChange={(e) => setKat(k.nama, (x) => ({ ...x, konstruksi: e.target.value }))} />
      <Daftar judul="Asumsi" isi={k.asumsi} th={th} />
      <Daftar judul="Perlu dikonfirmasi" isi={k.pertanyaan} th={th} warna={th.warn} />

      {/* 1. Rumus */}
      {berumus && (
        <div style={kotak}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ fontWeight: 600, flex: 1 }}>📐 Rumus</div>
            <b>{k.rumus ? rp(k.rumus.nilai) : '—'}</b>
          </div>
          <OpsiKategori {...{ k, setOpsi, s, th }} />
          {k.rumus && (k.rumus.rincian || []).map((r, i) => <div key={i} style={{ fontSize: 13, color: th.muted }}>• {r.nama} = {rp(r.qty * r.harga)}</div>)}
          {k.rumus && (k.rumus.detail || []).filter((d) => d.catatan || d.info).map((d, i) => <div key={`d${i}`} style={{ fontSize: 12, color: th.muted }}>  {d.bahan || d.nama}: {d.catatan || d.info}</div>)}
          {k.rumus && (k.rumus.asumsi || []).map((x, i) => <div key={`a${i}`} style={{ fontSize: 12, background: th.warn, borderRadius: 6, padding: '3px 8px', marginTop: 4 }}>⚠ {x}</div>)}
          <button style={{ ...s.ghost, marginTop: 8, width: '100%', textAlign: 'left' }} onClick={() => setBukaKomp(!bukaKomp)}>{bukaKomp ? '▾' : '▸'} Komponen ({(k.komponen || []).length}) — edit ukuran/bahan</button>
          {bukaKomp && (
            <div style={{ marginTop: 8 }}>
              {(k.komponen || []).map((c, i) => <EditorKomponen key={i} {...{ kat: k.nama, c, i, setKomp, s, th, bahan, hapus: () => setKat(k.nama, (x) => ({ ...x, komponen: x.komponen.filter((_, j) => j !== i) })) }} />)}
              <button style={s.ghost} onClick={() => setKat(k.nama, (x) => ({ ...x, komponen: [...(x.komponen || []), k.nama === 'Kayu' ? { nama: '', bentuk: 'balok', qty: 1 } : k.nama === 'Finishing' ? { nama: '', tipe: 'bidang', bentuk: 'persegi', qty: 1 } : { nama: '', bahan: '', qty: 1, panjang: 0 }] }))}>+ Komponen</button>
            </div>
          )}
        </div>
      )}

      {/* 2. Histori */}
      <div style={kotak}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }} onClick={() => setBukaHist(!bukaHist)}>
          <div style={{ fontWeight: 600, flex: 1 }}>{bukaHist ? '▾' : '▸'} 📚 {['Finishing', 'Jok'].includes(k.nama) ? 'Histori biaya estimasi mirip' : 'Histori SPK mirip'} {h.mirip ? `(${h.mirip.length})` : ''}</div>
          <b>{h.median ? `median ${rp(h.median)}` : '—'}</b>
        </div>
        {bukaHist && ['Finishing', 'Jok'].includes(k.nama) && <div style={{ fontSize: 11, color: th.muted, marginTop: 4 }}>Dari biaya estimasi order lama (tenaga + bahan), bukan harga SPK yang kebanyakan hanya tenaga.</div>}
        {bukaHist && (
          <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingTop: 8 }}>
            {(h.mirip || []).map((m) => <KartuHistori key={m.id || m.idProduct} m={m} th={th} />)}
            {!(h.mirip || []).length && <div style={{ fontSize: 13, color: th.muted }}>Tidak ada SPK yang cukup mirip.</div>}
          </div>
        )}
      </div>

      {/* 3. Usulan AI */}
      <div style={kotak}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ fontWeight: 600, flex: 1 }}>✨ Usulan AI</div>
          <b>{u && u.nilai ? rp(u.nilai) : '—'}</b>
        </div>
        {u && (
          <div style={{ fontSize: 13, color: th.muted, marginTop: 4 }}>
            {u.rentang && u.rentang[0] ? `Rentang ${rp(u.rentang[0])} – ${rp(u.rentang[1])} · ` : ''}keyakinan {u.keyakinan}<br />{u.alasan}
          </div>
        )}
        {(k.usulanAgen || []).map((g, i) => (
          <div key={i} style={{ fontSize: 13, marginTop: 8, borderTop: `1px dashed ${th.border}`, paddingTop: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ flex: 1 }}>🤖 <b>{g.sumber === 'codex' ? 'Codex' : g.sumber === 'claude' ? 'Claude' : g.sumber}</b>{g.rentang && g.rentang[0] ? ` · ${rp(g.rentang[0])}–${rp(g.rentang[1])}` : ''} <span style={{ color: th.muted, fontSize: 11 }}>{String(g.waktu || '').slice(0, 10)}</span></span>
              <b>{rp(g.nilai)}</b>
              <button style={{ ...s.ghost, padding: '4px 8px', fontSize: 12 }} onClick={() => setKat(k.nama, (x) => ({ ...x, koreksi: { nilai: g.nilai, alasan: `Ikut usulan ${g.sumber}: ${String(g.alasan || '').slice(0, 200)}` } }))}>Pakai angka ini</button>
            </div>
            <div style={{ color: th.muted }}>{g.alasan}</div>
            {(g.rincian || []).map((r, j) => <div key={j} style={{ fontSize: 12, color: th.muted }}>• {r.nama} = {rp(r.qty * r.harga)}</div>)}
          </div>
        ))}
      </div>

      {/* 4. Koreksi */}
      <div style={{ ...kotak, background: kor.nilai ? th.ok : 'transparent' }}>
        <div style={{ fontWeight: 600, marginBottom: 6 }}>✍️ Menurut saya</div>
        <div style={{ display: 'flex', gap: 6, flexDirection: isMobile ? 'column' : 'row' }}>
          <input style={{ ...s.input, flex: 1 }} inputMode="numeric" placeholder="Rp per unit (kosong = pakai usulan)" value={ribuan(kor.nilai)} onChange={(e) => setKat(k.nama, (x) => ({ ...x, koreksi: { ...(x.koreksi || {}), nilai: angka(e.target.value) } }))} />
          <input style={{ ...s.input, flex: 2 }} placeholder="Alasan (mis. pengrajin X sekarang 1,8 jt; bending rumit)" value={kor.alasan || ''} onChange={(e) => setKat(k.nama, (x) => ({ ...x, koreksi: { ...(x.koreksi || {}), alasan: e.target.value } }))} />
        </div>
        <div style={{ fontSize: 11, color: th.muted, marginTop: 4 }}>Koreksi + alasan disimpan sebagai pelajaran untuk hitungan berikutnya.</div>
      </div>
    </div>
  );
}

function OpsiKategori({ k, setOpsi, s, th }) {
  const o = k.opsi || {};
  if (k.nama === 'Kayu') {
    return (
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '6px 0' }}>
        {[['meja', 'Meja/lemari/bidang besar'], ['kursi', 'Kursi makan/bar (65 jt)'], ['rangka', 'Rangka sofa/jok (tanpa rumus, pakai histori)']].map(([j, l]) => <button key={j} style={s.chip((o.jenis || 'meja') === j)} onClick={() => setOpsi({ jenis: j })}>{l}</button>)}
        {(o.jenis || 'meja') === 'meja' && (
          <select style={{ ...s.input, width: 'auto' }} value={o.rate || ''} onChange={(e) => setOpsi({ rate: Number(e.target.value) || undefined })}>
            <option value="">Rate default</option>
            {[25, 26, 27, 28].map((j) => <option key={j} value={j * 1e6}>Rp {j} jt/m³</option>)}
          </select>
        )}
        <span style={{ fontSize: 12, color: th.muted, alignSelf: 'center' }}>waste</span>
        <input style={{ ...s.input, width: 70 }} inputMode="decimal" placeholder="20" value={o.waste != null && o.waste !== '' ? Math.round(o.waste * 100) : ''} onChange={(e) => setOpsi({ waste: e.target.value === '' ? '' : desimal(e.target.value) / 100 })} />
        <span style={{ fontSize: 12, color: th.muted, alignSelf: 'center' }}>%</span>
      </div>
    );
  }
  if (k.nama === 'Finishing') {
    return (
      <div style={{ display: 'flex', gap: 6, margin: '6px 0' }}>
        {['PU', 'NC'].map((m) => <button key={m} style={s.chip((o.material || 'PU') === m)} onClick={() => setOpsi({ material: m })}>{m}</button>)}
      </div>
    );
  }
  return null;
}

function EditorKomponen({ kat, c, i, setKomp, s, th, bahan, hapus }) {
  const inp = (key, w = 70) => (
    <label key={key} style={{ display: 'flex', flexDirection: 'column', fontSize: 11, color: th.muted }}>
      {LABEL_DIM[key] || key}
      <input style={{ ...s.input, width: w, padding: '6px 8px', fontSize: 14 }} inputMode="decimal" value={c[key] ?? ''} onChange={(e) => setKomp(i, { [key]: e.target.value === '' ? '' : desimal(e.target.value) })} />
    </label>
  );
  const sel = (key, opsi, label) => (
    <label key={key} style={{ display: 'flex', flexDirection: 'column', fontSize: 11, color: th.muted }}>
      {label}
      <select style={{ ...s.input, width: 'auto', padding: '6px 8px', fontSize: 14 }} value={c[key] || ''} onChange={(e) => setKomp(i, { [key]: e.target.value })}>
        {opsi.map((o) => (Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o} value={o}>{o}</option>))}
      </select>
    </label>
  );
  const chk = (key, label) => (
    <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 13 }}>
      <input type="checkbox" checked={!!c[key]} onChange={(e) => setKomp(i, { [key]: e.target.checked })} />{label}
    </label>
  );
  let isi = [];
  if (kat === 'Besi') {
    const besi = bahan.filter((b) => b.kategori === 'Besi');
    const hb = besi.find((b) => b.nama === c.bahan);
    const lembar = hb ? hb.satuan === 'lembar' : !!((c.l || c.d) && !c.panjang);
    const opsi = [['', '— pilih bahan —'], ...besi.map((b) => [b.nama, `${b.nama}${b.harga ? '' : ' (harga kosong)'}`])];
    if (c.bahan && !hb) opsi.push([c.bahan, `${c.bahan} (belum ada di daftar)`]);
    isi = [sel('bahan', opsi, 'Bahan'), inp('qty', 56), ...(lembar
      ? [inp('d'), inp('p'), inp('l'), chk('custom', 'custom/CNC (min ½ lembar)')]
      : [inp('panjang', 80), chk('bending', 'bending'), chk('miter', 'miter')])];
  } else if (kat === 'Kayu') {
    isi = [sel('bentuk', Object.keys(BENTUK_KAYU), 'Bentuk'), inp('qty', 56), ...(BENTUK_KAYU[c.bentuk || 'balok'] || []).map((d) => inp(d))];
  } else if (kat === 'Finishing') {
    const bidang = (c.tipe || 'bidang') === 'bidang';
    isi = [sel('tipe', [['bidang', 'Bidang (top/panel)'], ['batang', 'Batang (kaki/rangka)']], 'Tipe'), inp('qty', 56)];
    if (bidang) isi.push(sel('bentuk', ['persegi', 'bulat', 'oval'], 'Bentuk'), ...(c.bentuk === 'bulat' ? [inp('d')] : [inp('p'), inp('l')]));
    else isi.push(sel('penampang', ['persegi', 'bulat'], 'Penampang'), ...(c.penampang === 'bulat' ? [inp('d'), inp('dBawah')] : [inp('a'), inp('b'), inp('aBawah'), inp('bBawah')]), inp('panjang', 80), sel('kesulitan', [['default', 'default 1,3'], ['lurus', 'lurus 1,2'], ['rumit', 'rumit 1,5']], 'Kesulitan'));
  }
  return (
    <div style={{ border: `1px dashed ${th.border}`, borderRadius: 8, padding: 8, marginBottom: 6 }}>
      <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
        <input style={{ ...s.input, padding: '6px 8px', fontSize: 14 }} placeholder="nama komponen" value={c.nama || ''} onChange={(e) => setKomp(i, { nama: e.target.value })} />
        <button style={{ ...s.ghost, padding: '4px 10px' }} onClick={hapus}>×</button>
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'flex-end' }}>{isi}</div>
      <div style={{ fontSize: 11, color: th.muted, marginTop: 4 }}>ukuran dalam cm · per 1 unit barang{kat === 'Besi' && (c.d || c.l) && !c.panjang ? ' · plat bulat isi Ø saja; plat biasa = 1 lembar ÷ jumlah potong' : ''}</div>
    </div>
  );
}

function KartuHistori({ m, th }) {
  const [buka, setBuka] = useState(false);
  return (
    <div style={{ minWidth: 200, maxWidth: 220, border: `1px solid ${th.border}`, borderRadius: 10, padding: 8, fontSize: 12, flexShrink: 0 }}>
      {m.image ? <Image src={getImageUrl(m.image)} width="100%" height={120} style={{ objectFit: 'cover', borderRadius: 6 }} /> : <div style={{ height: 40 }} />}
      <div style={{ fontWeight: 700, fontSize: 14, marginTop: 4 }}>{rp(m.harga)}<span style={{ fontWeight: 400, color: th.muted, fontSize: 11 }}> /unit{m.sumber === 'estimasi' ? ' · estimasi' : ''}</span></div>
      <div style={{ color: th.muted }}>{m.tanggal || '?'} · {m.pengrajin || '?'}{m.qty ? ` · qty ${m.qty}` : ''}</div>
      {m.namaBarang && <div style={{ fontWeight: 600 }}>{m.namaBarang}</div>}
      <div style={{ whiteSpace: 'pre-wrap', maxHeight: buka ? 'none' : 54, overflow: 'hidden', cursor: 'pointer' }} onClick={() => setBuka(!buka)}>{m.keterangan}</div>
      <div style={{ color: th.muted, fontSize: 11 }}>{m.kodeSPK || ''}{m.kodeInvoice ? ` · ${m.kodeInvoice}` : ''}</div>
    </div>
  );
}

function Ringkasan({ doc, ubah, s, th, isMobile }) {
  const [buka, setBuka] = useState(!isMobile);
  return (
    <div style={{ position: 'fixed', left: 0, right: 0, bottom: 0, background: th.card, borderTop: `1px solid ${th.border}`, boxShadow: '0 -4px 16px #0002', zIndex: 20, color: th.text }}>
      <div style={{ maxWidth: 960, margin: '0 auto', padding: '10px 12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer' }} onClick={() => setBuka(!buka)}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 11, color: th.muted }}>HPP / unit</div>
            <div style={{ fontWeight: 700, fontSize: 18 }}>{rp(doc.hpp)}</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 11, color: th.muted }}>Harga jual / unit{doc.marginAktual != null ? ` · margin ${doc.marginAktual}%` : ''}</div>
            <div style={{ fontWeight: 700, fontSize: 18, color: th.accent }}>{doc.hargaJual ? rp(doc.hargaJual) : '—'}</div>
          </div>
          <span style={{ color: th.muted }}>{buka ? '▾' : '▴'}</span>
        </div>
        {buka && (
          <div style={{ marginTop: 8 }}>
            <div style={{ fontSize: 12, color: th.muted, marginBottom: 6 }}>
              {(doc.kategori || []).map((k) => `${k.nama} ${rp(k.final)}`).join(' + ')}{(doc.lain || []).some((r) => r.nominal) ? ` + lain ${rp(doc.lain.reduce((x, r) => x + (Number(r.nominal) || 0), 0))}` : ''}
              {doc.qty > 1 ? ` · total ${doc.qty} unit: HPP ${rp(doc.hpp * doc.qty)}${doc.hargaJual ? `, jual ${rp(doc.hargaJual * doc.qty)}` : ''}` : ''}
            </div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              {[['margin', '% margin dari harga jual'], ['markup', '% markup dari HPP']].map(([m, l]) => <button key={m} style={s.chip((doc.modeHarga || 'margin') === m)} onClick={() => ubah((d) => ({ ...d, modeHarga: m }))}>{l}</button>)}
              <input style={{ ...s.input, width: 80 }} inputMode="decimal" placeholder="%" value={doc.persen || ''} onChange={(e) => ubah((d) => ({ ...d, persen: desimal(e.target.value) }))} />
              <span style={{ fontSize: 12, color: th.muted }}>→ {doc.hargaJualHitung ? rp(doc.hargaJualHitung) : '—'}</span>
              <input style={{ ...s.input, width: isMobile ? '100%' : 200 }} inputMode="numeric" placeholder="harga jual manual (opsional)" value={ribuan(doc.hargaJualManual)} onChange={(e) => ubah((d) => ({ ...d, hargaJualManual: angka(e.target.value) }))} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ======================================================================
const KATEGORI_BAHAN = ['Besi', 'Kayu', 'Jok', 'Finishing', 'Marmer', 'Kaca', 'Rotan', 'Fiber', 'Veneer', 'Hardware', 'Lainnya'];
const SATUAN_BAHAN = [['batang', 'per batang 6 m'], ['lembar', 'per lembar'], ['meter', 'per meter'], ['m2', 'per m²'], ['m3', 'per m³'], ['kg', 'per kg'], ['liter', 'per liter'], ['pcs', 'per pcs'], ['set', 'per set'], ['roll', 'per roll']];

function DaftarHarga({ s, th, api, bahan, setBahan, isMobile }) {
  const [edit, setEdit] = useState({});
  const [baru, setBaru] = useState(null);
  const [kat, setKat] = useState('Semua');
  const [cari, setCari] = useState('');
  const simpan = async (b) => {
    try {
      const d = await api(`/kalkulator-hpp/harga-bahan/${b.id}`, { method: 'PUT', body: { ...b, ...edit[b.id] } });
      setBahan((xs) => xs.map((x) => (x.id === b.id ? d : x))); setEdit((e) => { const n = { ...e }; delete n[b.id]; return n; });
      message.success('Tersimpan');
    } catch (e) { message.error(e.message); }
  };
  const tambah = async () => {
    try { const d = await api('/kalkulator-hpp/harga-bahan', { method: 'POST', body: baru }); setBahan((xs) => [...xs, d]); setBaru(null); message.success('Bahan ditambahkan'); } catch (e) { message.error(e.message); }
  };
  const hapus = async (b) => { try { await api(`/kalkulator-hpp/harga-bahan/${b.id}`, { method: 'DELETE' }); setBahan((xs) => xs.filter((x) => x.id !== b.id)); } catch (e) { message.error(e.message); } };
  const tampil = bahan.filter((b) => (kat === 'Semua' || b.kategori === kat) && (!cari || `${b.nama} ${b.catatan || ''}`.toLowerCase().includes(cari.toLowerCase())));
  const jumlah = (k) => bahan.filter((b) => b.kategori === k).length;
  const baris = (v, set) => (
    <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : '1fr 2fr 1.2fr 1fr 1.2fr 2fr', gap: 6 }}>
      <select style={s.input} value={v.kategori || 'Lainnya'} onChange={(e) => set({ kategori: e.target.value })}>{KATEGORI_BAHAN.map((k) => <option key={k} value={k}>{k}</option>)}</select>
      <input style={s.input} placeholder="nama bahan (mis. Plat besi 3 mm)" value={v.nama ?? ''} onChange={(e) => set({ nama: e.target.value })} />
      <select style={s.input} value={v.satuan || 'pcs'} onChange={(e) => set({ satuan: e.target.value })}>{SATUAN_BAHAN.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      {v.satuan === 'lembar'
        ? <input style={s.input} placeholder="P×L cm" value={`${v.ukuranP || ''}${v.ukuranP || v.ukuranL ? '×' : ''}${v.ukuranL || ''}`} onChange={(e) => { const [p, l] = e.target.value.split(/[x×*]/); set({ ukuranP: Number(p) || 0, ukuranL: Number(l) || 0 }); }} />
        : <div style={{ fontSize: 12, color: th.muted, alignSelf: 'center' }}>{v.satuan === 'batang' ? '600 cm' : ''}</div>}
      <input style={s.input} inputMode="numeric" placeholder="harga" value={ribuan(v.harga)} onChange={(e) => set({ harga: angka(e.target.value) })} />
      <input style={s.input} placeholder="catatan (merk, tebal, supplier)" value={v.catatan || ''} onChange={(e) => set({ catatan: e.target.value })} />
    </div>
  );
  return (
    <div>
      <div style={{ fontSize: 13, color: th.muted, marginBottom: 8 }}>Repo harga semua bahan (plat, hollow, triplek, kayu, kain, busa, cat, kaca, hardware…). AI membaca daftar ini saat menghitung; rumus Besi memakai harga besi/plat. Plat lembaran: potong bulat/kotak biasa = harga lembar ÷ jumlah potong per lembar; custom/CNC = plotting min ½ lembar. Perubahan harga tercatat di riwayat.</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
        {['Semua', ...KATEGORI_BAHAN].map((k) => <button key={k} style={s.chip(kat === k)} onClick={() => setKat(k)}>{k}{k !== 'Semua' && jumlah(k) ? ` (${jumlah(k)})` : ''}</button>)}
      </div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
        <input style={s.input} placeholder="Cari bahan…" value={cari} onChange={(e) => setCari(e.target.value)} />
        <button style={{ ...s.btn, whiteSpace: 'nowrap' }} onClick={() => setBaru({ kategori: kat === 'Semua' ? 'Besi' : kat, nama: '', satuan: kat === 'Besi' || kat === 'Semua' ? 'batang' : 'pcs', harga: 0, catatan: '' })}>+ Bahan</button>
      </div>
      {baru && (
        <div style={{ ...s.card, borderColor: th.accent }}>
          {baris(baru, (p) => setBaru((x) => ({ ...x, ...p })))}
          <div style={{ display: 'flex', gap: 6, marginTop: 6 }}><button style={s.btn} onClick={tambah}>Tambah</button><button style={s.ghost} onClick={() => setBaru(null)}>Batal</button></div>
        </div>
      )}
      {!tampil.length && <div style={{ color: th.muted, padding: 12 }}>Belum ada bahan di sini.</div>}
      {tampil.map((b) => {
        const v = { ...b, ...(edit[b.id] || {}) };
        return (
          <div key={b.id} style={{ ...s.card, padding: 10, ...(Number(b.harga) ? {} : { borderColor: '#f5a524' }) }}>
            {baris(v, (p) => setEdit((e) => ({ ...e, [b.id]: { ...(e[b.id] || {}), ...p } })))}
            <div style={{ display: 'flex', gap: 6, marginTop: 6, alignItems: 'center' }}>
              <span style={{ fontSize: 11, color: th.muted, flex: 1 }}>{Number(b.harga) ? '' : '⚠ harga kosong · '}berlaku sejak {b.berlakuSejak || '-'}{(b.riwayat || []).length ? ` · ${b.riwayat.length} perubahan` : ''}</span>
              {edit[b.id] && <button style={s.btn} onClick={() => simpan(b)}>Simpan</button>}
              <Popconfirm title={`Hapus ${b.nama}?`} onConfirm={() => hapus(b)}><button style={s.ghost}>Hapus</button></Popconfirm>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function RumusParam({ s, th, api }) {
  const [p, setP] = useState(null);
  const [ubahan, setUbahan] = useState(false);
  useEffect(() => { api('/kalkulator-hpp/rumus-param').then((d) => setP(d.param)).catch((e) => message.error(e.message)); }, []);
  if (!p) return <div style={{ color: th.muted }}>Memuat…</div>;
  const simpan = async () => { try { const d = await api('/kalkulator-hpp/rumus-param', { method: 'PUT', body: { param: p } }); setP(d.param); setUbahan(false); message.success('Rumus tersimpan'); } catch (e) { message.error(e.message); } };
  return (
    <div>
      <div style={{ fontSize: 13, color: th.muted, marginBottom: 8 }}>Angka-angka rumus dari skill costing (disepakati owner). Ubah di sini → semua hitungan baru (dan yang dibuka ulang) ikut.</div>
      {Object.entries(LABEL_PARAM).map(([kat, labels]) => (
        <div key={kat} style={s.card}>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>{kat}</div>
          {Object.entries(labels).map(([k, l]) => (
            <div key={k} style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
              <div style={{ flex: 1, fontSize: 14 }}>{l}</div>
              <input style={{ ...s.input, width: 150 }} inputMode="decimal" value={p[kat][k] ?? ''} onChange={(e) => { setUbahan(true); setP((x) => ({ ...x, [kat]: { ...x[kat], [k]: e.target.value } })); }} />
            </div>
          ))}
        </div>
      ))}
      {ubahan && <button style={s.btn} onClick={simpan}>Simpan rumus</button>}
    </div>
  );
}

export default KalkulatorHpp;
