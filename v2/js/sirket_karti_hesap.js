// Şirket Kartı: Excel'den kopyalanan satırları (Tarih | Açıklama | Harcama | Ödeme | Bakiye) işlemlere çevirir (masaüstündeki sirket_karti.yapistir_coz ile aynı kural).
import { ayAnahtari, ayEkle, aramaNorm, isoTarih, tarihYaz, paraKesin, tarihCoz, bugun } from "./bicim.js";
// Liste süzgeci: tip (hepsi/harcama/odeme), tarih aralığı (bas/bit ISO, boş = sınırsız; aralık seçiliyken tarihsiz kayıt gizlenir) ve arama
// (açıklama, tarih ya da tutarda; yazılan her sözcük geçmeli). satirlar: [{ i: { odeme, toplam, tarih: Date, aciklama } }]
export function islemSuz(satirlar, { tip = "hepsi", arama = "", bas = "", bit = "", haric = null } = {}) {
  const parcalar = aramaNorm(arama).split(" ").filter(Boolean);
  return satirlar.filter(({ i }) => {
    if (haric && haric.has(i)) return false;
    if ((tip === "harcama" && i.odeme) || (tip === "odeme" && !i.odeme)) return false;
    const gun = i.tarih ? isoTarih(i.tarih) : "";
    if ((bas || bit) && (!gun || (bas && gun < bas) || (bit && gun > bit))) return false;
    if (!parcalar.length) return true;
    const [yil, ay, ggun] = gun.split("-");
    const norm = aramaNorm(`${i.aciklama || ""} ${gun ? `${ggun}.${ay}.${yil} ${tarihYaz(i.tarih)}` : ""} ${paraKesin(i.toplam)} ${i.toplam}`);
    return parcalar.every((p) => norm.includes(p));
  });
}

const TARIH = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/;
const iki = (n) => String(n).padStart(2, "0");

// Hesabın son kapandığı gün: "HESAP KAPATMA" açıklamalı son işlem ya da kalan borcun sıfıra indiği son işlem (hangisi daha yeniyse). Yoksa null.
// Bakiye, listedeki "Kalan borç" ile aynı sırayla yürütülür (tarih sırası, aynı günde kayıt sırası). islemler: { tarih: Date | null, odeme, toplam, aciklama }
function kapanisBul(islemler) {
  const sirali = islemler.map((i, idx) => ({ i, idx })).filter(({ i }) => i.tarih)
    .sort((a, b) => a.i.tarih - b.i.tarih || a.idx - b.idx);
  let bakiye = 0, son = null, sonSira = -1, sonraAyniGun = false;
  for (const [n, { i }] of sirali.entries()) {
    bakiye += i.odeme ? -i.toplam : i.toplam;
    const kapatma = aramaNorm(i.aciklama).includes("hesap kapat");
    if (kapatma || Math.abs(bakiye) < 0.005) { son = i.tarih; sonSira = n; sonraAyniGun = false; }
    else if (son && i.tarih.getTime() === son.getTime()) sonraAyniGun = true;
  }
  return { son: son ? new Date(son) : null, sonraAyniGun, kapanan: new Set(sirali.slice(0, sonSira + 1).map((x) => x.i)) };
}
export const sonHesapKapanisi = (islemler) => kapanisBul(islemler).son;
// Kapatma işlemi ve öncesi: açık döneme girmez (kapanışla aynı gün sonradan girilenler girer).
export const kapananIslemler = (islemler) => kapanisBul(islemler).kapanan;

// Açık dönemin ilk günü: kapanışın ertesi günü. Kapanışla aynı gün sonradan kayıt girildiyse o gün (kapanan işlemler yine hariç). Kapanış yoksa null.
export function donemBaslangici(islemler) {
  const { son, sonraAyniGun } = kapanisBul(islemler);
  if (!son || sonraAyniGun) return son;
  return new Date(son.getFullYear(), son.getMonth(), son.getDate() + 1);
}

