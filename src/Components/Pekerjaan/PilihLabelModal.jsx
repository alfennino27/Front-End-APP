import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Button, Form } from 'react-bootstrap';
import { getApiBaseUrl } from '../../Config/APIurl';
import { getImageUrl } from '../../Utils/image';

// Pilih produk untuk Cetak Label secara batch: produk dikelompokkan per INVOICE,
// tinggal centang (satu-satu atau "semua") lalu atur jumlah label per produk.
// Penerima/telepon/alamat cukup sekali per invoice; perubahannya khusus label,
// tidak ditulis balik ke Quote/Invoice.

const angka = (v) => Math.max(1, parseInt(v, 10) || 1);

// Produk tanpa invoice berdiri sendiri (alamatnya tidak bisa dianggap sama).
const punyaInvoice = (p) => !!p.idInvoice && !!(p.CustomerInvoice || p.KodeInvoice);
const kunciGrup = (p) => (punyaInvoice(p) ? `inv:${p.idInvoice}` : `produk:${p.id}`);
const dariOrder = (p) => ({
  buyer: p.CustomerInvoice || p.Buyer || '',
  telepon: p.Telepon || '',
  alamat: p.Lokasi || '',
});

export const StepperJumlah = ({ value, onChange, light }) => {
  const tombol = {
    width: 36, height: 40, border: 'none', fontSize: 20, lineHeight: 1, padding: 0,
    background: light ? '#eef1f5' : '#333', color: light ? '#111' : '#fff',
  };
  return (
    <div style={{ display: 'flex', flexShrink: 0, borderRadius: 10, overflow: 'hidden', border: `1px solid ${light ? '#cfd4dc' : '#4a4a4a'}` }}>
      <button type="button" aria-label="Kurangi jumlah label" style={tombol} onClick={() => onChange(Math.max(1, angka(value) - 1))}>−</button>
      <input type="text" inputMode="numeric" pattern="[0-9]*" aria-label="Jumlah label" value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
        onBlur={() => onChange(angka(value))}
        onFocus={(e) => e.target.select()}
        style={{ width: 46, height: 40, border: 'none', textAlign: 'center', fontSize: 16, fontWeight: 600, padding: 0, background: light ? '#fff' : '#1c1c1c', color: light ? '#111' : '#fff' }} />
      <button type="button" aria-label="Tambah jumlah label" style={tombol} onClick={() => onChange(angka(value) + 1)}>+</button>
    </div>
  );
};

const Centang = ({ checked, sebagian, onChange, label }) => (
  <input type="checkbox" aria-label={label} checked={checked}
    ref={(el) => { if (el) el.indeterminate = !!sebagian; }}
    onClick={(e) => e.stopPropagation()}
    onChange={(e) => onChange(e.target.checked)}
    style={{ width: 24, height: 24, flex: '0 0 24px', cursor: 'pointer', accentColor: '#0d6efd' }} />
);

