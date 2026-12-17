// Bildirimlerde "neyin değiştiği": eski ve yeni kayıt karşılaştırılır, "Alan: eski → yeni" olarak yazılır (masaüstündeki degisiklik_ozeti.py ile aynı kurallar).
// Alan adları formlardan öğrenilir (formAc her alanın etiketini ve seçenek adlarını buraya bildirir); formsuz alanlar için aşağıdaki sabit adlar ve otomatik güzelleştirme kullanılır.

const etiketler = new Map();   // alan adı -> ekranda görünen ad
const secenekAdlari = new Map();   // alan adı -> Map(değer -> ad)

const SABIT_ETIKET = {
  fiyat: "Fiyat", kdv_orani: "KDV (%)", tevkifat: "Tevkifat", yakit: "Yakıt", not: "Not", gunler: "Günler", aktif: "Aktif", sira: "Sıra", firma: "Firma", ad: "Ad", plaka: "Plaka",
  tutar: "Tutar", tarih: "Tarih", aciklama: "Açıklama", odeme_gecikme: "Ödeme zamanı (ay sonra)", liste_ucreti: "Liste ücreti", aylik_odeme: "Aylık ödeme", aylik_ucret: "Aylık ücret",
  iban: "IBAN", tc_kimlik: "TC kimlik no", islemler: "İşlemler", odemeler: "Ödemeler", kalemler: "Kalemler", ek_soforler: "Ek şoförler", notlar: "Not", arsiv: "Arşivde",
  tip: "Fatura tipi", "fatura no": "Fatura no", isim: "İsim", toplam: "Toplam", sofor: "Şoför", istasyon: "İstasyon", litre: "Litre",
};
// Değeri bildirimde gösterilmeyen alanlar (parola, IBAN, kimlik no...): yalnızca "değişti" yazılır.
const GIZLI = /(^|_)(parola|sifre|iban|token|tc|tckn|tc_kimlik)(_|$)/i;
// Kullanıcıya anlamlı olmayan iç alanlar
const ICERDE = /^(id|surum|_.*|olusturma|guncelleme|arac_id|ay|kisi|mobilId|olaylar|sira_no|odeme_kayitlari|kaynak|dosya|sha256|boyut)$/;
const PARA = new Set(["tutar", "fiyat", "aylik_odeme", "liste_ucreti", "aylik_ucret", "iscilik"]);
const DEGER_EN_FAZLA = 28, TOPLAM_EN_FAZLA = 255, GOSTERILEN = 4;

const temizEtiket = (e) => String(e || "").replace(/[:：]\s*$/, "").trim();

// Form alanını (ad, etiket, seçenekler) kaydeder; sonraki değişiklik bildirimlerinde bu ad kullanılır.
export function alanTanimla(a) {
  if (!a || !a.ad || !a.etiket) return;
  const e = temizEtiket(a.etiket);
  if (e) etiketler.set(a.ad, e);
  if (Array.isArray(a.secenekler)) {
    const m = new Map();
    for (const x of a.secenekler) if (Array.isArray(x)) m.set(String(x[0]), String(x[1]));
    if (m.size) secenekAdlari.set(a.ad, m);
  }
}

function guzelle(alan) {
  const s = String(alan).replace(/_/g, " ").replace(/([a-zçğıöşü])([A-ZÇĞİÖŞÜ])/g, "$1 $2").trim();
  return s.charAt(0).toLocaleUpperCase("tr") + s.slice(1).toLocaleLowerCase("tr");
}
const etiketOku = (alan) => etiketler.get(alan) || SABIT_ETIKET[String(alan).toLowerCase()] || guzelle(alan);

const bosMu = (v) => v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length);
const sayisalMi = (v) => typeof v === "number" || (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v.replace(",", "."))));
const sayiyaCevir = (v) => (typeof v === "number" ? v : Number(String(v).replace(",", ".")));

function esitMi(a, b) {
  if (bosMu(a) && bosMu(b)) return true;
  if (bosMu(a) || bosMu(b)) return false;
  if (sayisalMi(a) && sayisalMi(b)) return sayiyaCevir(a) === sayiyaCevir(b);
  if (typeof a === "boolean" || typeof b === "boolean") return Boolean(a) === Boolean(b);
  if (typeof a === "object" || typeof b === "object") return JSON.stringify(a) === JSON.stringify(b);
  return String(a) === String(b);
}

const kisalt = (s, n = DEGER_EN_FAZLA) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const trSayi = (n) => Number(n).toLocaleString("tr-TR", { maximumFractionDigits: 2 });

function degerYaz(alan, v) {
  if (bosMu(v)) return "boş";
  if (typeof v === "boolean") return v ? "Evet" : "Hayır";
  const ad = secenekAdlari.get(alan);
  if (ad && ad.has(String(v))) return kisalt(ad.get(String(v)));
  if (sayisalMi(v) && typeof v !== "string") return trSayi(v) + (PARA.has(alan) ? " ₺" : "");
  if (sayisalMi(v) && PARA.has(alan)) return `${trSayi(sayiyaCevir(v))} ₺`;
  if (Array.isArray(v)) return kisalt(v.every((x) => typeof x !== "object") ? v.join(", ") : `${v.length} kayıt`);
  if (typeof v === "object") return "var";
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v));
  return iso ? `${iso[3]}.${iso[2]}.${iso[1]}` : kisalt(String(v).replace(/\s+/g, " "));
}

