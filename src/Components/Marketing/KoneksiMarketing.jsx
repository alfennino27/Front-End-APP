// Panel Koneksi Dashboard Marketing: hubungkan Search Console / Threads / Instagram,
// upload export LinkedIn, sinkron manual. Rahasia (token, private key) hanya dikirim ke
// server, tidak pernah dibaca balik.
import React, { useState } from 'react';
import { getApiBaseUrl } from '../../Config/APIurl';

const WAKTU = (s) => (s ? new Date(s).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');

export default function KoneksiMarketing({ dark, koneksi, onClose, onChanged }) {
  const baseUrl = getApiBaseUrl();
  const [buka, setBuka] = useState('seo');
  const [siteUrl, setSiteUrl] = useState(koneksi.seo?.site_url || 'sc-domain:karyalogamfurniture.com');
  const [saText, setSaText] = useState('');
  const [tokenTh, setTokenTh] = useState('');
  const [tokenIg, setTokenIg] = useState('');
  const [ttKey, setTtKey] = useState(koneksi.tiktok?.client_key || '');
  const [ttSecret, setTtSecret] = useState('');
  const [igId, setIgId] = useState(/^\d+$/.test(koneksi.instagram?.ig_user_id || '') ? koneksi.instagram.ig_user_id : '');
  const [files, setFiles] = useState([]);
  const [proses, setProses] = useState(null);
  const [pesan, setPesan] = useState({});
  const [kon, setKon] = useState(koneksi);

  const T = {
    card: dark ? '#1e1e2e' : '#fff', text: dark ? '#fff' : '#1a1a1a', muted: dark ? '#aaa' : '#666',
    border: dark ? '1px solid #333' : '1px solid #e5e5e5', input: dark ? '#252535' : '#fafafa', navy: '#013175',
  };
  const inp = { width: '100%', padding: '10px 12px', borderRadius: 8, border: T.border, background: T.input, color: T.text, fontSize: 14, boxSizing: 'border-box' };
  const btn = (primary) => ({ border: primary ? 'none' : T.border, background: primary ? T.navy : 'transparent', color: primary ? '#fff' : T.text, borderRadius: 8, padding: '10px 14px', fontSize: 14, fontWeight: 600, cursor: 'pointer', minHeight: 42 });

  const tulis = (ch, teks, ok = true) => setPesan((p) => ({ ...p, [ch]: { teks, ok } }));

  async function simpan(ch, body) {
    setProses(`simpan-${ch}`);
    try {
      const r = await fetch(`${baseUrl}/marketing/koneksi/${ch}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.message);
      setKon((k) => ({ ...k, [ch]: j }));
      tulis(ch, 'Tersimpan. Menarik data…');
      await sinkron(ch, true);
    } catch (e) { tulis(ch, e.message, false); }
    setProses(null);
  }

  async function sinkron(ch, penuh = false) {
    setProses(`sync-${ch}`);
    try {
      const r = await fetch(`${baseUrl}/marketing/sync/${ch}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ penuh }) });
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j.message || `HTTP ${r.status}`);
      const h = j.hasil || {};
      tulis(ch, `✅ Berhasil: ${Object.entries(h).map(([k, v]) => `${k.replace(/_/g, ' ')} ${v ?? '—'}`).join(' · ')}`);
      onChanged();
    } catch (e) { tulis(ch, `Gagal: ${e.message}`, false); }
    setProses(null);
  }

  async function uploadLinkedin() {
    if (!files.length) return;
    setProses('li');
    try {
      const fd = new FormData();
      files.forEach((f) => fd.append('files', f));
      const r = await fetch(`${baseUrl}/marketing/linkedin/import`, { method: 'POST', body: fd });
      const j = await r.json();
      if (!r.ok) throw new Error(j.message);
      const jenis = { post: 'post', harian: 'hari metrik', follower: 'hari follower' };
      tulis('linkedin', `✅ ${j.ringkas.map((x) => `${x.sheet}: ${x.baris} ${jenis[x.jenis]}${x.rentang ? ` (${x.rentang[0]} s/d ${x.rentang[1]})` : ''}`).join(' · ')}`);
      setFiles([]);
      setKon((k) => ({ ...k, linkedin: { ...(k.linkedin || {}), last_sync: new Date().toISOString() } }));
      onChanged();
    } catch (e) { tulis('linkedin', e.message, false); }
    setProses(null);
  }

  const bacaFileJson = (f) => {
    if (!f) return;
    const rd = new FileReader();
    rd.onload = () => setSaText(String(rd.result || ''));
    rd.readAsText(f);
  };

  const Status = ({ ch, ok, info }) => {
    const k = kon[ch] || {};
    return (
      <div style={{ fontSize: 12, color: T.muted, lineHeight: 1.6, marginBottom: 10 }}>
        <span style={{ fontWeight: 700, color: ok ? '#2e7d32' : '#999' }}>{ok ? '● Terhubung' : '○ Belum terhubung'}</span>
        {info && <span> · {info}</span>}
        <div>Sinkron terakhir: {WAKTU(k.last_sync)}{k.token_expires_at ? ` · token berlaku s/d ${WAKTU(k.token_expires_at)} (diperpanjang otomatis)` : ''}</div>
        {k.last_error && <div style={{ color: '#a32d2d' }}>⚠️ Error terakhir: {k.last_error}</div>}
      </div>
    );
  };
  const Pesan = ({ ch }) => (pesan[ch] ? <div style={{ fontSize: 13, marginTop: 10, padding: '8px 10px', borderRadius: 8, background: pesan[ch].ok ? (dark ? '#16291a' : '#edf7ee') : (dark ? '#2a1717' : '#fdeeee'), color: pesan[ch].ok ? (dark ? '#9bd16a' : '#2e6b23') : '#a32d2d', wordBreak: 'break-word' }}>{pesan[ch].teks}</div> : null);
  const Langkah = ({ children }) => <ol style={{ fontSize: 12, color: T.muted, paddingLeft: 18, margin: '0 0 12px', lineHeight: 1.7 }}>{children}</ol>;

  const Bagian = ({ id, judul, children }) => (
    <div style={{ border: T.border, borderRadius: 12, marginBottom: 10, overflow: 'hidden' }}>
      <button onClick={() => setBuka(buka === id ? null : id)} className="no-active" style={{ width: '100%', textAlign: 'left', background: 'none', border: 'none', padding: '14px 16px', fontSize: 15, fontWeight: 700, color: T.text, cursor: 'pointer', display: 'flex', justifyContent: 'space-between' }}>
        <span>{judul}</span><span style={{ color: T.muted }}>{buka === id ? '▴' : '▾'}</span>
      </button>
      {buka === id && <div style={{ padding: '0 16px 16px' }}>{children}</div>}
    </div>
  );

  const sibuk = !!proses;

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 2000, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: T.card, color: T.text, width: '100%', maxWidth: 640, maxHeight: '90vh', overflowY: 'auto', borderRadius: '16px 16px 0 0', padding: '14px 16px 28px' }}>
        <div style={{ width: 40, height: 4, background: dark ? '#444' : '#ddd', borderRadius: 2, margin: '0 auto 12px' }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ fontSize: 18, fontWeight: 800 }}>⚙️ Koneksi data marketing</div>
          <button onClick={onClose} className="no-active" style={{ ...btn(false), padding: '6px 12px', minHeight: 36 }}>Tutup</button>
        </div>
        <div style={{ fontSize: 12, color: T.muted, marginBottom: 14 }}>Data yang terhubung ditarik otomatis sekali sehari. Token &amp; kunci disimpan di server dan tidak ditampilkan lagi.</div>

        {Bagian({ id: "seo", judul: "🔎 Google Search Console", children: <>
          <Status ch="seo" ok={kon.seo?.punya_service_account} info={kon.seo?.service_account_email} />
          <Langkah>
            <li>Google Cloud Console → buat <b>Service Account</b> → tab Keys → Add key → JSON (file terunduh).</li>
            <li>Aktifkan <b>Google Search Console API</b> di project yang sama.</li>
            <li>Search Console → Settings → Users and permissions → Add user: email service account (izin <b>Restricted</b> cukup).</li>
            <li>Pilih file JSON di bawah, lalu Simpan.</li>
          </Langkah>
          <label style={{ fontSize: 12, color: T.muted }}>Property Search Console</label>
          <input value={siteUrl} onChange={(e) => setSiteUrl(e.target.value)} style={{ ...inp, marginBottom: 10 }} placeholder="sc-domain:karyalogamfurniture.com" />
          <label style={{ fontSize: 12, color: T.muted }}>File JSON service account {kon.seo?.punya_service_account && '(kosongkan jika tidak diganti)'}</label>
          <input type="file" accept=".json,application/json" onChange={(e) => bacaFileJson(e.target.files?.[0])} style={{ ...inp, marginBottom: 10 }} />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button disabled={sibuk} onClick={() => simpan('seo', { site_url: siteUrl, ...(saText ? { service_account: saText } : {}) })} style={btn(true)}>{proses === 'simpan-seo' ? 'Menyimpan…' : 'Simpan & tarik data'}</button>
            {kon.seo?.punya_service_account && <button disabled={sibuk} onClick={() => sinkron('seo')} style={btn(false)}>{proses === 'sync-seo' ? 'Menyinkron…' : '🔄 Sinkron sekarang'}</button>}
          </div>
          <Pesan ch="seo" />
        </> })}

        {Bagian({ id: "threads", judul: "🧵 Threads", children: <>
          <Status ch="threads" ok={kon.threads?.punya_token} info={kon.threads?.username && `@${kon.threads.username}`} />
          <Langkah>
            <li>developers.facebook.com → app KLF → Add use case <b>“Access the Threads API”</b>, centang izin <b>threads_basic</b> &amp; <b>threads_manage_insights</b>.</li>
            <li>Threads API → Settings → User Token Generator → tambahkan akun Threads KLF sebagai tester, lalu Generate token.</li>
            <li>Tempel token di bawah. Token diperpanjang otomatis tiap beberapa hari.</li>
          </Langkah>
          <textarea value={tokenTh} onChange={(e) => setTokenTh(e.target.value)} rows={3} placeholder={kon.threads?.punya_token ? 'Token tersimpan — tempel token baru hanya jika ingin mengganti' : 'Tempel access token Threads'} style={{ ...inp, marginBottom: 10, fontFamily: 'monospace', fontSize: 12 }} />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button disabled={sibuk || !tokenTh.trim()} onClick={() => simpan('threads', { token: tokenTh })} style={btn(true)}>{proses === 'simpan-threads' ? 'Menyimpan…' : 'Simpan & tarik data'}</button>
            {kon.threads?.punya_token && <button disabled={sibuk} onClick={() => sinkron('threads')} style={btn(false)}>{proses === 'sync-threads' ? 'Menyinkron…' : '🔄 Sinkron sekarang'}</button>}
          </div>
          <Pesan ch="threads" />
        </> })}

        {Bagian({ id: "linkedin", judul: "💼 LinkedIn (upload export)", children: <>
          <Status ch="linkedin" ok={!!kon.linkedin?.last_sync} info="data masuk lewat upload" />
          <Langkah>
            <li>Buka LinkedIn Page KLF → <b>Analytics</b> → Content → <b>Export</b> (pilih rentang, mis. 1 bulan terakhir). Ulangi di Followers → Export bila mau.</li>
            <li>Upload file .xls/.xlsx/.csv di bawah (boleh beberapa sekaligus). Upload ulang periode yang sama akan menimpa, tidak dobel.</li>
          </Langkah>
          <input type="file" multiple accept=".xls,.xlsx,.csv" onChange={(e) => setFiles([...(e.target.files || [])])} style={{ ...inp, marginBottom: 10 }} />
          <button disabled={sibuk || !files.length} onClick={uploadLinkedin} style={btn(true)}>{proses === 'li' ? 'Mengupload…' : `📄 Upload ${files.length ? `${files.length} file` : ''}`}</button>
          <Pesan ch="linkedin" />
        </> })}

        {Bagian({ id: "instagram", judul: "📸 Instagram", children: <>
          <Status ch="instagram" ok={kon.instagram?.punya_token} info={kon.instagram?.username && `@${kon.instagram.username}`} />
          <Langkah>
            <li>Business Settings Meta → System Users → user <b>klferp</b> → Assign assets: <b>Page KLF</b> &amp; <b>akun Instagram KLF</b>.</li>
            <li>Generate new token untuk app KLF dengan izin <b>instagram_basic</b>, <b>instagram_manage_insights</b>, <b>pages_show_list</b>, <b>pages_read_engagement</b>.</li>
            <li>Tempel token di bawah (token System User tidak kedaluwarsa). ID akun IG terdeteksi otomatis.</li>
          </Langkah>
          <textarea value={tokenIg} onChange={(e) => setTokenIg(e.target.value)} rows={3} placeholder={kon.instagram?.punya_token ? 'Token tersimpan — tempel token baru hanya jika ingin mengganti' : 'Tempel access token Instagram / Page'} style={{ ...inp, marginBottom: 10, fontFamily: 'monospace', fontSize: 12 }} />
          <input value={igId} inputMode="numeric" onChange={(e) => setIgId(e.target.value.replace(/\D/g, ''))} placeholder="Biarkan kosong — terdeteksi otomatis (angka ID, BUKAN username)" style={{ ...inp, marginBottom: 10 }} />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button disabled={sibuk || (!tokenIg.trim() && !kon.instagram?.punya_token)} onClick={() => simpan('instagram', { ...(tokenIg.trim() ? { token: tokenIg } : {}), ig_user_id: igId })} style={btn(true)}>{proses === 'simpan-instagram' ? 'Menyimpan…' : 'Simpan & tarik data'}</button>
            {kon.instagram?.punya_token && <button disabled={sibuk} onClick={() => sinkron('instagram')} style={btn(false)}>{proses === 'sync-instagram' ? 'Menyinkron…' : '🔄 Sinkron sekarang'}</button>}
          </div>
          <Pesan ch="instagram" />
        </> })}

        {Bagian({ id: "tiktok", judul: "🎵 TikTok", children: <>
          <Status ch="tiktok" ok={kon.tiktok?.punya_token} info={kon.tiktok?.username && `@${kon.tiktok.username}`} />
          <Langkah>
            <li>developers.tiktok.com → login → <b>Manage apps</b> → <b>Connect an app</b> (nama: KLF ERP).</li>
            <li>Isi App icon, kategori, deskripsi, Terms &amp; Privacy URL (pakai halaman website KLF). Platform: <b>Web</b>, URL: https://www.karyalogamfurniture.com.</li>
            <li><b>Add products → Login Kit</b> → Redirect URI: <code style={{ fontSize: 11, wordBreak: 'break-all' }}>https://api.karyalogamfurniture.com/marketing/tiktok/callback</code></li>
            <li>Scopes: centang <b>user.info.basic</b>, <b>user.info.stats</b>, <b>video.list</b>.</li>
            <li>Belum perlu submit review: pakai <b>Sandbox</b> → tambahkan akun TikTok KLF di <b>Target users</b>.</li>
            <li>Salin <b>Client key</b> &amp; <b>Client secret</b> (Sandbox) ke bawah → Simpan → klik <b>Hubungkan akun TikTok</b> dan login dengan akun KLF.</li>
          </Langkah>
          <input value={ttKey} onChange={(e) => setTtKey(e.target.value.trim())} placeholder="Client key" style={{ ...inp, marginBottom: 10 }} />
          <input value={ttSecret} onChange={(e) => setTtSecret(e.target.value.trim())} type="password" placeholder={kon.tiktok?.punya_client_secret ? 'Client secret tersimpan — isi hanya jika mengganti' : 'Client secret'} style={{ ...inp, marginBottom: 10 }} />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button disabled={sibuk || !ttKey} onClick={async () => {
              setProses('simpan-tiktok');
              try {
                const r = await fetch(`${baseUrl}/marketing/koneksi/tiktok`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_key: ttKey, ...(ttSecret ? { client_secret: ttSecret } : {}) }) });
                const j = await r.json();
                if (!r.ok) throw new Error(j.message);
                setKon((k) => ({ ...k, tiktok: j }));
                setTtSecret('');
                tulis('tiktok', 'Tersimpan. Lanjut klik “Hubungkan akun TikTok”.');
              } catch (e) { tulis('tiktok', e.message, false); }
              setProses(null);
            }} style={btn(false)}>{proses === 'simpan-tiktok' ? 'Menyimpan…' : '💾 Simpan key'}</button>
            <button disabled={sibuk || !(kon.tiktok?.client_key && kon.tiktok?.punya_client_secret)} onClick={async () => {
              setProses('login-tiktok');
              try {
                const r = await fetch(`${baseUrl}/marketing/tiktok/auth-url`);
                const j = await r.json();
                if (!r.ok) throw new Error(j.message);
                window.location.href = j.url;
              } catch (e) { tulis('tiktok', e.message, false); setProses(null); }
            }} style={btn(true)}>{proses === 'login-tiktok' ? 'Membuka TikTok…' : kon.tiktok?.punya_token ? '🔗 Hubungkan ulang' : '🔗 Hubungkan akun TikTok'}</button>
            {kon.tiktok?.punya_token && <button disabled={sibuk} onClick={() => sinkron('tiktok')} style={btn(false)}>{proses === 'sync-tiktok' ? 'Menyinkron…' : '🔄 Sinkron sekarang'}</button>}
          </div>
          <Pesan ch="tiktok" />
        </> })}
      </div>
    </div>
  );
}
