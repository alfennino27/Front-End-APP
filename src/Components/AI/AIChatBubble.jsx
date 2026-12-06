// Components/AI/AIChatBubble.jsx
// Bubble asisten AI mengambang di halaman Operations -> Project (/project).
// Asisten UMUM: tanya apa saja soal order berjalan (progress, deadline, To Do, yang perlu dikerjakan,
// cari lintas order, detail item). Plus "cek konsistensi <item>". Diproteksi token sesi ERP (uid diambil server dari token).
// Catatan: upload chat WA dilakukan lewat panel invoice (OrderAssistant), bukan dari bubble.
import React, { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { getApiBaseUrl } from '../../Config/APIurl';
import { useTheme } from '../../ThemeContext';
import { BsChatDotsFill, BsXLg, BsSend, BsArrowsAngleExpand, BsArrowsAngleContract, BsPaperclip, BsCameraFill } from 'react-icons/bs';

// Auth: token sesi ERP diselipkan otomatis (Utils/authToken.js) — X-KLF-Key sudah pensiun.
const authHeaders = (extra = {}) => ({ ...extra });
const getUid = () => { try { return JSON.parse(localStorage.getItem('user'))?.uid || null; } catch { return null; } };
// Bubble hanya untuk user ber-akses menu "KLF AI" (aturan sama dengan server: aiPermissions.checkAccess).
const punyaAksesAI = (list) => Array.isArray(list) && list.some((a) => a.uid === getUid() && a.menu === 'KLF AI' && (a.value === true || a.value === 'true'));
const aksesDariCache = () => { try { return punyaAksesAI(JSON.parse(localStorage.getItem('userAccessCache') || '[]')); } catch { return false; } };

let MID = 0;
const nid = () => `m${++MID}`;

const AIChatBubble = ({ seedContext = '', greeting = '', onActivity = null } = {}) => {
  const baseUrl = getApiBaseUrl();
  const { globalTheme } = useTheme();
  const isLight = globalTheme === 'light';

  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef(null);
  const taRef = useRef(null); // textarea input (auto-grow)
  const fileRef = useRef(null); // input file tersembunyi (upload chat WA)
  const imgRef = useRef(null);  // input file tersembunyi (bukti transfer/gambar)
  const apiMsgsRef = useRef([]); // riwayat {role, content} untuk /ai/chat (multi-turn)
  const usersRef = useRef(null); // cache daftar user (untuk resolve tag nama -> uid)
  const paymentImgBase64Ref = useRef(null); // simpan base64 gambar bukti untuk approval
  const [waFile, setWaFile] = useState(null); // file export chat WA yang dilampirkan
  const [paymentImageFile, setPaymentImageFile] = useState(null); // bukti transfer
  const isMobile = typeof window !== 'undefined' && window.innerWidth <= 768;
  const [aksesAI, setAksesAI] = useState(aksesDariCache);
  useEffect(() => {
    fetch(`${baseUrl}/useraccess/get`).then((r) => r.json()).then((d) => { if (Array.isArray(d)) setAksesAI(punyaAksesAI(d)); }).catch(() => {});
  }, [baseUrl]);

  useEffect(() => {
    if (open && messages.length === 0) {
      if (greeting) { pushBot(greeting); return; }
      pushBot('Halo! Saya **KLF Chatbot**. Tanya apa saja: progres & deadline order, detail item, '
        + 'atau keuangan seperti _"berapa sisa SPK supplier A?"_ / _"berapa sisa payment invoice B?"_ '
        + '(akses keuangan mengikuti izin akunmu). Saat saya beri detail item, saya sertakan kutipan bukti. '
        + 'Bisa juga ketik "cek konsistensi <nama item>".');
    }
  }, [open]);

  useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; }, [messages]);

  // Auto-grow textarea (maks ~4 baris); reset saat input dikosongkan.
  useEffect(() => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 96) + 'px';
  }, [input, open]);

  const push = (m) => setMessages((prev) => [...prev, { id: nid(), ...m }]);
  const pushBot = (text, chips) => push({ role: 'bot', text, chips });
  const pushAnswer = (text) => push({ role: 'bot', text, feedback: true });
  const pushUser = (text) => push({ role: 'user', text });

  // ---- feedback ----
  const sendFeedback = async (m, helpful) => {
    let correction = '';
    if (!helpful) {
      correction = window.prompt('Koreksi — seharusnya apa? (disimpan ke knowledge base)') || '';
      if (!correction.trim()) return;
    }
    try {
      await fetch(`${baseUrl}/ai/feedback`, {
        method: 'POST', headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ orderId: null, context: '', answer: m.text, helpful, correction }),
      });
      setMessages((prev) => prev.map((x) => x.id === m.id ? { ...x, feedbackDone: helpful ? '👍 makasih' : '✅ koreksi disimpan' } : x));
    } catch (e) { /* abaikan */ }
  };

  // Kompres gambar ke max 1200px & kualitas 80% sebelum dikirim (cegah payload oversize di HP).
  const compressImage = (file) => new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const MAX = 1200;
      let { width, height } = img;
      if (width > MAX) { height = Math.round((height * MAX) / width); width = MAX; }
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      canvas.getContext('2d').drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
    img.src = url;
  });

  const fileToBase64 = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
  });

  // ---- chat konsultan (multi-turn, tools, permission, bukti, usulan komentar) ----
  const askChat = async (question) => {
    setBusy(true);
    // Pada giliran PERTAMA, sematkan konteks halaman (mis. bulan CRM aktif) — tak ditampilkan ke user.
    const isFirst = apiMsgsRef.current.length === 0;
    const content = (isFirst && seedContext) ? `[Konteks: ${seedContext}]\n\n${question}` : question;
    apiMsgsRef.current = [...apiMsgsRef.current, { role: 'user', content }];

    // Gambar bukti (kalau ada) — dikompres dulu lalu dikirim ke AI untuk dibaca.
    // Disimpan di ref untuk dipakai saat user klik Setujui.
    let imageBase64 = paymentImgBase64Ref.current || null;
    if (paymentImageFile) {
      try {
        imageBase64 = imageBase64 || await compressImage(paymentImageFile) || await fileToBase64(paymentImageFile);
        paymentImgBase64Ref.current = imageBase64;
      } catch { /* abaikan, lanjut tanpa gambar */ }
      setPaymentImageFile(null);
    }

    try {
      const res = await fetch(`${baseUrl}/ai/chat`, {
        method: 'POST', headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ uid: getUid(), messages: apiMsgsRef.current, image_base64: imageBase64 }),
      });
      const data = await res.json();
      if (!res.ok) {
        pushBot('❌ ' + (data.message || 'Gagal menjawab'));
        apiMsgsRef.current = apiMsgsRef.current.slice(0, -1); // batalkan giliran yang gagal
        return;
      }
      apiMsgsRef.current = [...apiMsgsRef.current, { role: 'assistant', content: data.answer || '' }];
      push({
        role: 'bot', text: data.answer || '', feedback: true,
        citations: data.citations || [],
        proposals: (data.proposals || []).map((p) => ({ ...p, _status: 'pending' })),
      });
      if (onActivity) onActivity(); // mis. refresh daftar evaluasi kalau AI menyimpan evaluasi
    } catch (e) { pushBot('❌ Koneksi gagal: ' + e.message); } finally { setBusy(false); }
  };

  // Resolve nama -> uid untuk tag (ambil daftar user sekali).
  const resolveTagUids = async (tagNames) => {
    if (!tagNames || !tagNames.length) return [];
    if (!usersRef.current) {
      try {
        const res = await fetch(`${baseUrl}/users/all/get`, { headers: authHeaders() });
        usersRef.current = res.ok ? await res.json() : [];
      } catch { usersRef.current = []; }
    }
    const users = usersRef.current || [];
    return tagNames.map((nm) => {
      const hit = users.find((u) => (u.name || '').toLowerCase() === String(nm).toLowerCase());
      return hit ? hit.uid : null;
    }).filter(Boolean);
  };

  // Setujui / tolak usulan AI (komentar, deskripsi, atau payment).
  const decideProposal = async (msgId, idx, approve) => {
    const msg = messages.find((m) => m.id === msgId);
    const prop = msg && msg.proposals && msg.proposals[idx];
    if (!prop) return;
    if (!approve) { updateProposal(msgId, idx, { _status: 'rejected' }); return; }

    updateProposal(msgId, idx, { _status: 'saving' });
    try {
      if (prop.type === 'potong_piutang_spk') {
        const res = await fetch(`${baseUrl}/ai/chat/potong-piutang/confirm`, {
          method: 'POST', headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            spk_id: prop.spk_id, kode_spk: prop.kode_spk, pengrajin: prop.pengrajin,
            id_piutang: prop.id_piutang, jumlah: prop.jumlah, tanggal: prop.tanggal,
            mode: prop.mode || 'nominal', bon_ids: prop.bon_ids,
            beban_kode_akun: prop.beban?.kodeAkun,
            hutang_kode_akun: prop.hutang?.kodeAkun,
            piutang_kode_akun: prop.piutang_usaha?.kodeAkun,
            created_by_uid: getUid(),
          }),
        });
        updateProposal(msgId, idx, { _status: res.ok ? 'saved' : 'error' });
      } else if (prop.type === 'hutang_piutang') {
        const res = await fetch(`${baseUrl}/ai/chat/hutang-piutang/confirm`, {
          method: 'POST', headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            jenis: prop.jenis, aksi: prop.aksi, id_ref: prop.id_ref, nama_baru: prop.nama_baru,
            nominal: prop.nominal, tanggal: prop.tanggal, keterangan: prop.keterangan,
            akun_lawan: prop.akun_lawan, akun_pos: prop.akun_pos,
            bukti_base64: paymentImgBase64Ref.current,
            created_by_uid: getUid(),
          }),
        });
        if (res.ok) paymentImgBase64Ref.current = null;
        updateProposal(msgId, idx, { _status: res.ok ? 'saved' : 'error' });
      } else if (prop.type === 'target_kirim') {
        const res = await fetch(`${baseUrl}/ai/chat/target-kirim/confirm`, {
          method: 'POST', headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            items: (prop.items || []).map((it) => ({ project_id: it.project_id, target_kirim: it.target_kirim_baru })),
            created_by_uid: getUid(),
          }),
        });
        updateProposal(msgId, idx, { _status: res.ok ? 'saved' : 'error' });
      } else if (prop.type === 'alamat_kirim') {
        const res = await fetch(`${baseUrl}/ai/chat/alamat/confirm`, {
          method: 'POST', headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            invoice_id: prop.invoice_id, kode_invoice: prop.kode_invoice,
            alamat: prop.alamat_baru, created_by_uid: getUid(),
          }),
        });
        updateProposal(msgId, idx, { _status: res.ok ? 'saved' : 'error' });
      } else if (prop.type === 'todo') {
        const res = await fetch(`${baseUrl}/ai/chat/todo/confirm`, {
          method: 'POST', headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            items: (prop.items || []).map((it) => ({ project_id: it.project_id, category: it.category, text: it.text })),
            created_by_uid: getUid(),
          }),
        });
        updateProposal(msgId, idx, { _status: res.ok ? 'saved' : 'error' });
      } else if (prop.type === 'spk_item_edit') {
        // Kirim `set` PERSIS dari proposal — server yang whitelist field-nya.
        const res = await fetch(`${baseUrl}/ai/chat/spk/confirm`, {
          method: 'POST', headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            items: (prop.items || []).map((it) => ({ spkproduct_id: it.spkproduct_id, set: it.set })),
            created_by_uid: getUid(),
          }),
        });
        updateProposal(msgId, idx, { _status: res.ok ? 'saved' : 'error' });
      } else if (prop.type === 'bulk_comment' || prop.type === 'bulk_category_description') {
        const type = prop.type === 'bulk_comment' ? 'comment' : 'category_description';
        const tag_uids = prop.type === 'bulk_comment' ? await resolveTagUids(prop.tag_names) : [];
        const res = await fetch(`${baseUrl}/ai/chat/write/confirm-bulk`, {
          method: 'POST', headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            type, category: prop.category, text: prop.text,
            project_ids: (prop.items || []).map((it) => it.project_id),
            created_by_uid: getUid(), tag_uids,
          }),
        });
        updateProposal(msgId, idx, { _status: res.ok ? 'saved' : 'error' });
      } else if (prop.type === 'invoice_pengeluaran') {
        const res = await fetch(`${baseUrl}/ai/chat/pengeluaran/confirm`, {
          method: 'POST', headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            invoice_id: prop.invoice_id,
            items: prop.items || [],
            created_by_uid: getUid(),
          }),
        });
        updateProposal(msgId, idx, { _status: res.ok ? 'saved' : 'error' });
      } else if (prop.type === 'revisi_payment') {
        const res = await fetch(`${baseUrl}/ai/chat/payment/revisi/confirm`, {
          method: 'POST', headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            tipe: prop.tipe, aksi: prop.aksi, payment_id: prop.payment_id, pindah_ke: prop.pindah_ke,
            jumlah_baru: prop.jumlah_baru, tanggal_baru: prop.tanggal_baru, akun_baru: prop.akun_baru,
            beban_kode_akun: prop.beban_kode_akun, alasan: prop.alasan,
            created_by_uid: getUid(),
          }),
        });
        updateProposal(msgId, idx, { _status: res.ok ? 'saved' : 'error' });
      } else if (prop.type === 'invoice_payment' || prop.type === 'spk_payment') {
        const res = await fetch(`${baseUrl}/ai/chat/payment/confirm`, {
          method: 'POST', headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            type: prop.type,
            invoice_id: prop.invoice_id, kode_invoice: prop.kode_invoice,
            spk_id: prop.spk_id, kode_spk: prop.kode_spk,
            jumlah: prop.jumlah, tanggal: prop.tanggal, detail: prop.detail,
            akun_penerima: prop.akun_penerima,
            akun_sumber: prop.akun_sumber, beban_kode_akun: prop.beban_kode_akun,
            lebih_ke_piutang_id: prop.lebih_ke_piutang?.id_piutang, lebih_ke_piutang_nama_baru: prop.lebih_ke_piutang?.nama_baru,
            bukti_base64: paymentImgBase64Ref.current,
            created_by_uid: getUid(),
          }),
        });
        if (res.ok) paymentImgBase64Ref.current = null;
        updateProposal(msgId, idx, { _status: res.ok ? 'saved' : 'error' });
      } else {
        const tag_uids = prop.type === 'comment' ? await resolveTagUids(prop.tag_names) : [];
        const res = await fetch(`${baseUrl}/ai/chat/write/confirm`, {
          method: 'POST', headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            type: prop.type || 'comment',
            project_id: prop.project_id, category: prop.category, text: prop.text,
            categoryStatus: prop.category_status,
            created_by_uid: getUid(), tag_uids,
          }),
        });
        updateProposal(msgId, idx, { _status: res.ok ? 'saved' : 'error' });
      }
    } catch { updateProposal(msgId, idx, { _status: 'error' }); }
  };

  const updateProposal = (msgId, idx, patch) => {
    setMessages((prev) => prev.map((m) => {
      if (m.id !== msgId) return m;
      const proposals = m.proposals.map((p, i) => (i === idx ? { ...p, ...patch } : p));
      return { ...m, proposals };
    }));
  };

  // ---- cek konsistensi ----
  const fetchOngoingItems = async () => {
    const res = await fetch(`${baseUrl}/ai/orders/ongoing`, { headers: authHeaders() });
    if (!res.ok) return [];
    const orders = await res.json();
    return orders.flatMap((o) => (o.items || []).map((it) => ({ project_id: it.project_id, name: it.name, kode: o.kodeInvoice })));
  };

  const runConsistency = async (projectId, name) => {
    setBusy(true);
    try {
      const res = await fetch(`${baseUrl}/ai/item/${projectId}/reconcile`, { headers: authHeaders() });
      const data = await res.json();
      if (!res.ok) { pushBot('❌ ' + (data.message || 'Gagal cek konsistensi')); return; }
      if (data.clear || !(data.gaps || []).length) {
        pushBot(`✅ "${name || data.item_name}" konsisten — tidak ada gap antara chat, deskripsi, & komentar terbaru.`);
      } else {
        const lines = data.gaps.map((g) => `• ${g.topic}: terbaru "${g.latest_instruction}" (${g.latest_source})\n   🏭 sekarang: ${g.current_in_production || '-'}\n   💡 ${g.suggestion || '-'}`);
        pushBot(`⚠️ ${data.gaps.length} gap pada "${name || data.item_name}":\n${lines.join('\n')}`);
      }
    } catch (e) { pushBot('❌ ' + e.message); } finally { setBusy(false); }
  };

  const startConsistency = async (target) => {
    setBusy(true);
    try {
      const items = await fetchOngoingItems();
      if (!items.length) { pushBot('Tidak ada item ongoing untuk dicek.'); return; }
      const t = (target || '').trim().toLowerCase();
      const matches = t ? items.filter((i) => (i.name || '').toLowerCase().includes(t)) : items;
      if (matches.length === 1) { runConsistency(matches[0].project_id, matches[0].name); return; }
      const list = (matches.length ? matches : items).slice(0, 12);
      pushBot(matches.length ? 'Pilih item yang mau dicek:' : 'Item tidak ketemu. Pilih dari daftar:',
        list.map((i) => ({ label: `${i.name} (${i.kode})`, onClick: () => { pushUser(i.name); runConsistency(i.project_id, i.name); } })));
    } catch (e) { pushBot('❌ ' + e.message); } finally { setBusy(false); }
  };

  // ---- upload chat WA ----
  const onPickFile = (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) setWaFile(f);
    if (fileRef.current) fileRef.current.value = '';
  };

  // ---- upload gambar bukti transfer (termasuk HEIC dari iPhone) ----
  const onPickImage = async (e) => {
    let f = e.target.files && e.target.files[0];
    if (!f) return;
    // Konversi HEIC → JPEG di browser sebelum disimpan ke state.
    if (f.type === 'image/heic' || f.type === 'image/heif' || f.name.toLowerCase().endsWith('.heic') || f.name.toLowerCase().endsWith('.heif')) {
      try {
        const heic2any = (await import('heic2any')).default;
        const blob = await heic2any({ blob: f, toType: 'image/jpeg', quality: 0.85 });
        f = new File([blob], f.name.replace(/\.heic?$/i, '.jpg'), { type: 'image/jpeg' });
      } catch { /* gagal konversi → tetap kirim aslinya, biar server yang handle */ }
    }
    setPaymentImageFile(f);
    if (imgRef.current) imgRef.current.value = '';
    // Kompres & simpan base64 segera — jangan tunggu pesan chat berikutnya dikirim,
    // supaya bukti tetap ikut kalau user langsung klik "Setujui" tanpa kirim pesan lagi.
    try { paymentImgBase64Ref.current = await compressImage(f) || await fileToBase64(f); } catch { /* abaikan, tetap dicoba lagi saat kirim pesan */ }
  };

  // Proses file WA yang terlampir ke satu invoice.
  const uploadToInvoice = async (invoiceId, label) => {
    if (!waFile) return;
    setBusy(true);
    pushBot(`⏳ Memproses chat WA untuk ${label}…`);
    try {
      const fd = new FormData();
      fd.append('chat', waFile);
      const res = await fetch(`${baseUrl}/ai/order/${invoiceId}/upload-chat`, { method: 'POST', headers: authHeaders(), body: fd });
      const data = await res.json();
      if (!res.ok) { pushBot('❌ ' + (data.message || 'Gagal memproses chat')); return; }
      const amb = (data.ambiguous || []).length;
      pushBot(`✅ ${data.processed_messages} pesan diproses untuk **${label}**.`
        + (amb ? ` ⚠️ ${amb} hal perlu konfirmasi item — buka panel Order Assistant di invoice tsb.` : '')
        + ' Kamu bisa tanya detailnya sekarang.');
      setWaFile(null);
    } catch (e) { pushBot('❌ ' + e.message); } finally { setBusy(false); }
  };

  // Cari order yang cocok dari instruksi user, lalu upload (atau minta pilih kalau >1).
  const resolveAndUpload = async (text) => {
    try {
      const res = await fetch(`${baseUrl}/ai/orders/ongoing`, { headers: authHeaders() });
      const list = res.ok ? await res.json() : [];
      const toks = text.toLowerCase().split(/\s+/).filter(Boolean);
      const score = (o) => {
        const hay = `${o.customer || ''} ${o.kodeInvoice || ''} ${(o.items || []).map((i) => i.name).join(' ')}`.toLowerCase();
        return toks.filter((t) => hay.includes(t)).length;
      };
      let matches = toks.length
        ? list.map((o) => ({ o, s: score(o) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.o)
        : list;
      if (!matches.length) {
        pushBot('Order tidak ketemu dari instruksi itu. Sebutkan **nama customer / kode invoice / nama item** dari order yang sedang berjalan. (File WA masih terlampir.)');
        return;
      }
      if (matches.length === 1) {
        uploadToInvoice(matches[0].invoice_id, `${matches[0].kodeInvoice} (${matches[0].customer || '-'})`);
        return;
      }
      pushBot('Untuk order yang mana chat ini diproses?', matches.slice(0, 8).map((o) => ({
        label: `${o.kodeInvoice} — ${o.customer || '-'}`,
        onClick: () => { pushUser(`${o.kodeInvoice} — ${o.customer || '-'}`); uploadToInvoice(o.invoice_id, `${o.kodeInvoice} (${o.customer || '-'})`); },
      })));
    } catch (e) { pushBot('❌ ' + e.message); }
  };

  // ---- input handler ----
  const handleSend = () => {
    if (busy) return;
    const text = input.trim();

    // Ada file WA terlampir -> proses upload pakai instruksi user.
    if (waFile) {
      setInput('');
      if (text) pushUser(text);
      resolveAndUpload(text);
      return;
    }

    if (!text && !paymentImageFile) return;
    if (!text) { pushBot('Tulis instruksi bersama gambar bukti tersebut (mis. "update payment invoice Budi").'); return; }
    setInput('');
    pushUser(text + (paymentImageFile ? ' 📎 [bukti transfer]' : ''));

    const consistency = text.match(/(?:cek\s*konsisten\w*|cek\s*gap|konsistensi)\s*(.*)/i);
    if (consistency) { startConsistency(consistency[1]); return; }
    askChat(text);
  };

  // ---- styles ----
  const accent = '#0d6efd';
  const panelBg = isLight ? '#ffffff' : '#1c1c1c';
  const textColor = isLight ? '#000' : '#eee';
  const chipStyle = { background: 'transparent', border: `1px solid ${accent}`, color: accent, borderRadius: 16, padding: '4px 12px', margin: '3px 4px 0 0', cursor: 'pointer', fontSize: 13 };
  // fontSize 16 wajib: iOS Safari auto-zoom saat fokus input ber-font < 16px.
  const inputStyle = { flex: 1, padding: '9px 12px', borderRadius: 18, border: '1px solid #999', background: isLight ? '#fff' : '#2a2a2a', color: textColor, outline: 'none', minWidth: 0, resize: 'none', lineHeight: '20px', maxHeight: 96, overflowY: 'auto', fontFamily: 'inherit', fontSize: 16, boxSizing: 'border-box' };

  // Ukuran & posisi panel: HP = hampir penuh; desktop = normal/expanded.
  const panelStyle = isMobile
    ? { left: 10, right: 10, bottom: 84, top: 12, width: 'auto', height: 'auto' }
    : { right: 24, bottom: 92, width: expanded ? 'min(900px, 94vw)' : 420, height: expanded ? 'min(760px, 86vh)' : 560 };

  // Markdown renderer (tabel rapi + scroll horizontal kalau lebar).
  const mdComponents = {
    table: (p) => <div style={{ overflowX: 'auto', margin: '6px 0' }}><table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 13 }} {...p} /></div>,
    th: (p) => <th style={{ border: `1px solid ${isLight ? '#aaa' : '#555'}`, padding: '4px 7px', textAlign: 'left', background: isLight ? '#e9ecef' : '#333', whiteSpace: 'nowrap' }} {...p} />,
    td: (p) => <td style={{ border: `1px solid ${isLight ? '#ccc' : '#444'}`, padding: '4px 7px', verticalAlign: 'top' }} {...p} />,
    p: (p) => <p style={{ margin: '4px 0' }} {...p} />,
    // Gambar dari ERP (hasil tool find_erp_images) ditampilkan inline di chat;
    // klik = buka ukuran penuh di tab baru.
    img: (p) => (
      <a href={p.src} target="_blank" rel="noreferrer">
        <img
          {...p}
          style={{ maxWidth: '100%', maxHeight: 320, borderRadius: 8, margin: '6px 0', display: 'block', border: `1px solid ${isLight ? '#ddd' : '#444'}` }}
          loading="lazy"
        />
      </a>
    ),
    ul: (p) => <ul style={{ margin: '4px 0', paddingLeft: 18 }} {...p} />,
    ol: (p) => <ol style={{ margin: '4px 0', paddingLeft: 18 }} {...p} />,
    li: (p) => <li style={{ margin: '2px 0' }} {...p} />,
    h1: (p) => <div style={{ fontWeight: 700, fontSize: 15, margin: '6px 0' }} {...p} />,
    h2: (p) => <div style={{ fontWeight: 700, fontSize: 14, margin: '6px 0' }} {...p} />,
    h3: (p) => <div style={{ fontWeight: 700, fontSize: 13, margin: '4px 0' }} {...p} />,
    code: (p) => <code style={{ background: isLight ? '#eee' : '#333', padding: '1px 4px', borderRadius: 3 }} {...p} />,
    a: (p) => <a style={{ color: accent, textDecoration: 'underline' }} target="_blank" rel="noopener noreferrer" {...p} />,
  };

  if (!aksesAI) return null;

  return (
    <>
      <button onClick={() => setOpen((o) => !o)} title="AI Assistant" style={{
        position: 'fixed', bottom: 24, right: 24, width: 56, height: 56, borderRadius: '50%',
        background: accent, color: '#fff', border: 'none', boxShadow: '0 4px 14px rgba(0,0,0,0.3)',
        cursor: 'pointer', zIndex: 1050, fontSize: 22, display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        {open ? <BsXLg /> : <BsChatDotsFill />}
      </button>

      {open && (
        <div style={{
          position: 'fixed', ...panelStyle,
          background: panelBg, color: textColor, borderRadius: 14, boxShadow: '0 8px 30px rgba(0,0,0,0.35)',
          display: 'flex', flexDirection: 'column', zIndex: 1050, overflow: 'hidden', border: isLight ? '1px solid #ddd' : '1px solid #333',
        }}>
          <div style={{ background: accent, color: '#fff', padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ fontWeight: 700 }}>🤖 AI Assistant</div>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              {!isMobile && (
                <button onClick={() => setExpanded((e) => !e)} title={expanded ? 'Perkecil' : 'Perbesar'}
                  style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer', fontSize: 15, display: 'flex' }}>
                  {expanded ? <BsArrowsAngleContract /> : <BsArrowsAngleExpand />}
                </button>
              )}
              <button onClick={() => setOpen(false)} title="Tutup"
                style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer', fontSize: 15, display: 'flex' }}>
                <BsXLg />
              </button>
            </div>
          </div>

          <div ref={scrollRef} style={{ flex: 1, overflowY: 'auto', padding: 12 }}>
            {messages.map((m) => (
              <div key={m.id} style={{ marginBottom: 10, textAlign: m.role === 'user' ? 'right' : 'left' }}>
                <div style={{
                  display: 'inline-block', maxWidth: m.role === 'user' ? '85%' : '96%', padding: '8px 12px', borderRadius: 12,
                  whiteSpace: m.role === 'user' ? 'pre-wrap' : 'normal', textAlign: 'left', overflowWrap: 'anywhere',
                  background: m.role === 'user' ? accent : (isLight ? '#f1f3f5' : '#2a2a2a'),
                  color: m.role === 'user' ? '#fff' : textColor, fontSize: 14,
                }}>
                  {m.role === 'user'
                    ? m.text
                    : <ReactMarkdown remarkPlugins={[remarkGfm]} components={mdComponents}>{m.text}</ReactMarkdown>}
                </div>
                {m.chips && (
                  <div style={{ marginTop: 4 }}>
                    {m.chips.map((c, i) => <button key={i} onClick={c.onClick} disabled={busy} style={chipStyle}>{c.label}</button>)}
                  </div>
                )}
                {m.citations && m.citations.length > 0 && (
                  <div style={{ marginTop: 6, fontSize: 12, padding: '6px 10px', borderRadius: 8, background: isLight ? '#f8f9fa' : '#222', border: isLight ? '1px solid #e3e3e3' : '1px solid #333' }}>
                    <div style={{ fontWeight: 700, marginBottom: 3, opacity: 0.8 }}>🔎 Bukti</div>
                    {m.citations.map((c, i) => (
                      <div key={i} style={{ marginBottom: 3 }}>
                        {c.verified
                          ? <span style={{ color: '#198754' }}>✓ </span>
                          : <span style={{ color: '#fd7e14' }} title="Kutipan tidak ditemukan di sumber — verifikasi manual">⚠ </span>}
                        <span style={{ fontStyle: 'italic' }}>"{c.quote}"</span>
                        {c.verified && c.source_label && <span style={{ opacity: 0.6 }}> — {c.source_label}</span>}
                      </div>
                    ))}
                  </div>
                )}
                {m.proposals && m.proposals.length > 0 && (
                  <div style={{ marginTop: 6 }}>
                    {m.proposals.map((p, i) => {
                      const isPayment = p.type === 'invoice_payment' || p.type === 'spk_payment';
                      const isPotong = p.type === 'potong_piutang_spk';
                      const isHP = p.type === 'hutang_piutang';
                      const isTarget = p.type === 'target_kirim';
                      const isTodo = p.type === 'todo';
                      const isAlamat = p.type === 'alamat_kirim';
                      const isBulk = p.type === 'bulk_comment' || p.type === 'bulk_category_description';
                      const isSpkEdit = p.type === 'spk_item_edit';
                      const isPengeluaran = p.type === 'invoice_pengeluaran';
                      const isRevisi = p.type === 'revisi_payment';
                      const formatRp = (n) => 'Rp ' + Number(n || 0).toLocaleString('id-ID');
                      return (
                        <div key={i} style={{ fontSize: 13, padding: '8px 10px', marginBottom: 6, borderRadius: 8,
                          background: isPengeluaran ? (isLight ? '#fdecea' : '#2a1414') : isHP ? (isLight ? '#e7f1ff' : '#0d1b2a') : isSpkEdit ? (isLight ? '#fff3cd' : '#2a2108') : isTarget || isBulk || isTodo || isAlamat ? (isLight ? '#e8f5e9' : '#0f2417') : isPotong || isRevisi ? (isLight ? '#e7f1ff' : '#0d1b2a') : isPayment ? (isLight ? '#fff3cd' : '#2a2108') : (isLight ? '#fff8e1' : '#2a2620'),
                          border: isPengeluaran ? '2px solid #dc3545' : isHP ? '2px solid #0d6efd' : isSpkEdit ? '2px solid #ffc107' : isTarget || isBulk || isTodo || isAlamat ? '2px solid #2e9e5b' : isPotong || isRevisi ? '2px solid #0d6efd' : isPayment ? '2px solid #ffc107' : '1px solid #f0c000' }}>
                          {isPengeluaran ? (
                            <>
                              <div style={{ fontWeight: 700, marginBottom: 4 }}>
                                🧾 Catat Pengeluaran Order — {p.count} baris
                              </div>
                              <div style={{ marginBottom: 4 }}>
                                <b>{p.kode_invoice}</b>{' '}
                                <span style={{ opacity: 0.7 }}>({p.customer || '-'})</span>
                              </div>
                              <div style={{ overflowX: 'auto' }}>
                                <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
                                  <thead>
                                    <tr style={{ textAlign: 'left', opacity: 0.7 }}>
                                      <th style={{ padding: '2px 4px' }}>Tanggal</th>
                                      <th style={{ padding: '2px 4px' }}>Kategori</th>
                                      <th style={{ padding: '2px 4px' }}>Keterangan</th>
                                      <th style={{ padding: '2px 4px', textAlign: 'right' }}>Nominal</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {(p.items || []).map((it, k) => (
                                      <tr key={k}>
                                        <td style={{ padding: '2px 4px', whiteSpace: 'nowrap' }}>{it.tanggal}</td>
                                        <td style={{ padding: '2px 4px' }}>{it.kategori || '-'}</td>
                                        <td style={{ padding: '2px 4px' }}>{it.keterangan || '-'}</td>
                                        <td style={{ padding: '2px 4px', textAlign: 'right', whiteSpace: 'nowrap' }}>{formatRp(it.nominal)}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                              <div style={{ marginTop: 4, padding: '4px 8px', borderRadius: 6, background: isLight ? '#fff5f5' : '#1a0d0d' }}>
                                Total: <b>{formatRp(p.total)}</b> — memotong profit order ini.
                              </div>
                              {p.ditolak && p.ditolak.length > 0 && (
                                <div style={{ marginTop: 4, fontSize: 11.5, color: '#dc3545' }}>
                                  {p.ditolak.length} baris dilewati karena tidak terbaca — periksa lagi sebelum menyetujui.
                                </div>
                              )}
                            </>
                          ) : isBulk ? (
                            <>
                              <div style={{ fontWeight: 700, marginBottom: 4 }}>
                                {p.type === 'bulk_comment' ? `📝 Komentar → ${p.category}` : `📝 Tambah deskripsi → ${p.category}`} ({(p.items || []).length} item)
                              </div>
                              <div style={{ whiteSpace: 'pre-wrap', marginBottom: 4 }}>{p.text}</div>
                              <div style={{ fontSize: 12, opacity: 0.85 }}>
                                {(p.items || []).map((it, k) => (
                                  <div key={k}>• {it.nama_barang || it.project_id}{it.kode_invoice ? <span style={{ opacity: 0.7 }}> ({it.kode_invoice})</span> : null}</div>
                                ))}
                              </div>
                              {p.tag_names && p.tag_names.length > 0 && (
                                <div style={{ fontSize: 12, opacity: 0.8, marginTop: 4 }}>Tag: {p.tag_names.join(', ')}</div>
                              )}
                              {p.skipped && p.skipped.length > 0 && (
                                <div style={{ marginTop: 4, fontSize: 11.5, color: '#dc3545' }}>{p.skipped.length} item dilewati (tidak valid / bukan Ongoing).</div>
                              )}
                            </>
                          ) : isSpkEdit ? (
                            <>
                              <div style={{ fontWeight: 700, marginBottom: 4 }}>✏️ Ubah Item SPK ({(p.items || []).length} item)</div>
                              {(p.items || []).map((it, k) => (
                                <div key={k} style={{ marginBottom: 6 }}>
                                  <b>{it.nama_barang}</b>
                                  {it.kategori ? <span style={{ opacity: 0.7 }}> ({it.kategori})</span> : null}
                                  <div style={{ fontSize: 12, opacity: 0.85 }}>
                                    {it.kode_spk}{it.supplier ? ` · ${it.supplier}` : ''}
                                    {it.customer ? ` · untuk ${it.customer}` : ''}
                                  </div>
                                  {(it.perubahan || []).map((c, j) => (
                                    <div key={j} style={{ fontSize: 12 }}>
                                      {c.field}: {String(c.dari) || '(kosong)'} → <b>{String(c.ke)}</b>
                                    </div>
                                  ))}
                                  {it.total_lama !== it.total_baru && (
                                    <div style={{ fontSize: 12, marginTop: 2 }}>
                                      Total item: {formatRp(it.total_lama)} → <b>{formatRp(it.total_baru)}</b>
                                    </div>
                                  )}
                                </div>
                              ))}
                              {p.skipped && p.skipped.length > 0 && (
                                <div style={{ marginTop: 4, fontSize: 11.5, color: '#dc3545' }}>{p.skipped.length} item dilewati (tidak ditemukan / tidak ada perubahan).</div>
                              )}
                            </>
                          ) : isAlamat ? (
                            <>
                              <div style={{ fontWeight: 700, marginBottom: 4 }}>📍 Set Alamat Pengiriman</div>
                              <div><b>{p.kode_invoice}</b> <span style={{ opacity: 0.7 }}>({p.customer})</span></div>
                              <div style={{ fontSize: 12, marginTop: 4 }}>
                                <div style={{ opacity: 0.7 }}>Alamat lama:</div>
                                <div style={{ marginBottom: 4 }}>{p.alamat_lama || '(kosong)'}</div>
                                <div style={{ opacity: 0.7 }}>Alamat baru:</div>
                                <div><b>{p.alamat_baru}</b></div>
                              </div>
                              <div style={{ marginTop: 4, fontSize: 11.5, opacity: 0.85 }}>
                                Semua {p.jumlah_item} item di invoice ini ikut alamat baru.
                              </div>
                            </>
                          ) : isTodo ? (
                            <>
                              <div style={{ fontWeight: 700, marginBottom: 4 }}>✅ Tambah To Do ({(p.items || []).length} item)</div>
                              {(p.items || []).map((it, k) => (
                                <div key={k} style={{ marginBottom: 4 }}>
                                  <b>{it.nama_barang || it.project_id}</b>{it.kode_invoice ? <span style={{ opacity: 0.7 }}> ({it.kode_invoice})</span> : null}
                                  <div style={{ fontSize: 12 }}><span style={{ opacity: 0.7 }}>[{it.category}]</span> {it.text}</div>
                                </div>
                              ))}
                              {p.skipped && p.skipped.length > 0 && (
                                <div style={{ marginTop: 4, fontSize: 11.5, color: '#dc3545' }}>{p.skipped.length} item dilewati (sudah ada / bukan Ongoing).</div>
                              )}
                            </>
                          ) : isTarget ? (
                            <>
                              <div style={{ fontWeight: 700, marginBottom: 4 }}>🚚 Ubah Target Kirim ({(p.items || []).length} item)</div>
                              {(p.items || []).map((it, k) => (
                                <div key={k} style={{ marginBottom: 2 }}>
                                  <b>{it.nama_barang || it.project_id}</b>{it.kode_invoice ? <span style={{ opacity: 0.7 }}> ({it.kode_invoice})</span> : null}
                                  <div style={{ fontSize: 12 }}>{it.target_kirim_lama || '(kosong)'} → <b>{it.target_kirim_baru}</b></div>
                                </div>
                              ))}
                              {p.skipped && p.skipped.length > 0 && (
                                <div style={{ marginTop: 4, fontSize: 11.5, color: '#dc3545' }}>{p.skipped.length} item dilewati (tidak valid / bukan Ongoing).</div>
                              )}
                            </>
                          ) : isHP ? (
                            <>
                              <div style={{ fontWeight: 700, marginBottom: 4 }}>
                                {p.aksi === 'tambah' ? '➕' : '➖'} {p.aksi === 'tambah' ? 'Tambah' : 'Bayar'} {p.jenis === 'hutang' ? 'Hutang' : 'Piutang'}
                              </div>
                              <div><b>{p.nama}</b> {p.nama_baru && <span style={{ color: '#0d6efd' }}>(baru)</span>}</div>
                              <div>Nominal: <b>{formatRp(p.nominal)}</b> &nbsp;·&nbsp; Tgl: {p.tanggal}</div>
                              <div>Ket: {p.keterangan}</div>
                              <div style={{ marginTop: 4, padding: '4px 8px', borderRadius: 6, background: isLight ? '#f3f8ff' : '#0a1420', fontSize: 12 }}>
                                Jurnal: D <b>{p.jurnal?.debet?.kode} {p.jurnal?.debet?.nama}</b> / K <b>{p.jurnal?.kredit?.kode} {p.jurnal?.kredit?.nama}</b>
                              </div>
                              <div style={{ marginTop: 4, fontSize: 12, opacity: 0.85 }}>
                                Sisa {p.jenis}: {formatRp(p.sisa_sebelum)} → <b>{formatRp(p.sisa_sesudah)}</b>
                              </div>
                              {p.peringatan && <div style={{ marginTop: 4, fontSize: 11.5, color: '#dc3545' }}>⚠ {p.peringatan}</div>}
                            </>
                          ) : isRevisi ? (
                            <>
                              <div style={{ fontWeight: 700, marginBottom: 4 }}>
                                {p.aksi === 'hapus' ? '🗑 Hapus Payment' : '✏️ Revisi Payment'} {p.tipe === 'spk' ? 'Supplier' : 'Customer'}
                              </div>
                              <div style={{ marginBottom: 4 }}>{p.ringkasan}</div>
                              {(p.dampak || []).map((d, k) => (
                                <div key={k} style={{ fontSize: 12 }}>
                                  • <b>{d.kode}</b> {d.customer || d.pengrajin ? <span style={{ opacity: 0.7 }}>({d.customer || d.pengrajin})</span> : null}
                                  {d.sisa_sebelum !== undefined ? <> — sisa {formatRp(d.sisa_sebelum)} → <b>{formatRp(d.sisa_sesudah)}</b></> : <> — sisa jadi <b>{formatRp(d.sisa_sesudah)}</b></>}
                                </div>
                              ))}
                              {(p.peringatan || []).map((w, k) => (
                                <div key={k} style={{ marginTop: 4, fontSize: 11.5, color: '#dc3545' }}>⚠ {w}</div>
                              ))}
                            </>
                          ) : isPotong ? (
                            <>
                              <div style={{ fontWeight: 700, marginBottom: 4 }}>🧾 Bayar Bon / Potong Piutang Supplier</div>
                              <div><b>{p.kode_spk}</b> <span style={{ opacity: 0.7 }}>({p.pengrajin})</span></div>
                              <div>Potong piutang: <b>{p.nama_piutang}</b></div>
                              <div>Nominal: <b>{formatRp(p.jumlah)}</b> &nbsp;·&nbsp; Tgl: {p.tanggal}</div>
                              <div style={{ fontSize: 12, opacity: 0.85 }}>Dicatat: <b>{p.mode === 'per_bon' ? `per record bon (${(p.rincian_bon || []).length} pembayaran)` : `1 potongan "${p.keterangan}"`}</b></div>
                              {p.mode === 'per_bon' && (p.rincian_bon || []).length > 0 && (
                                <div style={{ marginTop: 4, fontSize: 12 }}>
                                  {p.rincian_bon.map((b, k) => (
                                    <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                                      <span>• {b.keterangan}{b.ada_foto ? '' : <span style={{ opacity: 0.6 }}> (tanpa foto)</span>}</span>
                                      <span style={{ whiteSpace: 'nowrap' }}>{formatRp(b.nominal)}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                              <div style={{ marginTop: 4, padding: '4px 8px', borderRadius: 6, background: isLight ? '#f3f8ff' : '#0a1420', fontSize: 12 }}>
                                <div style={{ fontWeight: 600, marginBottom: 2 }}>Jurnal (2 record{p.mode === 'per_bon' ? ' per bon' : ''}):</div>
                                <div>1. D: <b>{p.beban?.namaAkun}</b> {p.beban_auto && <span style={{ color: '#dc3545' }}>⚠ cek</span>} / K: {p.hutang?.namaAkun}</div>
                                <div>2. D: {p.hutang?.namaAkun} / K: {p.piutang_usaha?.namaAkun}</div>
                              </div>
                              <div style={{ marginTop: 4, fontSize: 12, opacity: 0.85 }}>
                                SPK: {formatRp(p.sisa_spk_sekarang)} → <b>{formatRp(Math.max(0, (p.sisa_spk_sekarang || 0) - p.jumlah))}</b>
                                {' '}·{' '}Piutang: {formatRp(p.sisa_piutang_sekarang)} → <b>{formatRp(Math.max(0, (p.sisa_piutang_sekarang || 0) - p.jumlah))}</b>
                              </div>
                              {p.beban_auto && <div style={{ marginTop: 4, fontSize: 11.5, color: '#dc3545' }}>Akun Beban hasil auto-match — pastikan benar sebelum menyetujui.</div>}
                            </>
                          ) : isPayment ? (
                            <>
                              <div style={{ fontWeight: 700, marginBottom: 4 }}>
                                {p.type === 'invoice_payment' ? '💳 Catat Payment Customer' : '💳 Catat Payment ke Supplier'}
                              </div>
                              <div><b>{p.type === 'invoice_payment' ? p.kode_invoice : p.kode_spk}</b>
                                {' '}<span style={{ opacity: 0.7 }}>({p.type === 'invoice_payment' ? p.customer : p.pengrajin})</span>
                              </div>
                              <div>Nominal: <b>{formatRp(p.jumlah)}</b></div>
                              <div>Tanggal: {p.tanggal}</div>
                              {p.detail && <div>Ket: {p.detail}</div>}
                              {p.rekening && <div>{p.type === 'spk_payment' ? 'Dibayar dari' : 'Masuk ke'}: <b>{p.rekening}</b> <span style={{ opacity: 0.7 }}>(jurnal otomatis)</span></div>}
                              {p.beban_nama && <div>Akun beban: {p.beban_kode_akun} {p.beban_nama}</div>}
                              <div style={{ marginTop: 4, padding: '4px 8px', borderRadius: 6, background: isLight ? '#fff9e6' : '#1a1500', fontSize: 12 }}>
                                Sisa sebelum: {formatRp(p.sisa_sekarang)} → <b>Sisa sesudah: {formatRp(Math.max(0, p.sisa_sekarang - p.jumlah))}</b>
                              </div>
                              {p.jurnal_bank_ada && (
                                <div style={{ marginTop: 4, padding: '4px 8px', borderRadius: 6, background: isLight ? '#f3f8ff' : '#0a1420', fontSize: 12 }}>
                                  Sudah dijurnal: "{p.jurnal_bank_ada.keterangan}" ({p.jurnal_bank_ada.tanggal}) — ditautkan, debet {p.jurnal_bank_ada.debet_lama} → <b>{p.jurnal_bank_ada.debet_baru}</b>, tanpa jurnal baru
                                </div>
                              )}
                              {p.lebih_ke_piutang && (
                                <div style={{ marginTop: 4, padding: '4px 8px', borderRadius: 6, background: isLight ? '#f3f8ff' : '#0a1420', fontSize: 12 }}>
                                  Ke SPK: <b>{formatRp(p.jumlah_ke_spk)}</b> · Kelebihan <b>{formatRp(p.lebih_ke_piutang.nominal)}</b> → piutang <b>{p.lebih_ke_piutang.nama_piutang}</b>
                                  {p.lebih_ke_piutang.nama_baru && ' (baru)'} (sisa piutang jadi {formatRp(p.lebih_ke_piutang.sisa_piutang_sesudah)}) · jurnal D 1131 / K {p.akun_sumber}
                                </div>
                              )}
                            </>
                          ) : (
                            <>
                              <div style={{ fontWeight: 700, marginBottom: 2 }}>
                                {p.type === 'category_status' ? `🔄 Ubah status → ${p.category}`
                                  : p.type === 'category_description' ? `📝 Tambah deskripsi → ${p.category}`
                                  : p.type === 'product_description' ? '📝 Tambah deskripsi produk'
                                  : `📝 Usulan komentar → ${p.category}`}
                              </div>
                              {p.type === 'category_status' ? (
                                <div style={{ marginBottom: 4 }}>Status baru: <b>{p.category_status}</b></div>
                              ) : (
                                <div style={{ whiteSpace: 'pre-wrap', marginBottom: 4 }}>{p.text}</div>
                              )}
                              {p.tag_names && p.tag_names.length > 0 && (
                                <div style={{ fontSize: 12, opacity: 0.8, marginBottom: 4 }}>Tag: {p.tag_names.join(', ')}</div>
                              )}
                            </>
                          )}
                          {p._status === 'pending' && (
                            <div style={{ marginTop: 6 }}>
                              <button onClick={() => decideProposal(m.id, i, true)} style={{ ...chipStyle, border: '1px solid #198754', color: '#198754' }}>✓ Setujui & simpan</button>
                              <button onClick={() => decideProposal(m.id, i, false)} style={{ ...chipStyle, border: '1px solid #dc3545', color: '#dc3545' }}>✕ Tolak</button>
                            </div>
                          )}
                          {p._status === 'saving' && <span style={{ opacity: 0.7 }}>Menyimpan…</span>}
                          {p._status === 'saved' && <span style={{ color: '#198754' }}>✅ {isTarget ? 'Target kirim diperbarui' : isBulk ? `Tersimpan ke ${(p.items || []).length} item` : isPotong ? 'Bon dibayar — jurnal, SPK & piutang terpotong' : isHP ? `${p.jenis === 'hutang' ? 'Hutang' : 'Piutang'} + jurnal tercatat` : isRevisi ? (p.aksi === 'hapus' ? 'Payment dihapus' : 'Payment direvisi') : isPayment ? 'Payment berhasil dicatat' : 'Tersimpan oleh "AI Chatbot"'}</span>}
                          {p._status === 'rejected' && <span style={{ opacity: 0.6 }}>Ditolak</span>}
                          {p._status === 'error' && <span style={{ color: '#dc3545' }}>❌ Gagal menyimpan</span>}
                        </div>
                      );
                    })}
                  </div>
                )}
                {m.feedback && (
                  <div style={{ marginTop: 4, fontSize: 12 }}>
                    {m.feedbackDone ? <span style={{ opacity: 0.7 }}>{m.feedbackDone}</span> : (
                      <>
                        <button onClick={() => sendFeedback(m, true)} style={{ ...chipStyle, border: '1px solid #198754', color: '#198754' }}>👍</button>
                        <button onClick={() => sendFeedback(m, false)} style={{ ...chipStyle, border: '1px solid #dc3545', color: '#dc3545' }}>👎</button>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
            {busy && <div style={{ fontSize: 12, opacity: 0.6 }}>AI sedang memproses…</div>}
          </div>

          {/* Chip file WA terlampir */}
          {waFile && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px 0', fontSize: 13 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: isLight ? '#e7f1ff' : '#22303f', color: accent, borderRadius: 14, padding: '3px 10px', maxWidth: '100%' }}>
                <BsPaperclip />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 180 }}>{waFile.name}</span>
                <button onClick={() => setWaFile(null)} title="Hapus lampiran" style={{ background: 'transparent', border: 'none', color: accent, cursor: 'pointer', display: 'flex', padding: 0 }}><BsXLg size={11} /></button>
              </span>
              <span style={{ opacity: 0.6, fontSize: 12 }}>Sebutkan customer/kode/item, lalu kirim untuk proses.</span>
            </div>
          )}

          {/* Chip gambar bukti transfer */}
          {paymentImageFile && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px 0', fontSize: 13 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: isLight ? '#fff3cd' : '#2a2108', color: '#856404', borderRadius: 14, padding: '3px 10px', maxWidth: '100%' }}>
                <BsCameraFill size={12} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 180 }}>{paymentImageFile.name}</span>
                <button onClick={() => { setPaymentImageFile(null); paymentImgBase64Ref.current = null; }} title="Hapus gambar" style={{ background: 'transparent', border: 'none', color: '#856404', cursor: 'pointer', display: 'flex', padding: 0 }}><BsXLg size={11} /></button>
              </span>
              <span style={{ opacity: 0.6, fontSize: 12 }}>Bukti transfer — tulis instruksi & kirim.</span>
            </div>
          )}

          <div style={{ display: 'flex', gap: 8, padding: 10, borderTop: isLight ? '1px solid #eee' : '1px solid #333', alignItems: 'flex-end' }}>
            <input ref={fileRef} type="file" accept=".txt,.zip" onChange={onPickFile} style={{ display: 'none' }} />
            <input ref={imgRef} type="file" accept="image/*,.heic,.heif" onChange={onPickImage} style={{ display: 'none' }} />
            <button onClick={() => fileRef.current && fileRef.current.click()} disabled={busy} title="Lampirkan export chat WhatsApp (.txt/.zip)"
              style={{ background: 'transparent', color: accent, border: `1px solid ${accent}`, borderRadius: '50%', width: 40, height: 40, minWidth: 40, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <BsPaperclip />
            </button>
            <button onClick={() => imgRef.current && imgRef.current.click()} disabled={busy} title="Lampirkan bukti transfer (gambar)"
              style={{ background: 'transparent', color: '#856404', border: '1px solid #ffc107', borderRadius: '50%', width: 40, height: 40, minWidth: 40, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <BsCameraFill />
            </button>
            <textarea
              ref={taRef} value={input} rows={1}
              placeholder={isMobile ? 'Tulis pesan…  (pakai tombol kirim →)' : 'Tanya apa saja…  (Enter kirim, Shift+Enter baris baru)'}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                // Mobile: Enter = baris baru (kirim hanya lewat tombol). Desktop: Enter = kirim.
                if (e.key === 'Enter' && !e.shiftKey && !isMobile) { e.preventDefault(); handleSend(); }
              }}
              style={inputStyle}
            />
            <button onClick={handleSend} disabled={busy} style={{ background: accent, color: '#fff', border: 'none', borderRadius: '50%', width: 40, height: 40, minWidth: 40, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <BsSend />
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export default AIChatBubble;
