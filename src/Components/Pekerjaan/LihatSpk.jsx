import React, { useState } from 'react';
import { Modal, Button } from 'react-bootstrap';
import { Image } from 'antd';
import { IoNewspaperOutline } from 'react-icons/io5';
import { getImageUrl } from '../../Utils/image';
import { labelKategori } from '../../Utils/kategori';
import { bukaTab } from '../../Utils/bukaTab';

// Tombol "Lihat SPK" di kartu category project + popup isinya. Izin per user:
// User Management → "Lihat SPK di project". Popup (bukan link ke /spk/:id) karena halaman SPK
// hanya bisa dibuka user tertentu. Harga & tombol ke halaman SPK hanya untuk user yang punya
// akses menu SPK (`bolehHarga`) — sebagian pemegang akun adalah pengrajin.

const tgl = (d) => {
  const t = d ? new Date(d) : null;
  return t && !Number.isNaN(t.getTime()) ? t.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '-';
};
const rp = (n) => `Rp ${Number(n).toLocaleString('id-ID')}`;

// items: baris SPKproduct category (atau bagian) yang sedang dibuka. idSpkProject: Projects.SPK<Cat>,
// cadangan untuk data lama yang kode SPK-nya terisi tanpa item.
export default function LihatSpk({ items, idSpkProject, spkList, category, namaBarang, bolehHarga, bolehDeskripsi, globalTheme }) {
  const [buka, setBuka] = useState(false);
  const terang = globalTheme === 'light';
  const cari = (id) => spkList.find((s) => s.id === id);

  let baris = items.filter((it) => cari(it.idSPK)).map((it) => ({ item: it, spk: cari(it.idSPK) }));
  if (!baris.length && !items.length && cari(idSpkProject)) baris = [{ item: null, spk: cari(idSpkProject) }];
  if (!spkList.length) return null; // daftar SPK belum dimuat — jangan sempat bilang "belum ada"
  const ada = baris.length > 0;

  const garis = `1px solid ${terang ? '#d5d5d5' : '#555'}`;
  const isian = (label, isi) => (
    <div style={{ display: 'flex', gap: 8, fontSize: 14, lineHeight: 1.7 }}>
      <span style={{ minWidth: 92, opacity: 0.7 }}>{label}</span>
      <span style={{ fontWeight: 600, minWidth: 0, wordBreak: 'break-word' }}>{isi}</span>
    </div>
  );

  return (
    // Kartu category sendiri bisa diklik (buka form edit) → klik di sini jangan sampai naik ke kartu
    <div className="mt-2 no-active" style={{ width: 'fit-content' }} onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        className="no-active"
        disabled={!ada}
        title={ada ? 'Lihat SPK category ini' : 'Category ini belum punya SPK'}
        onClick={() => setBuka(true)}
        style={{
          background: terang ? '#fff' : '#333',
          border: `1.5px solid ${ada ? '#0d6efd' : '#aaa'}`, borderRadius: 6, padding: '5px 12px',
          cursor: ada ? 'pointer' : 'default', opacity: ada ? 1 : 0.65,
          display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap',
          color: ada ? (terang ? '#0d6efd' : '#9ec5fe') : (terang ? '#666' : '#bbb'),
          fontSize: 13, fontWeight: 600,
        }}
      >
        <IoNewspaperOutline style={{ fontSize: 16 }} /> {ada ? 'Lihat SPK' : 'SPK belum ada'}
      </button>

      <Modal className={terang ? 'modalKLFlight' : 'modalKLF'} show={buka} onHide={() => setBuka(false)} centered scrollable>
        <Modal.Header closeButton>
          <Modal.Title style={{ fontSize: 18 }}>SPK {labelKategori(category)}{namaBarang ? ` — ${namaBarang}` : ''}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {baris.map(({ item, spk }, i) => (
            <div key={item ? (item.id || item._id) : spk.id} style={{ border: garis, borderRadius: 12, padding: 14, marginBottom: i < baris.length - 1 ? 12 : 0 }}>
              <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 6, wordBreak: 'break-word' }}>{spk.code || '(tanpa kode)'}</div>
              {isian('Pengrajin', spk.pengrajin || '-')}
              {item?.bagian && isian('Bagian', item.bagian)}
              {isian('Tanggal SPK', tgl(spk.tanggalCetak))}
              {isian('Status SPK', spk.status || '-')}
              {item && isian('Jumlah', item.qty ? `${item.qty} pcs` : '-')}
              {item && isian('Deadline', tgl(item.deadline))}
              {item && bolehHarga && isian('Harga', Number(item.harga) > 0
                ? `${rp(item.harga)} / pcs${Number(item.qty) > 1 ? ` · total ${rp(Number(item.harga) * Number(item.qty))}` : ''}`
                : 'Belum diisi')}
              {item?.image && (
                <div className="mt-2">
                  <Image src={getImageUrl(item.image)} style={{ height: 120, borderRadius: 10, objectFit: 'contain' }} />
                </div>
              )}
              {bolehDeskripsi && item?.keterangan && (
                <div className="mt-2" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 14, paddingTop: 8, borderTop: garis }}>{item.keterangan}</div>
              )}
              {!item && <div className="mt-2" style={{ fontSize: 13, opacity: 0.75 }}>Barang ini belum tercatat sebagai item di SPK tersebut.</div>}
              {bolehHarga && (
                <Button variant="primary" className="mt-3" style={{ width: '100%', minHeight: 44 }} onClick={() => bukaTab(`/spk/${spk.id}`)}>
                  Buka SPK lengkap
                </Button>
              )}
            </div>
          ))}
        </Modal.Body>
      </Modal>
    </div>
  );
}
