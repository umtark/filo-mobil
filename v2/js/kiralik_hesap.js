// Kiralık araç puantajı: veri modeli ve hesap kuralları (masaüstündeki kiralik_hesap.py ile aynı; ikisi birlikte değiştirilir). Saf fonksiyonlar (testler/kiralik_test.mjs).
//
// kiralik_araclar : {id, yon: "gider" | "gelir" | "puantaj", ad, plaka, firma, fiyat, kdv_orani, tevkifat, odeme_gecikme, sira, aktif, not}
//   puantaj yönünde fiyat/KDV/tevkifat kullanılmaz (0); firma çıktıdaki sayfa başlığıdır (örn. "Havalimanı").
// kiralik_puantaj : {id: "<araç id>_<yyyy-aa>", arac_id, ay, gunler: {"1": sefer, ...}, fiyat, kdv_orani, tevkifat, not, yakit}
//   fiyat / kdv_orani / tevkifat ayın değeridir (ay ilk yazıldığında önceki aydan ya da araç tanımından kopyalanır); sonraki fiyat değişimi geçmiş ayı etkilemez.
// Tutar = matrah + KDV - tevkifat: matrah = sefer x fiyat, KDV = matrah x kdv_orani/100, tevkifat = KDV x tevkifat/10 (örn. 83 x 3100, %20, 5/10 -> 283.030).
import { sayi, ayAdi, ayEkle } from "./bicim.js";

export { ayAdi, ayEkle };
export const GUNLER = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
export const YONLER = ["gider", "gelir", "puantaj"];
// "puantaj": fiyatsız, yalnızca rakam girilen sade puantaj (örn. Havalimanı puantajı); tutar hesaplanmaz, çıktı satır toplamları ve genel toplamdır.
export const sadeMi = (yon) => yon === "puantaj";
export const TEVKIFAT_SECENEKLERI = [[0, "Yok"], [2, "2/10"], [3, "3/10"], [4, "4/10"], [5, "5/10"], [7, "7/10"], [9, "9/10"], [10, "Tam (10/10)"]];
export const ARAC_TABLOSU = "kiralik_araclar";
export const PUANTAJ_TABLOSU = "kiralik_puantaj";

export const buyuk = (metin) => String(metin ?? "").toLocaleUpperCase("tr");
// Onda iki basamak, yarım yukarı (Python tarafındaki Decimal ROUND_HALF_UP ile aynı).
export const yuvarla = (v) => Number(Math.round(Number(`${Number(v)}e2`)) + "e-2");

