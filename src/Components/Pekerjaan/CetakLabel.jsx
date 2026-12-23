import React, { useEffect, useState } from 'react';
import { getImageUrl } from '../../Utils/image';

// Label Pengiriman — desain 2026-12-11 (acuan: draft yang disetujui owner).
// Sejak 2026-12-23: 4 label per A4 portrait, tiap label ±190 × 63 mm.
// Semua ukuran memakai --u (= 1/190 lebar label), BUKAN mm: iPhone membesarkan mm ±13%
// dan memakai margin sendiri, sehingga label ukuran mm tetap cuma muat 2 per halaman.
// Panel kiri biru #023175: logo + wordmark KARYA LOGAM / FURNITURE + tagline.
// Kanan: judul + website & IG, foto produk, nama produk, PCS "n of N", customer,
// alamat (TANPA telepon), watermark logo pudar di pojok kanan bawah.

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

        .kl-wrap { width: 190mm; max-width: calc(100% - 16px); margin: 0 auto; padding: 8mm 0; }
        /* inherit menetralkan aturan global App.css "* { Poppins }" & "* { 12px }" (layar HP);
           harus di atas aturan .kl-* lain (spesifisitas sama, urutan menentukan). */
        .kl-wrap * { box-sizing: border-box; font-family: inherit; font-size: inherit; -webkit-print-color-adjust: exact; print-color-adjust: exact; }

        /* Container: 100cqw di dalamnya = lebar label sebenarnya di kertas/layar. */
        .kl-label {
          width: 99.6%; margin: 0 auto 1.58%; container-type: inline-size;
          break-inside: avoid; page-break-inside: avoid;
        }
        .kl-kartu {
          --u: calc(100cqw / 190);
          height: calc(63 * var(--u)); background: #fff;
          border: calc(.3 * var(--u)) solid #b9bfcc;
          display: flex; overflow: hidden;
          font-family: 'DM Sans', sans-serif; color: #1b1f2a;
        }

        .kl-brand {
          width: calc(60 * var(--u)); flex: none; background: ${BIRU}; color: #fff;
          display: flex; flex-direction: column; align-items: center; justify-content: center;
        }
        .kl-lockup { display: flex; align-items: center; gap: calc(2.4 * var(--u)); }
        .kl-logo { width: calc(12 * var(--u)); height: calc(12 * var(--u)); flex: none; }
        .kl-logo svg, .kl-wm svg { width: 100%; height: 100%; display: block; }
        .kl-wordmark { width: calc(37 * var(--u)); font-family: 'Playfair Display', serif; font-weight: 600; font-size: calc(4 * var(--u)); line-height: 1.12; }
        .kl-l { display: flex; justify-content: space-between; }
        .kl-sp { width: calc(2.6 * var(--u)); }
        .kl-tagline { font-family: 'Playfair Display', serif; font-style: italic; font-size: calc(2.8 * var(--u)); line-height: 1.3; margin-top: calc(4.5 * var(--u)); white-space: nowrap; }

        .kl-isi { flex: 1; min-width: 0; position: relative; padding: calc(3.4 * var(--u)) calc(6 * var(--u)) calc(2.4 * var(--u)); display: flex; flex-direction: column; }
        .kl-wm { position: absolute; right: calc(-9 * var(--u)); bottom: calc(-11 * var(--u)); width: calc(46 * var(--u)); height: calc(46 * var(--u)); color: ${BIRU}; opacity: .08; }
        .kl-isi > *:not(.kl-wm) { position: relative; z-index: 1; }
        .kl-judul {
          display: flex; justify-content: space-between; align-items: baseline;
          font-size: calc(2.5 * var(--u)); line-height: 1.3; letter-spacing: .35em; color: ${BIRU};
          padding-bottom: calc(1.5 * var(--u)); border-bottom: calc(.45 * var(--u)) solid ${BIRU};
        }
        .kl-web { font-size: calc(2.3 * var(--u)); letter-spacing: 0; color: #3c4356; }
        .kl-badan { flex: 1; min-height: 0; display: flex; align-items: center; gap: calc(5 * var(--u)); }
        .kl-badan img { width: calc(42 * var(--u)); height: calc(42 * var(--u)); object-fit: contain; flex: none; }
        .kl-info { flex: 1; min-width: 0; line-height: 1.15; }
        .kl-cap { font-size: calc(2.2 * var(--u)); letter-spacing: .08em; color: #6b7285; }
        .kl-namaProduk {
          font-family: 'Playfair Display', serif; font-size: calc(4.6 * var(--u)); line-height: 1.18;
          margin: calc(.4 * var(--u)) 0 calc(1 * var(--u));
          display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
        }
        .kl-baris { display: flex; align-items: baseline; gap: calc(2 * var(--u)); margin-bottom: calc(1.6 * var(--u)); }
        .kl-baris b { font-size: calc(4 * var(--u)); }
        .kl-cust {
          font-family: 'Playfair Display', serif; font-size: calc(4.7 * var(--u)); line-height: 1.12; color: ${BIRU};
          text-transform: uppercase; overflow-wrap: anywhere;
          display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
        }
        .kl-garis { border-top: calc(.3 * var(--u)) solid #1b1f2a; margin-top: calc(1 * var(--u)); }
        .kl-alamat {
          font-size: calc(2.8 * var(--u)); line-height: 1.35; margin-top: calc(1.2 * var(--u)); white-space: pre-line;
          display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden;
        }

        @media print {
          /* Tinggi 4 label = ±1,37 × lebar kertas cetak, jadi muat juga dengan margin iPhone. */
          .kl-wrap { width: 100%; max-width: none; padding: 0; }
          .kl-label:nth-child(4n) { margin-bottom: 0; break-after: page; page-break-after: always; }
          .kl-label:last-child { margin-bottom: 0; break-after: auto; page-break-after: auto; }
        }
      `}</style>
      <div className="kl-wrap">
        {labels.flatMap((item, index) => {
          // Jumlah lembar yang dicetak = Jumlah Print (bebas). Fallback ke
          // quantity untuk label lama yang belum punya field jumlahPrint.
          const copies = Math.max(1, Number(item.jumlahPrint ?? item.quantity) || 1);
          return Array.from({ length: copies }, (_, i) => (
            <div key={`${index}-${i}`} className="kl-label">
              <div className="kl-kartu">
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
                  <div className="kl-judul">
                    <span>SHIPPING LABEL</span>
                    <span className="kl-web">karyalogamfurniture.com &nbsp;&middot;&nbsp; @karyalogamfurniture</span>
                  </div>
                  <div className="kl-badan">
                    {item.image && <img src={getImageUrl(item.image)} alt={item.productName || ''} />}
                    <div className="kl-info">
                      <div className="kl-cap">PRODUCT NAME</div>
                      <div className="kl-namaProduk">{item.productName}</div>
                      <div className="kl-baris"><span className="kl-cap">PCS</span><b>{i + 1} of {copies}</b></div>
                      <div className="kl-cap">CUSTOMER</div>
                      <div className="kl-cust">{item.buyer}</div>
                      <div className="kl-garis" />
                      {item.address && <div className="kl-alamat">{item.address}</div>}
                    </div>
                  </div>
                </section>
              </div>
            </div>
          ));
        })}
      </div>
    </>
  );
};

export default CetakLabel;
