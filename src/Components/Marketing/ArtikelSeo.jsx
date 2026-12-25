// Performa SEMUA artikel terbit (termasuk yang masih nol) — dipakai tab Website & SEO.
// Kunjungan = catatan website sendiri; impresi/klik/posisi & status indeks = Google.
// Backend: GET /marketing/artikel, POST /marketing/artikel/cek-indeks
import React, { useState, useEffect, useCallback, useRef } from 'react';

const SITUS = 'https://karyalogamfurniture.com';
const nf = new Intl.NumberFormat('id-ID');
const angka = (v) => (v == null ? '—' : nf.format(v));
const koma = (v) => (v == null ? '—' : String(v).replace('.', ','));
const tgl = (d) => (d ? new Date(d).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' }) : '—');
// Halaman Search Console untuk satu URL — di sana ada tombol "Minta pengindeksan" (Google tidak menyediakan API-nya)
const linkInspeksi = (slug) => `https://search.google.com/search-console/inspect?resource_id=${encodeURIComponent('sc-domain:karyalogamfurniture.com')}&id=${encodeURIComponent(`${SITUS}/artikel/${slug}`)}`;

export default function ArtikelSeo({ baseUrl, rentang, judul, T, dark }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [cek, setCek] = useState(null); // 'proses' | pesan hasil
  const urutan = useRef(0); // jawaban periode lama tidak boleh menimpa periode baru

  const muat = useCallback(async () => {
    const n = ++urutan.current;
    setErr(null);
    try {
      const r = await fetch(`${baseUrl}/marketing/artikel?${new URLSearchParams(rentang)}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.message || `HTTP ${r.status}`);
      if (n === urutan.current) setData(j);
    } catch (e) { if (n === urutan.current) setErr(e.message); }
  }, [baseUrl, rentang]);
  useEffect(() => { setData(null); muat(); }, [muat]);

  async function cekIndeks() {
    setCek('proses');
    try {
      const r = await fetch(`${baseUrl}/marketing/artikel/cek-indeks`, { method: 'POST' });
      const j = await r.json();
      if (!r.ok) throw new Error(j.message || `HTTP ${r.status}`);
      setCek(j.gagal ? `${j.gagal} artikel gagal dicek, coba lagi nanti` : null);
      await muat();
    } catch (e) { setCek(`Gagal: ${e.message}`); }
  }

  const rows = data?.rows || [];
  const terindeks = rows.filter((r) => r.terindeks).length;
  const card = { background: T.card, border: T.border, borderRadius: 12, padding: 16 };
  const kotak = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(84px,1fr))', gap: 8, marginTop: 10 };
  const Angka = ({ l, v, kecil }) => (
    <div>
      <div style={{ fontSize: 11, color: T.muted }}>{l}</div>
      <div style={{ fontSize: 16, fontWeight: 700, color: T.text }}>{v}</div>
      {kecil && <div style={{ fontSize: 11, color: T.muted }}>{kecil}</div>}
    </div>
  );
  const Status = ({ r }) => {
    const [bg, c, t] = r.terindeks == null ? [dark ? '#333' : '#eee', dark ? '#aaa' : '#666', 'Belum dicek']
      : r.terindeks ? [dark ? '#16291a' : '#EDF5E1', dark ? '#9bd16a' : '#3f6d10', '✓ Terindeks Google']
        : [dark ? '#3a2a10' : '#fdf3e3', dark ? '#f3c77a' : '#8a5200', 'Belum terindeks'];
    return <span title={r.keterangan || ''} style={{ fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 5, background: bg, color: c, whiteSpace: 'nowrap' }}>{t}</span>;
  };

  return (
    <>
      <div style={{ fontSize: 15, fontWeight: 700, margin: '22px 0 10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', color: T.text }}>
        <span>📰 Artikel · {judul}</span>
        <button type="button" className="no-active" disabled={cek === 'proses'} onClick={cekIndeks} style={{ border: T.border, background: T.card, color: T.text, borderRadius: 8, padding: '9px 14px', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
          {cek === 'proses' ? 'Mengecek ke Google…' : '🔄 Cek status indeks'}
        </button>
      </div>
      <div style={card}>
        {err ? <div style={{ color: '#a32d2d', fontSize: 13 }}>Gagal memuat artikel: {err}</div>
          : !data ? <div style={{ color: T.muted, fontSize: 13, textAlign: 'center', padding: 20 }}>Memuat data artikel…</div>
            : !rows.length ? <div style={{ color: T.muted, fontSize: 13, textAlign: 'center', padding: 20 }}>Belum ada artikel terbit.</div>
              : (
                <>
                  <div style={{ fontSize: 12, color: T.muted }}>
                    {terindeks} dari {rows.length} artikel sudah terindeks Google. Artikel yang belum terindeks tidak bisa muncul di pencarian, jadi impresinya nol.
                    {data.google_error && <span style={{ color: '#a32d2d' }}> · Data Google gagal diambil: {data.google_error}</span>}
                    {cek && cek !== 'proses' && <span style={{ color: '#a32d2d' }}> · {cek}</span>}
                  </div>
                  {rows.map((r) => (
                    <div key={r.slug} style={{ borderTop: `1px solid ${T.row}`, marginTop: 14, paddingTop: 14 }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                        <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                          <a href={`${SITUS}/artikel/${r.slug}`} target="_blank" rel="noopener noreferrer" style={{ color: T.navy, fontWeight: 600, fontSize: 14, textDecoration: 'none' }}>{r.judul}</a>
                          <div style={{ fontSize: 11, color: T.muted, marginTop: 2 }}>
                            Terbit {tgl(r.terbit)}
                            {r.crawl_terakhir && ` · dibaca Google ${tgl(r.crawl_terakhir)}`}
                            {r.dicek_at && ` · status dicek ${tgl(r.dicek_at)}`}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                          <Status r={r} />
                          {r.terindeks === false && <a href={linkInspeksi(r.slug)} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, fontWeight: 600, color: T.navy, padding: '8px 0' }}>Ajukan ke Google ↗</a>}
                        </div>
                      </div>
                      <div style={kotak}>
                        <Angka l="Dilihat" v={angka(r.views)} kecil={`sebelumnya ${angka(r.views_lalu)}`} />
                        <Angka l="Pengunjung" v={angka(r.pengunjung)} />
                        <Angka l="Total dilihat" v={angka(r.views_total)} kecil="sejak terbit" />
                        <Angka l="Impresi" v={angka(r.impresi)} />
                        <Angka l="Klik" v={angka(r.klik)} />
                        <Angka l="CTR" v={r.ctr == null ? '—' : `${koma(r.ctr)}%`} />
                        <Angka l="Posisi" v={koma(r.posisi)} />
                      </div>
                    </div>
                  ))}
                </>
              )}
      </div>
    </>
  );
}
