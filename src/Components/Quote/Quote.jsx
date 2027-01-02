import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { labelKategori } from '../../Utils/kategori';
import { useNavigate, useParams } from 'react-router-dom';
import { getApiBaseUrl } from '../../Config/APIurl';
import { useTheme } from '../../ThemeContext';
import { isHeic, heicToJpegAll } from '../../Utils/heic';
import { labelBulan, toMonth, campaignsForMonth, monthChoices } from '../../Utils/campaignMonth';
import CatatanPenerimaanInput from '../Pengiriman/CatatanPenerimaanInput';
import { bukaTab } from '../../Utils/bukaTab';
import TncEditor, { PdfArsip } from './TncEditor';
import RincianCostingSheet, { TemplateCostingManager } from '../Costing/RincianCostingSheet';
import { useOngkirNotes, opsiOngkir, OngkirNoteManager } from './OngkirNote';

// Dropdown dengan search bar (dipakai untuk pilih customer & template).
const SearchableSelect = ({ options, value, onChange, placeholder, ui }) => {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef(null);
  const current = options.find((o) => o.value === value);
  useEffect(() => {
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  const filtered = options.filter((o) => (o.label || '').toLowerCase().includes(q.toLowerCase()));
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <div onClick={() => setOpen((v) => !v)} style={{ ...ui.input, cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: current ? ui.text : ui.sub }}>{current ? current.label : (placeholder || 'Pilih…')}</span>
        <span style={{ color: ui.sub }}>▾</span>
      </div>
      {open && (
        <div style={{ position: 'absolute', zIndex: 60, top: '100%', left: 0, right: 0, background: ui.card, border: `1px solid ${ui.border}`, borderRadius: 8, maxHeight: 300, overflowY: 'auto', marginTop: 4, boxShadow: '0 6px 20px rgba(0,0,0,.25)' }}>
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari…" style={{ ...ui.input, borderRadius: 0, border: 'none', borderBottom: `1px solid ${ui.border}`, position: 'sticky', top: 0 }} />
          {filtered.map((o, i) => (
            <div key={`${o.value}-${i}`} onClick={() => { onChange(o.value); setOpen(false); setQ(''); }}
              style={{ padding: '10px 12px', cursor: 'pointer', color: ui.text, background: o.value === value ? (ui.dark ? '#2b3038' : '#eef1f6') : 'transparent' }}>
              {o.label}
            </div>
          ))}
          {filtered.length === 0 && <div style={{ padding: '10px 12px', color: ui.sub }}>Tidak ada hasil</div>}
        </div>
      )}
    </div>
  );
};

// Kategori costing = kategori estimasi sistem (mirror backend). Saat quote jadi
// invoice, costing → estimasi<Category> (biaya sementara / budget).
const CATEGORIES = ['Besi', 'Kayu', 'Jok', 'Rotan', 'Finishing', 'Marmer', 'Kaca', 'Fiber', 'Veneer'];

const ONGKIR_OPTIONS = [
  { value: 'none', label: 'Tanpa catatan ongkir' },
  { value: 'gratis_jawa_bali', label: '*gratis ongkir Jawa & Bali (ongkir penjual)' },
  { value: 'belum_termasuk', label: '*belum termasuk ongkir (ongkir penerima)' },
];

const rupiah = (n) => 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID');
const numParse = (v) => Number(String(v ?? '').replace(/[^\d-]/g, '')) || 0;
// Total pengeluaran lain per unit = Σ nominal semua baris.
const lainTotal = (it) => (it.lainRows || []).reduce((a, r) => a + numParse(r.nominal), 0);
// Format input angka jadi ada titik pemisah ribuan saat diketik (mis. "1.100.000"),
// supaya harga/DP/costing tidak rawan typo. Simpan sebagai string berformat di
// state; numParse() di atas sudah strip titik saat baca nilai aslinya.
const formatRibuan = (v) => {
  const digits = String(v ?? '').replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  if (!digits) return '';
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
};

// Baca persentase per termin dari NAMA template payment terms, mis. "DP 50% /
// Pelunasan sebelum kirim" → [50], atau "40-40-20" → [40, 40, 20]. Dipakai buat
// nyaranin nominal tiap baris DP (posisi ke-i template ↔ baris DP ke-i).
const parseTermsPercents = (nama) => {
  if (!nama) return [];
  const pctMatches = [...nama.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)].map((m) => parseFloat(m[1].replace(',', '.')));
  if (pctMatches.length > 0) return pctMatches;
  const seqMatch = nama.match(/\b\d{1,3}(?:\s*[-/]\s*\d{1,3}){1,}\b/);
  if (seqMatch) return seqMatch[0].split(/[-/]/).map((s) => parseFloat(s.trim()));
  return [];
};

// URL PDF quote. Segmen terakhir sengaja berakhiran ".pdf" (nama file mirror
// dari quotationPdf.js) karena sebagian PDF viewer memakai nama dari path URL
// dan mengabaikan Content-Disposition, jadi dialog Save muncul tanpa ekstensi.
const BULAN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const pdfUrl = (baseUrl, q, mode) => {
  const d = new Date();
  const p = (x) => String(x).padStart(2, '0');
  const tgl = `${p(d.getDate())} ${BULAN_PENDEK[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`;
  const prefix = (q.invoiceId || q.status === 'deal') ? 'Invoice' : 'Quote';
  const cust = String(q.customer || q.kodeInvoice || q.id).replace(/[/\\:*?"<>|]+/g, ' ').trim();
  const name = `${prefix} ${cust} - ${tgl}.pdf`;
  // `t` = cache-buster. Nama file hanya berubah per HARI, jadi tanpa ini URL
  // cetakan ke-2 dst identik dan browser/CDN (Cloudflare meng-cache .pdf secara
  // default) menyajikan render LAMA → quote yang baru disimpan tercetak versi
  // lama. Server juga sudah kirim no-store; ini lapis kedua yang sekaligus
  // melewati cache 4 jam yang mungkin sudah tersimpan di browser user.
  const qs = new URLSearchParams({ t: String(Date.now()) });
  if (mode) qs.set('mode', mode);
  return `${baseUrl}/quotation/${q.id}/pdf/${encodeURIComponent(name)}?${qs.toString()}`;
};

const emptyItem = () => ({
  pid: null,        // link ke Projects.id bila quote sudah jadi Invoice
  kategori: '',     // kategori produk (ProductsCategory)
  judul: '',        // judul produk → Projects.NamaBarang
  images: [],       // { url } (existing) atau { file, preview } (baru)
  details: '',
  harga: '',
  qty: 1,
  costing: CATEGORIES.reduce((a, c) => ({ ...a, [c]: '' }), {}),
  costingRincian: {}, // { [cat]: [{nama, qty, harga}] } — sub costing; total cat = Σ qty×harga
  // pengeluaran lain per unit (perkiraan internal, mis. coating PPF) — bisa banyak baris;
  // total per unit = Σ nominal (disimpan juga sebagai lainNominal/lainKet untuk kompatibilitas)
  lainRows: [{ nominal: '', ket: '' }],
  costingOpen: false,
});

// Modal kelola template (deskripsi item ATAU payment terms) — tambah/edit/hapus.
const TemplateManager = ({ type, baseUrl, ui, templates, onClose, onChanged }) => {
  const isDesc = type === 'desc';
  const base = `${baseUrl}/quotation/${isDesc ? 'desctemplate' : 'terms'}`;
  const blank = isDesc ? { nama: '', isi: '' } : { nama: '', isiTerms: '', bankInfo: '' };
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!draft || !(draft.nama || '').trim()) { alert('Nama template wajib diisi'); return; }
    setBusy(true);
    try {
      const url = draft.id ? `${base}/update/${draft.id}` : `${base}/create`;
      await fetch(url, { method: draft.id ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(draft) });
      setDraft(null); await onChanged();
    } catch (e) { alert('Gagal simpan template: ' + e.message); }
    setBusy(false);
  };
  const del = async (id) => {
    if (!window.confirm('Hapus template ini?')) return;
    try { await fetch(`${base}/delete/${id}`, { method: 'DELETE' }); await onChanged(); } catch (e) { alert('Gagal hapus: ' + e.message); }
  };

  const overlay = { position: 'fixed', inset: 0, background: 'rgba(0,0,0,.5)', zIndex: 100, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: 16, overflowY: 'auto' };
  const box = { background: ui.card, border: `1px solid ${ui.border}`, borderRadius: 12, padding: 18, width: '100%', maxWidth: 560, marginTop: 40 };
  const btn = { background: '#234dba', color: '#fff', border: 'none', borderRadius: 8, padding: '9px 14px', cursor: 'pointer', fontWeight: 600 };
  const ghost = { background: 'transparent', color: ui.text, border: `1px solid ${ui.border}`, borderRadius: 8, padding: '7px 12px', cursor: 'pointer' };

  return (
    <div style={overlay} onClick={onClose}>
      <div style={box} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h5 style={{ color: ui.text, margin: 0 }}>Kelola Template {isDesc ? 'Deskripsi' : 'Payment Terms'}</h5>
          <button style={ghost} onClick={onClose}>Tutup</button>
        </div>

        {!draft && (
          <>
            <div style={{ display: 'grid', gap: 8, marginBottom: 12 }}>
              {(templates || []).map((t) => (
                <div key={t.id} style={{ border: `1px solid ${ui.border}`, borderRadius: 8, padding: 10, display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, color: ui.text }}>{t.nama}</div>
                    <div style={{ color: ui.sub, fontSize: 12, whiteSpace: 'pre-line', maxHeight: 40, overflow: 'hidden' }}>{isDesc ? t.isi : t.isiTerms}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    <button style={ghost} onClick={() => setDraft({ ...t })}>Edit</button>
                    <button style={{ ...ghost, color: '#c0392b' }} onClick={() => del(t.id)}>Hapus</button>
                  </div>
                </div>
              ))}
              {(templates || []).length === 0 && <div style={{ color: ui.sub }}>Belum ada template.</div>}
            </div>
            <button style={btn} onClick={() => setDraft({ ...blank })}>+ Template Baru</button>
          </>
        )}

        {draft && (
          <div style={{ display: 'grid', gap: 10 }}>
            <label style={{ display: 'grid', gap: 4, color: ui.sub, fontSize: 13 }}>Nama template
              <input style={ui.input} value={draft.nama} onChange={(e) => setDraft({ ...draft, nama: e.target.value })} /></label>
            {isDesc ? (
              <label style={{ display: 'grid', gap: 4, color: ui.sub, fontSize: 13 }}>Isi deskripsi
                <textarea style={{ ...ui.input, minHeight: 140, fontFamily: 'inherit' }} value={draft.isi} onChange={(e) => setDraft({ ...draft, isi: e.target.value })} /></label>
            ) : (
              <>
                <label style={{ display: 'grid', gap: 4, color: ui.sub, fontSize: 13 }}>Isi terms
                  <textarea style={{ ...ui.input, minHeight: 110, fontFamily: 'inherit' }} value={draft.isiTerms} onChange={(e) => setDraft({ ...draft, isiTerms: e.target.value })} /></label>
                <label style={{ display: 'grid', gap: 4, color: ui.sub, fontSize: 13 }}>Info rekening / bank
                  <textarea style={{ ...ui.input, minHeight: 60, fontFamily: 'inherit' }} value={draft.bankInfo} onChange={(e) => setDraft({ ...draft, bankInfo: e.target.value })} /></label>
              </>
            )}
            <div style={{ display: 'flex', gap: 8 }}>
              <button style={btn} disabled={busy} onClick={save}>{busy ? 'Menyimpan…' : 'Simpan'}</button>
              <button style={ghost} onClick={() => setDraft(null)}>Batal</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};


// Penampil foto ukuran besar untuk thumbnail daftar quote. Klik latar / ✕ /
// Esc menutup; panah kiri-kanan untuk pindah foto kalau lebih dari satu.
const Lightbox = ({ images, idx, baseUrl, onIdx, onClose }) => {
  const total = images.length;
  const geser = React.useCallback((arah) => onIdx((idx + arah + total) % total), [idx, total, onIdx]);

  useEffect(() => {
    const h = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') geser(1);
      if (e.key === 'ArrowLeft') geser(-1);
    };
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [geser, onClose]);

  const navBtn = {
    background: 'rgba(0,0,0,.55)', color: '#fff', border: 'none', borderRadius: '50%',
    width: 42, height: 42, fontSize: 22, cursor: 'pointer', lineHeight: '42px',
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 2000, background: 'rgba(0,0,0,.82)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 16,
      }}
    >
      <button onClick={onClose} title="Tutup (Esc)"
        style={{ ...navBtn, position: 'absolute', top: 14, right: 16 }}>×</button>
      {total > 1 && <button onClick={(e) => { e.stopPropagation(); geser(-1); }} style={navBtn}>‹</button>}
      <img
        src={/^(blob:|data:|https?:)/.test(images[idx]) ? images[idx] : `${baseUrl}${images[idx]}`}
        alt=""
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '86vw', maxHeight: '86vh', objectFit: 'contain', borderRadius: 8, background: '#111' }}
      />
      {total > 1 && <button onClick={(e) => { e.stopPropagation(); geser(1); }} style={navBtn}>›</button>}
      {total > 1 && (
        <div style={{ position: 'absolute', bottom: 16, color: '#fff', fontSize: 13, background: 'rgba(0,0,0,.5)', padding: '4px 12px', borderRadius: 12 }}>
          {idx + 1} / {total}
        </div>
      )}
    </div>
  );
};

