# Kalkulator HPP — Spesifikasi (DRAF, menunggu persetujuan owner)

Tanggal: 2026-12-22 · Status: F1 + F2 LIVE 2026-12-22

## 1. Masalah
Customer minta penawaran → owner menghitung HPP dengan (a) tanya harga ke tiap pengrajin, atau (b) kira-kira manual, yang sering meleset. Skill costing di Claude Chat tidak punya data histori ERP dan tidak bisa menyimpan daftar harga bahan.

## 2. Tujuan
Satu halaman di ERP: masukkan barang (foto + deskripsi + ukuran + bahan) → AI **memahami konstruksinya dulu** → HPP per kategori proses (Besi, Kayu, Jok, Marmer, Finishing, …) dengan tiga pembanding (rumus, histori barang mirip, usulan AI) → owner bisa mengoreksi → **HPP** → owner isi **% margin** → harga jual → jadikan Quote.
Makin sering dipakai makin akurat (koreksi owner + perbandingan dengan harga SPK riil).
Codex (GPT 6.3 Astra) dan Claude bisa membaca semua data yang sama dan memberi hitungan pembanding.

## 3. Keputusan owner (2026-12-22)
- Akses lewat User Management, menu key **"Kalkulator HPP"**. Halaman baru `/kalkulator-hpp`, grup Operations.
- **Harga SPK = harga global** (bahan + ongkos pengrajin). Jadi histori SPK langsung bisa dibandingkan dengan HPP per kategori.
- Rumus Jok & Marmer dibuat belakangan (skill baru). Sementara: histori + isian manual.
- Harga jual: owner menentukan % sendiri. Tugas AI cukup sampai HPP.
- Codex dan Claude wajib bisa mengakses daftar harga, rumus, daftar barang yang sedang dihitung, dan riwayat SPK.

## 4. Data yang sudah ada
- 3.669 item SPK berharga (Besi 936, Finishing 852, Kayu 728, Jok 446, Marmer 347, Rotan 25, Kaca 13), hampir semua punya deskripsi dan foto.
- Quote: `costing[cat]` + `costingRincian` + Template Costing + Budget vs Real. Kalkulator mengisi ini, tidak membuat alur baru.
- Rumus dari 3 skill Claude Chat (dipindah ke kode, parameternya bisa diedit di ERP):

| Kategori | Rumus (versi skill) |
|---|---|
| Besi/Stainless/Alu | harga bahan × habis bahan × **2,5**. Batang 6 m, habis bahan dibulatkan per 0,5 batang dari plotting potong (bukan total panjang), +0,5 kalau sisa mepet/miter/bending. Plat lembaran: plotting per lembar. |
| Kayu | volume netto (silinder/balok/frustum/fluted) + waste **20%** × rate per m³: meja/lemari/bidang besar **25–28 jt** (dipilih), kursi makan/bar **65 jt** |
| Finishing | bidang datar: luas × 2 × tarif; kaki/rangka: keliling × panjang × tarif × faktor kesulitan (1,2 / **1,3** / 1,5). Tarif NC **180 rb/m²**, PU **275 rb/m²** |
| Jok, Marmer, Kaca, Rotan, dll | belum ada rumus → histori + manual |

## 5. Alur di halaman (HP-first)
1. **Input**: foto (bisa beberapa, paste/kamera), deskripsi bebas, ukuran, bahan, qty, jenis produk (opsional).
2. **Pemahaman AI (analisa konstruksi)**, wajib sebelum menghitung, meniru cara Claude Chat:
   - "Barang ini maunya seperti apa": ringkasan bentuk, gaya, fungsi.
   - Konstruksi per kategori proses: komponen, profil/bahan, dimensi, qty. Contoh: *Besi: 4 kaki hollow 4×4 ×72 cm, rangka atas 2×4 keliling 180×80*.
   - Asumsi yang diambil + pertanyaan klarifikasi (diameter luar/dalam, solid/hollow, tapered, inset kaki, dll).
   - **Bisa diedit owner** (ubah komponen/ukuran, tambah/hapus kategori) sebelum lanjut. Kalau pemahamannya salah, hitungannya pasti salah, jadi langkah ini sengaja tampil.
3. **Kartu per kategori**, masing-masing berisi:
   - **Rumus**: angka + rincian (tabel komponen, plotting batang/lembar, volume). Dihitung KODE, bukan AI.
   - **Histori mirip**: 3–5 item SPK paling mirip (foto, deskripsi, harga per unit, tanggal, pengrajin, link ke SPK/invoice) + median.
   - **Usulan AI**: angka + alasan singkat (menimbang rumus, histori, pelajaran lama).
   - **Usulan agen** (kalau Codex/Claude sudah ikut menghitung): angka + alasan.
   - **Menurut saya**: isian koreksi owner + alasan.
   - Nilai final = koreksi owner, kalau kosong = usulan AI.
