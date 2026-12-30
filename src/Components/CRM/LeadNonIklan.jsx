// Lead Masuk › "Bukan iklan": chat WA dari customer lama / kontak lama / organik yang dinilai AI
// per episode percakapan. Owner cukup konfirmasi Serius → masuk Pipeline (Prospek Bagus).
// TIDAK dikirim ke Meta dan tidak masuk metrik iklan (QL per Rp1 jt / ROAS from Ads).
// Backend: KLF-Server utils/leadOrganik.js, routes/crm/leadMasuk.js (/crm/lead-organik*).
import React, { useCallback, useEffect, useState } from 'react';
import { Spinner } from 'react-bootstrap';
import AsalWeb from './AsalWeb';

const LABEL = {
  serius: { t: 'Serius', c: '#2e7d32', bg: '#E3F3E1' },
  potensial: { t: 'Potensial', c: '#b26a00', bg: '#FFF3CD' },
  menunggu: { t: 'Menunggu', c: '#7F77DD', bg: '#EEEDFC' },
  tidak: { t: 'Tidak', c: '#a32d2d', bg: '#F8E1E1' },
};
const SUMBER = {
  customer_lama: { t: '🔁 Customer lama', c: '#0b5cad', bg: '#E3EEFB' },
  kontak_lama: { t: '📇 Kontak lama', c: '#6b4f12', bg: '#F5EBD7' },
  organik: { t: '🌱 Organik', c: '#2e7d32', bg: '#E3F3E1' },
};
const TABS = [['kandidat', 'Perlu konfirmasi'], ['serius', 'Serius'], ['proses', 'Masih proses'], ['tidak', 'Tidak'], ['semua', 'Semua']];
const FILTER_SUMBER = [['', 'Semua'], ['customer_lama', '🔁 Customer lama'], ['kontak_lama', '📇 Kontak lama'], ['organik', '🌱 Organik']];

const fmtTgl = (d) => (d ? new Date(d).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-');
const uidSaya = () => { try { return JSON.parse(localStorage.getItem('user'))?.uid || null; } catch { return null; } };
const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, uid: uidSaya() }) })
  .then((x) => x.json()).catch((e) => ({ message: e.message }));

