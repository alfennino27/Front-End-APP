import React, { useEffect, useMemo, useState } from 'react';
import { message } from 'antd';
import { getApiBaseUrl } from '../../Config/APIurl';
import { useTheme } from '../../ThemeContext';
import useIsMobile from '../../Utils/useIsMobile';

/**
 * Kontak Desainer (/kontak-desainer) — outbound ke desainer interior & kontraktor.
 * DM Instagram dikirim manual untuk minta izin; email & WA terkunci sampai status "Diizinkan".
 * Kontak di sini bukan lead CRM; baru jadi lead lewat tombol "Masukkan ke CRM".
 * Backend & aturan status: KLF-Server-main/utils/kontakDesainer.js. Menu key "Kontak Desainer".
 */

const STATUS = {
  baru: { label: 'Belum dihubungi', warna: '#667085' },
  layak: { label: 'Belum dihubungi', warna: '#667085' },
  dm_terkirim: { label: 'DM terkirim', warna: '#b54708' },
  diizinkan: { label: 'Diizinkan', warna: '#067647' },
  portofolio: { label: 'Portofolio terkirim', warna: '#0e7090' },
  tertarik: { label: 'Tertarik', warna: '#c11574' },
  masuk_crm: { label: 'Masuk CRM', warna: '#5925dc' },
  tidak_dibalas: { label: 'Tidak dibalas', warna: '#667085' },
  lewati: { label: 'Dilewati', warna: '#667085' },
  jangan_dihubungi: { label: 'Jangan dihubungi', warna: '#b42318' },
};
// Tab halaman. Satu kontak hanya ada di satu kelompok; 'hari' = pekerjaan hari ini dari semua kelompok.
const KELOMPOK = [
  ['hari', 'Hari ini'], ['belum', 'Belum dihubungi'], ['sudah', 'Sudah dihubungi'], ['izin', 'Diizinkan'],
  ['tertarik', 'Tertarik'], ['deal', 'Deal'], ['arsip', 'Arsip'],
];
const kelompokDari = (k) => {
  if (k.crm_stage === 'deal') return 'deal';
  if (k.crm_stage === 'lost') return 'arsip';
  return { baru: 'belum', layak: 'belum', dm_terkirim: 'sudah', diizinkan: 'izin', portofolio: 'izin', tertarik: 'tertarik', masuk_crm: 'tertarik' }[k.status] || 'arsip';
};
const KOSONG_TEKS = {
  hari: 'Tidak ada yang perlu dikerjakan hari ini.', belum: 'Semua kontak sudah dihubungi.', sudah: 'Belum ada DM yang menunggu jawaban.',
  izin: 'Belum ada yang memberi izin.', tertarik: 'Belum ada yang tertarik.', deal: 'Belum ada deal. Kontak pindah ke sini otomatis saat lead-nya deal di CRM.', arsip: 'Arsip kosong.',
};
const WILAYAH = [
  ['Jabodetabek', /jakarta|tangerang|bogor|bekasi|depok|banten/i], ['Bandung', /bandung/i], ['Bali & Lombok', /bali|lombok/i],
  ['Jateng & DIY', /semarang|yogya|jogja|solo|sleman/i], ['Jawa Timur', /surabaya|malang/i],
];
const wilayahDari = (kota) => (WILAYAH.find(([, re]) => re.test(kota || '')) || ['Lainnya'])[0];
const PER_HALAMAN = 30;
const HARI_FOLLOWUP = 5;
const TARGET_DM = 5;
const MAKS_DM = 10;
const LINK_SOLUSI = 'https://karyalogamfurniture.com/solusi/desainer-interior-kontraktor';
const KOSONG = { nama: '', nama_orang: '', kota: '', instagram: '', email: '', wa: '', jenis_proyek: '', proyek_acuan: '', gaya: '', dm: '', catatan: '', sumber: '', prioritas: 'B' };
const KOLOM = [
  ['nama', 'Nama studio *'], ['nama_orang', 'Nama orang'], ['kota', 'Kota'], ['instagram', 'Instagram'],
  ['email', 'Email', 'email'], ['wa', 'WhatsApp', 'tel'], ['jenis_proyek', 'Jenis proyek'], ['proyek_acuan', 'Proyek acuan'], ['sumber', 'Link sumber', 'url'],
];

