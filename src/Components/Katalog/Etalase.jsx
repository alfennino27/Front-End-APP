import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { message, Popconfirm, Drawer, Image } from 'antd';
import { getApiBaseUrl } from '../../Config/APIurl';
import { useTheme } from '../../ThemeContext';
import { getImageUrl } from '../../Utils/image';
import useIsMobile from '../../Utils/useIsMobile';
import ImageUploadZone from '../Pekerjaan/ImageUploadZone';
import EtalaseCard, { DAFTAR_ETALASE, ChipEtalase } from '../Pekerjaan/EtalaseCard';

/**
 * Etalase Landing Page (/etalase). Isi landing page dinamis per segmen B2B.
 * - Kandidat: item qty > 10 yang belum diulas → centang massal ke etalase / "tidak tampil".
 * - Tab per etalase: item yang sudah ditandai + foto tambahan (upload manual, seperti portfolio).
 * Backend: KLF-Server-main/routes/etalase/etalase.js. Menu & izin: User Management → "Etalase".
 */
const TAB_KANDIDAT = '__kandidat';
const TAB_TOLAK = '__tolak';

const Etalase = () => {
  const baseUrl = getApiBaseUrl();
  const { globalTheme } = useTheme();
  const dark = globalTheme !== 'light';
  const isMobile = useIsMobile();
  const th = {
    text: dark ? '#fff' : '#111', muted: dark ? '#9aa3b2' : '#667085',
    border: dark ? '#313a51' : '#e4e7ec', card: dark ? '#1e1e2d' : '#fff', bg: dark ? '#151521' : '#f8fafc',
  };

  const [tab, setTab] = useState(TAB_KANDIDAT);
  const [rows, setRows] = useState([]);
  const [foto, setFoto] = useState([]);
  const [loading, setLoading] = useState(false);
  const [akses, setAkses] = useState(null);
  const [pilih, setPilih] = useState([]); // id terpilih (kandidat)
  const [tagMassal, setTagMassal] = useState(['Cafe & Resto']);
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState(null); // id project di drawer
  const [upload, setUpload] = useState(false);
  const [cari, setCari] = useState('');
  const [bukaGrup, setBukaGrup] = useState(null); // key grup foto tambahan di drawer

  // Foto tambahan dikelompokkan per sekali upload (field `grup`), sama seperti
  // di landing page: satu grup = satu kartu proyek.
  const grupFoto = useMemo(() => {
    const m = new Map();
    foto.forEach((f) => {
      const key = f.grup ? `g:${f.grup}` : `f:${f.id}`;
      if (!m.has(key)) m.set(key, { key, judul: f.judul, kota: f.kota, qty: f.qty, keterangan: f.keterangan, tags: f.tags, foto: [] });
      const g = m.get(key);
      g.foto.push(f);
      ['judul', 'kota', 'qty', 'keterangan'].forEach((k) => { if (!g[k] && f[k]) g[k] = f[k]; });
    });
    return [...m.values()];
  }, [foto]);
  const grupAktif = grupFoto.find((g) => g.key === bukaGrup);

  useEffect(() => {
    fetch(`${baseUrl}/etalase/daftar`).then((r) => r.json()).then((d) => setAkses(!!d.akses)).catch(() => setAkses(false));
  }, []);

  const muat = async () => {
    setLoading(true); setPilih([]);
    try {
      const q = tab === TAB_KANDIDAT ? 'mode=kandidat' : tab === TAB_TOLAK ? 'mode=ditolak' : `mode=ditandai&nama=${encodeURIComponent(tab)}`;
      const r = await fetch(`${baseUrl}/etalase/items?${q}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.message);
      setRows(Array.isArray(d) ? d : []);
      if (![TAB_KANDIDAT, TAB_TOLAK].includes(tab)) {
        const f = await fetch(`${baseUrl}/etalase/foto?nama=${encodeURIComponent(tab)}`).then((x) => x.json());
        setFoto(Array.isArray(f) ? f : []);
      } else setFoto([]);
    } catch (e) { message.error(e.message || 'Gagal memuat'); } finally { setLoading(false); }
  };
  useEffect(() => { if (akses) muat(); }, [tab, akses]);

  const tampil = useMemo(() => {
    const q = cari.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => `${r.NamaBarang} ${r.Buyer} ${r.KodeInvoice}`.toLowerCase().includes(q));
  }, [rows, cari]);

  const simpanMassal = async (tags) => {
    if (!pilih.length) return;
    setBusy(true);
    try {
      const r = await fetch(`${baseUrl}/etalase/massal`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: pilih, tags }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.message);
      message.success(d.message);
      muat();
    } catch (e) { message.error(e.message || 'Gagal menyimpan'); } finally { setBusy(false); }
  };

  const hapusFoto = async (id) => {
    const r = await fetch(`${baseUrl}/etalase/foto/${id}`, { method: 'DELETE' });
    if (r.ok) { message.success('Foto dihapus'); setFoto((f) => f.filter((x) => x.id !== id)); } else message.error('Gagal menghapus');
  };

  const hapusGrup = async (g) => {
    const hasil = await Promise.all(g.foto.map((f) => fetch(`${baseUrl}/etalase/foto/${f.id}`, { method: 'DELETE' }).then((r) => r.ok)));
    const ok = g.foto.filter((_, i) => hasil[i]).map((f) => f.id);
    setFoto((fs) => fs.filter((x) => !ok.includes(x.id)));
    if (ok.length === g.foto.length) { message.success('Proyek dihapus dari etalase'); setBukaGrup(null); } else message.error('Sebagian foto gagal dihapus');
  };

  if (akses === false) {
    return <div style={{ padding: 24, color: th.text }}>Tidak punya akses Etalase. Minta owner mencentang "Etalase Landing Page" di User Management.</div>;
  }

  const tabs = [[TAB_KANDIDAT, 'Kandidat (qty > 10)'], ...DAFTAR_ETALASE.map((n) => [n, n]), [TAB_TOLAK, 'Tidak tampil']];
  const isKandidat = tab === TAB_KANDIDAT;
  const isEtalase = DAFTAR_ETALASE.includes(tab);

  return (
    <div style={{ padding: isMobile ? '12px 12px 140px' : '20px 24px 120px', color: th.text, minHeight: '100vh', background: th.bg }}>
      <h4 style={{ marginBottom: 4 }}>Etalase Landing Page</h4>
      <div style={{ fontSize: 13, color: th.muted, marginBottom: 12 }}>
        Item yang ditandai tampil otomatis di landing page segmennya (nama customer disamarkan). Item tanpa foto Barang Jadi belum tampil.
      </div>

      <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 6, marginBottom: 10 }}>
        {tabs.map(([k, l]) => (
          <button key={k} type="button" onClick={() => setTab(k)} style={{
            whiteSpace: 'nowrap', padding: '8px 14px', minHeight: 40, borderRadius: 999, fontSize: 13, fontWeight: 600,
            border: `1px solid ${tab === k ? '#023175' : th.border}`, background: tab === k ? '#023175' : th.card, color: tab === k ? '#fff' : th.text,
          }}>{l}</button>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        <input value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari barang / customer / kode invoice"
          style={{ flex: 1, minWidth: 200, fontSize: 16, padding: '8px 12px', borderRadius: 10, border: `1px solid ${th.border}`, background: th.card, color: th.text }} />
        {isKandidat && tampil.length > 0 && (
          <button type="button" className="btn btn-outline-secondary" style={{ minHeight: 40 }}
            onClick={() => setPilih(pilih.length === tampil.length ? [] : tampil.map((r) => r.id))}>
            {pilih.length === tampil.length ? 'Batal pilih semua' : 'Pilih semua'}
          </button>
        )}
        {isEtalase && (
          <button type="button" className="btn btn-primary" style={{ minHeight: 40, background: '#023175' }} onClick={() => setUpload(true)}>+ Foto tambahan</button>
        )}
      </div>

      {loading ? <div style={{ color: th.muted }}>Memuat…</div> : (
        <>
          <div style={{ fontSize: 12, color: th.muted, marginBottom: 8 }}>
            {tampil.length} item{isKandidat ? ' belum diulas — yang punya foto di atas' : ''}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill, minmax(320px, 1fr))', gap: 10 }}>
            {tampil.map((r) => {
              const dipilih = pilih.includes(r.id);
              return (
                <div key={r.id} onClick={() => (isKandidat ? setPilih((p) => (dipilih ? p.filter((x) => x !== r.id) : [...p, r.id])) : setEdit(r.id))}
                  style={{ display: 'flex', gap: 10, padding: 10, borderRadius: 12, cursor: 'pointer', background: th.card,
                    border: `2px solid ${dipilih ? '#023175' : th.border}` }}>
                  {isKandidat && (
                    <input type="checkbox" readOnly checked={dipilih} style={{ width: 22, height: 22, marginTop: 2, flexShrink: 0 }} />
                  )}
                  <div style={{ width: 72, height: 72, borderRadius: 8, overflow: 'hidden', background: dark ? '#2a2a3c' : '#eef0f3', flexShrink: 0 }}
                    onClick={(e) => e.stopPropagation()}>
                    {r.foto[0] ? (
                      <Image.PreviewGroup items={r.foto.map((f) => getImageUrl(f.url))}>
                        <Image src={getImageUrl(r.foto[0].thumb)} width={72} height={72} style={{ objectFit: 'cover' }} preview={{ src: getImageUrl(r.foto[0].url) }} />
                      </Image.PreviewGroup>
                    ) : <div style={{ fontSize: 10, color: th.muted, padding: 6, textAlign: 'center' }}>belum ada foto</div>}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: 14, lineHeight: 1.3 }}>{r.NamaBarang || '(tanpa nama)'}</div>
                    <div style={{ fontSize: 12, color: th.muted }}>{r.Buyer} · {r.KodeInvoice}</div>
                    <div style={{ fontSize: 12, marginTop: 4, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <b>{r.Qty} pcs</b>
                      <span style={{ color: r.jmlFoto ? th.muted : '#b45309' }}>{r.jmlFoto ? `${r.jmlFoto} foto` : 'tanpa foto'}</span>
                      {r.leadTimeHari && <span style={{ color: th.muted }}>{Math.ceil(r.leadTimeHari / 7)} mgg</span>}
                      {(r.kota || r.kotaSaran) && <span style={{ color: th.muted }}>📍 {r.kota || r.kotaSaran}</span>}
                    </div>
                    {!isKandidat && r.tags.length > 0 && (
                      <div style={{ fontSize: 11, color: '#023175', marginTop: 4, fontWeight: 600 }}>{r.tags.join(' · ')}</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {!tampil.length && <div style={{ color: th.muted, marginTop: 12 }}>Belum ada item.</div>}

          {isEtalase && (
            <>
              <h6 style={{ marginTop: 24 }}>Foto tambahan ({grupFoto.length} proyek · {foto.length} foto)</h6>
              <div style={{ fontSize: 12, color: th.muted, marginBottom: 8 }}>Foto di luar ERP (lokasi cafe, foto lama). Satu kali upload = satu kartu proyek.</div>
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill, minmax(320px, 1fr))', gap: 10 }}>
                {grupFoto.map((g) => (
                  <div key={g.key} onClick={() => setBukaGrup(g.key)}
                    style={{ display: 'flex', gap: 10, padding: 10, borderRadius: 12, cursor: 'pointer', background: th.card, border: `2px solid ${th.border}` }}>
                    <div style={{ width: 72, height: 72, borderRadius: 8, overflow: 'hidden', background: dark ? '#2a2a3c' : '#eef0f3', flexShrink: 0 }}
                      onClick={(e) => e.stopPropagation()}>
                      <Image.PreviewGroup items={g.foto.map((f) => getImageUrl(f.imageUrl))}>
                        <Image src={getImageUrl(g.foto[0].thumb)} width={72} height={72} style={{ objectFit: 'cover' }} preview={{ src: getImageUrl(g.foto[0].imageUrl) }} />
                      </Image.PreviewGroup>
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: 14, lineHeight: 1.3 }}>{g.judul || '(tanpa judul)'}</div>
                      {g.keterangan && <div style={{ fontSize: 12, color: th.muted }}>{g.keterangan}</div>}
                      <div style={{ fontSize: 12, marginTop: 4, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        {g.qty ? <b>{g.qty} pcs</b> : null}
                        <span style={{ color: th.muted }}>{g.foto.length} foto</span>
                        {g.kota && <span style={{ color: th.muted }}>📍 {g.kota}</span>}
                      </div>
                      <div style={{ fontSize: 11, color: '#023175', marginTop: 4, fontWeight: 600 }}>Upload manual · {(g.tags || []).join(' · ')}</div>
                    </div>
                  </div>
                ))}
              </div>
              {!grupFoto.length && <div style={{ color: th.muted }}>Belum ada foto tambahan.</div>}
            </>
          )}
        </>
      )}

      {/* Bar aksi massal (Kandidat) — sticky bawah, ramah jempol */}
      {isKandidat && pilih.length > 0 && (
        <div style={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 1000, background: th.card, borderTop: `1px solid ${th.border}`,
          padding: '10px 12px calc(10px + env(safe-area-inset-bottom))', boxShadow: '0 -4px 16px rgba(0,0,0,.08)' }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>{pilih.length} item dipilih → masuk etalase:</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
            {DAFTAR_ETALASE.map((n) => (
              <ChipEtalase key={n} nama={n} dark={dark} aktif={tagMassal.includes(n)}
                onClick={() => setTagMassal((t) => (t.includes(n) ? t.filter((x) => x !== n) : [...t, n]))} />
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-primary" disabled={busy || !tagMassal.length} style={{ flex: 2, minHeight: 44, background: '#023175' }}
              onClick={() => simpanMassal(tagMassal)}>Masukkan ke etalase</button>
            <button type="button" className="btn btn-outline-secondary" disabled={busy} style={{ flex: 1, minHeight: 44 }}
              onClick={() => simpanMassal([])}>Tidak tampil</button>
          </div>
        </div>
      )}

      {/* Edit satu item (tab etalase / tidak tampil) */}
      <Drawer open={!!edit} onClose={() => { setEdit(null); muat(); }} placement={isMobile ? 'bottom' : 'right'}
        height={isMobile ? '75%' : undefined} width={isMobile ? undefined : 440} title="Atur etalase item">
        {edit && (
          <>
            <EtalaseCard key={edit} projectId={edit} theme={globalTheme} />
            <Link to={`/project/${edit}`} className="btn btn-outline-secondary mt-3" style={{ width: '100%', minHeight: 44 }}>Buka halaman project ↗</Link>
          </>
        )}
      </Drawer>

      {/* Isi satu grup foto tambahan: lihat semua foto, hapus per foto / semua */}
      <Drawer open={!!grupAktif} onClose={() => setBukaGrup(null)} placement={isMobile ? 'bottom' : 'right'}
        height={isMobile ? '85%' : undefined} width={isMobile ? undefined : 480} title={grupAktif?.judul || 'Foto tambahan'}>
        {grupAktif && (
          <>
            <div style={{ fontSize: 13, color: '#667085', marginBottom: 10 }}>
              {[grupAktif.qty ? `${grupAktif.qty} pcs` : '', grupAktif.kota, grupAktif.keterangan, `${grupAktif.foto.length} foto`].filter(Boolean).join(' · ')}
            </div>
            <Image.PreviewGroup>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                {grupAktif.foto.map((f) => (
                  <div key={f.id} style={{ position: 'relative' }}>
                    <Image src={getImageUrl(f.thumb)} preview={{ src: getImageUrl(f.imageUrl) }} style={{ width: '100%', aspectRatio: '1', objectFit: 'cover', borderRadius: 8 }} />
                    <Popconfirm title="Hapus foto ini?" okText="Hapus" cancelText="Batal" onConfirm={() => hapusFoto(f.id)}>
                      <button type="button" aria-label="Hapus foto"
                        style={{ position: 'absolute', top: 4, right: 4, width: 30, height: 30, borderRadius: 15, border: 'none', background: 'rgba(0,0,0,.6)', color: '#fff', fontSize: 16, lineHeight: 1 }}>×</button>
                    </Popconfirm>
                  </div>
                ))}
              </div>
            </Image.PreviewGroup>
            <Popconfirm title={`Hapus semua ${grupAktif.foto.length} foto proyek ini dari etalase?`} okText="Hapus semua" cancelText="Batal" onConfirm={() => hapusGrup(grupAktif)}>
              <button type="button" className="btn btn-outline-danger mt-3" style={{ width: '100%', minHeight: 44 }}>Hapus proyek ini</button>
            </Popconfirm>
          </>
        )}
      </Drawer>

      <UploadFoto open={upload} onClose={() => setUpload(false)} etalaseAwal={tab} baseUrl={baseUrl} isMobile={isMobile}
        onDone={() => { setUpload(false); muat(); }} />
    </div>
  );
};

const UploadFoto = ({ open, onClose, etalaseAwal, baseUrl, isMobile, onDone }) => {
  const [files, setFiles] = useState([]);
  const [tags, setTags] = useState([etalaseAwal]);
  const [f, setF] = useState({ judul: '', kota: '', qty: '', keterangan: '', grup: '' });
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setTags(DAFTAR_ETALASE.includes(etalaseAwal) ? [etalaseAwal] : []); setFiles([]); setF({ judul: '', kota: '', qty: '', keterangan: '', grup: '' }); } }, [open, etalaseAwal]);

  const kirim = async () => {
    if (!files.length) return message.warning('Pilih foto dulu');
    if (!tags.length) return message.warning('Pilih minimal satu etalase');
    setBusy(true);
    try {
      // potong per 5 foto supaya request tidak terlalu besar (pelajaran upload portfolio)
      let total = 0;
      // grup otomatis kalau upload >1 foto tanpa nama grup → satu kartu proyek
      const grup = f.grup || (files.length > 1 ? `upload-${Date.now()}` : '');
      for (let i = 0; i < files.length; i += 5) {
        const fd = new FormData();
        files.slice(i, i + 5).forEach((x) => fd.append('photos', x));
        fd.append('tags', JSON.stringify(tags));
        Object.entries({ ...f, grup }).forEach(([k, v]) => fd.append(k, v));
        const r = await fetch(`${baseUrl}/etalase/foto/upload`, { method: 'POST', body: fd });
        const d = await r.json();
        if (!r.ok) throw new Error(d.message);
        total += d.count || 0;
      }
      message.success(`${total} foto ditambahkan`);
      onDone();
    } catch (e) { message.error(e.message || 'Gagal upload'); } finally { setBusy(false); }
  };

  const input = { width: '100%', fontSize: 16, padding: '8px 10px', borderRadius: 8, border: '1px solid #d0d5dd', marginBottom: 8 };
  return (
    <Drawer open={open} onClose={onClose} placement={isMobile ? 'bottom' : 'right'} height={isMobile ? '90%' : undefined}
      width={isMobile ? undefined : 440} title="Tambah foto etalase">
      {/* drag & drop / paste / kamera — komponen sama dengan upload foto lain di ERP */}
      <ImageUploadZone images={files} onChange={setFiles} max={30} />
      <div style={{ fontSize: 12, color: '#667085', marginBottom: 10 }}>{files.length ? `${files.length} foto dipilih — digabung jadi satu kartu proyek` : 'Foto asli apa adanya, bisa beberapa sekaligus.'}</div>
      <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Etalase</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
        {DAFTAR_ETALASE.map((n) => (
          <ChipEtalase key={n} nama={n} aktif={tags.includes(n)} onClick={() => setTags((t) => (t.includes(n) ? t.filter((x) => x !== n) : [...t, n]))} />
        ))}
      </div>
      <input style={input} placeholder="Judul (mis. Cafe di Kemang)" value={f.judul} onChange={(e) => setF({ ...f, judul: e.target.value })} />
      <input style={input} placeholder="Kota" value={f.kota} onChange={(e) => setF({ ...f, kota: e.target.value })} />
      <input style={input} placeholder="Jumlah unit (pcs)" inputMode="numeric" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} />
      <input style={input} placeholder="Keterangan (mis. kursi bar rangka besi)" value={f.keterangan} onChange={(e) => setF({ ...f, keterangan: e.target.value })} />
      <button type="button" className="btn btn-primary" disabled={busy} onClick={kirim} style={{ width: '100%', minHeight: 46, background: '#023175' }}>
        {busy ? 'Mengupload…' : 'Upload'}
      </button>
    </Drawer>
  );
};

export default Etalase;