export default function LeadNonIklan({ baseUrl, dark, text, muted, cardBg, border, onBerubah }) {
  const [tab, setTab] = useState('kandidat');
  const [sumber, setSumber] = useState('');
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [sibuk, setSibuk] = useState(null);
  const [detail, setDetail] = useState(null); // { item, pesan }
  const subtle = dark ? '#2a2a3a' : '#f1f3f6';

  const muat = useCallback(() => {
    setLoading(true);
    fetch(`${baseUrl}/crm/lead-organik?tab=${tab}${sumber ? `&sumber=${sumber}` : ''}`)
      .then((r) => r.json()).then((d) => setList(Array.isArray(d) ? d : [])).catch(() => setList([])).finally(() => setLoading(false));
  }, [baseUrl, tab, sumber]);
  useEffect(() => { muat(); }, [muat]);

  const selesai = () => { setDetail(null); muat(); onBerubah && onBerubah(); };

  const konfirmasi = async (c, keputusan) => {
    setSibuk(c.key);
    try {
      const r = await post(`${baseUrl}/crm/lead-organik/konfirmasi`, { key: c.key, keputusan });
      if (r.message) alert(r.message);
      else if (keputusan === 'serius' && r.lead) alert(r.lead.dihubungkan ? 'Dihubungkan ke lead yang sudah ada di Pipeline.' : `Masuk Pipeline › Prospek Bagus (${r.lead.source === 'repeat' ? 'Repeat order' : 'Organik'}).`);
      selesai();
    } finally { setSibuk(null); }
  };

  const abaikan = async (c) => {
    if (!window.confirm(`Abaikan nomor +${c.wa}? Chat nomor ini tidak akan dinilai lagi (mis. supplier/teman yang belum tersimpan).`)) return;
    const r = await post(`${baseUrl}/crm/lead-organik/abaikan`, { wa: c.wa, abaikan: true });
    if (r.message) alert(r.message);
    selesai();
  };

  const nilaiUlang = async (c) => {
    setSibuk(c.key);
    const r = await post(`${baseUrl}/crm/lead-organik/nilai-ulang`, { key: c.key });
    setSibuk(null);
    if (r.message) return alert(r.message);
    selesai();
  };

  const bukaChat = async (c) => {
    setDetail({ item: c, loading: true });
    const d = await fetch(`${baseUrl}/crm/lead-masuk/${c.wa}/chat`).then((r) => r.json()).catch(() => null);
    setDetail({ item: c, pesan: d?.pesan || [] });
  };

  const Pil = ({ label }) => { const L = LABEL[label]; return L ? <span style={{ fontSize: 10, fontWeight: 700, color: L.c, background: L.bg, padding: '2px 7px', borderRadius: 10 }}>{L.t}</span> : null; };
  const BadgeSumber = ({ c }) => { const S = SUMBER[c.sumber]; return S ? <span title={c.sumber_alasan || ''} style={{ fontSize: 10, fontWeight: 700, color: S.c, background: S.bg, padding: '2px 7px', borderRadius: 10, whiteSpace: 'nowrap' }}>{S.t}</span> : null; };

  const TombolKonfirmasi = ({ c, besar }) => {
    const k = c.konfirmasi?.keputusan;
    const gaya = (aktif, warna) => ({ flex: 1, border: `1px solid ${warna}`, background: aktif ? warna : 'none', color: aktif ? '#fff' : warna, borderRadius: 8, padding: besar ? '12px 0' : '9px 0', fontWeight: 700, fontSize: besar ? 15 : 13, cursor: 'pointer' });
    if (sibuk === c.key) return <div style={{ textAlign: 'center', padding: 8 }}><Spinner size="sm" /></div>;
    return (
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="no-active" style={gaya(k === 'serius', '#2e7d32')} onClick={(e) => { e.stopPropagation(); konfirmasi(c, k === 'serius' ? null : 'serius'); }}>✅ Serius</button>
        <button className="no-active" style={gaya(k === 'tidak', '#a32d2d')} onClick={(e) => { e.stopPropagation(); konfirmasi(c, k === 'tidak' ? null : 'tidak'); }}>❌ Tidak</button>
      </div>
    );
  };

  return (
    <div>
      <div style={{ fontSize: 12, color: muted, marginBottom: 10 }}>
        Chat WA yang <b>bukan dari klik iklan</b> (customer lama, kontak lama, organik) — dinilai AI per percakapan. Serius → masuk Pipeline.
        <span style={{ color: '#0b5cad' }}> Tidak dikirim ke Meta & tidak dihitung di metrik iklan.</span>
      </div>

      <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 6, marginBottom: 6 }}>
        {TABS.map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className="no-active"
            style={{ whiteSpace: 'nowrap', border: 'none', borderRadius: 16, padding: '7px 14px', fontSize: 13, cursor: 'pointer', background: tab === k ? '#013175' : subtle, color: tab === k ? '#fff' : text }}>{l}</button>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 6, marginBottom: 12 }}>
        {FILTER_SUMBER.map(([k, l]) => (
          <button key={k || 'semua'} onClick={() => setSumber(k)} className="no-active"
            style={{ whiteSpace: 'nowrap', border: `1px solid ${sumber === k ? '#013175' : (dark ? '#444' : '#ddd')}`, borderRadius: 14, padding: '5px 12px', fontSize: 12, cursor: 'pointer', background: 'none', color: sumber === k ? '#013175' : muted, fontWeight: sumber === k ? 700 : 400 }}>{l}</button>
        ))}
      </div>

      {loading ? <div style={{ textAlign: 'center', padding: 40 }}><Spinner /></div> : list.length === 0 ? (
        <div style={{ textAlign: 'center', color: muted, padding: 40 }}>{tab === 'kandidat' ? 'Tidak ada chat non-iklan yang perlu dikonfirmasi 🎉' : 'Kosong.'}</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: 10 }}>
          {list.map((c) => (
            <div key={c.key} onClick={() => bukaChat(c)} style={{ background: cardBg, border, borderRadius: 12, padding: 14, cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <span style={{ fontWeight: 700, color: text, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.nama_kontak || c.nama_profil || `+${c.wa}`}</span>
                <span style={{ display: 'flex', gap: 4, flexShrink: 0, alignItems: 'center' }}>
                  {c.konfirmasi && <span title="Sudah dikonfirmasi" style={{ fontSize: 10, color: muted }}>✔︎</span>}
                  <Pil label={c.label_akhir} />
                </span>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <BadgeSumber c={c} />
                {c.order_berjalan?.length > 0 && <span style={{ fontSize: 10, color: '#7F77DD' }}>📦 order berjalan: {c.order_berjalan.join(', ')}</span>}
              </div>
              <AsalWeb web={c.web} muted={muted} />
              {c.ai?.produk && <div style={{ fontSize: 13, color: text }}>🪑 {c.ai.produk}{c.ai.kota ? ` · 📍 ${c.ai.kota}` : ''}</div>}
              {c.ai?.alasan && <div style={{ fontSize: 12, color: muted }}>{c.ai.alasan}</div>}
              {c.ai?.perlu_follow_up && c.ai?.saran_follow_up && (
                <div style={{ fontSize: 12, color: text, background: dark ? '#2a2614' : '#FFF8E1', borderRadius: 6, padding: '6px 8px' }}>
                  <b style={{ color: '#b26a00' }}>⏰ Perlu follow-up.</b> <span style={{ color: muted }}>Saran: </span>{c.ai.saran_follow_up}
                </div>
              )}
              {c.ai?.bukti && <div style={{ fontSize: 12, color: text, background: subtle, borderRadius: 6, padding: '6px 8px', fontStyle: 'italic' }}>“{c.ai.bukti}”</div>}
              <div style={{ fontSize: 11, color: muted, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <span>🕒 mulai {fmtTgl(c.episode_mulai)}</span>
                <span>💬 {c.jml_masuk}</span>
                <span>terakhir {fmtTgl(c.last_at)}</span>
              </div>
              {c.tertangani && !c.konfirmasi && <div style={{ fontSize: 12, fontWeight: 600, color: '#7F77DD' }}>🧾 Sudah ditangani di ERP · {c.tertangani.jenis}{c.tertangani.kode ? ` · ${c.tertangani.kode}` : ''}</div>}
              {c.konfirmasi?.keputusan === 'serius' && c.lead_id && <div style={{ fontSize: 12, fontWeight: 600, color: '#2e7d32' }}>📇 Sudah di Pipeline</div>}
              <TombolKonfirmasi c={c} />
            </div>
          ))}
        </div>
      )}

      {/* Bottom sheet: isi chat episode */}
      {detail && (
        <div onClick={() => setDetail(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 2000, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: dark ? '#1e1e2e' : '#fff', width: '100%', maxWidth: 640, maxHeight: '88vh', borderRadius: '16px 16px 0 0', display: 'flex', flexDirection: 'column' }}>
            {detail.loading ? <div style={{ padding: 40, textAlign: 'center' }}><Spinner /></div> : (() => {
              const c = detail.item;
              const mulai = new Date(c.episode_mulai).getTime();
              const idxMulai = detail.pesan.findIndex((p) => new Date(p.timestamp).getTime() >= mulai);
              return (
                <>
                  <div style={{ padding: '12px 16px', borderBottom: border }}>
                    <div style={{ width: 40, height: 4, background: '#ccc', borderRadius: 2, margin: '0 auto 10px' }} />
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div>
                        <div style={{ fontWeight: 700, color: text }}>{c.nama_kontak || c.nama_profil || `+${c.wa}`}</div>
                        <a href={`https://wa.me/${c.wa}`} target="_blank" rel="noreferrer" style={{ fontSize: 12 }}>+{c.wa}</a>
                      </div>
                      <span style={{ display: 'flex', gap: 4 }}><BadgeSumber c={c} /><Pil label={c.label_akhir} /></span>
                    </div>
                    <div style={{ fontSize: 11, color: muted, marginTop: 4 }}>{c.sumber_alasan}{c.order_berjalan?.length ? ` · order berjalan ${c.order_berjalan.join(', ')}` : ''}</div>
                    <AsalWeb web={c.web} muted={muted} />
                    {c.ai?.alasan && <div style={{ fontSize: 12, color: muted, marginTop: 6 }}>{c.ai.alasan}</div>}
                  </div>
                  <div style={{ overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 6, background: dark ? '#14141f' : '#efeae2', flex: 1 }}>
                    {detail.pesan.map((p, i) => (
                      <React.Fragment key={i}>
                        {i === idxMulai && i > 0 && <div style={{ alignSelf: 'center', fontSize: 11, color: '#fff', background: '#013175', borderRadius: 10, padding: '2px 10px', margin: '6px 0' }}>— percakapan yang dinilai mulai di sini —</div>}
                        <div style={{ alignSelf: p.arah === 'masuk' ? 'flex-start' : 'flex-end', maxWidth: '82%', opacity: i < idxMulai ? 0.55 : 1, background: p.arah === 'masuk' ? (dark ? '#2a2a3a' : '#fff') : (dark ? '#1f4d3a' : '#d9fdd3'), color: text, borderRadius: 8, padding: '6px 9px', fontSize: 13, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                          {p.text || <i style={{ color: muted }}>[{p.type}]</i>}
                          <div style={{ fontSize: 10, color: muted, textAlign: 'right', marginTop: 2 }}>{fmtTgl(p.timestamp)}</div>
                        </div>
                      </React.Fragment>
                    ))}
                  </div>
                  <div style={{ padding: 12, borderTop: border, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <TombolKonfirmasi c={c} besar />
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button className="no-active" onClick={() => nilaiUlang(c)} style={{ flex: 1, border: `1px solid ${dark ? '#444' : '#ccc'}`, background: 'none', color: text, borderRadius: 8, padding: '9px 0', fontSize: 13, cursor: 'pointer' }}>🔄 Nilai ulang</button>
                      <button className="no-active" onClick={() => abaikan(c)} style={{ flex: 1, border: `1px solid ${dark ? '#444' : '#ccc'}`, background: 'none', color: muted, borderRadius: 8, padding: '9px 0', fontSize: 13, cursor: 'pointer' }}>🚫 Abaikan nomor ini</button>
                    </div>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
