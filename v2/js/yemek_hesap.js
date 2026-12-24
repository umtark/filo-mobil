// Yemek Puantajı hesapları (masaüstündeki sirket_karti.py ile aynı kurallar).
// Kayıt = bir yer (kebapçı vb.): { id, isim, urunler: [{ id, ad, fiyat }], gunler: { "YYYY-AA-GG": { <urunId>: { adet, fiyat, ad } } },
// odemeler: [{ id, tarih "gg.aa.yyyy", tutar, kapsam "YYYY-AA-GG" | "", aciklama }] }.
// Her günün satırı o günkü birim fiyatı da saklar: ürün fiyatı sonradan değişse eski günlerin tutarı bozulmaz.
import { tarihCoz, isoTarih, sayi } from "./bicim.js";

const yuvarla = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

// "YYYY-AA-GG" gününe n gün ekler (ay/yıl taşması dahil).
export function gunEkle(iso, n) {
  const [y, a, g] = iso.split("-").map(Number);
  return isoTarih(new Date(y, a - 1, g + n));
}

// Ham kaydı ekranın kullandığı biçime getirir: günler tarih sırasında, her gün satırları ve toplamı ile.
export function yerKaydi(r) {
  const urunler = (Array.isArray(r.urunler) ? r.urunler : []).map((u) => ({ id: String(u.id), ad: String(u.ad || "").trim(), fiyat: sayi(u.fiyat) }));
  const sira = new Map(urunler.map((u, i) => [u.id, i]));
  const gunler = Object.entries(r.gunler && typeof r.gunler === "object" ? r.gunler : {}).filter(([gun]) => ISO.test(gun)).map(([gun, satirlar]) => {
    const liste = Object.entries(satirlar || {}).map(([urunId, s]) => {
      const adet = sayi(s && s.adet), fiyat = sayi(s && s.fiyat);
      const urun = urunler.find((u) => u.id === urunId);
      return { urunId, ad: String((s && s.ad) || (urun && urun.ad) || "Ürün"), adet, fiyat, tutar: yuvarla(adet * fiyat) };
    }).filter((s) => s.adet > 0).sort((a, b) => (sira.has(a.urunId) ? sira.get(a.urunId) : 1e9) - (sira.has(b.urunId) ? sira.get(b.urunId) : 1e9));
    return { gun, satirlar: liste, adet: liste.reduce((t, s) => t + s.adet, 0), tutar: yuvarla(liste.reduce((t, s) => t + s.tutar, 0)) };
  }).filter((g) => g.satirlar.length).sort((a, b) => (a.gun < b.gun ? -1 : a.gun > b.gun ? 1 : 0));
  const odemeler = (Array.isArray(r.odemeler) ? r.odemeler : []).map((o) => ({
    id: String(o.id), tarih: tarihCoz(o.tarih), tutar: sayi(o.tutar), kapsam: ISO.test(String(o.kapsam || "")) ? o.kapsam : "", aciklama: String(o.aciklama || "").trim(),
  })).sort((a, b) => (a.tarih ? a.tarih.getTime() : 0) - (b.tarih ? b.tarih.getTime() : 0));
  return { id: r.id, isim: String(r.isim || "").trim(), urunler, gunler, odemeler };
}

// Tarih aralığındaki (uçlar dahil, boş = sınırsız) günler, ürün bazında adet ve tutar toplamı.
// fiyatlar: dönem içinde o ürüne uygulanan farklı birim fiyatlar (zam olduysa birden fazla).
export function donemOzeti(yer, bas = "", bit = "") {
  const gunler = yer.gunler.filter((g) => (!bas || g.gun >= bas) && (!bit || g.gun <= bit));
  const urunler = new Map();
  for (const g of gunler) {
    for (const s of g.satirlar) {
      const u = urunler.get(s.urunId) || urunler.set(s.urunId, { urunId: s.urunId, ad: s.ad, adet: 0, tutar: 0, fiyatlar: [] }).get(s.urunId);
      u.adet += s.adet; u.tutar = yuvarla(u.tutar + s.tutar);
      if (!u.fiyatlar.includes(s.fiyat)) u.fiyatlar.push(s.fiyat);
    }
  }
  const sira = new Map(yer.urunler.map((u, i) => [u.id, i]));
  const liste = [...urunler.values()].sort((a, b) => (sira.has(a.urunId) ? sira.get(a.urunId) : 1e9) - (sira.has(b.urunId) ? sira.get(b.urunId) : 1e9));
  return { gunler, urunler: liste, adet: liste.reduce((t, u) => t + u.adet, 0), tutar: yuvarla(liste.reduce((t, u) => t + u.tutar, 0)) };
}

