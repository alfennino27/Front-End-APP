import React, { useEffect, useState } from 'react';
import { message } from 'antd';
import { getApiBaseUrl } from '../../Config/APIurl';

/**
 * Kartu "Etalase" di detail project: tandai item ini tampil di landing page segmen mana
 * (Cafe & Resto, Hotel & Villa, Kantor, Rumahan — boleh lebih dari satu). Hanya muncul untuk
 * user ber-akses menu 'Etalase' (User Management). Backend: KLF-Server-main/routes/etalase.
 * Nama customer tidak pernah tampil publik; yang tampil judul (opsional) + kota.
 */
export const DAFTAR_ETALASE = ['Cafe & Resto', 'Hotel & Villa', 'Kantor', 'Rumahan'];

export const ChipEtalase = ({ nama, aktif, onClick, disabled, dark }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    style={{
      padding: '8px 12px', minHeight: 38, borderRadius: 999, fontSize: 13, fontWeight: 600, cursor: 'pointer',
      border: `1px solid ${aktif ? '#023175' : (dark ? '#3a3f55' : '#d0d5dd')}`,
      background: aktif ? '#023175' : 'transparent',
      color: aktif ? '#fff' : (dark ? '#cbd5e1' : '#344054'),
    }}
  >
    {aktif ? '✓ ' : ''}{nama}
  </button>
);

const EtalaseCard = ({ projectId, theme = 'light' }) => {
  const baseUrl = getApiBaseUrl();
  const dark = theme !== 'light';
  const text = dark ? '#fff' : '#111';
  const muted = dark ? '#9aa3b2' : '#667085';
  const border = dark ? '#313a51' : '#e4e7ec';
  const [data, setData] = useState(null);
  const [judul, setJudul] = useState('');
  const [kota, setKota] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let batal = false;
    fetch(`${baseUrl}/etalase/item/${projectId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (batal || !d) return;
        setData(d); setJudul(d.judul || ''); setKota(d.kota || d.kotaSaran || '');
      })
      .catch(() => {});
    return () => { batal = true; };
  }, [projectId]);

  if (!data) return null;

  const simpan = async (patch) => {
    setSaving(true);
    try {
      const body = { tags: data.tags, judul, kota, ...patch };
      const r = await fetch(`${baseUrl}/etalase/item/${projectId}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.message);
      setData((d) => ({ ...d, tags: j.tags, diulas: true }));
    } catch (e) {
      message.error(e.message || 'Gagal menyimpan etalase');
    } finally { setSaving(false); }
  };

  const toggle = (nama) => {
    const tags = data.tags.includes(nama) ? data.tags.filter((t) => t !== nama) : [...data.tags, nama];
    simpan({ tags });
  };

  const input = {
    width: '100%', fontSize: 16, padding: '8px 10px', borderRadius: 8, border: `1px solid ${border}`,
    background: dark ? '#151521' : '#fff', color: text,
  };

  return (
    <div onClick={(e) => e.stopPropagation()} style={{ marginTop: 16, border: `1px solid ${border}`, borderRadius: 12, padding: '10px 12px', background: dark ? '#1e1e2d' : '#fff' }}>
      <h6 className="mb-0" style={{ color: text }}>Etalase Landing Page</h6>
      <div style={{ fontSize: 12, color: muted, marginTop: 2 }}>Tampilkan item ini sebagai bukti proyek di landing page segmen:</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
        {DAFTAR_ETALASE.map((n) => (
          <ChipEtalase key={n} nama={n} aktif={data.tags.includes(n)} disabled={saving} dark={dark} onClick={() => toggle(n)} />
        ))}
      </div>
      {data.tags.length > 0 && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 10 }}>
            <div>
              <div style={{ fontSize: 11, color: muted, marginBottom: 2 }}>Judul (opsional)</div>
              <input style={input} value={judul} placeholder="mis. Cafe di Kemang" maxLength={80}
                onChange={(e) => setJudul(e.target.value)} onBlur={() => judul !== (data.judul || '') && simpan({ judul })} />
            </div>
            <div>
              <div style={{ fontSize: 11, color: muted, marginBottom: 2 }}>Kota</div>
              <input style={input} value={kota} placeholder="mis. Jakarta Selatan" maxLength={40}
                onChange={(e) => setKota(e.target.value)} onBlur={() => kota !== (data.kota || '') && simpan({ kota })} />
            </div>
          </div>
          <div style={{ fontSize: 11, color: muted, marginTop: 6 }}>
            Nama customer tidak ditampilkan. Judul kosong → tampil jenis tempat + kota.
          </div>
          {data.jmlFoto === 0 && (
            <div style={{ fontSize: 12, color: '#b45309', marginTop: 6 }}>
              ⚠ Belum ada foto Barang Jadi — item ini belum muncul di landing page sampai fotonya diupload.
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default EtalaseCard;
