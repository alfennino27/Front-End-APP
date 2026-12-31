// Tampilan HP: semua item dari SEMUA SPK seorang supplier/pengrajin, dikelompokkan
// per SPK. Versi PC = tabel "Rekap Produk" di Spk.jsx (tombol Product).
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Image, Skeleton } from 'antd';
import dayjs from 'dayjs';
import { getImageUrl } from '../../Utils/image';
import { kartuStyle } from '../../Utils/mobileUi';

const PER_HALAMAN = 40;
const rp = (n) => 'Rp ' + Number(n || 0).toLocaleString('id-ID');
const nilai = (p) => (Number(p.harga) || 0) * (Number(p.qty) || 0);
const selesai = (p) => p.status === 'Completed';
const tglTeks = (t) => (t && dayjs(t).isValid() ? dayjs(t).format('D MMM YYYY') : '-');

// spkSupplier: semua SPK supplier (dasar fetch) · spkTampil: yang lolos filter & sudah
// terurut · cari: teks kotak cari (menyaring ITEM, bukan SPK)
export default function SpkSemuaItemMobile({ baseUrl, spkSupplier, spkTampil, cari, tema }) {
  const [items, setItems] = useState(null);
  const [gagal, setGagal] = useState(false);
  const [ulang, setUlang] = useState(0);
  const [status, setStatus] = useState('semua');
  const [batas, setBatas] = useState(PER_HALAMAN);

  const light = tema === 'light';
  const teks = light ? '#111' : '#eee';
  const latar = light ? '#e3e8f5' : '#2a2f3d'; // solid: gambar latar halaman bisa bikin teks tak terbaca
  const kunciId = spkSupplier.map((s) => s.id).filter(Boolean).sort().join(',');

  useEffect(() => {
    let batal = false;
    setGagal(false);
    if (!kunciId) { setItems([]); return undefined; }
    setItems(null);
    fetch(`${baseUrl}/spkproduct/rekap/get`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filteredData: kunciId.split(',').map((id) => ({ id })) }),
    })
      .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then((d) => { if (!batal) setItems(Array.isArray(d) ? d : []); })
      .catch(() => { if (!batal) setGagal(true); });
    return () => { batal = true; };
  }, [baseUrl, kunciId, ulang]);

  const cocok = useMemo(() => {
    const perSpk = {};
    (items || []).forEach((p) => { (perSpk[p.idSPK] = perSpk[p.idSPK] || []).push(p); });
    const q = cari.trim().toLowerCase();
    return spkTampil.flatMap((spk) => (perSpk[spk.id] || [])
      .filter((p) => !q || [p.namaBarang, p.keterangan, p.customer, p.kodeInvoice, spk.code, spk.pengrajin]
        .filter(Boolean).join(' ').toLowerCase().includes(q))
      .map((p) => ({ p, spk })));
  }, [items, spkTampil, cari]);

  const jumlahSelesai = cocok.filter(({ p }) => selesai(p)).length;
  const tampil = status === 'semua' ? cocok : cocok.filter(({ p }) => selesai(p) === (status === 'selesai'));
  const total = tampil.reduce((a, { p }) => a + nilai(p), 0);

  useEffect(() => { setBatas(PER_HALAMAN); }, [kunciId, cari, status]);

  if (gagal) {
    return (
      <div style={{ textAlign: 'center', padding: '30px 10px', color: teks }}>
        Gagal memuat daftar item.
        <div><button type="button" onClick={() => setUlang((n) => n + 1)}
          style={{ marginTop: 10, minHeight: 40, padding: '6px 20px', borderRadius: 20, border: 'none', background: '#234dba', color: '#fff' }}>Coba lagi</button></div>
      </div>
    );
  }
  if (items === null) return <div style={kartuStyle(tema)}><Skeleton active avatar={{ shape: 'square', size: 72 }} /></div>;

  // Kelompokkan potongan yang tampil per SPK (urutan dari spkTampil dipertahankan)
  const grup = [];
  tampil.slice(0, batas).forEach(({ p, spk }) => {
    const akhir = grup[grup.length - 1];
    if (akhir && akhir.spk.id === spk.id) akhir.isi.push(p);
    else grup.push({ spk, isi: [p] });
  });

  return (
    <div style={{ color: teks, paddingBottom: 16 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6, marginBottom: 8 }}>
        {[['semua', 'Semua', cocok.length], ['belum', 'Belum selesai', cocok.length - jumlahSelesai], ['selesai', 'Selesai', jumlahSelesai]].map(([k, label, n]) => (
          <button key={k} type="button" aria-pressed={status === k} onClick={() => setStatus(k)}
            style={{
              minHeight: 44, borderRadius: 10, padding: '4px 2px', fontSize: 12.5, lineHeight: 1.25, fontWeight: status === k ? 700 : 500,
              border: `1px solid ${status === k ? '#234dba' : (light ? '#ccc' : '#555')}`,
              background: status === k ? (light ? '#eef2ff' : '#1d2a4d') : (light ? '#fff' : '#222'), color: teks,
            }}>{label}<br /><b>{n}</b></button>
        ))}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13, padding: '6px 10px', marginBottom: 8, borderRadius: 10, background: latar }}>
        <span>{tampil.length} item</span><b>Nilai {rp(total)}</b>
      </div>

      {tampil.length === 0 && <div style={{ textAlign: 'center', opacity: 0.6, padding: '30px 10px' }}>Tidak ada item yang cocok.</div>}

      <Image.PreviewGroup>
        {grup.map(({ spk, isi }) => (
          <section key={spk.id} style={{ marginBottom: 14 }}>
            <Link to={`/spk/${spk.id}`} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, padding: '6px 10px', marginBottom: 6, borderRadius: 10, background: latar, color: teks, textDecoration: 'none' }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontWeight: 700, fontSize: 14, overflowWrap: 'anywhere' }}>{spk.code || spk.pengrajin}</span>
                <span style={{ display: 'block', fontSize: 12, opacity: 0.7 }}>{spk.pengrajin} · {tglTeks(spk.tanggalCetak)}</span>
              </span>
              <span style={{ flexShrink: 0, fontSize: 12.5, fontWeight: 600, color: light ? '#234dba' : '#93c5fd' }}>Buka SPK ›</span>
            </Link>
            {isi.map((p, i) => (
              <div key={p.id || p._id || i} style={{ ...kartuStyle(tema), display: 'flex', gap: 10 }}>
                <div style={{ flexShrink: 0, width: 80 }}>
                  <Image width={80} height={80} loading="lazy" alt={p.namaBarang || ''} style={{ borderRadius: 8, objectFit: 'cover' }} src={getImageUrl(p.image)} />
                </div>
                <Link to={`/spk/${spk.id}`} style={{ flex: 1, minWidth: 0, color: teks, textDecoration: 'none' }}>
                  <div style={{ fontWeight: 700, fontSize: 14, overflowWrap: 'anywhere' }}>{p.namaBarang || '(tanpa nama)'}</div>
                  {p.customer && <div style={{ fontSize: 12.5, fontWeight: 600, color: light ? '#1d4ed8' : '#93c5fd', overflowWrap: 'anywhere' }}>{p.customer}{p.kodeInvoice ? ` (${p.kodeInvoice})` : ''}</div>}
                  {p.keterangan && (
                    <div style={{ fontSize: 12.5, opacity: 0.8, whiteSpace: 'pre-line', overflowWrap: 'anywhere', marginTop: 2, display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{p.keterangan}</div>
                  )}
                  <div style={{ fontSize: 13, marginTop: 4 }}>{rp(p.harga)} × {p.qty || 0} = <b>{rp(nilai(p))}</b></div>
                  <div style={{ fontSize: 12, marginTop: 2, fontWeight: selesai(p) ? 600 : 400, color: selesai(p) ? (light ? '#15803d' : '#4ade80') : undefined }}>
                    {selesai(p) ? '✓ Selesai' : `Deadline: ${tglTeks(p.deadline)}`}
                  </div>
                </Link>
              </div>
            ))}
          </section>
        ))}
      </Image.PreviewGroup>

      {tampil.length > batas && (
        <button type="button" onClick={() => setBatas((b) => b + PER_HALAMAN)}
          style={{ width: '100%', minHeight: 46, borderRadius: 12, border: '1px solid #234dba', background: 'transparent', color: light ? '#234dba' : '#93c5fd', fontWeight: 600 }}>
          Tampilkan lagi ({tampil.length - batas} item)
        </button>
      )}
    </div>
  );
}
