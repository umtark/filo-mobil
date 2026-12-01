// Servis puantajı: masaüstüyle aynı model. puantaj[ay] = servisin ÇALIŞMADIĞI (gelmediği) günler.
// Kayıt yoksa ay boyunca her gün çalışılmış sayılır; ücret ayda en az 1 gün çalışıldıysa tam ödenir.
import { tarihCoz, ayAnahtari, sayi } from "./bicim.js";

export const ayGunSayisi = (ay) => new Date(Number(ay.slice(0, 4)), Number(ay.slice(5, 7)), 0).getDate();

export function servisAyGecerli(s, ay, ayar) {
  const bas = tarihCoz(s.servis_baslangic_tarihi) || tarihCoz((ayar || {}).okul_puantaj_donem_baslangic);
  return !bas || ayAnahtari(bas) <= ay;
}

export const gelmeyenGunler = (s, ay) => new Set(((s.puantaj || {})[ay] || []).map(Number));

export function gelenGunSayisi(s, ay, ayar) {
  if (!servisAyGecerli(s, ay, ayar)) return 0;
  const yok = gelmeyenGunler(s, ay);
  let n = 0;
  for (let g = 1; g <= ayGunSayisi(ay); g++) if (!yok.has(g)) n++;
  return n;
}

export const odenecekTutar = (s, ay, ayar) => (s.sirket_araci ? 0 : gelenGunSayisi(s, ay, ayar) > 0 ? sayi(s.aylik_ucret) : 0);

// Ana sayfa gideri: servis sahiplerine ödenen aylık ücretler. Yalnızca Servis Puantajı'nda "ödendi" yazılan (ödeme tarihi girilen) aylar gidere yazılır;
// tutar o ayın ödenecek ücretidir ve hizmet ayına işlenir. Gizli ve şirket araçları dışarıda kalır. Dönen harita: ay -> tutar.
export function servisGiderleri(servisler, ayar = {}) {
  const gizli = new Set((Array.isArray(ayar.puantaj_gizli_servisler) ? ayar.puantaj_gizli_servisler : []).map(String));
  const sonuc = new Map();
  for (const s of servisler) {
    if (gizli.has(String(s.id)) || gizli.has(String(s.plaka)) || s.sirket_araci) continue;
    for (const [ay, odeme] of Object.entries(s.odemeler || {})) {
      if (!odeme) continue;
      const t = odenecekTutar(s, ay, ayar);
      if (t > 0) sonuc.set(ay, (sonuc.get(ay) || 0) + t);
    }
  }
  return sonuc;
}