4. **Ringkasan**: HPP = Σ final per kategori (+ lain-lain, estimasi ongkir/packing) → **% margin** (isi owner) → harga jual per unit & total.
5. **Aksi**: Simpan, **Jadikan Quote** (quote baru / tambah item ke quote yang ada) → mengisi judul, foto, deskripsi, harga, `costing[cat]`, `costingRincian`. Dari item Quote juga ada tombol **Hitung** yang membuka kalkulator terisi.
6. Daftar hitungan: cari, filter status (draf / perlu dicek / final / sudah jadi quote).

## 6. Mesin perhitungan (server, satu sumber)
`KLF-Server-main/utils/kalkulatorHpp/`
- `rumus/besi.js`, `rumus/kayu.js`, `rumus/finishing.js`: fungsi murni, input = komponen hasil analisa, output = `{nilai, rincian, asumsi}`. Termasuk plotting potong batang (bin packing) & lembaran.
- `analisa.js`: AI vision (model pintar) → JSON konstruksi terstruktur (skema tetap per kategori).
- `histori.js`: cari SPK mirip. F1 = filter kategori + kemiripan teks (jenis produk, kata kunci bahan, ukuran) + harga per unit. F3 = embedding teks + foto.
- `usulan.js`: AI menimbang rumus + histori + pelajaran → angka + alasan.
- **ERP, Codex, Claude memanggil mesin yang SAMA** (endpoint `hitung-rumus`), jadi rumus tidak punya 3 versi.

## 7. Data (koleksi baru)
- `HargaBahan` `{kategori, nama, satuan: batang6m|lembar|m3|m2|meter|pcs, harga, catatan, berlakuSejak, riwayat[]}`, diisi awal dari daftar harga skill. Bisa diedit di halaman (tab "Daftar Harga").
- `RumusCostingParam` `{kategori, param: {...}}`: faktor 2,5, panjang batang, waste 20%, rate kayu, tarif NC/PU, faktor kesulitan. Bisa diedit di tab "Rumus" (+ riwayat perubahan).
- `HitungHarga` (1 dokumen = 1 barang): input, `analisa`, `kategori[] {nama, komponen, rumus, histori, usulanAI, usulanAgen[], koreksi, final}`, `hpp`, `marginPersen`, `hargaJual`, `status`, `quoteId/itemIdx/pid`, `log[]` (siapa mengubah apa: owner/AI/codex/claude).
- `KalkulatorPelajaran` `{kategori, jenisProduk, prinsip, contoh, sumber: koreksi|spk-real, dibuat}`.

## 8. Belajar (makin pintar)
1. **Dari koreksi owner**: angka + alasan disuling jadi prinsip umum (pola yang sudah terbukti di KB AI), mis. *"kaki besi meja makan berbentuk X selalu ±15% di atas rumus karena bending"*. Dipakai untuk barang serupa berikutnya.
2. **Dari SPK riil (otomatis)**: hitungan → Quote → Deal → Projects (`pid`) → SPK dibayar. Sistem membandingkan final vs harga SPK per kategori → pelajaran + **faktor kalibrasi** per kategori / jenis produk / pengrajin.
3. **Papan akurasi**: rata-rata meleset per kategori per bulan (rumus vs AI vs koreksi owner vs SPK riil).

## 9. Akses Codex & Claude
- API `/kalkulator-agent/*`, token `KLF_KALKULATOR_TOKEN` (terpisah dari token konten karena isinya data HPP). Daftar di allowlist auth gate.
  - Baca: `GET hitungan` (filter status, mis. "perlu dicek"), `GET hitungan/:id` (lengkap + foto), `GET harga-bahan`, `GET rumus` (parameter + penjelasan teks), `GET histori-spk?q=&kategori=`, `GET spk-item/:id`, `GET pelajaran`.
  - Hitung: `POST hitung-rumus` (mesin yang sama dengan ERP).
  - Tulis (terbatas): `POST hitungan/:id/usulan` → masuk `usulanAgen[]` sebagai pembanding, **tidak menimpa** angka owner. `POST hitungan` (draf baru, kalau owner minta agen menghitung barang baru). Tidak bisa mengubah harga bahan / rumus / final.
  - Jejak di `log` (sumber: codex / claude).
- **Codex**: folder `costing/` + `AGENTS.md` (SOP: urutan analisa konstruksi → rumus → histori → usulan, cara pakai API) + `.env.costing`.
- **Claude**: skill proyek `/hitung-harga <id/judul>` pakai API/skrip yang sama, jadi owner tinggal bilang "cek hitungan meja makan A".
- (Opsional) tool Hermes `get_hitungan_hpp` lewat registry AI.

