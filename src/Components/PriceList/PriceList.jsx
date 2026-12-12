import React, { useEffect, useMemo, useState } from 'react';
import { Col, Container } from 'react-bootstrap';
import { getApiBaseUrl } from '../../Config/APIurl';
import '../Pekerjaan/pekerjaan.css';
import { Image, Select, Modal, Segmented, Button } from 'antd';
import { useTheme } from '../../ThemeContext';
import { getImageUrl } from '../../Utils/image';
import { bukaTab } from '../../Utils/bukaTab';
import { HPP_CATEGORIES, hitungHPPKategori, ambilSpkTenagaIds } from '../../Utils/invoiceFinancial';
import { labelKategori } from '../../Utils/kategori';

const rp = (n) => `Rp ${Math.round(Number(n) || 0).toLocaleString('id-ID')}`;
const VIEW_KEY = 'pricelistView';

// Warna badge % GPM: hijau ≥ 30, kuning 20–30, merah < 20
const warnaGpm = (pct) => {
  if (pct == null) return { bg: '#eee', fg: '#666' };
  if (pct >= 30) return { bg: '#e3f6e8', fg: '#1a7f37' };
  if (pct >= 20) return { bg: '#fff4d6', fg: '#9a6700' };
  return { bg: '#fde7e7', fg: '#c62828' };
};

