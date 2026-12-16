import React, { useEffect, useState } from 'react';
import { getImageUrl } from '../../Utils/image';

// Label Pengiriman — desain 2026-12-11 (acuan: draft yang disetujui owner).
// 3 label per A4 portrait, tiap label 190 × 89 mm.
// Panel kiri biru #023175: logo + wordmark KARYA LOGAM / FURNITURE + tagline.
// Kanan: foto produk, nama produk, PCS "n of N", customer, alamat (TANPA telepon),
// footer website & IG, watermark logo pudar di pojok kanan bawah.

const BIRU = '#023175';

// Logo KLF digambar ulang sebagai vektor (PNG yang ada cuma 256 px → pecah kalau dibesarkan).
const LogoKLF = ({ stroke = 16 }) => (
  <svg viewBox="0 0 400 400" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <g fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="200" cy="200" r="182" />
      <path d="M310 150H78V228H305V186" />
      <path d="M275 187H113V265" />
      <path d="M272 242V265" />
    </g>
  </svg>
);

// Huruf direntang rata kiri-kanan supaya "KARYA LOGAM" & "FURNITURE" sama lebar (seperti papan nama).
const Renggang = ({ teks }) => (
  <div className="kl-l">
    {teks.split('').map((c, i) => (c === ' ' ? <span key={i} className="kl-sp" /> : <span key={i}>{c}</span>))}
  </div>
);