const Quote = () => {
  const baseUrl = getApiBaseUrl();
  const { globalTheme } = useTheme();
  const dark = globalTheme === 'dark';
  const navigate = useNavigate();
  const { id: routeId } = useParams();

  const userData = localStorage.getItem('user');
  const user = userData ? JSON.parse(userData) : null;

  const [view, setView] = useState('folders'); // folders | customerDetail | allQuotes | form
  const [loading, setLoading] = useState(false);
  const [folders, setFolders] = useState([]);
  const [allQuotes, setAllQuotes] = useState([]);
  const [customerDetail, setCustomerDetail] = useState(null);
  const [terms, setTerms] = useState([]);
  const [descTpls, setDescTpls] = useState([]);
  const [campaigns, setCampaigns] = useState([]);
  const [custList, setCustList] = useState([]);
  const [prodCats, setProdCats] = useState([]);
  const [search, setSearch] = useState('');
  const [tplMgr, setTplMgr] = useState(null); // null | 'desc' | 'terms'
  // Syarat & Ketentuan: { sections, templates, defaultTnc } dari backend
  const [tncCfg, setTncCfg] = useState(null);
  // quote lain yang punya T&C → sumber "pakai T&C dari quote lain"
  const [tncSources, setTncSources] = useState([]);
  const [dragIdx, setDragIdx] = useState(null); // item index yang sedang di-drag-over
  const [renamingFolder, setRenamingFolder] = useState(false);
  const [folderDraft, setFolderDraft] = useState({ namaCust: '', waCust: '', alamatCust: '' });
  const [renamingBusy, setRenamingBusy] = useState(false);
  // Gabung folder dobel: mode pilih → pilih master → konfirmasi
  const [mergeMode, setMergeMode] = useState(false);
  const [mergeSel, setMergeSel] = useState([]);      // kodeCust terpilih
  const [mergeMaster, setMergeMaster] = useState(null); // null = sheet tertutup
  const [mergeBusy, setMergeBusy] = useState(false);

  // ---- form state ----
  const blankForm = () => ({
    id: null,
    kodeInvoice: '',
    docLabel: 'QUOTATION',
    kodeCust: '',
    customer: '',
    customerAddress: '',
    customerEmail: '',
    customerWA: '',
    tanggal: new Date().toISOString().slice(0, 10),
    deadline: '',
    targetKirim: '',   // tanggal target kirim (date) → Project.Deadline + TargetKirim saat convert
    discount: '',
    estimasiOngkir: '', // perkiraan biaya kirim (internal) — menambah HPP & mengurangi margin quote
    grandTotal: '',
    hideTotals: false,
    termsTemplateId: '',
    ongkirNote: 'gratis_jawa_bali',
    catatanPenerimaan: '',          // request penerimaan barang → Invoice & Pengiriman
    tampilCatatanPenerimaan: false, // tampilkan di PDF quote/invoice
    campaignId: 'organic',
    leadMonth: toMonth(new Date()),   // 'YYYY-MM' bulan lead masuk (atribusi ROI)
    isRepeatOrder: false,
    repeatRefCampaignId: '',
    paymentRows: [{ label: 'DP 1', amount: '', paid: false }],
    items: [emptyItem()],
    // lampiran PO customer: lama {url,name,type} | baru {file,name,type,preview}
    poAttachments: [],
    tnc: null,   // snapshot Syarat & Ketentuan (null = quote lama / format lama)
    status: 'quote',
    invoiceId: null,
    isDraft: true,
    rev: 1,
  });
  const [form, setForm] = useState(blankForm());
  // Real cost dari Projects/SPK/Pengeluaran (hanya quote yang sudah Deal). null = belum/tidak ada.
  const [realCost, setRealCost] = useState(null);
  const [pengeluaranOpen, setPengeluaranOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  // ================= data fetching =================
  const fetchFolders = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${baseUrl}/quotation/customers/summary`);
      setFolders(await res.json());
    } catch (e) { console.error('fetch folders', e); }
    setLoading(false);
  }, [baseUrl]);

  const fetchAllQuotes = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${baseUrl}/quotation/get`);
      setAllQuotes(await res.json());
    } catch (e) { console.error('fetch all quotes', e); }
    setLoading(false);
  }, [baseUrl]);

  const refreshTemplates = useCallback(async () => {
    try { setTerms(await (await fetch(`${baseUrl}/quotation/terms/get`)).json()); } catch (e) { /* ignore */ }
    try { setDescTpls(await (await fetch(`${baseUrl}/quotation/desctemplate/get`)).json()); } catch (e) { /* ignore */ }
    try { setTncCfg(await (await fetch(`${baseUrl}/quotation/tnc/get`)).json()); } catch (e) { /* ignore */ }
  }, [baseUrl]);

  const fetchCustomerDetail = useCallback(async (kodeCust) => {
    setLoading(true);
    try {
      const res = await fetch(`${baseUrl}/quotation/customer/${encodeURIComponent(kodeCust)}`);
      setCustomerDetail(await res.json());
      setRenamingFolder(false);
      setView('customerDetail');
    } catch (e) { console.error('fetch customer detail', e); }
    setLoading(false);
  }, [baseUrl]);

  const saveFolderRename = async () => {
    const kodeCust = customerDetail?.customer?.kodeCust;
    if (!kodeCust || !folderDraft.namaCust.trim()) return;
    setRenamingBusy(true);
    try {
      const res = await fetch(`${baseUrl}/quotation/customer/${encodeURIComponent(kodeCust)}/rename`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ namaCust: folderDraft.namaCust.trim(), waCust: folderDraft.waCust.trim(), alamatCust: folderDraft.alamatCust.trim() }),
      });
      const r = await res.json();
      if (!res.ok) throw new Error(r.message);
      setCustomerDetail((cd) => ({ ...cd, customer: { ...cd.customer, namaCust: r.namaCust, waCust: r.waCust, alamatCust: r.alamatCust } }));
      setRenamingFolder(false);
      fetchFolders();
      try { setCustList(await (await fetch(`${baseUrl}/accounting/cust/get`)).json()); } catch (e) { /* ignore */ }
    } catch (e) { alert('Gagal ubah data folder: ' + e.message); }
    setRenamingBusy(false);
  };

  useEffect(() => {
    if (!user) { navigate('/login'); return; }
    fetchFolders();
    refreshTemplates();
    (async () => {
      try { setCampaigns(await (await fetch(`${baseUrl}/crm/campaigns/get`)).json()); } catch (e) { /* ignore */ }
      try { setCustList(await (await fetch(`${baseUrl}/accounting/cust/get`)).json()); } catch (e) { /* ignore */ }
      try { setProdCats(await (await fetch(`${baseUrl}/products/category/get`)).json()); } catch (e) { /* ignore */ }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // buka langsung form edit bila /quote/:id
  useEffect(() => {
    if (routeId) { openEdit(routeId); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeId]);

  // Dari Kalkulator HPP: /quote?hitungan=<id> (quote baru) atau /quote/<qid>?hitungan=<id>[&idx=n]
  // (idx = terapkan ke item itu; tanpa idx = tambah item baru). Belum disimpan — user tekan Simpan.
  const hitunganRef = useRef({ selesai: false, pending: null });
  useEffect(() => {
    const qs = new URLSearchParams(window.location.search);
    const hid = qs.get('hitungan');
    if (!hid || hitunganRef.current.selesai) return;
    if (routeId ? form.id !== routeId : !tncCfg) return; // tunggu form/template siap
    hitunganRef.current.selesai = true;
    (async () => {
      try {
        const r = await fetch(`${baseUrl}/kalkulator-hpp/${hid}/untuk-quote`);
        const d = await r.json();
        if (!r.ok) throw new Error(d.message);
        const hitung = {
          harga: formatRibuan(d.harga),
          costing: CATEGORIES.reduce((a, c) => ({ ...a, [c]: formatRibuan((d.costing || {})[c]) }), {}),
          costingRincian: d.costingRincian || {},
          ...((d.lainRincian || []).length ? { lainRows: d.lainRincian.map((x) => ({ nominal: formatRibuan(x.nominal), ket: x.ket || '' })) } : {}),
        };
        const idxQs = qs.get('idx');
        const idx = idxQs !== null ? Number(idxQs) : null;
        if (routeId) {
          setForm((f) => {
            const items = [...(f.items || [])];
            if (idx !== null && items[idx]) items[idx] = { ...items[idx], ...hitung, costingOpen: true };
            else items.push({ ...emptyItem(), judul: d.judul || '', details: d.details || '', qty: d.qty || 1, images: (d.images || []).map((u) => ({ url: u })), ...hitung, costingOpen: true });
            return { ...f, items };
          });
          fetch(`${baseUrl}/kalkulator-hpp/${hid}/dipakai-quote`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ quoteId: routeId }) }).catch(() => {});
        } else {
          openCreate();
          setForm((f) => ({ ...f, items: [{ ...emptyItem(), judul: d.judul || '', details: d.details || '', qty: d.qty || 1, images: (d.images || []).map((u) => ({ url: u })), ...hitung, costingOpen: true }] }));
          hitunganRef.current.pending = hid; // ditandai "dipakai" setelah quote pertama kali disimpan
        }
        alert('Hasil Kalkulator HPP sudah dimasukkan ke form. Periksa lalu tekan Simpan.');
      } catch (e) { alert('Gagal mengambil hasil Kalkulator HPP: ' + e.message); }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeId, form.id, tncCfg]);

  // ================= derived =================
  const subtotal = useMemo(
    () => form.items.reduce((a, it) => a + numParse(it.harga) * numParse(it.qty), 0),
    [form.items],
  );
  // Grand Total OTOMATIS = subtotal − discount − Σ DP (sisa yang harus dibayar)
  const totalDP = useMemo(
    () => form.paymentRows.reduce((a, p) => a + numParse(p.amount), 0),
    [form.paymentRows],
  );
  const grandTotalCalc = subtotal - numParse(form.discount) - totalDP;

  // Saran nominal tiap baris DP dari % di nama template payment terms (posisi
  // ke-i template ↔ baris DP ke-i), basisnya subtotal − discount (bukan sisa
  // berjalan) — sesuai definisi Grand Total di atas.
  const dpBase = Math.max(subtotal - numParse(form.discount), 0);
  const termsPercents = useMemo(
    () => parseTermsPercents(terms.find((t) => t.id === form.termsTemplateId)?.nama),
    [terms, form.termsTemplateId],
  );

  // Ringkasan HPP & margin per item (internal — tidak dicetak di PDF customer).
  // HPP costing = per-unit (mirror estimasi<cat>); HPP total item = hppUnit × qty.
  // Margin item = (harga − hppUnit) × qty. Konsisten dgn crmSync.computeInvoiceFinancials.
  // Pengeluaran lain per unit ikut HPP item (perkiraan) — hanya untuk margin quote,
  // tidak masuk estimasi Projects / Laba Rugi (biaya riilnya dicatat di Pengeluaran Order invoice).
  const itemFin = useMemo(() => form.items.map((it) => {
    const harga = numParse(it.harga);
    const qty = numParse(it.qty);
    const hppKategoriUnit = CATEGORIES.reduce((a, c) => a + numParse(it.costing[c]), 0);
    const lainUnit = lainTotal(it);
    const hppUnit = hppKategoriUnit + lainUnit;
    const hppTotal = hppUnit * qty;
    const sale = harga * qty;
    const marginPerUnit = harga - hppUnit;
    const marginTotal = marginPerUnit * qty;
    // Patokan cepat: harga jual per unit supaya margin 30% dari harga jual
    // (harga − HPP = 30% × harga  →  harga = HPP / 0,7). Tidak ikut disimpan.
    const rekomendasi30 = hppUnit > 0 ? hppUnit / 0.7 : 0;
    const marginPct = sale > 0 ? (marginTotal / sale) * 100 : 0;
    return { hppKategoriUnit, lainUnit, hppUnit, hppTotal, sale, marginPerUnit, marginTotal, marginPct, rekomendasi30 };
  }), [form.items]);
  const estimasiOngkir = numParse(form.estimasiOngkir);
  const totalHPPKategori = useMemo(() => itemFin.reduce((a, f, i) => a + f.hppKategoriUnit * numParse(form.items[i]?.qty), 0), [itemFin, form.items]);
  const totalLainEst = useMemo(() => itemFin.reduce((a, f, i) => a + f.lainUnit * numParse(form.items[i]?.qty), 0), [itemFin, form.items]);
  // Total HPP = costing kategori + pengeluaran lain item + estimasi ongkir.
  const totalHPP = useMemo(() => itemFin.reduce((a, f) => a + f.hppTotal, 0), [itemFin]) + estimasiOngkir;
  const totalMarginRaw = useMemo(() => itemFin.reduce((a, f) => a + f.marginTotal, 0), [itemFin]);
  // Total margin = Σ margin item (sudah dikurangi pengeluaran lain) − discount − estimasi ongkir.
  const totalMargin = totalMarginRaw - numParse(form.discount) - estimasiOngkir;
  // Total penjualan bersih = subtotal − discount. Ini basis margin % (bukan subtotal kotor).
  const totalPenjualanNet = subtotal - numParse(form.discount);
  const totalMarginPct = totalPenjualanNet > 0 ? (totalMargin / totalPenjualanNet) * 100 : 0;

  // ---- Real cost (quote sudah Deal): HPP dari SPK/estimasi Projects, match item by pid ----
  const realByPid = useMemo(() => {
    const m = {};
    ((realCost && realCost.items) || []).forEach((r) => { if (r.found && r.pid) m[r.pid] = r; });
    return m;
  }, [realCost]);
  // per item: hppUnitReal, marginReal = (harga − hppReal) × qty; harga/qty pakai form (sync dgn Projects)
  const itemReal = useMemo(() => form.items.map((it) => {
    const r = it.pid ? realByPid[it.pid] : null;
    if (!r) return null;
    const harga = numParse(it.harga);
    const qty = numParse(it.qty);
    const hppUnit = r.hppUnit || 0;
    const marginTotal = (harga - hppUnit) * qty;
    const sale = harga * qty;
    return { hppUnit, hppTotal: hppUnit * qty, marginTotal, marginPct: sale > 0 ? (marginTotal / sale) * 100 : 0, categories: r.categories, status: r.status };
  }), [form.items, realByPid]);
  const hasReal = !!realCost && itemReal.some(Boolean);
  const totalHPPReal = useMemo(() => itemReal.reduce((a, f) => a + (f ? f.hppTotal : 0), 0), [itemReal]);
  const totalPengeluaran = (realCost && realCost.totalPengeluaran) || 0;
  // Pengeluaran lain real: yang tercatat di Pengeluaran Order invoice; selama belum ada, masih pakai perkiraan quote.
  const lainRealPakaiEst = totalPengeluaran <= 0 && totalLainEst > 0;
  const lainReal = lainRealPakaiEst ? totalLainEst : totalPengeluaran;
  // Margin real = Σ margin real item − discount − pengeluaran lain − ongkir. Ongkir riil tidak tercatat
  // per invoice (masuk jurnal ongkir bulanan), jadi di sini tetap pakai estimasi ongkir.
  const totalMarginReal = itemReal.reduce((a, f) => a + (f ? f.marginTotal : 0), 0) - numParse(form.discount) - lainReal - estimasiOngkir;
  const totalMarginRealPct = totalPenjualanNet > 0 ? (totalMarginReal / totalPenjualanNet) * 100 : 0;

  // Sumber "pakai T&C dari quote lain": diambil sekali saat form dibuka.
  // Quote customer yang sama ditaruh paling atas (repeat order).
  useEffect(() => {
    if (view !== 'form' || tncSources.length) return;
    fetch(`${baseUrl}/quotation/get`).then((r) => r.json())
      .then((arr) => setTncSources((Array.isArray(arr) ? arr : []).filter((q) => q.tnc).map((q) => ({ id: q.id, kodeCust: q.kodeCust, kodeInvoice: q.kodeInvoice, customer: q.customer, tanggal: q.tanggal, tnc: q.tnc }))))
      .catch(() => {});
  }, [view, baseUrl, tncSources.length]);
  const tncCopyOptions = useMemo(() => {
    const lain = tncSources.filter((q) => q.id !== form.id);
    const sama = lain.filter((q) => form.kodeCust && q.kodeCust === form.kodeCust);
    const beda = lain.filter((q) => !(form.kodeCust && q.kodeCust === form.kodeCust));
    const lbl = (q) => `${q.kodeInvoice || '(tanpa kode)'} — ${q.customer || '-'}${q.tanggal ? ` · ${q.tanggal}` : ''}`;
    return [...sama.map((q) => ({ value: q.id, label: `★ ${lbl(q)}` })), ...beda.map((q) => ({ value: q.id, label: lbl(q) }))];
  }, [tncSources, form.id, form.kodeCust]);

  // ================= form actions =================
  const setF = (patch) => setForm((f) => ({ ...f, ...patch }));

  const openCreate = (prefillCust) => {
    const f = blankForm();
    if (terms[0]) f.termsTemplateId = terms[0].id;
    // quote baru langsung berisi T&C dari template default (bisa diedit/dimatikan)
    if (tncCfg && tncCfg.defaultTnc) f.tnc = JSON.parse(JSON.stringify(tncCfg.defaultTnc));
    if (prefillCust) {
      f.kodeCust = prefillCust.kodeCust || '';
      f.customer = prefillCust.namaCust || '';
      f.customerAddress = prefillCust.alamatCust || '';
      f.customerEmail = prefillCust.emailCust || '';
      f.customerWA = prefillCust.waCust || prefillCust.noTelpCust || '';
    }
    setForm(f);
    setRealCost(null);
    setView('form');
  };

  const openEdit = async (qid) => {
    setLoading(true);
    setRealCost(null);
    try {
      const q = await (await fetch(`${baseUrl}/quotation/${qid}`)).json();
      if (q && q.id) {
        if (q.invoiceId) {
          // sudah Deal → ambil real cost (budget vs real) — gagal tidak fatal
          fetch(`${baseUrl}/quotation/${qid}/realcost`).then((r) => r.json())
            .then((rc) => { if (rc && rc.linked) setRealCost(rc); })
            .catch((e) => console.error('realcost', e));
        }
        setForm({
          ...blankForm(),
          ...q,
          discount: formatRibuan(q.discount),
          estimasiOngkir: formatRibuan(q.estimasiOngkir),
          grandTotal: formatRibuan(q.grandTotal),
          paymentRows: (q.paymentRows && q.paymentRows.length) ? q.paymentRows.map((p) => ({ label: p.label, amount: formatRibuan(p.amount), paid: !!p.paid })) : [{ label: 'DP 1', amount: '', paid: false }],
          items: (q.items && q.items.length ? q.items : [emptyItem()]).map((it) => ({
            pid: it.pid || null,
            kategori: it.kategori || '',
            judul: it.judul || '',
            images: (it.images || []).map((u) => ({ url: u })),
            details: it.details || '',
            harga: formatRibuan(it.harga),
            qty: it.qty || 1,
            costing: CATEGORIES.reduce((a, c) => ({ ...a, [c]: formatRibuan(it.costing && it.costing[c]) }), {}),
            costingRincian: it.costingRincian || {},
            // quote lama: satu baris dari lainNominal/lainKet
            lainRows: (Array.isArray(it.lainRincian) && it.lainRincian.length)
              ? it.lainRincian.map((r) => ({ nominal: formatRibuan(r.nominal), ket: r.ket || '' }))
              : [{ nominal: formatRibuan(it.lainNominal), ket: it.lainKet || '' }],
            costingOpen: false,
          })),
          poAttachments: (q.poAttachments || []).map((a) => ({ url: a.url, name: a.name, type: a.type, uploadedAt: a.uploadedAt })),
          campaignId: q.campaignId || 'organic',
          // quote lama belum punya leadMonth → pakai bulan quote, bisa dikoreksi di form
          leadMonth: q.leadMonth || toMonth(q.tanggal) || toMonth(new Date()),
          termsTemplateId: q.termsTemplateId || (terms[0] ? terms[0].id : ''),
        });
        setView('form');
      }
    } catch (e) { console.error('open edit', e); }
    setLoading(false);
  };

  // item helpers
  const [rincianSheet, setRincianSheet] = useState(null); // { idx, cat } popup sub costing
  const [showTplCosting, setShowTplCosting] = useState(false); // kelola template sub costing (di luar form)
  const [showOngkirMgr, setShowOngkirMgr] = useState(false);   // kelola daftar catatan ongkir
  const ongkirNotes = useOngkirNotes();
  const updateItem = (idx, patch) => setForm((f) => ({
    ...f, items: f.items.map((it, i) => (i === idx ? { ...it, ...patch } : it)),
  }));
  const addItem = () => setForm((f) => ({ ...f, items: [...f.items, emptyItem()] }));
  const removeItem = (idx) => setForm((f) => ({ ...f, items: f.items.filter((_, i) => i !== idx) }));
  const addFilesToItem = async (idx, files) => {
    const arr = Array.from(files || []).filter(
      (f) => f && ((f.type && f.type.startsWith('image/')) || isHeic(f))
    );
    if (!arr.length) return;
    const converted = await heicToJpegAll(arr); // HEIC iPhone → JPEG dulu
    const added = converted.map((file) => ({ file, preview: URL.createObjectURL(file) }));
    // pakai functional update: setelah await, `form` bisa stale.
    setForm((f) => ({
      ...f,
      items: f.items.map((it, i) => (i === idx ? { ...it, images: [...it.images, ...added] } : it)),
    }));
  };
  const addItemImages = (idx, fileList) => addFilesToItem(idx, fileList);
  // paste dari tombol (Clipboard API)
  const pasteImageFromClipboard = async (idx) => {
    try {
      if (!navigator.clipboard || !navigator.clipboard.read) { alert('Browser tidak mendukung paste gambar. Pakai tombol File.'); return; }
      const items = await navigator.clipboard.read();
      for (const it of items) {
        const type = it.types.find((t) => t.startsWith('image/'));
        if (type) { const blob = await it.getType(type); addFilesToItem(idx, [new File([blob], `paste-${Date.now()}.png`, { type })]); return; }
      }
      alert('Tidak ada gambar di clipboard.');
    } catch (e) { alert('Gagal paste gambar: ' + e.message); }
  };
  // drop file (drag & drop, termasuk dari Photos / Finder di Mac)
  const handleDropFiles = (idx, e) => {
    if (imgDrag) { setImgDrag(null); return; } // thumbnail yang diseret, bukan file baru
    const dt = e.dataTransfer;
    let files = [];
    if (dt.items && dt.items.length) {
      for (const item of dt.items) { if (item.kind === 'file') { const f = item.getAsFile(); if (f) files.push(f); } }
    }
    if (!files.length && dt.files && dt.files.length) files = Array.from(dt.files);
    addFilesToItem(idx, files);
  };
  // paste langsung (Ctrl/Cmd+V) di dalam card item
  const onCardPaste = (idx, e) => {
    const files = Array.from(e.clipboardData?.items || [])
      .filter((i) => i.type && i.type.startsWith('image/'))
      .map((i) => i.getAsFile()).filter(Boolean);
    if (files.length) { e.preventDefault(); addFilesToItem(idx, files); }
  };
  // terapkan template deskripsi
  const applyDescTemplate = (idx, tplId) => {
    const t = descTpls.find((x) => x.id === tplId);
    if (!t) return;
    const cur = form.items[idx].details;
    updateItem(idx, { details: cur && cur.trim() ? cur + '\n' + t.isi : t.isi });
  };
  const removeItemImage = (idx, imgIdx) => updateItem(idx, {
    images: form.items[idx].images.filter((_, i) => i !== imgIdx),
  });
  // pindahkan gambar ke urutan pertama = jadi foto utama (paling besar di PDF)
  const makeImageMain = (idx, imgIdx) => {
    const imgs = [...form.items[idx].images];
    const [chosen] = imgs.splice(imgIdx, 1);
    updateItem(idx, { images: [chosen, ...imgs] });
  };
  // geser / seret gambar ke posisi lain. Urutan di sini = urutan di PDF.
  const moveImage = (idx, from, to) => {
    const imgs = [...form.items[idx].images];
    if (from === to || to < 0 || to >= imgs.length) return;
    const [moved] = imgs.splice(from, 1);
    imgs.splice(to, 0, moved);
    updateItem(idx, { images: imgs });
  };
  const [imgDrag, setImgDrag] = useState(null); // { idx, from, over } thumbnail yang sedang diseret

  // payment rows
  const updatePayRow = (idx, patch) => setForm((f) => ({
    ...f, paymentRows: f.paymentRows.map((p, i) => (i === idx ? { ...p, ...patch } : p)),
  }));
  const addPayRow = () => setForm((f) => ({ ...f, paymentRows: [...f.paymentRows, { label: `DP ${f.paymentRows.length + 1}`, amount: '', paid: false }] }));
  const removePayRow = (idx) => setForm((f) => ({ ...f, paymentRows: f.paymentRows.filter((_, i) => i !== idx) }));

  // pilih customer existing dari dropdown
  const pickCustomer = (kodeCust) => {
    const c = custList.find((x) => x.kodeCust === kodeCust);
    if (c) setF({ kodeCust: c.kodeCust, customer: c.namaCust || '', customerAddress: c.alamatCust || '', customerEmail: c.emailCust || '', customerWA: c.waCust || c.noTelpCust || '' });
    else setF({ kodeCust });
  };

  // ---- lampiran PO customer ----
  const [poDrag, setPoDrag] = useState(false);
  const addPoFiles = (fileList) => {
    const baru = Array.from(fileList || [])
      .filter((f) => /^image\//.test(f.type) || f.type === 'application/pdf' || /\.(pdf|heic|heif)$/i.test(f.name))
      .map((f) => {
        const isPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
        return { file: f, name: f.name || (isPdf ? 'PO.pdf' : 'PO.jpg'), type: isPdf ? 'pdf' : 'image', preview: isPdf ? null : URL.createObjectURL(f) };
      });
    if (baru.length) setForm((f) => ({ ...f, poAttachments: [...f.poAttachments, ...baru] }));
  };
  const removePo = (i) => setForm((f) => ({ ...f, poAttachments: f.poAttachments.filter((_, j) => j !== i) }));
  const onPoPaste = (e) => {
    const files = Array.from(e.clipboardData?.files || []);
    if (files.length) { e.preventDefault(); e.stopPropagation(); addPoFiles(files); }
  };

  // baris pengeluaran lain yang terisi → lainRincian; lainNominal/lainKet = ringkasan (dipakai sync invoice lama)
  const lainPayload = (it) => {
    const lainRincian = (it.lainRows || [])
      .map((r) => ({ nominal: numParse(r.nominal), ket: (r.ket || '').trim() }))
      .filter((r) => r.nominal || r.ket);
    return {
      lainRincian,
      lainNominal: lainRincian.reduce((a, r) => a + r.nominal, 0),
      lainKet: lainRincian.map((r) => r.ket).filter(Boolean).join(', '),
    };
  };

  const buildFormData = (src) => {
    const fm = src || form;   // src: form terbaru (autosave popup costing, sebelum state ter-update)
    const fd = new FormData();
    const itemsPayload = fm.items.map((it, idx) => {
      const existingUrls = it.images.filter((im) => im.url).map((im) => im.url);
      it.images.filter((im) => im.file).forEach((im) => fd.append(`item_${idx}_image`, im.file));
      // posisi gambar BARU di urutan akhir; tanpa ini backend menaruhnya di belakang gambar lama
      const posisiBaru = it.images.map((im, i) => (im.file ? i : -1)).filter((i) => i >= 0);
      const costing = {};
      CATEGORIES.forEach((c) => { costing[c] = numParse(it.costing[c]); });
      return { pid: it.pid || null, kategori: it.kategori || '', judul: it.judul || '', images: existingUrls, posisiBaru, details: it.details, harga: numParse(it.harga), qty: numParse(it.qty), costing, costingRincian: it.costingRincian || {}, ...lainPayload(it) };
    });
    fd.append('items', JSON.stringify(itemsPayload));
    fd.append('poAttachments', JSON.stringify(fm.poAttachments.filter((a) => a.url).map(({ url, name, type, uploadedAt }) => ({ url, name, type, uploadedAt }))));
    fm.poAttachments.filter((a) => a.file).forEach((a) => fd.append('po_file', a.file, a.name));
    fd.append('paymentRows', JSON.stringify(fm.paymentRows.filter((p) => p.label || p.amount).map((p) => ({ label: p.label, amount: numParse(p.amount), paid: !!p.paid }))));
    fd.append('kodeInvoice', fm.kodeInvoice);
    fd.append('docLabel', fm.docLabel);
    fd.append('kodeCust', fm.kodeCust);
    fd.append('customer', fm.customer);
    fd.append('customerAddress', fm.customerAddress);
    fd.append('customerEmail', fm.customerEmail);
    fd.append('customerWA', fm.customerWA);
    fd.append('tanggal', fm.tanggal);
    fd.append('deadline', fm.deadline);
    fd.append('targetKirim', fm.targetKirim || '');
    fd.append('discount', numParse(fm.discount));
    fd.append('estimasiOngkir', numParse(fm.estimasiOngkir));
    // grandTotal dihitung otomatis di backend (subtotal − discount − DP)
    fd.append('hideTotals', fm.hideTotals);
    fd.append('termsTemplateId', fm.termsTemplateId || '');
    fd.append('ongkirNote', fm.ongkirNote);
    fd.append('catatanPenerimaan', fm.catatanPenerimaan || '');
    fd.append('tampilCatatanPenerimaan', !!fm.tampilCatatanPenerimaan);
    fd.append('campaignId', fm.campaignId);
    fd.append('leadMonth', fm.leadMonth || '');
    fd.append('isRepeatOrder', fm.isRepeatOrder);
    fd.append('repeatRefCampaignId', fm.repeatRefCampaignId || '');
    if (fm.tnc) fd.append('tnc', JSON.stringify(fm.tnc));
    return fd;
  };

  const saveQuote = async ({ thenPdf, src, hanyaCosting } = {}) => {
    setSaving(true);
    try {
      const fd = buildFormData(src);
      // autosave dari popup costing: backend tidak menaikkan rev kalau isi yang dilihat customer tak berubah
      if (hanyaCosting) fd.append('hanyaCosting', 'true');
      const url = form.id ? `${baseUrl}/quotation/update/${form.id}` : `${baseUrl}/quotation/create`;
      const method = form.id ? 'PUT' : 'POST';
      const res = await fetch(url, { method, body: fd });
      const saved = await res.json();
      if (!res.ok) throw new Error(saved.message || 'Gagal simpan');
      setSaving(false);
      if (hitunganRef.current.pending && saved.id) {
        const hid = hitunganRef.current.pending; hitunganRef.current.pending = null;
        fetch(`${baseUrl}/kalkulator-hpp/${hid}/dipakai-quote`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ quoteId: saved.id }) }).catch(() => {});
      }
      // refresh lists
      fetchFolders();
      try { setCustList(await (await fetch(`${baseUrl}/accounting/cust/get`)).json()); } catch (e) { /* ignore */ }
      if (thenPdf && saved.id) {
        bukaTab(pdfUrl(baseUrl, saved));
      }
      // gambar yang baru diunggah sekarang punya URL di server → simpan berikutnya tidak
      // mengunggah ulang file yang sama (dicocokkan per posisi dgn form yang dikirim)
      const urlBaru = new Map();
      (src || form).items.forEach((it, i) => {
        const hasil = saved.items?.[i]?.images || [];
        if (hasil.length !== it.images.length) return;
        it.images.forEach((im, j) => { if (im.file) urlBaru.set(im.preview, hasil[j]); });
      });
      // stay on form in edit mode
      setForm((f) => ({
        ...f, id: saved.id, invoiceId: saved.invoiceId ?? f.invoiceId,
        items: f.items.map((it) => ({ ...it, images: it.images.map((im) => (im.file && urlBaru.has(im.preview) ? { url: urlBaru.get(im.preview) } : im)) })),
        // file PO yang baru diunggah sekarang sudah punya URL di server
        poAttachments: (saved.poAttachments || []).map((a) => ({ url: a.url, name: a.name, type: a.type, uploadedAt: a.uploadedAt })),
      }));
      return saved;
    } catch (e) {
      console.error('save quote', e);
      alert('Gagal menyimpan quote: ' + e.message);
      setSaving(false);
      return null;
    }
  };

  const changeStatus = async (qid, status) => {
    if (status === 'deal' && !window.confirm('Ubah jadi DEAL akan membuat Invoice resmi (masuk produksi & jurnal). Lanjutkan?')) return;
    try {
      const res = await fetch(`${baseUrl}/quotation/${qid}/status`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }),
      });
      const r = await res.json();
      if (!res.ok) throw new Error(r.message);
      if (customerDetail) fetchCustomerDetail(customerDetail.customer.kodeCust);
      fetchFolders();
      if (view === 'allQuotes') fetchAllQuotes();
    } catch (e) { alert('Gagal ubah status: ' + e.message); }
  };

  const finalizeQuote = async (qid, isDraft) => {
    // isDraft=false → finalkan; isDraft=true → kembalikan ke draft
    if (!isDraft && !window.confirm('Finalkan quote ini? Setelah final, tiap kali diedit nomor revisi (rev) akan naik +1.')) return;
    try {
      const res = await fetch(`${baseUrl}/quotation/${qid}/finalize`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ isDraft }),
      });
      const r = await res.json();
      if (!res.ok) throw new Error(r.message);
      if (form.id === qid) setForm((f) => ({ ...f, isDraft }));
      if (customerDetail) fetchCustomerDetail(customerDetail.customer.kodeCust);
      fetchFolders();
      if (view === 'allQuotes') fetchAllQuotes();
    } catch (e) { alert('Gagal ubah status draft: ' + e.message); }
  };

  // Duplikat quote: isinya sama persis, kode otomatis melanjutkan deret
  // (mis. /03 → /04). Setelah dibuat langsung dibuka di form supaya kodenya
  // masih bisa diubah sebelum dikirim ke customer.
  const [duplicating, setDuplicating] = useState(null); // id quote yang sedang diduplikat
  // Lightbox thumbnail daftar quote: { images: string[], idx: number }
  const [lightbox, setLightbox] = useState(null);
  // Semua quote boleh diduplikat — termasuk yang sudah Final/Deal/jadi Invoice.
  // Backend selalu membuat DRAFT baru berkode baru & melepas pid/invoiceId,
  // jadi dokumen asal tidak ikut berubah.
  const duplicateQuote = async (q) => {
    setDuplicating(q.id);
    try {
      const res = await fetch(`${baseUrl}/quotation/${q.id}/duplicate`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}),
      });
      const saved = await res.json();
      if (!res.ok) throw new Error(saved.message || 'Gagal duplikat');
      fetchFolders();
      if (view === 'allQuotes') fetchAllQuotes();
      await openEdit(saved.id);
    } catch (e) { alert('Gagal duplikat quote: ' + e.message); }
    setDuplicating(null);
  };

  const deleteQuote = async (q) => {
    const warn = q.invoiceId ? 'Quote ini sudah jadi Invoice. Menghapus quote TIDAK menghapus Invoice. Lanjutkan?' : 'Hapus quote ini?';
    if (!window.confirm(warn)) return;
    try {
      await fetch(`${baseUrl}/quotation/delete/${q.id}`, { method: 'DELETE' });
      if (customerDetail) fetchCustomerDetail(customerDetail.customer.kodeCust);
      fetchFolders();
      if (view === 'allQuotes') fetchAllQuotes();
    } catch (e) { alert('Gagal hapus: ' + e.message); }
  };

  // ================= styles =================
  const bg = dark ? '#1a1d21' : '#f5f6f8';
  const card = dark ? '#24282e' : '#ffffff';
  const border = dark ? '#3a3f47' : '#e2e5ea';
  const text = dark ? '#e9e9e9' : '#1c1c1c';
  const sub = dark ? '#9aa0a8' : '#6b7280';
  const primary = '#234dba';

  const statusBadge = (s) => {
    const map = { quote: { bg: '#6b7280', t: 'Quote' }, deal: { bg: '#1e7b34', t: 'Deal' }, lost: { bg: '#c0392b', t: 'Lost' } };
    const m = map[s] || map.quote;
    return <span style={{ background: m.bg, color: '#fff', padding: '2px 10px', borderRadius: 12, fontSize: 12, fontWeight: 600 }}>{m.t}</span>;
  };

  const inputStyle = { width: '100%', padding: '10px 12px', borderRadius: 8, border: `1px solid ${border}`, background: dark ? '#2b3038' : '#fff', color: text, fontSize: 16, boxSizing: 'border-box' };
  const ui = { input: inputStyle, card, border, text, sub, dark };
  const btn = (color) => ({ background: color, color: '#fff', border: 'none', borderRadius: 8, padding: '10px 16px', fontWeight: 600, cursor: 'pointer', fontSize: 14 });
  const btnGhost = { background: 'transparent', color: text, border: `1px solid ${border}`, borderRadius: 8, padding: '8px 14px', cursor: 'pointer', fontSize: 14 };
  // Tombol tab: tinggi & teks seragam; di HP jadi grid 2×2 sama besar (lihat .klf-quote-tabs)
  const tabBtn = { minHeight: 44, padding: '8px 12px', fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 4, border: `1px solid ${border}` };

  // ================= renders =================
  const renderTabs = () => (
    <div className="klf-quote-tabs">
      <button style={{ ...(view === 'folders' || view === 'customerDetail' ? btn(primary) : btnGhost), ...tabBtn }}
        onClick={() => { setView('folders'); fetchFolders(); }}>📁 Customer</button>
      <button style={{ ...(view === 'allQuotes' ? btn(primary) : btnGhost), ...tabBtn }}
        onClick={() => { setView('allQuotes'); fetchAllQuotes(); }}>🧾 Semua Quote</button>
      <div className="klf-quote-tabs-spacer" />
      <button style={{ ...btnGhost, ...tabBtn }} title="Atur template sub costing (Kayu, Jok, …)" onClick={() => setShowTplCosting(true)}>⚙️ Template Costing</button>
      <button style={{ ...btn('#1e7b34'), ...tabBtn }} onClick={() => openCreate(null)}>+ Quote Baru</button>
      <TemplateCostingManager open={showTplCosting} dark={dark} onClose={() => setShowTplCosting(false)} />
    </div>
  );

  const renderFolders = () => {
    const q = search.trim().toLowerCase();
    // dedupe by kodeCust (data lama bisa ada duplikat) + key unik → cegah bug render
    const seen = new Set();
    const uniqueFolders = folders.filter((c) => {
      const k = c.kodeCust || `__${c.namaCust}`;
      if (seen.has(k)) return false; seen.add(k); return true;
    });
    const filtered = q ? uniqueFolders.filter((c) => (c.namaCust || '').toLowerCase().includes(q)) : uniqueFolders;
    const selFolders = mergeSel.map((k) => uniqueFolders.find((c) => c.kodeCust === k)).filter(Boolean);
    const toggleSel = (k) => setMergeSel((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));
    const exitMerge = () => { setMergeMode(false); setMergeSel([]); setMergeMaster(null); };
    const doMerge = async () => {
      const master = selFolders.find((c) => c.kodeCust === mergeMaster);
      const dups = selFolders.filter((c) => c.kodeCust !== mergeMaster);
      if (!master || dups.length === 0) return;
      if (!window.confirm(`Gabungkan ${dups.length} folder ke "${master.namaCust}"?\n\nSemua quote, invoice & jurnal dipindah ke folder master, lalu folder lain dihapus.`)) return;
      setMergeBusy(true);
      try {
        const res = await fetch(`${baseUrl}/quotation/customer/merge`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ masterKode: master.kodeCust, dupKodes: dups.map((c) => c.kodeCust), oleh: user?.uid || '' }),
        });
        const r = await res.json();
        if (!res.ok) throw new Error(r.message);
        alert(`Berhasil digabung ke "${master.namaCust}".\nDipindah: ${r.dipindah.quotation} quote, ${r.dipindah.invoice} invoice, ${r.dipindah.jurnal} jurnal.`);
        exitMerge();
        fetchFolders();
        try { setCustList(await (await fetch(`${baseUrl}/accounting/cust/get`)).json()); } catch (e) { /* ignore */ }
      } catch (e) { alert('Gagal gabung folder: ' + e.message); }
      setMergeBusy(false);
    };
    return (
      <div style={{ paddingBottom: mergeMode ? 90 : 0 }}>
        <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
          <input placeholder="Cari customer…" value={search} onChange={(e) => setSearch(e.target.value)} style={{ ...inputStyle, flex: 1 }} />
          <button style={{ ...(mergeMode ? btn('#c0392b') : btnGhost), whiteSpace: 'nowrap', minHeight: 44 }}
            onClick={() => (mergeMode ? exitMerge() : setMergeMode(true))}>{mergeMode ? '✕ Batal' : '🔗 Gabung'}</button>
        </div>
        {mergeMode && (
          <p style={{ color: sub, fontSize: 13, marginTop: -6 }}>Tap folder yang dobel (min. 2), lalu tekan <b>Lanjut</b> untuk memilih folder master.</p>
        )}
        {loading && <p style={{ color: sub }}>Memuat…</p>}
        <div className="klf-quote-grid">
          {filtered.map((c, idx) => {
            const picked = mergeMode && mergeSel.includes(c.kodeCust);
            return (
            <div key={`${c.kodeCust || 'x'}-${idx}`} className="klf-quote-folder"
              style={{ background: card, border: picked ? '2px solid #1e40af' : `1px solid ${border}`, borderRadius: 12, padding: picked ? 15 : 16, cursor: 'pointer', position: 'relative' }}
              onClick={() => (mergeMode ? (c.kodeCust && toggleSel(c.kodeCust)) : fetchCustomerDetail(c.kodeCust))}>
              {mergeMode && (
                <span style={{ position: 'absolute', top: 10, right: 10, width: 24, height: 24, borderRadius: 12, border: `2px solid ${picked ? '#1e40af' : border}`, background: picked ? '#1e40af' : 'transparent', color: '#fff', fontSize: 14, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{picked ? '✓' : ''}</span>
              )}
              <div style={{ fontWeight: 700, color: text, fontSize: 16, marginBottom: 2, display: 'flex', alignItems: 'center', gap: 8, overflowWrap: 'anywhere', paddingRight: mergeMode ? 28 : 0 }}>
                <span style={{ fontSize: 24, lineHeight: 1 }}>📁</span>{c.namaCust || '(tanpa nama)'}
              </div>
              {mergeMode && <div style={{ color: sub, fontSize: 11 }}>Kode {c.kodeCust}{c.alamatCust ? ' · ' + c.alamatCust : ''}</div>}
              <div style={{ color: sub, fontSize: 13 }}>{c.waCust || c.noTelpCust || ''}</div>
              <div style={{ marginTop: 10, display: 'flex', justifyContent: 'space-between', fontSize: 13, color: sub }}>
                <span>{c.quoteCount} quote</span>
                <span style={{ fontWeight: 600, color: text }}>{rupiah(c.totalNilai)}</span>
              </div>
              {/* Total deal = quote yang sudah jadi Invoice resmi (status 'deal') */}
              <div style={{ marginTop: 4, display: 'flex', justifyContent: 'space-between', fontSize: 13, color: sub }}>
                <span>{c.dealCount || 0} deal</span>
                <span style={{ fontWeight: 600, color: (c.totalDeal || 0) > 0 ? '#1e7b34' : sub }}>{rupiah(c.totalDeal || 0)}</span>
              </div>
            </div>
            );
          })}
          {!loading && filtered.length === 0 && <p style={{ color: sub }}>Belum ada customer. Buat quote baru untuk menambah folder.</p>}
        </div>

        {/* bar bawah mode gabung */}
        {mergeMode && (
          <div style={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 1000, background: card, borderTop: `1px solid ${border}`, padding: '12px 16px calc(12px + env(safe-area-inset-bottom))', display: 'flex', alignItems: 'center', gap: 10, boxShadow: '0 -4px 16px rgba(0,0,0,.12)' }}>
            <span style={{ flex: 1, color: text, fontSize: 14 }}>{mergeSel.length} folder dipilih</span>
            <button style={{ ...btn('#1e40af'), minHeight: 44, opacity: mergeSel.length < 2 ? 0.5 : 1 }} disabled={mergeSel.length < 2}
              onClick={() => setMergeMaster(mergeSel[0])}>Lanjut →</button>
          </div>
        )}

        {/* sheet pilih master */}
        {mergeMode && mergeMaster && (
          <div onClick={() => !mergeBusy && setMergeMaster(null)}
            style={{ position: 'fixed', inset: 0, zIndex: 1001, background: 'rgba(0,0,0,.45)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
            <div onClick={(e) => e.stopPropagation()}
              style={{ background: card, width: '100%', maxWidth: 520, maxHeight: '85vh', overflowY: 'auto', borderRadius: '16px 16px 0 0', padding: '18px 16px calc(18px + env(safe-area-inset-bottom))' }}>
              <div style={{ fontWeight: 700, fontSize: 17, color: text, marginBottom: 4 }}>Pilih folder master</div>
              <div style={{ color: sub, fontSize: 13, marginBottom: 12 }}>Nama & data folder master yang dipakai. Isi folder lain (quote, invoice, jurnal) dipindah ke sini, lalu folder lain dihapus.</div>
              {selFolders.map((c) => {
                const on = c.kodeCust === mergeMaster;
                return (
                  <label key={c.kodeCust} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: 12, marginBottom: 8, borderRadius: 12, cursor: 'pointer', border: on ? '2px solid #1e40af' : `1px solid ${border}` }}>
                    <input type="radio" name="mergeMaster" checked={on} onChange={() => setMergeMaster(c.kodeCust)} style={{ marginTop: 4, width: 18, height: 18 }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700, color: text, overflowWrap: 'anywhere' }}>📁 {c.namaCust || '(tanpa nama)'} {on && <span style={{ fontSize: 11, background: '#1e40af', color: '#fff', borderRadius: 6, padding: '1px 6px', marginLeft: 4 }}>MASTER</span>}</div>
                      <div style={{ color: sub, fontSize: 12 }}>Kode {c.kodeCust} · {c.waCust || c.noTelpCust || 'tanpa telepon'}{c.alamatCust ? ' · ' + c.alamatCust : ''}</div>
                      <div style={{ color: sub, fontSize: 12, marginTop: 2 }}>{c.quoteCount} quote ({rupiah(c.totalNilai)}) · {c.dealCount || 0} deal</div>
                    </div>
                  </label>
                );
              })}
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <button style={{ ...btnGhost, flex: 1, minHeight: 46 }} disabled={mergeBusy} onClick={() => setMergeMaster(null)}>Kembali</button>
                <button style={{ ...btn('#1e7b34'), flex: 2, minHeight: 46 }} disabled={mergeBusy} onClick={doMerge}>{mergeBusy ? 'Menggabung…' : `Gabung ${selFolders.length} folder`}</button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  // Semua foto produk di dalam satu quote (urut item, foto utama tiap item dulu).
  // Dipakai untuk thumbnail di daftar quote supaya isi quote kelihatan tanpa
  // harus buka/PDF satu per satu.
  const quoteThumbs = (q) => (q.items || []).flatMap((it) => (it.images || []).filter(Boolean));

  const ThumbStrip = ({ q, size = 62, maxShown = 6 }) => {
    const all = quoteThumbs(q);
    if (all.length === 0) return null;
    const shown = all.slice(0, maxShown);
    const sisa = all.length - shown.length;
    return (
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
        {shown.map((u, i) => (
          <img
            key={i}
            src={`${baseUrl}${u}`}
            alt=""
            loading="lazy"
            title="Klik untuk perbesar"
            onClick={() => setLightbox({ images: all, idx: i })}
            style={{
              width: size, height: size, objectFit: 'cover', borderRadius: 8,
              border: `1px solid ${border}`, cursor: 'zoom-in', background: dark ? '#222' : '#f2f2f2',
            }}
          />
        ))}
        {sisa > 0 && (
          <div
            onClick={() => setLightbox({ images: all, idx: maxShown })}
            title={`Lihat ${sisa} foto lainnya`}
            style={{
              width: size, height: size, borderRadius: 8, border: `1px dashed ${border}`,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: sub, fontSize: 13, fontWeight: 600, cursor: 'zoom-in',
            }}
          >+{sisa}</div>
        )}
      </div>
    );
  };

  const renderCustomerDetail = () => {
    if (!customerDetail) return null;
    const c = customerDetail.customer || {};
    return (
      <div>
        <button style={{ ...btnGhost, marginBottom: 14 }} onClick={() => { setView('folders'); fetchFolders(); }}>← Kembali</button>
        <div style={{ background: card, border: `1px solid ${border}`, borderRadius: 12, padding: 16, marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ flex: 1, minWidth: 200 }}>
              {renamingFolder ? (
                <div style={{ display: 'grid', gap: 8, marginBottom: 6, maxWidth: 420 }}>
                  <label className="klf-fld"><span style={{ color: sub, fontSize: 12 }}>Nama folder</span>
                    <input autoFocus style={inputStyle} value={folderDraft.namaCust}
                      onChange={(e) => setFolderDraft((f) => ({ ...f, namaCust: e.target.value }))}
                      onKeyDown={(e) => { if (e.key === 'Escape') setRenamingFolder(false); }} /></label>
                  <label className="klf-fld"><span style={{ color: sub, fontSize: 12 }}>Nomor telepon / WA</span>
                    <input style={inputStyle} value={folderDraft.waCust}
                      onChange={(e) => setFolderDraft((f) => ({ ...f, waCust: e.target.value }))}
                      onKeyDown={(e) => { if (e.key === 'Escape') setRenamingFolder(false); }} /></label>
                  <label className="klf-fld"><span style={{ color: sub, fontSize: 12 }}>Alamat</span>
                    <input style={inputStyle} value={folderDraft.alamatCust}
                      onChange={(e) => setFolderDraft((f) => ({ ...f, alamatCust: e.target.value }))}
                      onKeyDown={(e) => { if (e.key === 'Enter') saveFolderRename(); if (e.key === 'Escape') setRenamingFolder(false); }} /></label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button style={btn('#1e7b34')} disabled={renamingBusy} onClick={saveFolderRename}>{renamingBusy ? 'Menyimpan…' : 'Simpan'}</button>
                    <button style={btnGhost} onClick={() => setRenamingFolder(false)}>Batal</button>
                  </div>
                </div>
              ) : (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
                    <div style={{ fontSize: 20, fontWeight: 700, color: text }}>📁 {c.namaCust || '(tanpa nama)'}</div>
                    <button title="Edit folder (nama, telepon, alamat)" style={{ ...btnGhost, padding: '4px 9px', fontSize: 13 }}
                      onClick={() => { setFolderDraft({ namaCust: c.namaCust || '', waCust: c.waCust || c.noTelpCust || '', alamatCust: c.alamatCust || '' }); setRenamingFolder(true); }}>✏️</button>
                  </div>
                  <div style={{ color: sub, fontSize: 14 }}>{c.waCust || c.noTelpCust || ''} {c.emailCust ? '· ' + c.emailCust : ''}</div>
                  {c.alamatCust && <div style={{ color: sub, fontSize: 13 }}>{c.alamatCust}</div>}
                </>
              )}
            </div>
            <button style={btn('#1e7b34')} onClick={() => openCreate(c)}>+ Quote Baru</button>
          </div>
        </div>

        <h6 style={{ color: text, marginBottom: 8 }}>Quote / Invoice</h6>
        <div style={{ display: 'grid', gap: 10 }}>
          {(customerDetail.quotes || []).map((q) => (
            <div key={q.id} style={{ background: card, border: `1px solid ${border}`, borderRadius: 10, padding: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <div>
                  <div style={{ fontWeight: 700, color: text }}>{q.kodeInvoice || '(tanpa kode)'} <span style={{ color: sub, fontWeight: 400, fontSize: 13 }}>rev {q.rev}</span></div>
                  <div style={{ color: sub, fontSize: 13 }}>{q.tanggal} · {rupiah(q.nilai)}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  {q.isDraft !== false && <span style={{ background: '#b7791f', color: '#fff', padding: '2px 10px', borderRadius: 12, fontSize: 12, fontWeight: 600 }}>DRAFT</span>}
                  {statusBadge(q.status)}
                  {q.invoiceId && <span style={{ fontSize: 12, color: '#1e7b34' }}>✔ Invoice</span>}
                </div>
              </div>
              <ThumbStrip q={q} />
              <div className="klf-quote-btnrow" style={{ marginTop: 10 }}>
                <a href={pdfUrl(baseUrl, q)} target="_blank" rel="noreferrer" style={{ ...btnGhost, textDecoration: 'none' }}>⬇ PDF</a>
                <a href={pdfUrl(baseUrl, q, 'pricelist')} target="_blank" rel="noreferrer" style={{ ...btnGhost, textDecoration: 'none' }}>Pricelist</a>
                <button style={btnGhost} onClick={() => openEdit(q.id)}>Edit</button>
                {/* Duplikat: berlaku untuk semua quote, termasuk yang sudah Deal / jadi Invoice. */}
                <button style={btnGhost} disabled={duplicating === q.id}
                  title="Buat salinan quote ini dengan kode baru (jadi draft baru, yang lama tidak berubah)"
                  onClick={() => duplicateQuote(q)}>{duplicating === q.id ? 'Menyalin…' : '⧉ Duplikat'}</button>
                {q.isDraft !== false && <button style={btn('#b7791f')} onClick={() => finalizeQuote(q.id, false)}>✓ Finalkan</button>}
                {q.status !== 'deal' && <button style={btn('#1e7b34')} onClick={() => changeStatus(q.id, 'deal')}>Deal</button>}
                {/* setelah jadi Invoice (Deal), Lost & Hapus dikunci — batalkan invoice di modul Invoice dulu */}
                {!q.invoiceId && q.status !== 'lost' && <button style={btnGhost} onClick={() => changeStatus(q.id, 'lost')}>Lost</button>}
                {!q.invoiceId && <button style={{ ...btnGhost, color: '#c0392b' }} onClick={() => deleteQuote(q)}>Hapus</button>}
              </div>
              {q.invoiceId && <div style={{ color: sub, fontSize: 12, marginTop: 8 }}>🔒 Sudah jadi Invoice. Edit harga/qty/item di sini otomatis sinkron ke Invoice. Untuk membatalkan, hapus invoice-nya di modul Invoice (quote akan kembali bisa diubah).</div>}
            </div>
          ))}
          {(customerDetail.quotes || []).length === 0 && <p style={{ color: sub }}>Belum ada quote untuk customer ini.</p>}
        </div>
      </div>
    );
  };

  const renderAllQuotes = () => {
    const filtered = allQuotes.filter((q) =>
      (q.kodeInvoice || '').toLowerCase().includes(search.toLowerCase()) ||
      (q.customer || '').toLowerCase().includes(search.toLowerCase()));
    return (
      <div>
        <input placeholder="Cari kode / customer…" value={search} onChange={(e) => setSearch(e.target.value)} style={{ ...inputStyle, marginBottom: 14 }} />
        {/* HP: kartu per quote */}
        <div className="klf-only-mobile" style={{ display: 'grid', gap: 10 }}>
          {filtered.map((q) => {
            const nilai = (q.items || []).reduce((a, it) => a + (Number(it.harga) || 0) * (Number(it.qty) || 0), 0) - (Number(q.discount) || 0);
            return (
              <div key={q.id} style={{ background: card, border: `1px solid ${border}`, borderRadius: 12, padding: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, color: text, overflowWrap: 'anywhere' }}>{q.customer || '(tanpa nama)'}</div>
                    <div style={{ color: sub, fontSize: 13, overflowWrap: 'anywhere' }}>{q.kodeInvoice} · rev {q.rev}</div>
                  </div>
                  {statusBadge(q.status)}
                </div>
                <div style={{ fontWeight: 700, color: text, fontSize: 15, marginTop: 6 }}>{rupiah(nilai)}</div>
                <ThumbStrip q={q} size={52} maxShown={5} />
                <div className="klf-quote-btnrow" style={{ marginTop: 10 }}>
                  <a href={pdfUrl(baseUrl, q)} target="_blank" rel="noreferrer" style={{ ...btnGhost, textDecoration: 'none' }}>⬇ PDF</a>
                  <button style={btnGhost} onClick={() => openEdit(q.id)}>Edit</button>
                  <button style={btnGhost} disabled={duplicating === q.id} onClick={() => duplicateQuote(q)}>
                    {duplicating === q.id ? '…' : '⧉ Duplikat'}
                  </button>
                </div>
              </div>
            );
          })}
          {filtered.length === 0 && <p style={{ color: sub }}>Tidak ada quote.</p>}
        </div>
        <div className="klf-only-desktop" style={{ overflowX: 'auto', background: card, border: `1px solid ${border}`, borderRadius: 12 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 640, color: text }}>
            <thead>
              <tr style={{ background: dark ? '#2b3038' : '#f0f2f5' }}>
                {['No', 'Foto', 'Kode', 'Customer', 'Nilai', 'Rev', 'Status', 'Aksi'].map((h) => (
                  <th key={h} style={{ textAlign: 'left', padding: '10px 12px', fontSize: 13, color: sub }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((q, i) => {
                const nilai = (q.items || []).reduce((a, it) => a + (Number(it.harga) || 0) * (Number(it.qty) || 0), 0) - (Number(q.discount) || 0);
                return (
                  <tr key={q.id} style={{ borderTop: `1px solid ${border}` }}>
                    <td style={{ padding: '10px 12px' }}>{i + 1}</td>
                    <td style={{ padding: '6px 12px' }}><ThumbStrip q={q} size={40} maxShown={3} /></td>
                    <td style={{ padding: '10px 12px', fontWeight: 600 }}>{q.kodeInvoice}</td>
                    <td style={{ padding: '10px 12px' }}>{q.customer}</td>
                    <td style={{ padding: '10px 12px' }}>{rupiah(nilai)}</td>
                    <td style={{ padding: '10px 12px' }}>{q.rev}</td>
                    <td style={{ padding: '10px 12px' }}>{statusBadge(q.status)}</td>
                    <td style={{ padding: '10px 12px' }}>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <a href={pdfUrl(baseUrl, q)} target="_blank" rel="noreferrer" style={{ ...btnGhost, padding: '5px 10px', textDecoration: 'none' }}>PDF</a>
                        <button style={{ ...btnGhost, padding: '5px 10px' }} onClick={() => openEdit(q.id)}>Edit</button>
                        <button style={{ ...btnGhost, padding: '5px 10px' }} disabled={duplicating === q.id}
                          title="Buat salinan quote ini dengan kode baru" onClick={() => duplicateQuote(q)}>
                          {duplicating === q.id ? '…' : '⧉ Duplikat'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && <tr><td colSpan={8} style={{ padding: 16, color: sub }}>Tidak ada quote.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  // campaign yang boleh dipilih = yang benar-benar aktif di bulan lead terpilih
  const campaignsBulanLead = campaignsForMonth(campaigns, form.leadMonth);

  const renderForm = () => (
    <div>
      <button style={{ ...btnGhost, marginBottom: 14 }} onClick={() => { setView('folders'); fetchFolders(); }}>← Kembali</button>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 4 }}>
        <h5 style={{ color: text, margin: 0 }}>{form.id ? 'Edit' : 'Buat'} {form.docLabel === 'INVOICE' ? 'Invoice' : 'Quote'} {form.id ? `· rev ${form.rev || 1}` : ''}</h5>
        {form.id && (form.isDraft
          ? <span style={{ background: '#b7791f', color: '#fff', padding: '2px 10px', borderRadius: 12, fontSize: 12, fontWeight: 600 }}>DRAFT</span>
          : <span style={{ background: '#1e7b34', color: '#fff', padding: '2px 10px', borderRadius: 12, fontSize: 12, fontWeight: 600 }}>FINAL</span>)}
        {form.id && (form.isDraft
          ? <button style={{ ...btnGhost, padding: '4px 12px' }} onClick={() => finalizeQuote(form.id, false)}>✓ Finalkan</button>
          : <button style={{ ...btnGhost, padding: '4px 12px' }} onClick={() => finalizeQuote(form.id, true)}>↩ Kembalikan ke draft</button>)}
      </div>
      {form.id && (
        <div style={{ color: sub, fontSize: 12, marginBottom: 10 }}>
          {form.isDraft
            ? 'Mode DRAFT — menyimpan perubahan tidak menaikkan nomor revisi. Klik Finalkan saat siap kirim ke customer.'
            : 'Mode FINAL — tiap simpan perubahan menaikkan rev +1 (revisi resmi).'}
        </div>
      )}

      {/* HEADER */}
      <div style={{ background: card, border: `1px solid ${border}`, borderRadius: 12, padding: 16, marginBottom: 16 }}>
        <div className="klf-quote-form-grid">
          <label className="klf-fld"><span style={{ color: sub }}>Kode</span>
            <input style={inputStyle} value={form.kodeInvoice} onChange={(e) => setF({ kodeInvoice: e.target.value })} placeholder="mis. Mila/26/VI/01" /></label>
          <label className="klf-fld"><span style={{ color: sub }}>Tipe dokumen</span>
            <select style={inputStyle} value={form.docLabel} onChange={(e) => setF({ docLabel: e.target.value })}>
              <option value="QUOTATION">Quotation</option><option value="INVOICE">Invoice</option></select></label>
          <label className="klf-fld"><span style={{ color: sub }}>Customer (pilih / cari)</span>
            <SearchableSelect ui={ui} value={form.kodeCust} onChange={pickCustomer} placeholder="— baru / ketik manual —"
              options={[{ value: '', label: '— baru / ketik manual —' }, ...custList.map((c, i) => ({ value: c.kodeCust || `__${i}`, label: c.namaCust || '(tanpa nama)' }))]} /></label>
          <label className="klf-fld"><span style={{ color: sub }}>Nama customer</span>
            <input style={inputStyle} value={form.customer} onChange={(e) => setF({ customer: e.target.value })} /></label>
          <label className="klf-fld"><span style={{ color: sub }}>Telepon penerima (order ini)</span>
            <input style={inputStyle} value={form.customerWA} onChange={(e) => setF({ customerWA: e.target.value })} /></label>
          <label className="klf-fld"><span style={{ color: sub }}>Email</span>
            <input style={inputStyle} value={form.customerEmail} onChange={(e) => setF({ customerEmail: e.target.value })} /></label>
          <label className="klf-fld klf-fld-full"><span style={{ color: sub }}>Alamat pengiriman (order ini)</span>
            <input style={inputStyle} value={form.customerAddress} onChange={(e) => setF({ customerAddress: e.target.value })} />
            <small style={{ color: sub, fontSize: 12 }}>Terisi dari data customer, bisa diubah khusus order ini (tidak mengubah data customer). Alamat & telepon ini otomatis ikut ke Invoice, Detail Produk, Label & Pengiriman.</small></label>
          <label className="klf-fld"><span style={{ color: sub }}>Tanggal</span>
            <input type="date" style={inputStyle} value={form.tanggal} onChange={(e) => setF({ tanggal: e.target.value })} /></label>
          <label className="klf-fld"><span style={{ color: sub }}>Deadline</span>
            <input style={inputStyle} value={form.deadline} onChange={(e) => setF({ deadline: e.target.value })} placeholder="mis. 3-4 weeks after payment" /></label>
          <label className="klf-fld"><span style={{ color: sub }}>Target Kirim (tanggal)</span>
            <input type="date" style={inputStyle} value={form.targetKirim} onChange={(e) => setF({ targetKirim: e.target.value })} /></label>
        </div>
      </div>

      {/* ITEMS */}
      <h6 style={{ color: text }}>Item</h6>
      <div style={{ display: 'grid', gap: 12, marginBottom: 12 }}>
        {form.items.map((it, idx) => (
          <div key={idx} style={{ background: card, border: `1px solid ${border}`, borderRadius: 12, padding: 14 }} onPaste={(e) => onCardPaste(idx, e)}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <strong style={{ color: text }}>Item #{idx + 1}</strong>
              {form.items.length > 1 && <button style={{ ...btnGhost, color: '#c0392b', padding: '4px 10px' }} onClick={() => removeItem(idx)}>Hapus</button>}
            </div>

            {/* judul produk + kategori (→ Projects.NamaBarang & kategori) */}
            <div className="klf-quote-form-grid" style={{ marginBottom: 10 }}>
              <label className="klf-fld"><span style={{ color: sub }}>Judul produk <span style={{ fontSize: 11 }}>(jadi Product Name di Invoice)</span></span>
                <input style={inputStyle} value={it.judul} placeholder="mis. Kursi Teras - Loreta" onChange={(e) => updateItem(idx, { judul: e.target.value })} /></label>
              <label className="klf-fld"><span style={{ color: sub }}>Kategori produk</span>
                <SearchableSelect ui={ui} value={it.kategori} placeholder="Pilih kategori…"
                  options={[{ value: '', label: '— tanpa kategori —' }, ...prodCats.map((c) => ({ value: c.name, label: c.name }))]}
                  onChange={(v) => updateItem(idx, { kategori: v })} /></label>
            </div>

            {/* gambar: thumbnail + zona drag & drop. Foto pertama (badge ⭐) = foto utama di PDF */}
            {it.images.length > 0 && (
              <div style={{ marginBottom: 8 }}>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  {it.images.map((im, i) => {
                    const banyak = it.images.length > 1;
                    const diseret = imgDrag && imgDrag.idx === idx && imgDrag.from === i;
                    const dituju = imgDrag && imgDrag.idx === idx && imgDrag.over === i && !diseret;
                    const navBtn = (off) => ({
                      flex: 1, height: 32, padding: 0, fontSize: 16, lineHeight: 1, borderRadius: 6, border: `1px solid ${border}`,
                      background: 'transparent', color: text, cursor: off ? 'default' : 'pointer', opacity: off ? 0.3 : 1,
                    });
                    return (
                      <div key={im.url || im.preview} draggable={banyak}
                        onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); setImgDrag({ idx, from: i, over: i }); }}
                        onDragOver={(e) => {
                          if (!imgDrag || imgDrag.idx !== idx) return;
                          e.preventDefault();
                          if (imgDrag.over !== i) setImgDrag({ ...imgDrag, over: i });
                        }}
                        onDrop={(e) => {
                          if (!imgDrag || imgDrag.idx !== idx) return;
                          e.preventDefault();
                          moveImage(idx, imgDrag.from, i);
                          setImgDrag(null);
                        }}
                        onDragEnd={() => setImgDrag(null)}
                        style={{ width: 104, opacity: diseret ? 0.4 : 1 }}>
                        <div style={{ position: 'relative' }}>
                          <img src={im.url ? `${baseUrl}${im.url}` : im.preview} alt="" title="Klik untuk perbesar" draggable={false}
                            onClick={() => setLightbox({ images: it.images.map((x) => x.url || x.preview), idx: i })}
                            style={{ display: 'block', width: 104, height: 92, objectFit: 'cover', borderRadius: 8, cursor: 'zoom-in', border: i === 0 ? `2px solid ${primary}` : `1px solid ${border}`, outline: dituju ? `3px dashed ${primary}` : 'none', outlineOffset: 2 }} />
                          <span style={{ position: 'absolute', bottom: 4, left: 4, background: i === 0 ? primary : 'rgba(0,0,0,.6)', color: '#fff', fontSize: 10, padding: '1px 6px', borderRadius: 6, pointerEvents: 'none' }}>{i === 0 ? '⭐ Utama' : i + 1}</span>
                          <button type="button" title="Hapus gambar" onClick={() => removeItemImage(idx, i)} style={{ position: 'absolute', top: -8, right: -8, background: '#c0392b', color: '#fff', border: 'none', borderRadius: '50%', width: 24, height: 24, padding: 0, cursor: 'pointer', lineHeight: '22px' }}>×</button>
                        </div>
                        {banyak && (
                          <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
                            <button type="button" title="Geser ke depan" aria-label="Geser ke depan" disabled={i === 0} onClick={() => moveImage(idx, i, i - 1)} style={navBtn(i === 0)}>‹</button>
                            <button type="button" title="Jadikan foto utama" aria-label="Jadikan foto utama" disabled={i === 0} onClick={() => makeImageMain(idx, i)} style={navBtn(i === 0)}>☆</button>
                            <button type="button" title="Geser ke belakang" aria-label="Geser ke belakang" disabled={i === it.images.length - 1} onClick={() => moveImage(idx, i, i + 1)} style={navBtn(i === it.images.length - 1)}>›</button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                {it.images.length > 1 && (
                  <div style={{ fontSize: 11, color: sub, marginTop: 6 }}>Seret gambar atau pakai ‹ › untuk atur urutan. ☆ = jadikan foto utama (paling besar di PDF).</div>
                )}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, alignItems: 'stretch', marginBottom: 10 }}>
              <label
                onDragOver={(e) => { e.preventDefault(); setDragIdx(idx); }}
                onDragLeave={() => setDragIdx(null)}
                onDrop={(e) => { e.preventDefault(); setDragIdx(null); handleDropFiles(idx, e); }}
                style={{
                  flex: 1, border: `2px dashed ${dragIdx === idx ? primary : border}`, borderRadius: 8,
                  padding: '16px', textAlign: 'center', cursor: 'pointer', color: sub,
                  background: dragIdx === idx ? (dark ? '#1c2733' : '#eef4ff') : 'transparent', transition: 'all .15s',
                }}>
                <div style={{ fontSize: 22, marginBottom: 4 }}>🖼️</div>
                <div style={{ fontSize: 13, lineHeight: 1.4 }}>
                  Drag &amp; drop gambar di sini
                  <br /><span style={{ fontSize: 11 }}>(dari Photos / Finder), klik untuk pilih file, atau paste (Cmd+V)</span>
                </div>
                <input type="file" accept="image/*,.heic,.heif" multiple style={{ display: 'none' }} onChange={(e) => { addItemImages(idx, e.target.files); e.target.value = ''; }} />
              </label>
              <button type="button" title="Tempel dari clipboard" onClick={() => pasteImageFromClipboard(idx)}
                style={{ ...btnGhost, width: 52, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>📋</button>
            </div>

            {/* template deskripsi */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 6, alignItems: 'center' }}>
              <div style={{ flex: 1 }}>
                <SearchableSelect ui={ui} value="" placeholder="↧ Sisipkan template deskripsi…"
                  options={descTpls.map((t, i) => ({ value: t.id || `__${i}`, label: t.nama }))}
                  onChange={(id) => applyDescTemplate(idx, id)} />
              </div>
              <button style={{ ...btnGhost, padding: '8px 10px' }} title="Kelola template deskripsi" onClick={() => setTplMgr('desc')}>⚙</button>
            </div>

            <textarea style={{ ...inputStyle, minHeight: 96, resize: 'vertical', fontFamily: 'inherit' }} placeholder={'Dimensi : ...\nBahan : ...\nFinishing : ...'} value={it.details} onChange={(e) => updateItem(idx, { details: e.target.value })} />

            <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
              <label className="klf-fld" style={{ flex: 1 }}><span style={{ color: sub }}>Harga satuan</span>
                <input inputMode="numeric" style={inputStyle} value={it.harga} onChange={(e) => updateItem(idx, { harga: formatRibuan(e.target.value) })} /></label>
              <label className="klf-fld" style={{ width: 90 }}><span style={{ color: sub }}>Qty</span>
                <input inputMode="numeric" style={inputStyle} value={it.qty} onChange={(e) => updateItem(idx, { qty: e.target.value })} /></label>
            </div>
            <div style={{ textAlign: 'right', color: sub, fontSize: 13, marginTop: 6 }}>Total: <strong style={{ color: text }}>{rupiah(numParse(it.harga) * numParse(it.qty))}</strong></div>

            {/* ringkasan HPP & margin per item (internal, tidak dicetak di PDF) */}
            {(() => {
              const fin = itemFin[idx] || {};
              const real = itemReal[idx];
              const marginColor = fin.marginTotal >= 0 ? '#1e7b34' : '#c0392b';
              return (
                <div className="klf-quote-itemfin" style={{ marginTop: 8, background: dark ? '#20262e' : '#f4f7fb', border: `1px solid ${border}`, borderRadius: 8, padding: '10px 12px' }}>
                  <div className="klf-itemfin-cell">
                    <span style={{ color: sub, fontSize: 12 }}>Total HPP</span>
                    <strong style={{ color: text, fontSize: 14 }}>{rupiah(fin.hppTotal)}</strong>
                    <span style={{ color: sub, fontSize: 11 }}>{rupiah(fin.hppUnit)}/unit{fin.lainUnit ? ` · termasuk lain ${rupiah(fin.lainUnit)}` : ''}</span>
                  </div>
                  <div className="klf-itemfin-cell">
                    <span style={{ color: sub, fontSize: 12 }}>Total Margin</span>
                    <strong style={{ color: marginColor, fontSize: 14 }}>{rupiah(fin.marginTotal)}</strong>
                    <span style={{ color: marginColor, fontSize: 11 }}>{(fin.marginPct || 0).toFixed(1)}%</span>
                  </div>
                  <div className="klf-itemfin-cell">
                    <span style={{ color: sub, fontSize: 12 }}>Margin per piece</span>
                    <strong style={{ color: marginColor, fontSize: 14 }}>{rupiah(fin.marginPerUnit)}</strong>
                  </div>
                  {/* patokan harga jual, bukan nilai yang dipakai/disimpan */}
                  <div className="klf-itemfin-cell">
                    <span style={{ color: sub, fontSize: 12 }}>Harga rekomendasi 30%</span>
                    <strong style={{ color: fin.rekomendasi30 ? '#013175' : sub, fontSize: 14 }}>
                      {fin.rekomendasi30 ? rupiah(fin.rekomendasi30) : '—'}
                    </strong>
                    <span style={{ color: sub, fontSize: 11 }}>HPP/unit ÷ 0,7</span>
                  </div>
                  {fin.hppTotal === 0 && (
                    <div style={{ color: '#b7791f', fontSize: 11, alignSelf: 'center' }}>⚠ Costing belum diisi — margin belum akurat</div>
                  )}
                  {real && (
                    <>
                      <div className="klf-itemfin-cell" style={{ borderLeft: `2px solid ${border}`, paddingLeft: 10 }}>
                        <span style={{ color: sub, fontSize: 12 }}>HPP Real</span>
                        <strong style={{ color: text, fontSize: 14 }}>{rupiah(real.hppTotal)}</strong>
                        <span style={{ color: sub, fontSize: 11 }}>{rupiah(real.hppUnit)}/unit · selisih {real.hppUnit - fin.hppKategoriUnit >= 0 ? '+' : ''}{rupiah(real.hppUnit - fin.hppKategoriUnit)}/unit</span>
                      </div>
                      <div className="klf-itemfin-cell">
                        <span style={{ color: sub, fontSize: 12 }}>Margin Real</span>
                        <strong style={{ color: real.marginTotal >= 0 ? '#1e7b34' : '#c0392b', fontSize: 14 }}>{rupiah(real.marginTotal)}</strong>
                        <span style={{ color: real.marginTotal >= 0 ? '#1e7b34' : '#c0392b', fontSize: 11 }}>{(real.marginPct || 0).toFixed(1)}%</span>
                      </div>
                    </>
                  )}
                </div>
              );
            })()}

            {/* Kalkulator HPP: hitung costing item ini (quote harus tersimpan dulu) */}
            <button style={{ ...btnGhost, width: '100%', marginTop: 8, textAlign: 'left' }} onClick={() => {
              if (!form.id) { alert('Simpan quote dulu, lalu tekan Hitung HPP lagi.'); return; }
              navigate(`/kalkulator-hpp/baru?quoteId=${form.id}&idx=${idx}`);
            }}>🧮 Hitung HPP item ini (Kalkulator HPP)</button>
            {/* costing accordion */}
            <button style={{ ...btnGhost, width: '100%', marginTop: 8, textAlign: 'left' }} onClick={() => updateItem(idx, { costingOpen: !it.costingOpen })}>
              {it.costingOpen ? '▾' : '▸'} Costing (biaya per kategori) — masuk sebagai budget saat jadi Invoice{itemReal[idx] ? ' · Real dari SPK/Projects ditampilkan di bawah tiap kolom' : ''}
            </button>
            {it.costingOpen && (
              <div className="klf-quote-costing" style={{ marginTop: 10 }}>
                {CATEGORIES.map((cat) => {
                  const rc = itemReal[idx] && itemReal[idx].categories ? itemReal[idx].categories[cat] : null;
                  const budget = numParse(it.costing[cat]);
                  // baris real: hanya tampil kalau ada angka (budget atau real)
                  const showReal = rc && (rc.real > 0 || budget > 0);
                  const realLabel = !rc ? '' : rc.source === 'spk' ? `SPK${rc.supplier ? ' ' + rc.supplier : ''}` : rc.source === 'tenaga' ? `borong tenaga${rc.supplier ? ' ' + rc.supplier : ''} (pakai estimasi)` : 'masih estimasi';
                  const diff = rc ? rc.real - budget : 0;
                  const rincian = (it.costingRincian || {})[cat] || [];
                  return (
                    <div key={cat} className="klf-fld"><span style={{ color: sub, fontSize: 12 }}>{labelKategori(cat)}</span>
                      {/* klik → popup sub costing (total langsung atau rincian) */}
                      <button type="button" onClick={() => setRincianSheet({ idx, cat })}
                        style={{ ...inputStyle, padding: '8px 10px', minHeight: 42, display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', textAlign: 'left',
                          borderColor: rincian.length ? '#2563eb' : border, fontWeight: budget ? 600 : 400, color: budget ? text : sub }}>
                        <span style={{ flex: 1 }}>{budget ? formatRibuan(budget) : '0'}</span>
                        {rincian.length > 0
                          ? <span style={{ fontSize: 11, fontWeight: 600, color: '#fff', background: '#2563eb', borderRadius: 10, padding: '2px 7px' }}>☰ {rincian.length}</span>
                          : <span style={{ fontSize: 15, color: sub }}>›</span>}
                      </button>
                      {rincian.length > 0 && (
                        <span style={{ fontSize: 11, color: sub, lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{rincian.map((r) => r.nama).filter(Boolean).join(', ')}</span>
                      )}
                      {showReal && (
                        <span style={{ fontSize: 11, color: rc.source === 'spk' ? (diff > 0 ? '#c0392b' : '#1e7b34') : sub, lineHeight: 1.3 }}>
                          Real: <b>{rupiah(rc.real)}</b>{diff !== 0 ? ` (${diff > 0 ? '+' : ''}${rupiah(diff)})` : ''} · {realLabel}
                        </span>
                      )}
                    </div>
                  );
                })}
                {/* pengeluaran lain per unit: perkiraan internal (tidak masuk estimasi Projects / laporan keuangan) */}
                <div className="klf-fld" style={{ gridColumn: '1 / -1' }}>
                  <span style={{ color: sub, fontSize: 12 }}>Pengeluaran lain / unit <span style={{ fontWeight: 400 }}>— perkiraan (mis. coating PPF, ongkir ke tukang)</span></span>
                  {(it.lainRows || []).map((r, ri) => {
                    const setRow = (patch) => updateItem(idx, { lainRows: it.lainRows.map((x, j) => (j === ri ? { ...x, ...patch } : x)) });
                    return (
                      <div key={ri} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <input inputMode="numeric" placeholder="0" style={{ ...inputStyle, flex: '1 1 110px', minWidth: 0 }} value={r.nominal}
                          onChange={(e) => setRow({ nominal: formatRibuan(e.target.value) })} />
                        <input placeholder="Keterangan" style={{ ...inputStyle, flex: '2 1 160px', minWidth: 0 }} value={r.ket}
                          onChange={(e) => setRow({ ket: e.target.value })} />
                        <button type="button" title="Hapus baris"
                          onClick={() => updateItem(idx, { lainRows: it.lainRows.length > 1 ? it.lainRows.filter((_, j) => j !== ri) : [{ nominal: '', ket: '' }] })}
                          style={{ flex: '0 0 auto', width: 42, height: 42, borderRadius: 8, border: `1px solid ${border}`, background: 'transparent', color: '#c0392b', fontSize: 18, cursor: 'pointer' }}>×</button>
                      </div>
                    );
                  })}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <button type="button" onClick={() => updateItem(idx, { lainRows: [...(it.lainRows || []), { nominal: '', ket: '' }] })}
                      style={{ minHeight: 40, padding: '6px 14px', borderRadius: 8, border: '1px dashed #2563eb', background: 'transparent', color: '#2563eb', fontWeight: 600, cursor: 'pointer' }}>
                      + Tambah pengeluaran
                    </button>
                    {(it.lainRows || []).length > 1 && (
                      <span style={{ fontSize: 12, color: sub }}>Total lain / unit: <b style={{ color: text }}>{rupiah(lainTotal(it))}</b></span>
                    )}
                  </div>
                </div>
              </div>
            )}
            <RincianCostingSheet
              open={!!rincianSheet && rincianSheet.idx === idx}
              category={rincianSheet && rincianSheet.cat} dark={dark}
              subtitle={it.judul || `Item ${idx + 1}`}
              total={rincianSheet ? numParse(it.costing[rincianSheet.cat]) : 0}
              rincian={rincianSheet ? ((it.costingRincian || {})[rincianSheet.cat] || []) : []}
              onClose={() => setRincianSheet(null)}
              onSave={({ total, rincian }) => {
                const cat = rincianSheet.cat;
                const cr = { ...(it.costingRincian || {}) };
                if (rincian.length) cr[cat] = rincian; else delete cr[cat];
                const patch = { costing: { ...it.costing, [cat]: formatRibuan(total) }, costingRincian: cr };
                updateItem(idx, patch);
                setRincianSheet(null);
                // Quote sudah DEAL: budget = estimasi di Invoice/Projects. Popup "Simpan"
                // langsung disimpan & disinkron (sama seperti popup di Invoice) — dulu cuma
                // mengubah form, sehingga estimasi Invoice tetap nilai lama kalau lupa klik Simpan.
                if (form.id && form.invoiceId) {
                  saveQuote({ hanyaCosting: true, src: { ...form, items: form.items.map((x, i) => (i === idx ? { ...x, ...patch } : x)) } });
                }
              }}
            />
          </div>
        ))}
      </div>
      <button style={{ ...btnGhost, width: '100%', marginBottom: 16, padding: '12px' }} onClick={addItem}>+ Tambah Item</button>

      {/* LAMPIRAN PO CUSTOMER — ikut dicetak di PDF, halaman terpisah setelah invoice/quote */}
      <h6 style={{ color: text }}>Lampiran PO Customer</h6>
      <div style={{ background: card, border: `1px solid ${border}`, borderRadius: 12, padding: 14, marginBottom: 16 }} onPaste={onPoPaste}>
        {form.poAttachments.length > 0 && (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
            {form.poAttachments.map((a, i) => {
              const href = a.url ? `${baseUrl}${a.url}` : (a.preview || '');
              return (
                <div key={(a.url || a.name) + i} style={{ position: 'relative', width: 96 }}>
                  <a href={href || undefined} target="_blank" rel="noreferrer" title={a.name} style={{ textDecoration: 'none' }}
                    onClick={(e) => { if (!href) e.preventDefault(); }}>
                    {a.type === 'pdf' ? (
                      <div style={{ width: 96, height: 96, borderRadius: 8, border: `1px solid ${border}`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: sub, fontSize: 12 }}>
                        <span style={{ fontSize: 30 }}>📄</span>PDF
                      </div>
                    ) : (
                      <img src={href} alt={a.name} style={{ width: 96, height: 96, objectFit: 'cover', borderRadius: 8, border: `1px solid ${border}` }} />
                    )}
                  </a>
                  <div style={{ fontSize: 11, color: sub, marginTop: 3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={a.name}>
                    {a.file ? '● ' : ''}{a.name}
                  </div>
                  <button type="button" onClick={() => removePo(i)} title="Hapus lampiran"
                    style={{ position: 'absolute', top: -6, right: -6, background: '#c0392b', color: '#fff', border: 'none', borderRadius: '50%', width: 20, height: 20, cursor: 'pointer', lineHeight: '18px' }}>×</button>
                </div>
              );
            })}
          </div>
        )}
        <label
          onDragOver={(e) => { e.preventDefault(); setPoDrag(true); }}
          onDragLeave={() => setPoDrag(false)}
          onDrop={(e) => { e.preventDefault(); setPoDrag(false); addPoFiles(e.dataTransfer.files); }}
          style={{
            display: 'block', border: `2px dashed ${poDrag ? primary : border}`, borderRadius: 8, padding: 16, textAlign: 'center',
            cursor: 'pointer', color: sub, background: poDrag ? (dark ? '#1c2733' : '#eef4ff') : 'transparent', transition: 'all .15s',
          }}>
          <div style={{ fontSize: 22, marginBottom: 4 }}>🧾</div>
          <div style={{ fontSize: 13, lineHeight: 1.4 }}>
            Lampirkan PO customer (foto, scan, atau PDF)
            <br /><span style={{ fontSize: 11 }}>Drag &amp; drop, klik untuk pilih file, atau paste (Cmd+V). Ikut dicetak di PDF sebagai halaman terpisah setelah {form.status === 'deal' || form.invoiceId ? 'invoice' : 'quote'}.</span>
          </div>
          <input type="file" accept="image/*,.heic,.heif,application/pdf,.pdf" multiple style={{ display: 'none' }}
            onChange={(e) => { addPoFiles(e.target.files); e.target.value = ''; }} />
        </label>
        {form.poAttachments.some((a) => a.file) && (
          <div style={{ fontSize: 11, color: sub, marginTop: 6 }}>● = belum diunggah, tersimpan saat quote disimpan.</div>
        )}
      </div>

      {/* TOTALS + OPTIONS */}
      <div style={{ background: card, border: `1px solid ${border}`, borderRadius: 12, padding: 16, marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
          <span style={{ color: sub }}>Subtotal</span><strong style={{ color: text }}>{rupiah(subtotal)}</strong>
        </div>
        <label className="klf-fld" style={{ marginBottom: 10 }}><span style={{ color: sub }}>Discount</span>
          <input inputMode="numeric" style={inputStyle} value={form.discount} onChange={(e) => setF({ discount: formatRibuan(e.target.value) })} /></label>

        <div style={{ color: sub, fontSize: 13, marginBottom: 6 }}>Baris pembayaran (DP / termin) — bisa banyak</div>
        {form.paymentRows.map((p, i) => {
          const pct = termsPercents[i];
          const nominalPlaceholder = pct != null
            ? `≈ ${rupiah(Math.round(dpBase * pct / 100))} (${pct}%)`
            : 'Nominal';
          return (
            <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <input style={{ ...inputStyle, flex: '1 1 120px' }} placeholder="Label (mis. DP 1)" value={p.label} onChange={(e) => updatePayRow(i, { label: e.target.value })} />
              <input inputMode="numeric" style={{ ...inputStyle, flex: '1 1 120px' }} placeholder={nominalPlaceholder} value={p.amount} onChange={(e) => updatePayRow(i, { amount: formatRibuan(e.target.value) })} />
              <label style={{ display: 'flex', gap: 6, alignItems: 'center', color: p.paid ? '#1e7b34' : sub, fontWeight: p.paid ? 700 : 400, cursor: 'pointer', whiteSpace: 'nowrap', fontSize: 13 }}>
                <input type="checkbox" checked={!!p.paid} onChange={(e) => updatePayRow(i, { paid: e.target.checked })} />
                *PAID
              </label>
              <button style={{ ...btnGhost, color: '#c0392b' }} onClick={() => removePayRow(i)}>×</button>
            </div>
          );
        })}
        <button style={{ ...btnGhost, marginBottom: 12 }} onClick={addPayRow}>+ Baris pembayaran</button>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, padding: '10px 12px', background: dark ? '#2b3038' : '#eef1f6', borderRadius: 8 }}>
          <span style={{ color: sub, fontWeight: 600 }}>Grand Total <span style={{ fontWeight: 400, fontSize: 12 }}>(otomatis: subtotal − discount − DP)</span></span>
          <strong style={{ color: grandTotalCalc < 0 ? '#c0392b' : text, fontSize: 18 }}>{rupiah(grandTotalCalc)}</strong>
        </div>

        <label className="klf-fld" style={{ marginBottom: 10 }}>
          <span style={{ color: sub }}>🔒 Estimasi biaya ongkir <span style={{ fontSize: 12 }}>(internal — menambah HPP & mengurangi margin, tidak dicetak)</span></span>
          <input inputMode="numeric" placeholder="0" style={inputStyle} value={form.estimasiOngkir} onChange={(e) => setF({ estimasiOngkir: formatRibuan(e.target.value) })} />
        </label>

        {/* ringkasan margin invoice (internal — tidak muncul di PDF customer) */}
        <div style={{ border: `1px solid ${border}`, borderRadius: 10, padding: '12px 14px', marginBottom: 12, background: dark ? '#20262e' : '#f4f7fb' }}>
          <div style={{ color: sub, fontSize: 12, fontWeight: 600, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
            🔒 Ringkasan Margin (internal) <span style={{ fontWeight: 400 }}>— tidak dicetak di PDF</span>
          </div>
          <div className="klf-quote-margin-grid">
            <div className="klf-margin-cell">
              <span style={{ color: sub, fontSize: 12 }}>Total Penjualan{numParse(form.discount) > 0 ? ' (stlh diskon)' : ''}</span>
              <strong style={{ color: text, fontSize: 15 }}>{rupiah(totalPenjualanNet)}</strong>
            </div>
            <div className="klf-margin-cell">
              <span style={{ color: sub, fontSize: 12 }}>Total HPP</span>
              <strong style={{ color: text, fontSize: 15 }}>{rupiah(totalHPP)}</strong>
              {(totalLainEst > 0 || estimasiOngkir > 0) && (
                <span style={{ color: sub, fontSize: 11 }}>
                  costing {rupiah(totalHPPKategori)}{totalLainEst > 0 ? ` + lain ${rupiah(totalLainEst)}` : ''}{estimasiOngkir > 0 ? ` + ongkir ${rupiah(estimasiOngkir)}` : ''}
                </span>
              )}
            </div>
            <div className="klf-margin-cell">
              <span style={{ color: sub, fontSize: 12 }}>Total Margin{numParse(form.discount) > 0 ? ' (stlh diskon)' : ''}</span>
              <strong style={{ color: totalMargin >= 0 ? '#1e7b34' : '#c0392b', fontSize: 16 }}>{rupiah(totalMargin)}</strong>
              <span style={{ color: totalMargin >= 0 ? '#1e7b34' : '#c0392b', fontSize: 12 }}>{totalMarginPct.toFixed(1)}%</span>
            </div>
          </div>
          {/* baris REAL — hanya quote yang sudah Deal (data dari Projects/SPK & Jurnal Pengeluaran Order invoice) */}
          {hasReal && (
            <>
              <div style={{ color: sub, fontSize: 12, fontWeight: 600, margin: '12px 0 6px' }}>
                📊 Real (dari Invoice {realCost.kodeInvoice || ''}) <span style={{ fontWeight: 400 }}>— SPK yang sudah ada harga dipakai, sisanya masih estimasi</span>
              </div>
              <div className="klf-quote-margin-grid">
                <div className="klf-margin-cell">
                  <span style={{ color: sub, fontSize: 12 }}>Total HPP Real</span>
                  <strong style={{ color: text, fontSize: 15 }}>{rupiah(totalHPPReal)}</strong>
                  <span style={{ color: totalHPPReal - totalHPPKategori > 0 ? '#c0392b' : '#1e7b34', fontSize: 12 }}>
                    {totalHPPReal - totalHPPKategori >= 0 ? '+' : ''}{rupiah(totalHPPReal - totalHPPKategori)} vs budget costing
                  </span>
                </div>
                <div className="klf-margin-cell" style={{ cursor: realCost.pengeluaran && realCost.pengeluaran.length ? 'pointer' : 'default' }} onClick={() => setPengeluaranOpen((o) => !o)}>
                  <span style={{ color: sub, fontSize: 12 }}>Pengeluaran Lain ({(realCost.pengeluaran || []).length}) {realCost.pengeluaran && realCost.pengeluaran.length ? (pengeluaranOpen ? '▾' : '▸') : ''}</span>
                  <strong style={{ color: text, fontSize: 15 }}>{rupiah(lainReal)}</strong>
                  <span style={{ color: sub, fontSize: 12 }}>
                    {lainRealPakaiEst ? 'belum ada yang dicatat — pakai perkiraan quote' : 'dari Jurnal Pengeluaran Order'}
                    {!lainRealPakaiEst && totalLainEst > 0 ? ` · perkiraan ${rupiah(totalLainEst)}` : ''}
                  </span>
                  {estimasiOngkir > 0 && <span style={{ color: sub, fontSize: 11 }}>+ ongkir {rupiah(estimasiOngkir)} (estimasi)</span>}
                </div>
                <div className="klf-margin-cell">
                  <span style={{ color: sub, fontSize: 12 }}>Total Margin Real{numParse(form.discount) > 0 ? ' (stlh diskon)' : ''}</span>
                  <strong style={{ color: totalMarginReal >= 0 ? '#1e7b34' : '#c0392b', fontSize: 16 }}>{rupiah(totalMarginReal)}</strong>
                  <span style={{ color: totalMarginReal >= 0 ? '#1e7b34' : '#c0392b', fontSize: 12 }}>
                    {totalMarginRealPct.toFixed(1)}% · {totalMarginReal - totalMargin >= 0 ? '+' : ''}{rupiah(totalMarginReal - totalMargin)} vs budget
                  </span>
                </div>
              </div>
              {pengeluaranOpen && realCost.pengeluaran && realCost.pengeluaran.length > 0 && (
                <table style={{ width: '100%', marginTop: 8, fontSize: 12, borderCollapse: 'collapse' }}>
                  <tbody>
                    {realCost.pengeluaran.map((x, i) => (
                      <tr key={x.id || i} style={{ borderTop: `1px solid ${border}` }}>
                        <td style={{ padding: '4px 6px', color: sub, whiteSpace: 'nowrap' }}>{x.tanggal ? String(x.tanggal).slice(0, 10) : '-'}</td>
                        <td style={{ padding: '4px 6px' }}>{x.kategori || '-'}</td>
                        <td style={{ padding: '4px 6px', color: sub }}>{x.keterangan || ''}</td>
                        <td style={{ padding: '4px 6px', textAlign: 'right', whiteSpace: 'nowrap' }}>{rupiah(x.nominal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          )}
        </div>

        <div className="klf-quote-form-grid">
          <label className="klf-fld"><span style={{ color: sub }}>Template Payment Terms</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <select style={{ ...inputStyle, flex: 1 }} value={form.termsTemplateId || ''} onChange={(e) => setF({ termsTemplateId: e.target.value })}>
                {terms.map((t) => <option key={t.id} value={t.id}>{t.nama}</option>)}
              </select>
              <button type="button" style={{ ...btnGhost, padding: '8px 10px' }} title="Kelola payment terms" onClick={() => setTplMgr('terms')}>⚙</button>
            </div></label>
          <label className="klf-fld"><span style={{ color: sub }}>Catatan ongkir</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <select style={{ ...inputStyle, flex: 1 }} value={form.ongkirNote} onChange={(e) => setF({ ongkirNote: e.target.value })}>
                {(ongkirNotes.length ? opsiOngkir(ongkirNotes, form.ongkirNote) : ONGKIR_OPTIONS).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              <button type="button" style={{ ...btnGhost, padding: '8px 10px' }} title="Kelola catatan ongkir" onClick={() => setShowOngkirMgr(true)}>⚙</button>
            </div></label>
          <OngkirNoteManager open={showOngkirMgr} dark={dark} onClose={() => setShowOngkirMgr(false)} />
          {/* Atribusi CRM: pilih BULAN LEAD MASUK dulu, campaign menyesuaikan bulan itu.
              ROI campaign dihitung per bulan lead, bukan bulan closing. */}
          <label className="klf-fld"><span style={{ color: sub }}>Bulan lead masuk</span>
            <select style={inputStyle} value={form.leadMonth}
              onChange={(e) => setF({ leadMonth: e.target.value })}>
              {monthChoices([form.leadMonth, toMonth(form.tanggal)]).map((m) => (
                <option key={m} value={m}>{labelBulan(m)}</option>
              ))}
            </select>
            <small style={{ color: sub, fontSize: 12 }}>Kapan lead masuk, bukan kapan closing</small>
          </label>
          <label className="klf-fld"><span style={{ color: sub }}>Campaign (CRM)</span>
            <select style={inputStyle} value={form.campaignId} onChange={(e) => setF({ campaignId: e.target.value })} disabled={form.isRepeatOrder}>
              <option value="organic">Organic / tanpa campaign</option>
              {campaignsBulanLead.map((c) => <option key={c.id} value={c.id}>{c.nama}</option>)}
            </select>
            {campaignsBulanLead.length === 0 ? (
              <small style={{ color: '#c0392b', fontSize: 12 }}>
                Belum ada campaign aktif di {labelBulan(form.leadMonth)} — import CSV Meta Ads bulan tsb di menu CRM.
              </small>
            ) : (
              <small style={{ color: sub, fontSize: 12 }}>Campaign yang aktif di {labelBulan(form.leadMonth)}</small>
            )}
            {form.campaignId && form.campaignId !== 'organic' && !campaignsBulanLead.some((c) => c.id === form.campaignId) && (
              <small style={{ color: '#c0392b', fontSize: 12 }}>
                Campaign tersimpan tidak aktif di bulan ini — pilih ulang campaign atau ganti bulan lead.
              </small>
            )}
          </label>
        </div>
        <div style={{ marginTop: 12 }}>
          <div style={{ color: sub, marginBottom: 4 }}>Catatan penerimaan barang <small>(ikut ke Invoice & form Pengiriman)</small></div>
          <CatatanPenerimaanInput
            value={form.catatanPenerimaan}
            onChange={(v) => setF({ catatanPenerimaan: v })}
            style={inputStyle}
            muted={sub}
            rows={2}
          />
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', color: text, cursor: 'pointer', marginTop: 6 }}>
            <input type="checkbox" checked={!!form.tampilCatatanPenerimaan} onChange={(e) => setF({ tampilCatatanPenerimaan: e.target.checked })} />
            Tampilkan catatan penerimaan di PDF
          </label>
        </div>
        <div style={{ display: 'flex', gap: 18, marginTop: 12, flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', color: text, cursor: 'pointer' }}>
            <input type="checkbox" checked={form.hideTotals} onChange={(e) => setF({ hideTotals: e.target.checked })} />
            Sembunyikan total (mode pricelist)
          </label>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', color: text, cursor: 'pointer' }}>
            <input type="checkbox" checked={form.isRepeatOrder} onChange={(e) => setF({ isRepeatOrder: e.target.checked })} />
            Repeat Order
          </label>
        </div>
        {form.isRepeatOrder && (
          <label className="klf-fld" style={{ marginTop: 10 }}><span style={{ color: sub }}>Campaign asal (repeat → CLV)</span>
            <select style={inputStyle} value={form.repeatRefCampaignId} onChange={(e) => setF({ repeatRefCampaignId: e.target.value })}>
              <option value="">— pilih —</option>
              {campaignsBulanLead.map((c) => <option key={c.id} value={c.id}>{c.nama}</option>)}
            </select>
            {campaignsBulanLead.length === 0 ? (
              <small style={{ color: '#c0392b', fontSize: 12 }}>
                Belum ada campaign aktif di {labelBulan(form.leadMonth)} — import CSV Meta Ads bulan tsb di menu CRM.
              </small>
            ) : (
              <small style={{ color: sub, fontSize: 12 }}>Campaign yang aktif di {labelBulan(form.leadMonth)}</small>
            )}
            {form.repeatRefCampaignId && !campaignsBulanLead.some((c) => c.id === form.repeatRefCampaignId) && (
              <small style={{ color: '#c0392b', fontSize: 12 }}>
                Campaign tersimpan tidak aktif di bulan ini — pilih ulang campaign atau ganti bulan lead.
              </small>
            )}</label>
        )}
      </div>

      <TncEditor
        tnc={form.tnc}
        onChange={(tnc) => setF({ tnc })}
        cfg={tncCfg}
        ui={ui}
        baseUrl={baseUrl}
        onTemplatesChanged={refreshTemplates}
        copyOptions={tncCopyOptions}
        onCopyFrom={(qid) => {
          const src = tncSources.find((x) => x.id === qid);
          if (src && src.tnc) setF({ tnc: JSON.parse(JSON.stringify(src.tnc)) });
        }}
      />
      {form.id && <PdfArsip baseUrl={baseUrl} quoteId={form.id} ui={ui} />}

      {/* sticky actions */}
      <div className="klf-quote-actions" style={{ background: card, borderTop: `1px solid ${border}` }}>
        <button style={{ ...btnGhost }} disabled={saving} onClick={() => saveQuote()}>{saving ? 'Menyimpan…' : 'Simpan'}</button>
        <button style={btn(primary)} disabled={saving} onClick={() => saveQuote({ thenPdf: true })}>Simpan & PDF</button>
        {form.id && <a href={pdfUrl(baseUrl, form)} target="_blank" rel="noreferrer" style={{ ...btnGhost, textDecoration: 'none' }}>⬇ PDF</a>}
      </div>
    </div>
  );

  return (
    <div style={{ background: bg, minHeight: '100vh', padding: 16, color: text }}>
      <style>{`
        .klf-quote-grid { display: grid; grid-template-columns: 1fr; gap: 12px; }
        .klf-quote-form-grid { display: grid; grid-template-columns: 1fr; gap: 12px; }
        .klf-quote-costing { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
        /* flex-start: label 2 baris (mis. "Harga rekomendasi 30%" di HP) tidak
           bikin kolom sebelahnya ikut turun */
        .klf-quote-itemfin { display: flex; flex-wrap: wrap; gap: 10px 24px; align-items: flex-start; }
        .klf-itemfin-cell { display: flex; flex-direction: column; gap: 1px; flex: 1 1 120px; }
        .klf-quote-margin-grid { display: grid; grid-template-columns: 1fr; gap: 10px; }
        .klf-margin-cell { display: flex; flex-direction: column; gap: 1px; padding: 8px 10px; background: rgba(127,127,127,.06); border-radius: 8px; }
        .klf-fld { display: flex; flex-direction: column; gap: 4px; font-size: 13px; }
        .klf-fld-full { grid-column: 1 / -1; }
        .klf-quote-actions { display: flex; gap: 10px; flex-wrap: wrap; position: sticky; bottom: 0; padding: 12px 0; margin-top: 8px; }
        .klf-quote-tabs { display: flex; gap: 8px; margin-bottom: 16px; flex-wrap: wrap; align-items: center; }
        .klf-quote-tabs-spacer { flex: 1; }
        .klf-quote-btnrow { display: flex; gap: 6px; flex-wrap: wrap; }
        .klf-only-desktop { display: none !important; }
        @media (max-width: 639px) {
          .klf-quote-tabs { display: grid; grid-template-columns: 1fr 1fr; }
          .klf-quote-tabs > button { width: 100%; font-size: 13.5px !important; padding: 8px 6px !important; }
          .klf-quote-tabs-spacer { display: none; }
          .klf-quote-btnrow { display: grid; grid-template-columns: repeat(3, 1fr); }
          .klf-quote-btnrow > * { min-height: 42px; padding: 8px 4px !important; font-size: 13px !important; text-align: center; display: flex; align-items: center; justify-content: center; }
        }
        @media (min-width: 640px) {
          .klf-only-mobile { display: none !important; }
          .klf-only-desktop { display: block !important; }
          .klf-quote-grid { grid-template-columns: repeat(2, 1fr); }
          .klf-quote-form-grid { grid-template-columns: repeat(2, 1fr); }
          .klf-quote-costing { grid-template-columns: repeat(3, 1fr); }
          .klf-quote-margin-grid { grid-template-columns: repeat(3, 1fr); }
        }
        @media (min-width: 1024px) {
          .klf-quote-grid { grid-template-columns: repeat(4, 1fr); }
          .klf-quote-form-grid { grid-template-columns: repeat(3, 1fr); }
        }
      `}</style>
      <div style={{ maxWidth: 1100, margin: '0 auto' }}>
        <h4 style={{ color: text, marginBottom: 16 }}>Quote & Invoice</h4>
        {view !== 'form' && renderTabs()}
        {view === 'folders' && renderFolders()}
        {view === 'customerDetail' && renderCustomerDetail()}
        {view === 'allQuotes' && renderAllQuotes()}
        {view === 'form' && renderForm()}
      </div>
      {lightbox && (
        <Lightbox
          images={lightbox.images}
          idx={lightbox.idx}
          baseUrl={baseUrl}
          onIdx={(i) => setLightbox((lb) => ({ ...lb, idx: i }))}
          onClose={() => setLightbox(null)}
        />
      )}
      {tplMgr && (
        <TemplateManager
          type={tplMgr}
          baseUrl={baseUrl}
          ui={{ ...ui, sub }}
          templates={tplMgr === 'desc' ? descTpls : terms}
          onClose={() => setTplMgr(null)}
          onChanged={refreshTemplates}
        />
      )}
    </div>
  );
};

export default Quote;
