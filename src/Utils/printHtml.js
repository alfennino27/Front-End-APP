// Cetak satu halaman HTML.
//   • Komputer → jendela cetak (user pilih "Save as PDF" di dialog print).
//   • HP/iPad  → file PDF asli dari server (POST /cetak/html-pdf) lalu menu Share HP
//     (Simpan ke File, WhatsApp, …). Print dari tab blob di iPhone cuma bisa
//     membagikan LINK, bukan file.
// Dipakai bersama oleh laporan Laba Rugi & rekap Absensi.

import { getApiBaseUrl } from '../Config/APIurl';

export const escapeHtml = (val) =>
  String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const diHp = () =>
  /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // iPad menyamar jadi Mac

const unduh = (file) => {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
};

// Lembar bawah kecil: status "Membuat PDF…" lalu tombol simpan/kirim.
const bukaLembar = () => {
  const latar = document.createElement('div');
  latar.style.cssText = 'position:fixed;inset:0;z-index:20000;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center';
  const kotak = document.createElement('div');
  kotak.style.cssText = 'background:#fff;color:#111;width:100%;max-width:520px;border-radius:16px 16px 0 0;padding:20px 16px calc(20px + env(safe-area-inset-bottom));text-align:center;font-size:15px';
  latar.appendChild(kotak);
  document.body.appendChild(latar);

  const tutup = () => latar.remove();
  const isi = (teks, tombol = []) => {
    kotak.replaceChildren();
    const p = document.createElement('div');
    p.textContent = teks;
    p.style.cssText = 'font-weight:600;margin-bottom:14px;word-break:break-word';
    kotak.appendChild(p);
    tombol.forEach(([label, aksi, utama]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.style.cssText = `display:block;width:100%;min-height:48px;margin-top:8px;border-radius:10px;font-size:16px;font-weight:600;border:1px solid ${utama ? '#0d6efd' : '#ccc'};background:${utama ? '#0d6efd' : '#fff'};color:${utama ? '#fff' : '#111'}`;
      b.onclick = aksi;
      kotak.appendChild(b);
    });
  };
  return { isi, tutup };
};

const bagikanPdf = async (html) => {
  const judul = new DOMParser().parseFromString(html, 'text/html').title.trim() || 'dokumen';
  const nama = judul.replace(/[\\/:*?"<>|]+/g, '-');
  const lembar = bukaLembar();
  let batal = false;
  const tutup = () => { batal = true; lembar.tutup(); };
  lembar.isi('Membuat PDF…', [['Batal', tutup]]);
  try {
    const res = await fetch(`${getApiBaseUrl()}/cetak/html-pdf`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ html, nama }),
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || 'Gagal membuat PDF');
    const file = new File([await res.blob()], `${nama}.pdf`, { type: 'application/pdf' });
    if (batal) return;

    // Menu Share wajib dipicu ketukan langsung (iOS menolak kalau jeda terlalu
    // lama setelah ketukan pertama) → selalu lewat tombol, bukan otomatis.
    const bisaShare = !!navigator.canShare?.({ files: [file] });
    const kirim = async () => {
      if (!bisaShare) { unduh(file); lembar.tutup(); return; }
      try {
        await navigator.share({ files: [file] }); // tanpa title/url supaya yang terkirim murni file
        lembar.tutup();
      } catch (e) {
        if (e.name !== 'AbortError') unduh(file);
      }
    };
    lembar.isi(`${nama}.pdf siap`, [
      [bisaShare ? 'Simpan / Kirim PDF' : 'Unduh PDF', kirim, true],
      ['Tutup', tutup],
    ]);
  } catch (e) {
    if (!batal) lembar.isi(e.message || 'Gagal membuat PDF', [['Coba lagi', () => { lembar.tutup(); bagikanPdf(html); }, true], ['Tutup', tutup]]);
  }
};

/**
 * Di HP/iPad: buat file PDF lalu bagikan. Di komputer: buka `html` di tab baru (tanpa opener) yang langsung memanggil print.
 * Tab dibuat dari blob URL + 'noopener' supaya berjalan di proses terpisah:
 * kalau tidak, dialog print di tab cetak ikut membekukan tab ERP asal
 * (lihat Utils/bukaTab.js).
 */
export const bukaJendelaCetak = (html) => {
  if (diHp()) { bagikanPdf(html); return; }
  // Tunggu layout & font siap; kalau print() kepagian hasilnya bisa kosong.
  const skrip = '<script>window.addEventListener("load",function(){setTimeout(function(){window.focus();window.print();},300);});<\/script>';
  const isi = /<\/body>/i.test(html) ? html.replace(/<\/body>/i, `${skrip}</body>`) : html + skrip;
  const url = URL.createObjectURL(new Blob([isi], { type: 'text/html;charset=utf-8' }));
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60000);
};