## 10. Fase
- **F1, inti**: halaman + akses, Daftar Harga & Rumus, analisa konstruksi AI (bisa diedit), rumus Besi/Kayu/Finishing, kategori lain manual, histori mirip sederhana, usulan AI, koreksi, % margin → harga jual, Jadikan Quote / Hitung dari Quote.
- **F2, agen**: API `/kalkulator-agent`, SOP Codex, skill Claude `/hitung-harga`.
- **F3, belajar**: pelajaran dari koreksi, banding SPK riil + faktor kalibrasi, papan akurasi, histori pakai embedding + foto.
- **F4**: rumus Jok & Marmer (skill baru, diskusi dengan owner), minta harga ke pengrajin via WA (Hermes), balasannya jadi data.

## 11. Pertanyaan terbuka
1. **Tarif finishing NC 180 rb / PU 275 rb**: skill menyebut "harga jual sudah termasuk margin" (referensi HPP NC ±124 rb, PU ±191 rb). Untuk kalkulator HPP, angka mana yang dipakai: yang dibayar ke bengkel finishing (SPK) atau tarif ini?
2. **Rate kayu 25–28 jt/m³ & faktor besi 2,5**: apakah ini sama dengan harga SPK global ke pengrajin? Sebelum F1 dirilis, rumus diuji ke ±30 item SPK lama tiap kategori, dan hasil selisihnya dilaporkan.
3. **Harga SPK per unit atau total baris?** Dicek di data (`harga` vs `qty`) sebelum histori dipakai.
4. Harga bahan kosong (hollow 2,5×2,5, ukuran plat strip, tebal plat lembaran) perlu dilengkapi owner.

## 12. Hasil uji F1 (2026-12-22, 3 item SPK riil di produksi)
| Item | SPK riil | Rumus | Usulan AI |
|---|---|---|---|
| Kaki meja pedestal besi (tapak plat Ø40/Ø45) | Rp800 rb | Rp2,18 jt | Rp1,0 jt |
| Rangka sofa lounge jati 178 cm | Rp350 rb | Rp2,58 jt | Rp350 rb* |
| Finishing stainless gold mirror | Rp40 rb | — (AI memasukkannya ke Besi; prompt sudah diperbaiki) | — |
\*item uji ikut muncul di histori sendiri (barang baru tidak akan begitu).

Temuan: rumus skill **terlalu tinggi 3–7× dibanding harga SPK global**:
- Plat lembaran kecil (tapak Ø40) dihitung 0,5 lembar × Rp1,5 jt × 2,5 = Rp1,9 jt.
- Rate kayu 25 jt/m³ (meja) dipakai untuk rangka sofa tersembunyi.
Usulan AI yang menimbang histori jauh lebih dekat, dan secara default nilai final mengikuti usulan AI. Kalibrasi rumus menunggu keputusan owner.

## 13. Keputusan owner setelah kalibrasi (2026-12-22, LIVE)
- **Plat lembaran**: potongan bulat/kotak biasa = harga lembar (122×244) ÷ jumlah potong per lembar (Ø40 → 18 pcs). Custom/CNC = plotting minimal ½ lembar. Lalu ditambah hollow/pipa, semuanya × 2,5.
- **Rangka sofa/jok**: tanpa rumus kubikasi (opsi Kayu `rangka`), angka dari histori + AI.
- **Repo harga bahan** semua kategori (Besi, Kayu, Jok, Finishing, Marmer, Kaca, Rotan, Fiber, Veneer, Hardware, Lainnya), diisi owner. AI membacanya saat memberi usulan.
- **Finishing & Jok**: SPK kebanyakan hanya tenaga, jadi histori memakai **biaya estimasi** per unit (`Projects.estimasi<Cat>`, tenaga + bahan).

## 14. F2 LIVE (2026-12-22): akses Codex & Claude
- API `/kalkulator-agent/*` (blok API AGEN di `routes/kalkulatorHpp/kalkulatorHpp.js`), token `KLF_KALKULATOR_TOKEN` (`.env` VPS + `costing/.env.costing`), header `X-KLF-Agen: codex|claude`. Masuk allowlist `authGate`.
- Bisa: baca panduan (rumus aktif), hitungan, foto, repo harga, rumus, histori, item SPK, pelajaran; jalankan mesin rumus; kirim `usulanAgen` per kategori (+ `kategoriBaru`) & catatan; buat draf hitungan. Tidak bisa: ubah harga/rumus/koreksi/final.
- Satu CLI `costing/hpp.mjs` (Codex: folder `costing/` + `AGENTS.md`, panduan `MULAI-DI-SINI.md`; Claude: skill `/hitung-harga`, `KLF_AGEN=claude`).
- Halaman: usulan Codex/Claude tampil per kategori + tombol **Pakai angka ini** (→ koreksi owner) + kartu catatan agen.
