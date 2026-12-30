// Asal chat WA dari website (kode "(Ref: G-7KX2M)" di pesan). Data: WAConversations.web,
// diisi KLF-Server utils/webAsal.js.
import React from 'react';

export default function AsalWeb({ web, muted }) {
  if (!web?.asal_label) return null;
  const rinci = [web.masuk && `masuk lewat ${web.masuk}`, web.produk || (web.tombol && `tombol "${web.tombol}"`)].filter(Boolean).join(' · ');
  return (
    <div style={{ fontSize: 12, color: muted, wordBreak: 'break-word' }}>
      <b style={{ color: '#0b5cad' }}>🌐 Website · {web.asal_label}</b>
      {rinci ? ` · ${rinci}` : ''}{web.cocok === 'waktu' ? ' · perkiraan dari waktu klik' : ''}
    </div>
  );
}