export const ayGecerli = (ay) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(ay));
export const gunSayisi = (ay) => new Date(Number(ay.slice(0, 4)), Number(ay.slice(5, 7)), 0).getDate();
export const haftaSonuMu = (ay, gun) => { const g = new Date(Number(ay.slice(0, 4)), Number(ay.slice(5, 7)) - 1, gun).getDay(); return g === 0 || g === 6; };
export const haftaGunu = (ay, gun) => (new Date(Number(ay.slice(0, 4)), Number(ay.slice(5, 7)) - 1, gun).getDay() + 6) % 7;   // 0 = Pazartesi
export const bugunAy = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`; };

export function hesapla(sefer, fiyat, kdvOrani = 0, tevkifat = 0) {
  const matrah = yuvarla(sefer * fiyat);
  const kdv = yuvarla(matrah * kdvOrani / 100);
  const tev = yuvarla(kdv * tevkifat / 10);
  return { matrah, kdv, tevkifat: tev, tutar: yuvarla(matrah + kdv - tev) };
}

// "3050 TL + KDV", "3100 TL + KDV/TEVKİFAT", "3800 TL" (KDV %20 dışındaysa oran da yazılır).
export function fiyatEtiketi(fiyat, kdvOrani = 0, tevkifat = 0) {
  let m = `${Number.isInteger(fiyat) ? fiyat : fiyat.toFixed(2).replace(".", ",")} TL`;
  if (kdvOrani > 0) {
    m += " + KDV" + (kdvOrani === 20 ? "" : ` %${kdvOrani}`);
    if (tevkifat > 0) m += "/TEVKİFAT";
  }
  return m;
}

export const yeniArac = (yon, id) => ({ id, yon: YONLER.includes(yon) ? yon : "gider", ad: "", plaka: "", firma: "", fiyat: 0, kdv_orani: 0, tevkifat: 0, odeme_gecikme: 1, sira: 0, aktif: true, not: "", odeme_takibi: true });
// Ödeme/tahsilat takibi kapalı kayıtlar yalnızca tablodur (örn. Tekno İzolasyon): ödeme/tahsilat planına girmez. Alanı olmayan eski kayıtlar takipli sayılır.
export const takipMi = (arac) => arac.odeme_takibi !== false;
export const puantajId = (aracId, ay) => `${aracId}_${ay}`;

// Ayın günleri dışındakileri ve sıfır/boş değerleri atar.
export function gunleriTemizle(gunler, ay) {
  const sonuc = {}, son = gunSayisi(ay);
  for (const [k, v] of Object.entries(gunler || {})) {
    const g = Number.parseInt(k, 10), d = sayi(v);
    if (Number.isInteger(g) && g >= 1 && g <= son && d > 0) sonuc[String(g)] = d;
  }
  return sonuc;
}

// { araç id: { ay: puantaj kaydı } }
export function indeksle(puantajlar) {
  const sonuc = {};
  for (const p of puantajlar || []) if (p && p.arac_id && ayGecerli(p.ay)) (sonuc[p.arac_id] ||= {})[p.ay] = p;
  return sonuc;
}

// Ayın fiyatı/KDV'si/tevkifatı: o ay kayıtlıysa kendisi, değilse en yakın önceki ay, o da yoksa araç tanımı.
export function ayDegerleri(arac, indeks, ay) {
  const aylar = indeks[arac.id] || {};
  let p = aylar[ay];
  if (!p) { const onceki = Object.keys(aylar).filter((a) => a < ay).sort(); p = onceki.length ? aylar[onceki[onceki.length - 1]] : null; }
  const k = p || arac;
  const al = (ad) => (k[ad] !== undefined && k[ad] !== null ? k[ad] : arac[ad]);
  return { fiyat: sayi(al("fiyat")), kdv_orani: sayi(al("kdv_orani")), tevkifat: Math.trunc(sayi(al("tevkifat"))) };
}

export function satir(arac, indeks, ay) {
  const p = (indeks[arac.id] || {})[ay];
  const gunler = gunleriTemizle(p && p.gunler, ay);
  const d = ayDegerleri(arac, indeks, ay);
  const sefer = Object.values(gunler).reduce((t, v) => t + Number(v), 0);
  const gecikme = Math.max(0, Math.trunc(sayi(arac.odeme_gecikme ?? 1)));
  const h = hesapla(sefer, d.fiyat, d.kdv_orani, d.tevkifat);
  // "tevkifat" oran (x/10) olarak kalır; tutarı "tevTutar"dır
  return { arac, ay, var: Boolean(p), gunler, sefer, ...d, matrah: h.matrah, kdv: h.kdv, tevTutar: h.tevkifat, tutar: h.tutar, not: String((p && p.not) || ""), yakit: sayi(p && p.yakit), odemeAy: ayEkle(ay, gecikme) };
}

const sirala = (a, b) => String(a.firma || "").localeCompare(String(b.firma || ""), "tr") || (sayi(a.sira) - sayi(b.sira)) || String(a.ad || "").localeCompare(String(b.ad || ""), "tr");
const yonunkiler = (araclar, yon) => (araclar || []).filter((a) => a && a.id && a.yon === yon).sort(sirala);

// Bir yönün (gider/gelir) o aydaki satırları: etkin araçlar ile o ay seferi olan pasif araçlar; firma, sıra, ada göre.
export function liste(araclar, indeks, yon, ay, firma = null) {
  return yonunkiler(araclar, yon).filter((a) => firma === null || String(a.firma || "") === firma).map((a) => satir(a, indeks, ay)).filter((s) => s.arac.aktif !== false || s.sefer > 0);
}

export const firmalar = (araclar, yon) => [...new Set(yonunkiler(araclar, yon).map((a) => String(a.firma || "")).filter(Boolean))].sort((a, b) => a.localeCompare(b, "tr"));

// Üst başlıkta seçilen puantajlar: her (yön, firma) çifti ayrı bir puantajdır (örn. "Havalimanı" = rakam yönü, "Tekno İzolasyon" = gelir yönü).
// Firması olmayan satırlar o yönün varsayılan puantajında toplanır; satırı hiç olmayan Gider ve Gelir yönleri de boş varsayılan puantajla görünür ki ilk satır eklenebilsin.
export const VARSAYILAN_AD = { gider: "Gider Puantajı", gelir: "Gelir Puantajı", puantaj: "Puantaj" };
export const TUR_ETIKETI = { gider: "Gider", gelir: "Gelir", puantaj: "Sadece rakam" };
export const puantajAnahtari = (yon, firma) => `${yon}|${firma || ""}`;
export function puantajlar(araclar) {
  const sonuc = [];
  for (const yon of YONLER) {
    const satirlar = yonunkiler(araclar, yon);
    const adlar = [...new Set(satirlar.map((a) => String(a.firma || "")))].sort((a, b) => (a === "" ? -1 : b === "" ? 1 : a.localeCompare(b, "tr")));
    if (!adlar.length && yon !== "puantaj") adlar.push("");
    for (const firma of adlar) {
      const satirlarF = satirlar.filter((a) => String(a.firma || "") === firma);
      const takip = !satirlarF.length || satirlarF.some(takipMi);
      sonuc.push({ yon, firma, anahtar: puantajAnahtari(yon, firma), ad: firma || VARSAYILAN_AD[yon], takip, tur: takip ? TUR_ETIKETI[yon] : "Tablo" });
    }
  }
  return sonuc;
}

export function ozet(satirlar) {
  const t = (f) => yuvarla(satirlar.reduce((s, x) => s + x[f], 0));
  return { sefer: satirlar.reduce((s, x) => s + x.sefer, 0), matrah: t("matrah"), kdv: t("kdv"), tevkifat: t("tevTutar"), tutar: t("tutar"), yakit: t("yakit") };
}

// Bir ayda ödenecek (gider) ya da tahsil edilecek (gelir) tutarlar: her aracın kendi ödeme gecikmesi kadar önceki ayın puantajı.
export function odemePlani(araclar, indeks, yon, odemeAy) {
  return yonunkiler(araclar, yon).filter(takipMi).map((a) => satir(a, indeks, ayEkle(odemeAy, -Math.max(0, Math.trunc(sayi(a.odeme_gecikme ?? 1)))))).filter((s) => s.sefer > 0 || s.tutar > 0);
}

// Ay kaydını döndürür; yoksa fiyat, KDV ve tevkifat önceki aydan/araçtan kopyalanarak boş bir kayıt kurulur (henüz kaydedilmez).
export function puantajHazirla(arac, indeks, ay) {
  const p = (indeks[arac.id] || {})[ay];
  if (p) return JSON.parse(JSON.stringify(p));
  return { id: puantajId(arac.id, ay), arac_id: arac.id, ay, gunler: {}, ...ayDegerleri(arac, indeks, ay), not: "", yakit: 0 };
}
