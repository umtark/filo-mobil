// Şirket Kartı: Excel'den kopyalanan satırları (Tarih | Açıklama | Harcama | Ödeme | Bakiye) işlemlere çevirir (masaüstündeki sirket_karti.yapistir_coz ile aynı kural).
const TARIH = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/;
const iki = (n) => String(n).padStart(2, "0");

// Sekmeyle ayrılmış metin; tırnak içindeki hücreler satır sonu ve sekme içerebilir ("" = tırnak).
export function tsvSatirlari(metin) {
  const satirlar = [];
  let satir = [], hucre = "", tirnakta = false;
  const metinS = String(metin || "");
  for (let i = 0; i < metinS.length; i++) {
    const c = metinS[i];
    if (tirnakta) {
      if (c === '"' && metinS[i + 1] === '"') { hucre += '"'; i++; }
      else if (c === '"') tirnakta = false;
      else hucre += c;
    } else if (c === '"' && hucre === "") tirnakta = true;
    else if (c === "\t") { satir.push(hucre); hucre = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && metinS[i + 1] === "\n") i++;
      satir.push(hucre); hucre = "";
      satirlar.push(satir); satir = [];
    } else hucre += c;
  }
  if (hucre !== "" || satir.length) { satir.push(hucre); satirlar.push(satir); }
  return satirlar;
}

// "14.000,00 ₺", "1234,56", "1500", "1.500" (binlik) -> sayı; geçersizse NaN
export function tutarCoz(metin) {
  let s = String(metin || "").replace(/[\s₺]|TL/gi, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}

// Geçerli tarihi ya da tutarı olmayan satırlar (başlık, boş, yalnızca bakiye) atlanır. Dönen: { islemler, atlanan }
export function yapistirCoz(metin, yeniKimlik) {
  const islemler = [];
  let atlanan = 0;
  for (const ham of tsvSatirlari(metin)) {
    const h = ham.map((x) => x.trim());
    if (!h.some(Boolean)) continue;
    const t = TARIH.exec(h[0] || "");
    const gun = t ? new Date(Number(t[3]), Number(t[2]) - 1, Number(t[1])) : null;
    if (!gun || gun.getMonth() !== Number(t[2]) - 1 || h.length < 3) { atlanan++; continue; }
    const harcama = tutarCoz(h[2]) || 0, odeme = tutarCoz(h[3]) || 0;
    const odemeMi = !(harcama > 0), tutar = odemeMi ? odeme : harcama;
    if (!(tutar > 0)) { atlanan++; continue; }
    islemler.push({ id: yeniKimlik(), is_odeme: odemeMi, tarih: `${iki(t[1])}.${iki(t[2])}.${t[3]}`, plaka: "", islem_tipi: "", aciklama: (h[1] || "").split(/\s+/).filter(Boolean).join(" "), tutar, iscilik: 0, toplam: tutar });
  }
  return { islemler, atlanan };
}