// {"12": 6, "13": 0} -> "12: 0→6, 13: 6→0" (gün: eski→yeni)
function gunFarki(eski, yeni) {
  const e = eski || {}, y = yeni || {};
  const gunler = [...new Set([...Object.keys(e), ...Object.keys(y)])].sort((a, b) => Number(a) - Number(b));
  const par = gunler.filter((g) => !esitMi(e[g], y[g])).map((g) => `${g}. gün ${trSayi(Number(e[g]) || 0)}→${trSayi(Number(y[g]) || 0)}`);
  return par.length > 3 ? `${par.slice(0, 3).join(", ")} +${par.length - 3} gün` : par.join(", ");
}

// Satırın tek cümlelik adı: "Tarih 12.12.2026, Tutar 500 ₺"
function ogeOzeti(o, en = 3) {
  const sira = ["plaka", "ad", "isim", "baslik", "Firma", "aciklama", "Aciklama", "tarih", "Tarih", "tutar", "yontem", "litre"];
  const anahtarlar = [...sira.filter((k) => !bosMu(o[k])), ...Object.keys(o).filter((k) => !sira.includes(k) && !ICERDE.test(k) && !bosMu(o[k]) && typeof o[k] !== "object")];
  return anahtarlar.slice(0, en).map((k) => `${etiketOku(k)} ${GIZLI.test(k) ? "…" : degerYaz(k, o[k])}`).join(", ");
}

function diziFarki(alan, eski, yeni) {
  const e = Array.isArray(eski) ? eski : [], y = Array.isArray(yeni) ? yeni : [];
  const nesneMi = [...e, ...y].some((x) => x && typeof x === "object");
  if (!nesneMi) return `${degerYaz(alan, e)} → ${degerYaz(alan, y)}`;
  if ([...e, ...y].every((x) => x && typeof x === "object" && x.id)) {
    const eskiHarita = new Map(e.map((x) => [x.id, x])), yeniHarita = new Map(y.map((x) => [x.id, x]));
    const par = [];
    for (const [id, x] of yeniHarita) {
      if (!eskiHarita.has(id)) par.push(`eklendi (${ogeOzeti(x)})`);
      else if (!esitMi(eskiHarita.get(id), x)) par.push(`güncellendi (${ogeOzeti(x)})`);
    }
    for (const [id, x] of eskiHarita) if (!yeniHarita.has(id)) par.push(`silindi (${ogeOzeti(x)})`);
    if (par.length) return kisalt(par.slice(0, 2).join("; ") + (par.length > 2 ? ` +${par.length - 2}` : ""), 90);
  }
  return e.length !== y.length ? `${e.length} → ${y.length} satır` : "satırlar değişti";
}

function farklar(eski, yeni, onek = "", derinlik = 0) {
  const sonuc = [];
  const alanlar = [...new Set([...Object.keys(eski || {}), ...Object.keys(yeni || {})])].filter((k) => !ICERDE.test(k));
  for (const k of alanlar) {
    const a = (eski || {})[k], b = (yeni || {})[k];
    if (esitMi(a, b)) continue;
    const ad = onek + etiketOku(k);
    if (GIZLI.test(k)) { sonuc.push(`${ad} değişti`); continue; }
    if (k === "gunler") { sonuc.push(`${ad}: ${gunFarki(a, b)}`); continue; }
    if (Array.isArray(a) || Array.isArray(b)) { sonuc.push(`${ad}: ${diziFarki(k, a, b)}`); continue; }
    const nesne = (v) => v && typeof v === "object";
    if ((nesne(a) || nesne(b)) && derinlik < 1) { sonuc.push(...farklar(nesne(a) ? a : {}, nesne(b) ? b : {}, `${ad} · `, derinlik + 1)); continue; }
    sonuc.push(`${ad}: ${degerYaz(k, a)} → ${degerYaz(k, b)}`);
  }
  return sonuc;
}

// Eski ve yeni kaydın farkı tek satır: "Tutar: 12.500 ₺ → 13.200 ₺ · Not: boş → Teslim edildi (+2 alan daha)". Fark yoksa boş döner.
export function degisimOzeti(eski, yeni) {
  const liste = farklar(eski, yeni);
  if (!liste.length) return "";
  let metin = liste.slice(0, GOSTERILEN).join(" · ");
  if (liste.length > GOSTERILEN) metin += ` (+${liste.length - GOSTERILEN} alan daha)`;
  return kisalt(metin, TOPLAM_EN_FAZLA);
}

// Yeni/silinen kaydın kısa tanımı: "Firma ABC, Tarih 12.12.2026, Tutar 500 ₺"
export const kayitOzeti = (kayit) => (kayit && typeof kayit === "object" ? kisalt(ogeOzeti(kayit), 120) : "");