const PilihLabelModal = ({ show, onHide, onKembali, onTambah, tipeLabel, setTipeLabel, daftar, isMobile, globalTheme }) => {
  const light = globalTheme === 'light';
  const garis = light ? '#dcdfe4' : '#3a3a3a';

  const [mode, setMode] = useState('ongoing'); // 'ongoing' | 'completed'
  const [produk, setProduk] = useState([]);
  const [kamus, setKamus] = useState({});      // id → data produk terbaru, dari kedua tab
  const [memuat, setMemuat] = useState(false);
  const [gagal, setGagal] = useState(false);
  const [cari, setCari] = useState('');
  const [buka, setBuka] = useState({});        // kunci grup → true/false
  const [pilihan, setPilihan] = useState({});  // id produk → jumlah label
  const [ubahan, setUbahan] = useState({});    // kunci grup → { buyer, telepon, alamat }

  // Diambil ulang tiap dibuka supaya perubahan (mis. alamat order) langsung ikut.
  useEffect(() => {
    if (!show) return undefined;
    let batal = false;
    setMemuat(true);
    setGagal(false);
    setProduk([]);
    fetch(`${getApiBaseUrl()}/projects/label-products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: mode }),
    })
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((data) => {
        if (batal) return;
        const arr = Array.isArray(data) ? data.filter((p) => p.id) : [];
        setProduk(arr);
        setKamus((k) => ({ ...k, ...Object.fromEntries(arr.map((p) => [p.id, p])) }));
      })
      .catch((err) => { console.error('Gagal mengambil produk label:', err); if (!batal) setGagal(true); })
      .finally(() => { if (!batal) setMemuat(false); });
    return () => { batal = true; };
  }, [show, mode]);

  // Invoice terbaru di atas; produk tanpa invoice paling bawah.
  const grup = useMemo(() => {
    const peta = new Map();
    for (const p of produk) {
      const key = kunciGrup(p);
      if (!peta.has(key)) {
        peta.set(key, {
          key, invoice: punyaInvoice(p), kode: p.KodeInvoice || '', asal: dariOrder(p), items: [], waktu: 0,
        });
      }
      const g = peta.get(key);
      g.items.push(p);
      g.waktu = Math.max(g.waktu, p.submitDate?.value?._seconds || 0);
    }
    return [...peta.values()].sort((a, b) => (b.invoice - a.invoice) || (b.waktu - a.waktu));
  }, [produk]);

  // Yang cocok ditampilkan satu invoice utuh, supaya "centang semua" memang semua.
  const kata = cari.trim().toLowerCase();
  const tampil = useMemo(() => (!kata ? grup : grup.filter((g) =>
    [g.asal.buyer, g.kode, ...g.items.map((p) => p.NamaBarang)].some((s) => String(s || '').toLowerCase().includes(kata))
  )), [grup, kata]);

  const diDaftar = useMemo(() => new Set(daftar.map((d) => d.idProject)), [daftar]);
  const terpilih = Object.keys(pilihan).filter((id) => kamus[id]);
  const totalLabel = terpilih.reduce((s, id) => s + angka(pilihan[id]), 0);
  const jumlahOrder = new Set(terpilih.map((id) => kunciGrup(kamus[id]))).size;
  const idTampil = new Set(produk.map((p) => p.id));
  const diTabLain = memuat ? 0 : terpilih.filter((id) => !idTampil.has(id)).length;

  const centang = (items, on) => setPilihan((prev) => {
    const next = { ...prev };
    for (const p of items) {
      if (!on) delete next[p.id];
      else if (next[p.id] === undefined) next[p.id] = angka(p.Qty);
    }
    return next;
  });

  const ubahPenerima = (g, patch) => setUbahan((u) => ({ ...u, [g.key]: { ...g.asal, ...u[g.key], ...patch } }));

  const tambah = () => {
    // Urut per invoice supaya label satu order tercetak berurutan.
    const perGrup = new Map();
    for (const id of terpilih) {
      const p = kamus[id];
      const key = kunciGrup(p);
      if (!perGrup.has(key)) perGrup.set(key, []);
      perGrup.get(key).push(p);
    }
    const hasil = [];
    for (const [key, items] of perGrup) {
      const tujuan = ubahan[key] || dariOrder(items[0]);
      for (const p of items) {
        hasil.push({
          idProject: p.id,
          grup: key,
          kodeInvoice: p.KodeInvoice || '',
          buyer: tujuan.buyer,
          telephone: tujuan.telepon,
          address: tujuan.alamat,
          image: p.image1,
          productName: p.NamaBarang,
          quantity: p.Qty,                 // qty order
          jumlahPrint: angka(pilihan[p.id]), // berapa lembar label dicetak
        });
      }
    }
    onTambah(hasil);
    setPilihan({});
    setUbahan({});
    setBuka({});
    setCari('');
  };

  const sInput = { fontSize: 16 };

  return (
    // backdrop static + keyboard false: centangan gampang hilang kalau form ke-dismiss
    // tidak sengaja (klik meleset / ESC). Tutup hanya lewat tombol.
    <Modal
      className={light ? 'modalKLFlight' : 'modalKLF'}
      show={show}
      onHide={onHide}
      backdrop="static"
      keyboard={false}
      data-tutup-luar="off"
      size="lg"
      scrollable
      fullscreen={isMobile ? true : undefined}
    >
      <Modal.Header closeButton>
        <Modal.Title>Tambah Label</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        <Form.Select aria-label="Pilih Tipe Cetak" value={tipeLabel} onChange={(e) => setTipeLabel(e.target.value)} style={sInput}>
          <option value="Pengiriman">Label Produk</option>
          <option value="QC">QC</option>
        </Form.Select>

        <div className="d-flex gap-1 mt-2 p-1" style={{ background: 'rgba(127,127,127,0.15)', borderRadius: 10 }}>
          {[['ongoing', 'Produk Ongoing'], ['completed', 'Produk Completed']].map(([k, lbl]) => (
            <Button key={k} size="sm" className="flex-fill" style={{ minHeight: 40, fontWeight: 600, borderRadius: 8 }}
              variant={mode === k ? (k === 'completed' ? 'success' : 'primary') : (light ? 'light' : 'dark')}
              onClick={() => setMode(k)}>
              {mode === k ? '✓ ' : ''}{lbl}
            </Button>
          ))}
        </div>

        <input className="form-control mt-2 mb-2" type="search" style={sInput} value={cari}
          placeholder="Cari customer, kode invoice, atau produk…" onChange={(e) => setCari(e.target.value)} />

        {diTabLain > 0 && (
          <div style={{ fontSize: 13, opacity: 0.8, marginBottom: 8 }}>
            {diTabLain} produk dari tab {mode === 'completed' ? 'Ongoing' : 'Completed'} juga masih tercentang.
          </div>
        )}

        {tampil.length === 0 && (
          <div style={{ padding: 18, textAlign: 'center', fontSize: 14, opacity: 0.75 }}>
            {memuat ? 'Memuat…' : gagal ? 'Gagal memuat produk. Tutup lalu buka lagi.' : 'Tidak ada order yang cocok'}
          </div>
        )}

        {tampil.map((g) => {
          const dipilih = g.items.filter((p) => pilihan[p.id] !== undefined).length;
          const semua = dipilih === g.items.length;
          const terbuka = buka[g.key] ?? (!!kata && tampil.length <= 3);
          const tujuan = ubahan[g.key] || g.asal;
          const berubah = ['buyer', 'telepon', 'alamat'].some((f) => tujuan[f] !== g.asal[f]);
          const judul = g.invoice ? (g.asal.buyer || g.kode) : (g.asal.buyer || g.items[0].NamaBarang || 'Tanpa nama');
          const toggleBuka = () => setBuka((b) => ({ ...b, [g.key]: !terbuka }));
          return (
            <div key={g.key} style={{ marginBottom: 10, borderRadius: 12, overflow: 'hidden', border: `1px solid ${dipilih ? '#0d6efd' : garis}`, background: light ? '#fff' : '#1f1f1f' }}>
              <div role="button" aria-expanded={terbuka} onClick={toggleBuka}
                style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 60, padding: '10px 12px', cursor: 'pointer', background: dipilih ? (light ? '#e9f1ff' : '#1a2744') : 'transparent' }}>
                <Centang label={`Pilih semua produk ${judul}`} checked={semua} sebagian={dipilih > 0 && !semua}
                  onChange={(on) => { centang(g.items, on); if (on) setBuka((b) => ({ ...b, [g.key]: true })); }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{judul}</div>
                  <div style={{ fontSize: 12, opacity: 0.75, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {g.invoice ? g.kode : 'Tanpa invoice'} · {dipilih ? `${dipilih} dari ${g.items.length} produk dipilih` : `${g.items.length} produk`}
                  </div>
                </div>
                <span aria-hidden="true" style={{ fontSize: 18, opacity: 0.6, transform: terbuka ? 'rotate(90deg)' : 'none' }}>›</span>
              </div>

              {terbuka && (
                <div style={{ borderTop: `1px solid ${garis}` }}>
                  {g.items.map((p) => {
                    const aktif = pilihan[p.id] !== undefined;
                    return (
                      <div key={p.id} onClick={() => centang([p], !aktif)}
                        style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 60, padding: '8px 12px', cursor: 'pointer', borderBottom: `1px solid ${light ? '#eee' : '#333'}` }}>
                        <Centang label={`Pilih ${p.NamaBarang || 'produk'}`} checked={aktif} onChange={(on) => centang([p], on)} />
                        <img src={getImageUrl(p.image1)} alt="" loading="lazy" style={{ width: 42, height: 42, objectFit: 'cover', borderRadius: 8, flexShrink: 0 }} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 14, fontWeight: aktif ? 600 : 500, lineHeight: 1.25, wordBreak: 'break-word' }}>{p.NamaBarang || '(tanpa nama)'}</div>
                          <div style={{ fontSize: 12, opacity: 0.75 }}>Order {p.Qty || '-'} pcs{diDaftar.has(p.id) ? ' · sudah di daftar' : ''}</div>
                        </div>
                        {aktif && (
                          <div onClick={(e) => e.stopPropagation()}>
                            <StepperJumlah light={light} value={pilihan[p.id]} onChange={(v) => setPilihan((prev) => ({ ...prev, [p.id]: v }))} />
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {tipeLabel === 'Pengiriman' && dipilih > 0 && (
                    <div style={{ padding: 12, background: light ? '#f6f7f9' : '#262626' }}>
                      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                        Tujuan {g.invoice ? '(berlaku untuk semua produk order ini)' : ''}
                      </div>
                      <label style={{ fontSize: 13, width: '100%' }}>Penerima
                        <input className="form-control mb-2" type="text" style={sInput} value={tujuan.buyer} onChange={(e) => ubahPenerima(g, { buyer: e.target.value })} />
                      </label>
                      <label style={{ fontSize: 13, width: '100%' }}>Telepon (tidak dicetak di label)
                        <input className="form-control mb-2" type="tel" style={sInput} value={tujuan.telepon} onChange={(e) => ubahPenerima(g, { telepon: e.target.value })} />
                      </label>
                      <label style={{ fontSize: 13, width: '100%' }}>Alamat
                        <textarea className="form-control mb-1" rows={3} style={sInput} value={tujuan.alamat} onChange={(e) => ubahPenerima(g, { alamat: e.target.value })} />
                      </label>
                      <div className="d-flex align-items-center gap-2 flex-wrap">
                        <small style={{ flex: 1, minWidth: 180, opacity: 0.75 }}>Perubahan hanya untuk label, alamat di Quote/Invoice tetap.</small>
                        {berubah && (
                          <Button size="sm" variant="outline-primary" onClick={() => setUbahan((u) => { const n = { ...u }; delete n[g.key]; return n; })}>
                            ↺ Kembalikan dari order
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </Modal.Body>
      <Modal.Footer style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {terpilih.length > 0 && (
          <div style={{ width: '100%', margin: 0, fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span><b>{terpilih.length}</b> produk · <b>{jumlahOrder}</b> order · <b>{totalLabel}</b> label</span>
            <Button variant="link" size="sm" style={{ color: '#e74c3c', margin: 0 }} onClick={() => setPilihan({})}>Hapus centang</Button>
          </div>
        )}
        <Button variant="secondary" style={{ flex: 1, minHeight: 46, margin: 0 }} onClick={onKembali}>← Kembali</Button>
        <Button variant="primary" style={{ flex: 2, minHeight: 46, fontWeight: 600, margin: 0 }} disabled={!terpilih.length} onClick={tambah}>
          Tambah ke Daftar
        </Button>
      </Modal.Footer>
    </Modal>
  );
};

export default PilihLabelModal;