// Seçili aralıktaki harcama ve ödeme; devreden: aralığa girmeyen önceki işlemlerin kalan borcu (+ borç, - fazla ödeme).
export function aralikToplami(islemler, bas = "", bit = "", haric = null) {
  const t = { harcama: 0, odeme: 0, devreden: 0 };
  for (const { i } of islemSuz(islemler.map((x) => ({ i: x })), { bas, bit, haric })) t[i.odeme ? "odeme" : "harcama"] += i.toplam;
  for (const i of islemler) if ((haric && haric.has(i)) || (bas && (!i.tarih || isoTarih(i.tarih) < bas))) t.devreden += i.odeme ? -i.toplam : i.toplam;
  for (const k of Object.keys(t)) t[k] = Math.round(t[k] * 100) / 100 || 0;
  return t;
}

// ── Taksit planı ────────────────────────────────────────────────────────────
// Kartta `taksitler`: [{ id, aciklama, toplam, adet, ilk (ilk eklenen taksit no), ilkTarih "gg.aa.yyyy" }]. Eklenen taksit işlemi taksit_id ve
// taksit_no taşır; kimliği "plan-no" olduğu için iki cihazdan eklense de eşitlemede tek kayıt olur. Masaüstündeki _sk_taksit_* ile aynı kurallar.
const tl = (n) => `${new Intl.NumberFormat("tr-TR", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }).format(n)} TL`;

// Kuruş farkı son taksite yazılır.
export function taksitTutari(toplam, adet, no) {
  const pay = Math.round((toplam / adet) * 100) / 100;
  return no < adet ? pay : Math.round((toplam - pay * (adet - 1)) * 100) / 100;
}

export function taksitIslemi(plan, no, tarih) {
  const tutar = taksitTutari(plan.toplam, plan.adet, no);
  const aciklama = `${plan.aciklama ? `${plan.aciklama} - ` : ""}${tl(plan.toplam)} / ${plan.adet} TAKSİT = ${no}. TAKSİT${no === plan.adet ? " (SON TAKSİT)" : ""}`;
  return { id: `${plan.id}-${no}`, taksit_id: plan.id, taksit_no: no, tarih, plaka: "", islem_tipi: "", aciklama, tutar, iscilik: 0, toplam: tutar, is_odeme: false };
}

// Sıradaki taksit; plan bittiyse null. vadesi: sıradakinin ayı gelmiş. islemler: kartın ham işlemleri.
export function taksitDurumu(plan, islemler, gun = bugun()) {
  const no = 1 + Math.max(plan.ilk - 1, ...islemler.filter((i) => i.taksit_id === plan.id).map((i) => Number(i.taksit_no) || 0));
  if (no > plan.adet) return null;
  const ay = ayEkle(ayAnahtari(tarihCoz(plan.ilkTarih) || gun), no - plan.ilk);
  const tutar = taksitTutari(plan.toplam, plan.adet, no);
  const kalanTutar = Math.round((plan.toplam - taksitTutari(plan.toplam, plan.adet, 1) * (no - 1)) * 100) / 100;
  return { no, tutar, ay, vadesi: ay <= ayAnahtari(gun), kalanTutar };
}

// Aylık harcama/ödeme serisi (ilk işlemin ayından sonuncuya, aradaki boş aylar dahil). Grafikteki gelir = ödeme, gider = harcama, net = ay sonu kalan borç.
// islemler: tarihi Date olan { odeme, toplam } kayıtları (veri.sirketKartlari); tarihsiz kayıtlar atlanır.
export function aylikHarcamaSerisi(islemler) {
  const aylik = new Map();
  for (const i of islemler) {
    if (!i.tarih) continue;
    const ay = ayAnahtari(i.tarih), k = aylik.get(ay) || { gelir: 0, gider: 0 };
    k[i.odeme ? "gelir" : "gider"] += i.toplam;
    aylik.set(ay, k);
  }
  const aylar = [...aylik.keys()].sort();
  const seri = [];
  let kalan = 0;
  for (let ay = aylar[0]; aylar.length && ay <= aylar[aylar.length - 1]; ay = ayEkle(ay, 1)) {
    const k = aylik.get(ay) || { gelir: 0, gider: 0 };
    kalan += k.gider - k.gelir;
    seri.push({ ay, gelir: k.gelir, gider: k.gider, net: kalan });
  }
  return seri;
}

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