const CetakLabel = () => {
  const [labels, setLabels] = useState([]);
  const [ready, setReady] = useState(false);
  // Di layar HP label 190 mm (±718 px) lebih lebar dari layar → diperkecil pas lebar layar.
  // Hanya untuk tampilan layar; cetak tetap ukuran asli (zoom dibatalkan di @media print).
  const hitungZoom = () => Math.min(1, (window.innerWidth - 16) / 718);
  const [zoom, setZoom] = useState(hitungZoom);

  useEffect(() => {
    const onResize = () => setZoom(hitungZoom());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const storedLabels = localStorage.getItem('cetakLabel') ?? sessionStorage.getItem('cetakLabel');
    if (storedLabels) {
      setLabels(JSON.parse(storedLabels));
    }
    setReady(true);
  }, []);

  // Print baru dipanggil setelah label ter-render, font termuat, DAN semua gambar
  // selesai dimuat. Kalau print() dipanggil terlalu cepat, snapshot yang dikirim ke
  // printer bisa masih kosong / tanpa gambar walau preview terlihat benar.
  useEffect(() => {
    if (!ready) return;
    let printed = false;
    let batal = false;
    const doPrint = () => {
      if (printed || batal) return;
      printed = true;
      window.print();
    };

    const fontSiap = document.fonts?.ready ?? Promise.resolve();
    const gambarSiap = Promise.all(
      Array.from(document.images)
        .filter((img) => !img.complete)
        .map((img) => new Promise((res) => {
          img.addEventListener('load', res, { once: true });
          img.addEventListener('error', res, { once: true });
        }))
    );
    Promise.all([fontSiap, gambarSiap]).then(() => setTimeout(doPrint, 150));
    // Jaring pengaman kalau ada gambar/font yang gagal/lambat
    const timeout = setTimeout(doPrint, 8000);
    return () => { batal = true; clearTimeout(timeout); };
  }, [ready, labels]);

  return (
    <>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700&family=Playfair+Display:ital,wght@0,400;0,600;1,400&display=swap"
      />
      <style>{`
        @page { size: A4 portrait; margin: 8mm 10mm; }
        html, body { background: #fff !important; margin: 0; }

        .kl-wrap { padding: 8mm 0; display: flex; flex-direction: column; align-items: center; gap: 4mm; }
        @media screen { .kl-wrap { zoom: var(--kl-zoom, 1); } }
        /* font-family: inherit menetralkan aturan global App.css "* { Poppins }";
           harus di atas aturan .kl-* lain (spesifisitas sama, urutan menentukan). */
        .kl-wrap * { box-sizing: border-box; font-family: inherit; -webkit-print-color-adjust: exact; print-color-adjust: exact; }

        .kl-label {
          width: 190mm; height: 89mm; flex: none;
          border: 0.3mm solid #b9bfcc; background: #fff;
          display: flex; overflow: hidden;
          font-family: 'DM Sans', sans-serif; color: #1b1f2a;
          break-inside: avoid; page-break-inside: avoid;
        }

        .kl-brand {
          width: 35%; background: ${BIRU}; color: #fff;
          display: flex; flex-direction: column; align-items: center; justify-content: center;
          padding: 0 5mm;
        }
        .kl-lockup { display: flex; align-items: center; gap: 2.6mm; }
        .kl-logo { width: 13mm; height: 13mm; flex: none; }
        .kl-logo svg, .kl-wm svg { width: 100%; height: 100%; display: block; }
        .kl-wordmark { width: 40mm; font-family: 'Playfair Display', serif; font-weight: 600; font-size: 12.5pt; line-height: 1.12; }
        .kl-l { display: flex; justify-content: space-between; }
        .kl-sp { width: 3mm; }
        .kl-tagline { font-family: 'Playfair Display', serif; font-style: italic; font-size: 8.5pt; margin-top: 6mm; text-align: center; }

        .kl-isi { flex: 1; min-width: 0; position: relative; padding: 6mm 7mm 5mm; display: flex; flex-direction: column; }
        .kl-wm { position: absolute; right: -10mm; bottom: -12mm; width: 56mm; height: 56mm; color: ${BIRU}; opacity: .08; }
        .kl-isi > *:not(.kl-wm) { position: relative; z-index: 1; }
        .kl-judul { font-size: 7.5pt; letter-spacing: .35em; color: ${BIRU}; padding-bottom: 1.8mm; border-bottom: 0.45mm solid ${BIRU}; }
        .kl-produk { display: flex; align-items: center; gap: 6mm; margin: 3mm 0 2.5mm; }
        .kl-produk img { width: 30mm; height: 30mm; object-fit: contain; flex: none; background: #fff; }
        .kl-info { min-width: 0; }
        .kl-cap { font-size: 6.5pt; letter-spacing: .08em; color: #6b7285; }
        .kl-namaProduk {
          font-family: 'Playfair Display', serif; font-size: 13pt; line-height: 1.2; margin: .8mm 0 2mm;
          display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
        }
        .kl-baris { display: flex; align-items: baseline; gap: 2.5mm; }
        .kl-baris b { font-size: 11pt; }
        .kl-cust {
          font-family: 'Playfair Display', serif; font-size: 15pt; line-height: 1.15; color: ${BIRU};
          padding: .8mm 0 1.5mm; border-bottom: 0.3mm solid #1b1f2a; text-transform: uppercase;
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .kl-alamat {
          font-size: 8pt; line-height: 1.35; margin-top: 1.5mm; white-space: pre-line;
          display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden;
        }
        .kl-foot { margin-top: auto; font-size: 7.5pt; color: #3c4356; padding-top: 1.5mm; }

        @media print {
          /* Block (bukan flex) supaya pemotongan halaman stabil. 3 label per halaman:
             3 × 89 mm + 2 × 4 mm = 275 mm ≤ 281 mm area cetak. */
          .kl-wrap { padding: 0; display: block; zoom: 1; }
          /* max-width 100%: kalau printer/HP memberi margin lebih besar dari @page,
             label menyempit (sisi kanan fleksibel) alih-alih terpotong. */
          .kl-label { margin: 0 auto 4mm; max-width: 100%; }
          .kl-label:nth-child(3n) { margin-bottom: 0; break-after: page; page-break-after: always; }
          .kl-label:last-child { break-after: auto; page-break-after: auto; }
        }
      `}</style>
      <div className="kl-wrap" style={{ '--kl-zoom': zoom }}>
        {labels.flatMap((item, index) => {
          // Jumlah lembar yang dicetak = Jumlah Print (bebas). Fallback ke
          // quantity untuk label lama yang belum punya field jumlahPrint.
          const copies = Math.max(1, Number(item.jumlahPrint ?? item.quantity) || 1);
          return Array.from({ length: copies }, (_, i) => (
            <div key={`${index}-${i}`} className="kl-label">
              <aside className="kl-brand">
                <div className="kl-lockup">
                  <div className="kl-logo"><LogoKLF stroke={16} /></div>
                  <div className="kl-wordmark">
                    <Renggang teks="KARYA LOGAM" />
                    <Renggang teks="FURNITURE" />
                  </div>
                </div>
                <div className="kl-tagline">Modern Luxury Furniture Manufacturer</div>
              </aside>
              <section className="kl-isi">
                <div className="kl-wm"><LogoKLF stroke={9} /></div>
                <div className="kl-judul">SHIPPING LABEL</div>
                <div className="kl-produk">
                  {item.image && <img src={getImageUrl(item.image)} alt={item.productName || ''} />}
                  <div className="kl-info">
                    <div className="kl-cap">PRODUCT NAME</div>
                    <div className="kl-namaProduk">{item.productName}</div>
                    <div className="kl-baris"><span className="kl-cap">PCS</span><b>{i + 1} of {copies}</b></div>
                  </div>
                </div>
                <div className="kl-cap">CUSTOMER</div>
                <div className="kl-cust">{item.buyer}</div>
                {item.address && <div className="kl-alamat">{item.address}</div>}
                <div className="kl-foot">karyalogamfurniture.com &nbsp;&middot;&nbsp; @karyalogamfurniture</div>
              </section>
            </div>
          ));
        })}
      </div>
    </>
  );
};

export default CetakLabel;
