// Biaya SPK per unit satu product untuk SATU kategori, dari baris-baris SPKproduct-nya.
// MIRROR: KLF-Server-main/utils/hppSpk.js — ubah keduanya.
//
// Dua pola multi baris dalam satu kategori:
//  1. Dipecah per BAGIAN (Kaki + Top, rangka + dudukan): tiap baris qty penuh
//     → harga per unit = JUMLAH harga semua baris.
//  2. Qty DIBAGI ke beberapa pengrajin (P. Usup 30 pcs + Mas Andi 26 pcs dari 56):
//     → harga per unit = RATA-RATA tertimbang qty = Σ(harga×qty) / Σqty.
// Pola 2 dikenali bila semua baris punya qty > 0 dan Σqty ≤ qty project.
// Satu baris saja → harganya apa adanya (sama untuk kedua pola).
export const hargaSpkPerUnit = (rows, qtyProject) => {
  const valid = (rows || []).filter((r) => (Number(r.harga) || 0) > 0);
  if (!valid.length) return 0;
  const jumlah = valid.reduce((s, r) => s + (Number(r.harga) || 0), 0);
  if (valid.length === 1) return jumlah;
  const qp = Number(qtyProject) || 0;
  const qtys = valid.map((r) => Number(r.qty) || 0);
  const totalQty = qtys.reduce((s, q) => s + q, 0);
  if (qp > 0 && qtys.every((q) => q > 0) && totalQty <= qp) {
    return valid.reduce((s, r, i) => s + (Number(r.harga) || 0) * qtys[i], 0) / totalQty;
  }
  return jumlah;
};