const tglJkt = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
const tglTampil = (d) => new Date(d).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' });
const selisihHari = (d) => Math.round((new Date(tglJkt(new Date())) - new Date(tglJkt(d))) / 864e5);
const perluFollowup = (k) => k.status === 'dm_terkirim' && !k.followup_at && k.dm_at && selisihHari(k.dm_at) >= HARI_FOLLOWUP;
const lamaDiam = (k) => k.status === 'dm_terkirim' && k.followup_at && selisihHari(k.followup_at) >= HARI_FOLLOWUP;
// DM awalnya berbahasa Inggris (studio asing di Bali) → follow-up & email ikut bahasa Inggris.
const inggris = (k) => /^\s*(hi|hello)\b/i.test(k.dm || '');
const teksFollowup = (k) => inggris(k) ? "Hi, just following up on my message. If you don't need a production workshop right now, no problem. Feel free to reach out whenever you do." : 'Halo Kak, menyambung pesan saya kemarin. Kalau sekarang belum butuh workshop produksi, tidak apa-apa. Kalau nanti perlu, kabari saja.';
const subjekEmail = (k) => (inggris(k) ? 'Karya Logam Furniture portfolio, as discussed on Instagram' : 'Portofolio Karya Logam Furniture, sesuai obrolan di Instagram');
const teksEmail = (k) => inggris(k) ? `Hi${k.nama_orang ? ` ${k.nama_orang}` : ''},

Thank you for letting me send our portfolio. We make metal and wood furniture in Jepara, including from designers' drawings.

Projects that may be relevant:
- 65 cafe chairs for an interior designer: https://karyalogamfurniture.com/proyek/kursi-kafe-desainer-interior-65-unit
- 171 pieces for a cafe in Bogor: https://karyalogamfurniture.com/proyek/kafe-bogor-171-unit

How we work with designers: ${LINK_SOLUSI}

Do you have an ongoing project that needs custom furniture? Send us the drawings and quantities, and we will check with our craftsmen first.

Regards,
Nino
Karya Logam Furniture

If you would rather not hear from us again, just reply "stop".` : `Halo Kak${k.nama_orang ? ` ${k.nama_orang}` : ''},

Terima kasih sudah mengizinkan saya kirim portofolio. Kami memproduksi furnitur logam dan kayu di Jepara, termasuk dari gambar kerja desainer.

Proyek yang mungkin relevan:
- 65 kursi kafe untuk desainer interior: https://karyalogamfurniture.com/proyek/kursi-kafe-desainer-interior-65-unit
- Furnitur kafe di Bogor, 171 unit: https://karyalogamfurniture.com/proyek/kafe-bogor-171-unit

Cara kerja kami dengan desainer: ${LINK_SOLUSI}

Apakah ada proyek berjalan yang butuh furnitur custom? Kirim saja gambar dan jumlahnya, nanti kami cek dulu ke pengrajin.

Salam,
Nino
Karya Logam Furniture

Kalau tidak ingin dihubungi lagi, cukup balas "stop".`;

