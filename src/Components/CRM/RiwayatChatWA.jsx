// Tombol "Riwayat Chat WA" + bottom sheet isi chat untuk satu nomor (dipakai di popup lead Pipeline CRM).
// Data: GET /crm/lead-masuk/:wa/chat (sama dengan tab Lead Masuk) — WAMessages dari webhook Dualhook.
import React, { useEffect, useRef, useState } from 'react';
import { Spinner } from 'react-bootstrap';
import { createPortal } from 'react-dom';

const fmtTgl = (d) => (d ? new Date(d).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '-');
// "+62 858-8038-5666" / "0858..." → "6285880385666" (format WAConversations.wa)
const normalWa = (wa) => { const d = String(wa || '').replace(/\D/g, ''); return d.startsWith('0') ? '62' + d.slice(1) : d; };

// kecil: tombol ringkas (kartu Lost di Pipeline)
export default function RiwayatChatWA({ baseUrl, wa, dark, text, muted, kecil }) {
  const [buka, setBuka] = useState(false);
  const [data, setData] = useState(null); // { conv, pesan } | { kosong: true } | null (loading)
  const bawahRef = useRef(null);
  const nomor = normalWa(wa);

  useEffect(() => {
    if (!buka) return;
    setData(null);
    fetch(`${baseUrl}/crm/lead-masuk/${nomor}/chat`)
      .then((r) => (r.ok ? r.json() : { kosong: true }))
      .then((d) => setData(d && d.conv ? d : { kosong: true }))
      .catch(() => setData({ kosong: true }));
  }, [buka, baseUrl, nomor]);

  // Langsung lompat ke pesan terbaru
  useEffect(() => { if (data?.pesan) bawahRef.current?.scrollIntoView({ block: 'end' }); }, [data]);

  if (!nomor) return null;
  const border = dark ? '1px solid #333' : '1px solid #eee';

  return (
    <>
      <button type="button" onClick={() => setBuka(true)}
        style={kecil
          ? { border: "1px solid #25D366", background: "none", borderRadius: 4, padding: "2px 8px", fontSize: 11, cursor: "pointer", color: dark ? "#7ee2a0" : "#128C3E", fontWeight: 600 }
          : { width: "100%", padding: "10px 12px", marginBottom: 12, borderRadius: 8, border: "1px solid #25D366", background: dark ? "#16301f" : "#effbf2", color: dark ? "#7ee2a0" : "#128C3E", fontWeight: 700, fontSize: 13, cursor: "pointer" }}>
        {kecil ? "💬 Chat WA" : "💬 Lihat Riwayat Chat WA"}
      </button>

      {buka && createPortal(( // portal: kartu Lost ber-opacity, popup jangan ikut transparan
        <div onClick={() => setBuka(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 2000, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: dark ? '#1e1e2e' : '#fff', width: '100%', maxWidth: 640, height: '88vh', borderRadius: '16px 16px 0 0', display: 'flex', flexDirection: 'column' }}>
            <div style={{ padding: '12px 16px', borderBottom: border }}>
              <div style={{ width: 40, height: 4, background: '#ccc', borderRadius: 2, margin: '0 auto 10px' }} />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div>
                  <div style={{ fontWeight: 700, color: text }}>{data?.conv?.nama_kontak || data?.conv?.nama_profil || `+${nomor}`}</div>
                  <a href={`https://wa.me/${nomor}`} target="_blank" rel="noreferrer" style={{ fontSize: 12 }}>+{nomor}</a>
                </div>
                <button type="button" onClick={() => setBuka(false)} style={{ border: 'none', background: 'transparent', fontSize: 22, color: muted, padding: '4px 10px', cursor: 'pointer' }}>✕</button>
              </div>
              {data?.conv?.ai?.alasan && <div style={{ fontSize: 12, color: muted, marginTop: 6 }}>{data.conv.ai.alasan}</div>}
            </div>
            <div style={{ overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 6, background: dark ? '#14141f' : '#efeae2', flex: 1 }}>
              {!data ? <div style={{ padding: 40, textAlign: 'center' }}><Spinner /></div>
                : data.kosong ? <div style={{ padding: 40, textAlign: 'center', color: muted, fontSize: 13 }}>Belum ada riwayat chat WA untuk nomor ini.</div>
                : (
                  <>
                    {data.pesan.length >= 150 && <div style={{ fontSize: 11, color: muted, textAlign: 'center' }}>Menampilkan 150 pesan terakhir</div>}
                    {data.pesan.map((p, i) => (
                      <div key={i} style={{ alignSelf: p.arah === 'masuk' ? 'flex-start' : 'flex-end', maxWidth: '82%', background: p.arah === 'masuk' ? (dark ? '#2a2a3a' : '#fff') : (dark ? '#1f4d3a' : '#d9fdd3'), color: text, borderRadius: 8, padding: '6px 9px', fontSize: 13, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                        {p.text || <i style={{ color: muted }}>[{p.type}]</i>}
                        <div style={{ fontSize: 10, color: muted, textAlign: 'right', marginTop: 2 }}>{fmtTgl(p.timestamp)}</div>
                      </div>
                    ))}
                    <div ref={bawahRef} />
                  </>
                )}
            </div>
          </div>
        </div>
      ), document.body)}
    </>
  );
}