// Ödemenin ait olduğu gün: kapattığı gün ("kapsam"; yazılmamışsa ödeme günü).
const odemeGunu = (o) => o.kapsam || (o.tarih ? isoTarih(o.tarih) : "");

// Son ödemenin kapattığı gün. Hiç ödeme yoksa "".
export function sonKapsam(yer) {
  let son = "";
  for (const o of yer.odemeler) {
    const gun = odemeGunu(o);
    if (gun > son) son = gun;
  }
  return son;
}

// Seçili aralıktaki yemek tutarı ve o günleri kapatan ödemeler; devreden: aralık başlamadan önceki kalan borç (+ borç, - fazla ödeme).
export function aralikToplami(yer, bas = "", bit = "") {
  const icinde = (gun) => (!bas && !bit) || (gun !== "" && (!bas || gun >= bas) && (!bit || gun <= bit));
  const topla = (liste) => yuvarla(liste.reduce((t, x) => t + x.tutar, 0));
  return {
    tutar: donemOzeti(yer, bas, bit).tutar,
    odenen: topla(yer.odemeler.filter((o) => icinde(odemeGunu(o)))),
    devreden: bas ? yuvarla(topla(yer.gunler.filter((g) => g.gun < bas)) - topla(yer.odemeler.filter((o) => odemeGunu(o) < bas))) : 0,
  };
}

// Varsayılan dönem başı: son ödemenin kapattığı günden sonraki gün; hiç ödeme yoksa "" (ilk kayıttan itibaren).
export const varsayilanBaslangic = (yer) => { const s = sonKapsam(yer); return s ? gunEkle(s, 1) : ""; };

// Tüm zamanların toplamı: tutar (günlerden), odenen, kalan borç (+ borçluyuz, - fazla ödeme).
export function toplamlar(yer) {
  const tutar = yuvarla(yer.gunler.reduce((t, g) => t + g.tutar, 0));
  const odenen = yuvarla(yer.odemeler.reduce((t, o) => t + o.tutar, 0));
  return { tutar, odenen, kalan: yuvarla(tutar - odenen) };
}

// Sağlama: yemekçinin kestiği tutar ile bizim tuttuğumuz tutarın farkı. fark > 0: yemekçi fazla yazmış; < 0: eksik yazmış.
export function saglama(beklenen, kesilen) {
  const fark = yuvarla(Number(kesilen) - Number(beklenen));
  return { fark, durum: Math.abs(fark) < 0.005 ? "esit" : fark > 0 ? "fazla" : "eksik" };
}

// Bir günün adetlerini yazar (adetler: { urunId: sayı }); 0 olan ürün günden çıkar, boşalan gün silinir. Günde zaten kayıtlı ürünün fiyatı korunur,
// yeni girilen ürün şu anki fiyatıyla yazılır. Yeni gunler nesnesi döner (girdi değişmez).
export function gunuYaz(gunler, urunler, iso, adetler) {
  const yeni = { ...gunler };
  const gun = { ...(yeni[iso] || {}) };
  for (const u of urunler) {
    if (!(u.id in adetler)) continue;
    const adet = Math.max(0, Math.round(sayi(adetler[u.id])));
    if (adet > 0) gun[u.id] = { adet, fiyat: gun[u.id] && Number.isFinite(Number(gun[u.id].fiyat)) ? gun[u.id].fiyat : u.fiyat, ad: u.ad };
    else delete gun[u.id];
  }
  if (Object.keys(gun).length) yeni[iso] = gun; else delete yeni[iso];
  return yeni;
}

// Ürünün yeni fiyatı verilen günden (dahil) itibaren geçerli olur; önceki günler eski fiyatıyla kalır.
export function fiyatiUygula(gunler, urunId, fiyat, iso) {
  const yeni = {};
  for (const [gun, satirlar] of Object.entries(gunler || {})) {
    yeni[gun] = gun >= iso && satirlar[urunId] ? { ...satirlar, [urunId]: { ...satirlar[urunId], fiyat } } : satirlar;
  }
  return yeni;
}