const KontakDesainer = () => {
  const baseUrl = getApiBaseUrl();
  const isMobile = useIsMobile();
  const { globalTheme } = useTheme();
  const dark = globalTheme !== 'light';
  const th = {
    text: dark ? '#fff' : '#111', muted: dark ? '#9aa3b2' : '#667085', border: dark ? '#313a51' : '#e4e7ec',
    card: dark ? '#1e1e2d' : '#fff', input: dark ? '#151521' : '#fff', soft: dark ? '#252a3d' : '#f2f4f7', accent: '#3b5bdb',
    warn: dark ? '#3a2e12' : '#fff7e6', link: dark ? '#9db2ff' : '#3b5bdb',
  };
  const s = {
    input: { background: th.input, color: th.text, border: `1px solid ${th.border}`, borderRadius: 8, padding: '10px 12px', fontSize: 16, width: '100%' },
    btn: { background: th.accent, color: '#fff', border: 'none', borderRadius: 8, padding: '0 14px', minHeight: 44, fontSize: 15, fontWeight: 600, cursor: 'pointer', flex: isMobile ? '1 1 auto' : 'none' },
    ghost: { background: 'transparent', color: th.text, border: `1px solid ${th.border}`, borderRadius: 8, padding: '0 14px', minHeight: 44, fontSize: 15, cursor: 'pointer', flex: isMobile ? '1 1 auto' : 'none' },
    label: { fontSize: 13, color: th.muted, marginBottom: 4, display: 'block' },
  };

  const [akses, setAkses] = useState(null);
  const [daftarGaya, setDaftarGaya] = useState([]);
  const [list, setList] = useState([]);
  const [galat, setGalat] = useState('');
  const [memuat, setMemuat] = useState(true);
  const [tab, setTab] = useState('hari');
  const [wilayah, setWilayah] = useState('');
  const [prioritas, setPrioritas] = useState('');
  const [buka, setBuka] = useState(''); // id kontak yang rinciannya terbuka
  const [batas, setBatas] = useState(PER_HALAMAN);
  const [cari, setCari] = useState('');
  const [sibuk, setSibuk] = useState('');
  const [form, setForm] = useState(null); // {…kontak} = edit, tanpa id = baru
  const [dibuka, setDibuka] = useState({});

  const api = async (path, method = 'GET', body) => {
    const r = await fetch(`${baseUrl}/kontak-desainer${path}`, method === 'GET' ? {} : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.message || `Gagal (${r.status})`);
    return d;
  };
  const muat = async () => {
    setMemuat(true); setGalat('');
    try {
      const a = await api('/akses');
      setAkses(!!a.akses); setDaftarGaya(a.gaya || []);
      if (a.akses) setList(await api('/list'));
    } catch (e) { setGalat(e.message); } finally { setMemuat(false); }
  };
  useEffect(() => { muat(); }, []);

  const ganti = (k) => setList((l) => l.map((x) => (x.id === k.id ? { ...x, ...k } : x)));
  const aksi = async (k, fn, pesan) => {
    if (sibuk) return;
    setSibuk(k.id);
    try { await fn(); if (pesan) message.success(pesan); } catch (e) { message.error(e.message); } finally { setSibuk(''); }
  };
  const status = (k, ke) => aksi(k, async () => ganti(await api(`/${k.id}/status`, 'POST', { status: ke })), `${k.nama}: ${STATUS[ke].label}`);
  const followup = (k) => aksi(k, async () => ganti(await api(`/${k.id}/followup`, 'POST')), 'Follow-up dicatat');
  // AI melihat foto proyek di website studio → pilih gaya → DM disusun ulang (template di server).
  const nilaiGaya = (k) => aksi(k, async () => {
    const tutup = message.loading(`Melihat website ${k.nama}…`, 0);
    try {
      const baru = await api(`/${k.id}/nilai-gaya`, 'POST');
      ganti(baru); setDibuka((d) => ({ ...d, [k.id]: true }));
      if (baru.gaya) message.success(`Gaya ${k.nama}: ${baru.gaya}`); else message.info('Gayanya campur, DM memakai kalimat umum.');
    } finally { tutup(); }
  });
  const keCrm = (k) => aksi(k, async () => {
    const r = await api(`/${k.id}/crm`, 'POST');
    ganti(r.kontak);
    message.success(r.dihubungkan ? 'Dihubungkan ke lead yang sudah ada di CRM' : 'Masuk CRM sebagai Prospek Bagus');
  });
  // execCommand dulu karena selesai seketika; navigator.clipboard asinkron dan gagal
  // ("Document is not focused") kalau tab Instagram terbuka sebelum selesai menyalin.
  const salin = (t, pesan) => {
    const el = document.createElement('textarea');
    el.value = t; el.readOnly = true;
    el.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
    document.body.appendChild(el);
    el.select(); el.setSelectionRange(0, t.length);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* coba cara kedua */ }
    el.remove();
    if (ok) { message.success(pesan); return; }
    const p = navigator.clipboard?.writeText(t);
    const gagal = () => message.error('Gagal menyalin. Buka "Lihat DM" lalu salin manual.');
    if (p) p.then(() => message.success(pesan)).catch(gagal); else gagal();
  };
  // Salin dulu, baru buka tab — keduanya harus di dalam ketukan yang sama (aturan Safari iPhone).
  const salinBukaIg = (k, t) => { salin(t, 'Pesan disalin. Tempel di DM Instagram.'); window.open(`https://www.instagram.com/${k.instagram}/`, '_blank', 'noopener'); };

  const simpan = async () => {
    if (sibuk) return;
    setSibuk('form');
    let baru = null; const dmSendiri = !!form.dm?.trim();
    try {
      const isi = Object.fromEntries(Object.keys(KOSONG).map((x) => [x, form[x] ?? '']));
      if (isi.wa && form.id && isi.wa === form.waAsli) isi.wa = `+${isi.wa}`;
      if (form.id) ganti(await api(`/${form.id}`, 'PUT', isi));
      else { baru = await api('', 'POST', isi); setList((l) => [...l, baru]); }
      setForm(null); message.success('Tersimpan');
    } catch (e) { message.error(e.message); } finally { setSibuk(''); }
    // Kontak baru dengan website dan tanpa gaya/DM buatan sendiri: langsung dinilai AI.
    if (baru?.sumber && !baru.gaya && !dmSendiri) nilaiGaya(baru);
  };

  const jumlah = useMemo(() => {
    const j = {};
    list.forEach((k) => { const g = kelompokDari(k); j[g] = (j[g] || 0) + 1; });
    return j;
  }, [list]);
  const dmHariIni = list.filter((k) => k.dm_at && tglJkt(k.dm_at) === tglJkt(new Date())).length;
  // Pekerjaan hari ini, diurutkan dari yang paling dekat ke order.
  const tugas = useMemo(() => {
    const belum = list.filter((k) => kelompokDari(k) === 'belum');
    return [
      ['Masukkan ke CRM', list.filter((k) => k.status === 'tertarik')],
      ['Kirim portofolio', list.filter((k) => k.status === 'diizinkan')],
      ['Follow-up sekali', list.filter(perluFollowup)],
      ['Tidak ada jawaban, pindahkan ke arsip', list.filter(lamaDiam)],
      ['DM berikutnya', belum.slice(0, Math.max(0, TARGET_DM - dmHariIni))],
    ].filter(([, x]) => x.length);
  }, [list, dmHariIni]);
  const jumlahTugas = tugas.reduce((n, [, x]) => n + x.length, 0);
  const q = cari.trim().toLowerCase();
  const modeTugas = tab === 'hari' && !q;
  const tampil = useMemo(() => list.filter((k) => (tab === 'hari' || kelompokDari(k) === tab)
    && (tab === 'hari' || !wilayah || wilayahDari(k.kota) === wilayah) && (tab === 'hari' || !prioritas || k.prioritas === prioritas)
    && (!q || [k.nama, k.nama_orang, k.kota, k.instagram, k.email, k.jenis_proyek, k.proyek_acuan, k.catatan].some((v) => String(v || '').toLowerCase().includes(q)))),
  [list, tab, wilayah, prioritas, q]);
  const pindahTab = (t) => { setTab(t); setBatas(PER_HALAMAN); setBuka(''); };

  const wadah = { maxWidth: 1000, margin: '0 auto', padding: isMobile ? '12px 12px 90px' : '20px 20px 60px', color: th.text };
  if (akses === false) return <div style={wadah}>Anda belum punya akses ke Kontak Desainer. Minta admin mengaktifkannya di User Management.</div>;
  if (galat) return <div style={wadah}><p>Daftar kontak gagal dimuat: {galat}</p><button style={s.btn} onClick={muat}>Coba lagi</button></div>;
  if (memuat) return <div style={wadah}>Memuat kontak…</div>;

  const Tombol = ({ k }) => {
    const mati = !!sibuk;
    const B = ({ utama, onClick, children }) => <button type="button" disabled={mati} onClick={onClick} style={{ ...(utama ? s.btn : s.ghost), opacity: mati ? 0.6 : 1 }}>{children}</button>;
    switch (k.status) {
      case 'baru':
      case 'layak': return <>
        {k.instagram && k.dm ? <B utama onClick={() => salinBukaIg(k, k.dm)}>Salin DM & buka Instagram</B> : <B utama onClick={() => bukaForm(k)}>Lengkapi Instagram & DM</B>}
        <B onClick={() => status(k, 'dm_terkirim')}>DM sudah terkirim</B>
        <B onClick={() => status(k, 'lewati')}>Lewati</B></>;
      case 'dm_terkirim': return <>
        {perluFollowup(k) && k.instagram && <><B utama onClick={() => salinBukaIg(k, teksFollowup(k))}>Salin follow-up & buka IG</B><B onClick={() => followup(k)}>Follow-up terkirim</B></>}
        <B utama={!perluFollowup(k)} onClick={() => status(k, 'diizinkan')}>Diizinkan</B>
        <B onClick={() => status(k, 'tidak_dibalas')}>Tidak dibalas</B>
        <B onClick={() => status(k, 'jangan_dihubungi')}>Menolak</B></>;
      case 'diizinkan': return <>
        {k.email ? <B utama onClick={() => { window.location.href = `mailto:${k.email}?subject=${encodeURIComponent(subjekEmail(k))}&body=${encodeURIComponent(teksEmail(k))}`; }}>Buka draf email</B>
          : <B utama onClick={() => bukaForm(k)}>Isi alamat email</B>}
        <B onClick={() => status(k, 'portofolio')}>Portofolio terkirim</B></>;
      case 'portofolio': return <><B utama onClick={() => status(k, 'tertarik')}>Tertarik</B><B onClick={() => status(k, 'tidak_dibalas')}>Tidak dibalas</B><B onClick={() => status(k, 'jangan_dihubungi')}>Menolak</B></>;
      case 'tertarik': return <B utama onClick={() => keCrm(k)}>Masukkan ke CRM</B>;
      case 'masuk_crm': return <a href="/crm" style={{ ...s.ghost, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>Lihat di CRM</a>;
      case 'tidak_dibalas': return <><B onClick={() => status(k, 'diizinkan')}>Akhirnya mengizinkan</B><B onClick={() => status(k, 'layak')}>Hubungi lagi</B></>;
      default: return <B onClick={() => status(k, 'baru')}>Kembalikan ke Belum dihubungi</B>;
    }
  };
  const bukaForm = (k) => setForm({ ...KOSONG, ...k, waAsli: k.wa });

  // Keterangan singkat di baris tertutup: apa yang terakhir terjadi.
  const ringkas = (k) => {
    if (k.crm_stage === 'deal') return `Deal${k.crm_kode_invoice ? ` ${k.crm_kode_invoice}` : ''}${k.crm_deal_value ? `, Rp${Number(k.crm_deal_value).toLocaleString('id-ID')}` : ''}`;
    if (k.crm_stage === 'lost') return 'Batal di CRM';
    if (k.status === 'masuk_crm') return 'Sudah masuk CRM';
    if (k.status === 'dm_terkirim') return `DM ${tglTampil(k.dm_at)}${k.followup_at ? `, follow-up ${tglTampil(k.followup_at)}` : ''}${perluFollowup(k) ? '. Perlu follow-up' : ''}`;
    if (k.status === 'diizinkan') return 'Kirim portofolio';
    if (k.status === 'portofolio') return `Portofolio terkirim ${tglTampil(k.portofolio_at)}`;
    if (['tidak_dibalas', 'lewati', 'jangan_dihubungi', 'tertarik'].includes(k.status)) return STATUS[k.status].label;
    return '';
  };
  const teksKecil = { background: 'none', border: 'none', color: th.link, minHeight: 44, padding: '0 10px', fontSize: 14, cursor: 'pointer', display: 'inline-flex', alignItems: 'center' };
  // Fungsi biasa, bukan komponen: supaya baris tidak dipasang ulang tiap render.
  const kartu = (k, terbukaTerus = false) => {
    const terbuka = terbukaTerus || buka === k.id;
    const izin = !!k.izin_at;
    const info = ringkas(k);
    const kepala = (
      <>
        <span aria-label={`Prioritas ${k.prioritas}`} style={{ flex: 'none', width: 28, height: 28, borderRadius: 8, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 700, background: k.prioritas === 'A' ? th.accent : th.soft, color: k.prioritas === 'A' ? '#fff' : th.muted }}>{k.prioritas}</span>
        <span style={{ minWidth: 0, flex: 1 }}>
          <span style={{ display: 'block', fontWeight: 600, fontSize: 16, overflowWrap: 'anywhere' }}>{k.nama}</span>
          <span style={{ display: 'block', color: th.muted, fontSize: 14 }}>{[k.kota, k.jenis_proyek].filter(Boolean).join(' · ')}</span>
          {info && <span style={{ display: 'block', fontSize: 14, color: perluFollowup(k) ? (dark ? '#fdb022' : '#b54708') : th.text }}>{info}</span>}
        </span>
      </>
    );
    const gayaKepala = { display: 'flex', gap: 12, alignItems: 'flex-start', width: '100%', textAlign: 'left', padding: '12px 14px', background: 'none', border: 'none', color: th.text };
    return (
      <article key={k.id} style={{ background: th.card, border: `1px solid ${th.border}`, borderRadius: 10, marginBottom: 8 }}>
        {terbukaTerus ? <div style={gayaKepala}>{kepala}</div> : (
          <button type="button" aria-expanded={terbuka} onClick={() => setBuka(terbuka ? '' : k.id)} style={{ ...gayaKepala, cursor: 'pointer' }}>
            {kepala}<span aria-hidden="true" style={{ color: th.muted, fontSize: 18, transform: terbuka ? 'rotate(90deg)' : 'none' }}>›</span>
          </button>
        )}
        {terbuka && (
          <div style={{ padding: '0 14px 8px' }}>
            <div style={{ fontSize: 14, lineHeight: 1.6, overflowWrap: 'anywhere' }}>
              {k.nama_orang && <div>{k.nama_orang}</div>}
              {k.proyek_acuan && <div>Proyek: {k.proyek_acuan}</div>}
              {k.gaya && <div>Gaya: {k.gaya}{k.gaya_nilai?.yakin === 'sedang' ? ' (perkiraan, cek sekilas di Instagram)' : ''}</div>}
              {k.instagram && <div>Instagram: <a style={{ color: th.link }} href={`https://www.instagram.com/${k.instagram}/`} target="_blank" rel="noopener noreferrer">@{k.instagram}</a></div>}
              {(k.email || k.wa) && <div style={{ color: izin ? th.text : th.muted }}>
                {!izin && '🔒 '}{[k.email, k.wa && `+${k.wa}`].filter(Boolean).join(' · ')}{!izin && ' (tunggu izin)'}
              </div>}
              {k.kenal && k.status !== 'masuk_crm' && <div style={{ background: th.warn, borderRadius: 6, padding: '4px 8px', marginTop: 4 }}>{k.kenal === 'crm' ? 'Nomor ini sudah ada di CRM.' : 'Nomor ini pernah chat dengan WA KLF.'}</div>}
              {k.catatan && <div style={{ color: th.muted }}>Catatan: {k.catatan}</div>}
              {k.verifikasi?.at && <div style={{ color: th.muted }}>Dicek {tglTampil(k.verifikasi.at)}. Posting Instagram terakhir {new Date(`${k.verifikasi.ig_aktif}-15`).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}.</div>}
            </div>
            {dibuka[k.id] && k.dm && <div style={{ background: th.soft, borderRadius: 8, padding: 12, marginTop: 8, fontSize: 14, whiteSpace: 'pre-wrap' }}>{k.dm}</div>}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>{Tombol({ k })}</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', marginTop: 4, marginLeft: -10 }}>
              {k.dm && <button type="button" onClick={() => setDibuka((d) => ({ ...d, [k.id]: !d[k.id] }))} style={teksKecil}>{dibuka[k.id] ? 'Tutup DM' : 'Lihat DM'}</button>}
              <button type="button" onClick={() => bukaForm(k)} style={teksKecil}>Edit</button>
              {k.sumber && ['baru', 'layak'].includes(k.status) && <button type="button" disabled={!!sibuk} onClick={() => nilaiGaya(k)} style={teksKecil}>{sibuk === k.id ? 'Memproses…' : 'Nilai gaya & tulis ulang DM'}</button>}
              {k.sumber && <a href={k.sumber} target="_blank" rel="noopener noreferrer" style={{ ...teksKecil, textDecoration: 'none' }}>Website</a>}
              {!k.crm_lead_id && k.status !== 'baru' && k.status !== 'layak' && (
                <button type="button" disabled={!!sibuk} onClick={() => status(k, 'baru')} style={teksKecil}>Ulang dari awal</button>
              )}
            </div>
          </div>
        )}
      </article>
    );
  };
  const pilih = { ...s.input, width: 'auto', flex: '1 1 0', minWidth: 0 };

  // Latar sendiri: gambar latar body tidak menutupi halaman panjang, jadi teks tema gelap hilang di atas putih.
  return (
    <div style={{ background: dark ? '#10131c' : 'transparent', minHeight: '100vh' }}>
    <div style={wadah}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>Kontak Desainer</h1>
        <button type="button" style={{ ...s.btn, flex: 'none' }} onClick={() => setForm({ ...KOSONG })}>Tambah kontak</button>
      </div>
      <div style={{ background: dmHariIni >= MAKS_DM ? th.warn : th.soft, borderRadius: 10, padding: '10px 14px', marginBottom: 12, fontSize: 14 }}>
        <b>DM hari ini: {dmHariIni}</b> dari target {TARGET_DM}, maksimal {MAKS_DM}.{' '}
        {dmHariIni >= MAKS_DM ? 'Sudah cukup untuk hari ini, lanjutkan besok.' : ''}
      </div>
      <div role="tablist" aria-label="Kelompok kontak" style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 8, marginBottom: 8 }}>
        {KELOMPOK.map(([key, label]) => {
          const aktif = tab === key;
          return (
            <button key={key} type="button" role="tab" aria-selected={aktif} onClick={() => pindahTab(key)} style={{ flex: 'none', whiteSpace: 'nowrap', minHeight: 44, padding: '0 14px', borderRadius: 22, border: `1px solid ${aktif ? th.accent : th.border}`, background: aktif ? th.accent : th.card, color: aktif ? '#fff' : th.text, fontSize: 15, cursor: 'pointer' }}>
              {label} {key === 'hari' ? jumlahTugas : jumlah[key] || 0}
            </button>
          );
        })}
      </div>
      <input aria-label="Cari kontak" placeholder="Cari nama, kota, atau proyek" value={cari} onChange={(e) => { setCari(e.target.value); setBatas(PER_HALAMAN); }} style={{ ...s.input, marginBottom: 8 }} />
      {tab !== 'hari' && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <select aria-label="Wilayah" value={wilayah} onChange={(e) => { setWilayah(e.target.value); setBatas(PER_HALAMAN); }} style={pilih}>
            <option value="">Semua wilayah</option>
            {[...WILAYAH.map(([w]) => w), 'Lainnya'].map((w) => <option key={w} value={w}>{w}</option>)}
          </select>
          <select aria-label="Prioritas" value={prioritas} onChange={(e) => { setPrioritas(e.target.value); setBatas(PER_HALAMAN); }} style={pilih}>
            <option value="">Semua prioritas</option><option value="A">Prioritas A</option><option value="B">Prioritas B</option>
          </select>
        </div>
      )}

      {modeTugas ? (
        <>
          {!tugas.length && <p style={{ color: th.muted, padding: '24px 0' }}>{list.length ? KOSONG_TEKS.hari : 'Belum ada kontak. Tekan "Tambah kontak" untuk mulai.'}</p>}
          {tugas.map(([judul, isi]) => (
            <div key={judul}>
              <h2 style={{ fontSize: 16, fontWeight: 700, margin: '16px 0 8px' }}>{judul} ({isi.length})</h2>
              {isi.map((k) => kartu(k, true))}
            </div>
          ))}
        </>
      ) : (
        <>
          {!tampil.length && <p style={{ color: th.muted, padding: '24px 0' }}>{q || (tab !== 'hari' && (wilayah || prioritas)) ? 'Tidak ada kontak yang cocok dengan pencarian atau filter ini.' : KOSONG_TEKS[tab]}</p>}
          {tampil.slice(0, batas).map((k) => kartu(k))}
          {tampil.length > batas && <button type="button" onClick={() => setBatas(batas + PER_HALAMAN)} style={{ ...s.ghost, width: '100%' }}>Tampilkan lagi ({tampil.length - batas} kontak)</button>}
        </>
      )}

      {form && (
        <div role="dialog" aria-modal="true" aria-label={form.id ? 'Edit kontak' : 'Tambah kontak'} onClick={() => !sibuk && setForm(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.5)', zIndex: 2000, display: 'flex', alignItems: isMobile ? 'flex-end' : 'center', justifyContent: 'center' }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: th.card, color: th.text, width: '100%', maxWidth: 640, maxHeight: '90dvh', display: 'flex', flexDirection: 'column', borderRadius: isMobile ? '16px 16px 0 0' : 12 }}>
            <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0, padding: 16 }}>{form.id ? 'Edit kontak' : 'Tambah kontak'}</h2>
            <div style={{ overflowY: 'auto', padding: '0 16px', display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 12 }}>
              {KOLOM.map(([key, label, type]) => (
                <label key={key}><span style={s.label}>{label}</span>
                  <input type={type || 'text'} value={form[key] || ''} onChange={(e) => setForm({ ...form, [key]: e.target.value })} style={s.input} /></label>
              ))}
              <label><span style={s.label}>Prioritas</span>
                <select value={form.prioritas} onChange={(e) => setForm({ ...form, prioritas: e.target.value })} style={s.input}><option value="A">A</option><option value="B">B</option></select></label>
              <label><span style={s.label}>Gaya desain</span>
                <select value={form.gaya || ''} onChange={(e) => setForm({ ...form, gaya: e.target.value })} style={s.input}>
                  <option value="">Belum ditentukan / campur</option>
                  {daftarGaya.map((g) => <option key={g} value={g}>{g}</option>)}
                </select></label>
              {[['dm', 'Teks DM (ikut berubah kalau gaya diganti; kosongkan untuk ditulis otomatis)', 10], ['catatan', 'Catatan', 3]].map(([key, label, rows]) => (
                <label key={key} style={{ gridColumn: '1 / -1' }}><span style={s.label}>{label}</span>
                  <textarea rows={rows} value={form[key] || ''} onChange={(e) => setForm({ ...form, [key]: e.target.value })} style={s.input} /></label>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8, padding: 16, justifyContent: 'flex-end' }}>
              <button type="button" style={s.ghost} disabled={!!sibuk} onClick={() => setForm(null)}>Batal</button>
              <button type="button" style={{ ...s.btn, opacity: sibuk ? 0.6 : 1 }} disabled={!!sibuk} onClick={simpan}>{sibuk === 'form' ? 'Menyimpan…' : 'Simpan'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
    </div>
  );
};

export default KontakDesainer;