const Stock = () => {
  const baseUrl = getApiBaseUrl();
  const { globalTheme } = useTheme();
  const userData = localStorage.getItem('user');
  const user = userData ? JSON.parse(userData) : null;
  useEffect(() => {
    const cekLogin = () => {
      if (user == null) {
        window.location.replace('/login');
      }
      if (user.uid === 'fYpdHwXRDLhj5XGxM5FZIAvxp9E2' || user.uid === 'w4M5JJjgGQeHFbS2nkyoCfUBE532' || user.uid === '4WGPaHicKWYr0Ny84IUh8xb9Bo62' || user.uid === 'ANGTwgX8KxXQy5Ww3cwpLrG0tFT2' || user.uid === 'gwsOqUgVXSPyWFMMHr4bJteBoYs1' || user.uid === '6D4XVa5BSSOl1ugUlkDlTea2COX2' || user.uid === 'MjOCxfNdGtf0q12BPzj0EYAcVJD3' || user.uid === 'knydS6fIBdOwHS37dDm3ZDNQXKQ2' || user.uid === 'Q3LWLX4D7Ye8hMnQVF9fa7SZb953' || user.uid === 'ep15dsFMceTBAyZvpZDiAJ4kMME3') {
        console.log('success');
      } else {
        window.location.replace('/project');
      }
    };

    cekLogin();
  }, []);

  const isMobile = window.innerWidth <= 768;

  // Klik baris tabel → buka halaman project di TAB BARU, supaya posisi
  // scroll & filter kategori di pricelist tidak hilang.
  const bukaProject = (item) => {
    if (!item?.id) return;
    bukaTab(`/project/${item.id}`);
  };

  const [dataStorageFolder, setDataStorageFolder] = useState([]);
  const [selectedStorageFolder, setSelectedStorageFolder] = useState(null);
  const [dataProjects, setDataProjects] = useState([]);
  const [dataSPKproduct, setDataSPKproduct] = useState([]);
  const [spkTenagaIds, setSpkTenagaIds] = useState(new Set());
  const [view, setView] = useState(() => localStorage.getItem(VIEW_KEY) || (isMobile ? 'thumbnail' : 'tabel'));
  const [detail, setDetail] = useState(null);

  const gantiView = (v) => {
    setView(v);
    localStorage.setItem(VIEW_KEY, v);
  };

  const fetchDataStorageFolder = async () => {
    try {
      // kategori produk tunggal (sama dengan website), dulu folder Catalog
      const res = await fetch(`${baseUrl}/products/category/get`);
      const data = await res.json();
      setDataStorageFolder(Array.isArray(data) ? [...data].sort((a, b) => String(a.name).localeCompare(String(b.name))) : []);
    } catch (err) {
      console.error('Error fetching kategori:', err);
    }
  };

  const fetchDataProjects = async () => {
    try {
      const res = await fetch(`${baseUrl}/projects/get`);
      const data = await res.json();
      setDataProjects(data);
    } catch (err) {
      console.error('Error fetching Projects:', err);
    }
  };

  const fetchDataSPKproducts = async () => {
    try {
      const res = await fetch(`${baseUrl}/spkproduct/all/get`);
      const data = await res.json();
      // Normalisasi: idProduct cadangan + Stainless sudah digabung ke Besi (2026-10-19)
      setDataSPKproduct(
        (Array.isArray(data) ? data : []).map((s) => ({
          ...s,
          idProduct: s.idProduct || s.idProductBackUp,
          category: s.category === 'Stainless' ? 'Besi' : s.category,
        }))
      );
    } catch (err) {
      console.error('Gagal mengambil data SPKproduct:', err);
    }
  };

  useEffect(() => {
    fetchDataStorageFolder();
    fetchDataProjects();
    fetchDataSPKproducts();
    ambilSpkTenagaIds(baseUrl).then(setSpkTenagaIds);
  }, []);

  // HPP per unit tiap item, pakai helper yang sama dengan Invoice (SPK, atau estimasi kalau belum ada SPK)
  const rows = useMemo(() => {
    if (!selectedStorageFolder || !Array.isArray(dataProjects)) return [];
    const spkByProduct = new Map();
    dataSPKproduct.forEach((s) => {
      if (!s.idProduct) return;
      if (!spkByProduct.has(s.idProduct)) spkByProduct.set(s.idProduct, []);
      spkByProduct.get(s.idProduct).push(s);
    });
    return dataProjects
      .filter((item) => item.KategoriProduk === selectedStorageFolder)
      .map((item) => {
        const spk = spkByProduct.get(item.id) || [];
        const perCat = HPP_CATEGORIES.map((cat) => {
          const nilai = hitungHPPKategori(item, spk, cat, spkTenagaIds);
          const adaSpk = spk.some((s) => s.category === cat && Number(s.harga) > 0);
          return { cat, nilai, sumber: adaSpk ? 'SPK' : 'estimasi' };
        });
        const hpp = perCat.reduce((s, c) => s + c.nilai, 0);
        const jual = Number(item.Harga) || 0;
        const gp = jual - hpp;
        const gpm = jual > 0 ? (gp / jual) * 100 : null;
        return { item, perCat, hpp, jual, gp, gpm };
      });
  }, [selectedStorageFolder, dataProjects, dataSPKproduct, spkTenagaIds]);

  const sel = (nilai, sumber) =>
    nilai ? (
      <span style={sumber === 'estimasi' ? { color: '#999', fontStyle: 'italic' } : undefined} title={sumber === 'estimasi' ? 'Estimasi (belum ada SPK)' : 'Dari SPK'}>
        {rp(nilai)}
      </span>
    ) : '';

  const GpmBadge = ({ gpm, big }) => {
    const w = warnaGpm(gpm);
    return (
      <span style={{ background: w.bg, color: w.fg, borderRadius: 999, padding: big ? '4px 12px' : '2px 8px', fontWeight: 700, fontSize: big ? 16 : 12, whiteSpace: 'nowrap' }}>
        {gpm == null ? '–' : `${gpm.toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`}
      </span>
    );
  };

  const kosong = (pesan) => (
    <div style={{ padding: 24, textAlign: 'center', color: '#888' }}>{pesan}</div>
  );

  const renderTabel = () => (
    <div style={{ maxHeight: '77vh', overflow: 'auto', borderRadius: '12px', backgroundColor: 'white' }}>
      <table className="table table-striped table-hover" style={{ borderCollapse: 'collapse', width: 'max-content', minWidth: '100%' }}>
        <thead style={{ position: 'sticky', top: 0, backgroundColor: '#f8f9fa', zIndex: 1, boxShadow: '0 2px 5px rgba(0,0,0,0.05)' }}>
          <tr>
            {['No', 'Gambar', 'Nama', 'Invoice', 'Deskripsi', ...HPP_CATEGORIES.map(labelKategori), 'HPP', 'Jual', 'Qty', 'GP', '%'].map((title, i) => (
              <th key={i} style={{ padding: '10px', textAlign: 'left', color: '#354985', borderBottom: '1px solid #ccc', backgroundColor: '#f8f9fa' }}>
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ item, perCat, hpp, jual, gp, gpm }, index) => (
            <tr
              key={item.id || index}
              onClick={() => bukaProject(item)}
              onAuxClick={(e) => { if (e.button === 1) bukaProject(item); }}
              title={`Buka project di tab baru: ${item.NamaBarang || ''}`}
              style={{ borderBottom: '1px solid #eee', cursor: 'pointer' }}
            >
              <td style={{ padding: '8px' }}>{index + 1}</td>
              {/* stopPropagation: klik thumbnail = preview gambar, jangan ikut pindah halaman */}
              <td style={{ padding: '8px' }} onClick={(e) => e.stopPropagation()}>
                {item.image1 && (
                  <Image width={100} height={100} src={getImageUrl(item.image1)} style={{ borderRadius: '8px', objectFit: 'cover' }} alt="gambar" />
                )}
              </td>
              <td style={{ padding: '8px' }}>{item.NamaBarang}</td>
              <td style={{ padding: '8px' }}>{item.KodeInvoice}</td>
              <td style={{ padding: '8px', whiteSpace: 'pre-line' }}>{item.Spesifikasi}</td>
              {perCat.map((c) => (
                <td key={c.cat} style={{ padding: '8px' }}>{sel(c.nilai, c.sumber)}</td>
              ))}
              <td style={{ padding: '8px' }}>{rp(hpp)}</td>
              <td style={{ padding: '8px' }}>{rp(jual)}</td>
              <td style={{ padding: '8px' }}>{item.Qty}</td>
              <td style={{ padding: '8px' }}>{rp(gp)}</td>
              <td style={{ padding: '8px' }}><GpmBadge gpm={gpm} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const renderThumbnail = () => (
    <div style={{ maxHeight: '77vh', overflow: 'auto', padding: 8 }}>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${isMobile ? 150 : 200}px, 1fr))`, gap: 12 }}>
        {rows.map((r, index) => (
          <div
            key={r.item.id || index}
            onClick={() => setDetail(r)}
            style={{ background: '#fff', border: '1px solid #e6e6e6', borderRadius: 12, overflow: 'hidden', cursor: 'pointer', boxShadow: '0 2px 6px rgba(0,0,0,0.04)', display: 'flex', flexDirection: 'column' }}
          >
            <div style={{ aspectRatio: '1 / 1', background: '#f4f4f4' }}>
              <img
                src={getImageUrl(r.item.image1)}
                alt={r.item.NamaBarang || 'gambar'}
                loading="lazy"
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            </div>
            <div style={{ padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 4, flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: 13, lineHeight: 1.3, color: '#222' }}>{r.item.NamaBarang}</div>
              <div style={{ fontSize: 11, color: '#888' }}>{r.item.KodeInvoice}</div>
              <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, paddingTop: 4 }}>
                <div style={{ fontSize: 12, color: '#444' }}>
                  <div>HPP {rp(r.hpp)}</div>
                  <div>Jual {rp(r.jual)}</div>
                </div>
                <GpmBadge gpm={r.gpm} />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const renderDetail = () => {
    if (!detail) return null;
    const { item, perCat, hpp, jual, gp, gpm } = detail;
    const qty = Number(item.Qty) || 0;
    const baris = perCat.filter((c) => c.nilai > 0);
    return (
      <Modal
        open
        onCancel={() => setDetail(null)}
        footer={[
          <Button key="buka" onClick={() => bukaProject(item)}>Buka project</Button>,
          <Button key="tutup" type="primary" onClick={() => setDetail(null)}>Tutup</Button>,
        ]}
        title={item.NamaBarang}
        width={isMobile ? '100%' : 560}
        style={isMobile ? { top: 12, maxWidth: '100%', paddingInline: 8 } : undefined}
      >
        {item.image1 && (
          <div style={{ textAlign: 'center', marginBottom: 12 }}>
            <Image src={getImageUrl(item.image1)} style={{ maxHeight: 260, borderRadius: 10, objectFit: 'contain' }} alt={item.NamaBarang || 'gambar'} />
          </div>
        )}
        <div style={{ fontSize: 12, color: '#888', marginBottom: 6 }}>
          {item.KodeInvoice}{qty ? ` · Qty ${qty}` : ''}
        </div>
        {item.Spesifikasi && (
          <div style={{ whiteSpace: 'pre-line', fontSize: 13, background: '#fafafa', border: '1px solid #eee', borderRadius: 8, padding: 10, marginBottom: 14, maxHeight: 200, overflow: 'auto' }}>
            {item.Spesifikasi}
          </div>
        )}

        <div style={{ fontWeight: 600, marginBottom: 6 }}>HPP per category <span style={{ fontWeight: 400, fontSize: 12, color: '#888' }}>(per unit)</span></div>
        <table style={{ width: '100%', fontSize: 14, borderCollapse: 'collapse' }}>
          <tbody>
            {baris.length === 0 && (
              <tr><td style={{ padding: '6px 0', color: '#999' }}>Belum ada SPK / estimasi</td></tr>
            )}
            {baris.map((c) => (
              <tr key={c.cat} style={{ borderBottom: '1px dashed #eee' }}>
                <td style={{ padding: '6px 0' }}>
                  {labelKategori(c.cat)}
                  {c.sumber === 'estimasi' && <span style={{ marginLeft: 6, fontSize: 11, color: '#999', fontStyle: 'italic' }}>estimasi</span>}
                </td>
                <td style={{ padding: '6px 0', textAlign: 'right' }}>{rp(c.nilai)}</td>
              </tr>
            ))}
            <tr style={{ borderTop: '1px solid #ccc' }}>
              <td style={{ padding: '8px 0', fontWeight: 700 }}>Total HPP</td>
              <td style={{ padding: '8px 0', textAlign: 'right', fontWeight: 700 }}>{rp(hpp)}</td>
            </tr>
            <tr>
              <td style={{ padding: '4px 0' }}>Harga jual</td>
              <td style={{ padding: '4px 0', textAlign: 'right', fontWeight: 600 }}>{rp(jual)}</td>
            </tr>
            <tr>
              <td style={{ padding: '4px 0' }}>GP per unit{qty > 1 ? ` (× ${qty} = ${rp(gp * qty)})` : ''}</td>
              <td style={{ padding: '4px 0', textAlign: 'right', fontWeight: 600, color: gp < 0 ? '#c62828' : undefined }}>{rp(gp)}</td>
            </tr>
          </tbody>
        </table>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, padding: '10px 12px', background: '#f6f8ff', borderRadius: 10 }}>
          <span style={{ fontWeight: 600 }}>% GPM</span>
          <GpmBadge gpm={gpm} big />
        </div>
      </Modal>
    );
  };

  const adaData = Array.isArray(dataProjects) && dataProjects.length > 0;

  return (
    <>
      <Container>
        <Col md={12} className='lowonganPekerjaan overflow-auto pekerjaan px-2'>
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 8,
            position: 'sticky',
            ...(isMobile ? { top: -1 } : { top: 0 }),
            zIndex: 1,
            padding: '10px',
            backgroundColor: "transparent",
            color: globalTheme === "light" ? "black" : 'white',
          }}>
            <h4 style={{ margin: 0 }}>Riwayat HPP Produksi</h4>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <Segmented
                value={view}
                onChange={gantiView}
                options={[{ label: 'Tabel', value: 'tabel' }, { label: 'Thumbnail', value: 'thumbnail' }]}
              />
              <Select
                showSearch
                placeholder="Select Category"
                optionFilterProp="label"
                style={{ minWidth: 170 }}
                value={selectedStorageFolder}
                onChange={(value) => setSelectedStorageFolder(value)}
                options={dataStorageFolder.map(folder => ({ value: folder.name, label: folder.name }))}
              />
            </div>
          </div>

          <div style={{ backgroundColor: view === 'tabel' ? "white" : '#fafafa', borderRadius: '15px', paddingTop: "6px", paddingLeft: "6px", boxShadow: '0 4px 8px rgba(0, 0, 0, 0.05)', border: '1px solid #ddd' }}>
            {!adaData
              ? kosong('No data available')
              : !selectedStorageFolder
                ? kosong('Please select a category first')
                : rows.length === 0
                  ? kosong('Belum ada item di kategori ini')
                  : view === 'thumbnail' ? renderThumbnail() : renderTabel()}
          </div>
        </Col>
      </Container>
      {renderDetail()}
    </>
  );
};

export default Stock;
