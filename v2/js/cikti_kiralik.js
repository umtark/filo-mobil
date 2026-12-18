// Kiralık araç puantajı çıktıları (masaüstündeki kiralik_cikti.py ile aynı düzen): yatay PDF ve Excel; Gider ve Gelir ayrı çıktıdır.
import { tl, matris } from "./cikti_yardim.js";
import { sutunHarfi } from "./cikti_xlsx.js";
import { baslik as mb } from "./metin.js";
import * as kh from "./kiralik_hesap.js";

const TURUNCU = "#fbbf24";
const GEREKLI_SUTUN = { gider: "ÖDENECEK TUTAR", gelir: "TUTAR" };
const AYLIK_TOPLAM = { gider: "TOPLAM ÖDENECEK FİYAT", gelir: "TOPLAM HAKEDİŞ" };
const YOK = () => mb("kiralik_cikti_bos");

// [{ firma, satirlar }] firma adına göre (satırlar zaten firma/sıra sıralı)
export function gruplar(satirlar) {
  const sonuc = [];
  for (const s of satirlar) {
    const f = String(s.arac.firma || "");
    if (!sonuc.length || sonuc[sonuc.length - 1].firma !== f) sonuc.push({ firma: f, satirlar: [] });
    sonuc[sonuc.length - 1].satirlar.push(s);
  }
  return sonuc;
}

export const tabloBasligi = (ay, firma) => [kh.buyuk(kh.ayAdi(ay)), kh.buyuk(firma), "PUANTAJ"].filter(Boolean).join(" ");
// Sade puantajın sayfa başlığı: "HAVALİMANI PUANTAJ ARALIK 2026"
export const sadeBaslik = (ay, firma) => [kh.buyuk(firma), "PUANTAJ", kh.buyuk(kh.ayAdi(ay))].filter(Boolean).join(" ");
const sadeTarih = (ay, g) => `${g}.${Number(ay.slice(5, 7))}.${ay.slice(0, 4)}`;
const GUN_ADLARI = ["PAZARTESİ", "SALI", "ÇARŞAMBA", "PERŞEMBE", "CUMA", "CUMARTESİ", "PAZAR"];
const SADE_YESIL = "#70ad47", SADE_TOPLAM = "#ffc000", SADE_GENEL = "#375623";
// Ekrandaki tablo gibi: Cumartesi açık, Pazar koyu turuncu (gün adı, tarih ve sayı hücreleri)
const SADE_CMT = "#fed7aa", SADE_PAZ = "#fb923c";
const sadeHaftaSonu = (ay, g) => (!kh.haftaSonuMu(ay, g) ? undefined : kh.haftaGunu(ay, g) === 5 ? SADE_CMT : SADE_PAZ);

// Çıktının altına yazılan satır notları: "33 S 5343: 07.11.2026 tarihinde başlamıştır", "33 S 5617 toplam yakıt: 49.720,32 ₺".
export function notlar(satirlar) {
  const sonuc = [];
  for (const s of satirlar) {
    const ad = String(s.arac.plaka || "").trim() || String(s.arac.ad || "").trim();
    if (s.not.trim()) sonuc.push(`${ad}: ${s.not.trim()}`);
    if (s.yakit > 0) sonuc.push(`${ad} toplam yakıt: ${tl(s.yakit)}`);
  }
  return sonuc;
}

export function kiralikPdf(ctx, { ay, yon, satirlar }) {
  if (!satirlar.length) throw new Error(YOK());
  if (kh.sadeMi(yon)) return sadePdf(ctx, { ay, satirlar });
  const b = ctx.belge, n = kh.gunSayisi(ay);
  ctx.ust(`${mb("kiralik_pdf_baslik")} — ${yon === "gider" ? mb("kiralik_gider") : mb("kiralik_gelir")}`, { donem: false });
  const gunler = Array.from({ length: n }, (_, i) => i + 1);
  const sutunlar = [{ b: "", g: 46, hiza: "sol" }, { b: "", g: 17 }, ...gunler.map(() => ({ b: "", g: 4.9 })), { b: "", g: 11 }, { b: "", g: 24 }, { b: "", g: 28, hiza: "sag" }];
  const baslikHucre = (m, arka = "#334155", renk = "#ffffff") => ({ m, arka, renk, kalin: true });
  const kutuArka = yon === "gider" ? "#dc2626" : "#548235";
  const genelKutu = () => b.tablo({
    boyut: 11, baslikYok: true, genislikMm: 70, hizala: "sag", sutunlar: [{ b: "", g: 70, hiza: "orta" }],
    satirlar: [[{ m: AYLIK_TOPLAM[yon], arka: kutuArka, renk: "#ffffff", kalin: true, boyut: 9 }], [{ m: tl(kh.ozet(satirlar).tutar), arka: kutuArka, renk: "#ffffff", kalin: true, boyut: 14 }]],
  });
  let kutuYerlesti = false;
  const tumGruplar = gruplar(satirlar);
  for (const [sira, { firma, satirlar: grup }] of tumGruplar.entries()) {
    b.baslik(tabloBasligi(ay, firma), 13);
    const baslikSatiri = [baslikHucre("TARİH / ARAÇ"), baslikHucre("PLAKA"), ...gunler.map((g) => (kh.haftaSonuMu(ay, g) ? baslikHucre(String(g), TURUNCU, "#0f172a") : baslikHucre(String(g)))),
      baslikHucre("SEFER"), baslikHucre("FİYAT"), baslikHucre(GEREKLI_SUTUN[yon])];
    const govde = grup.map((s) => [{ m: s.arac.ad || "", kalin: true, boyut: 6.5 }, s.arac.plaka || "-",
      ...gunler.map((g) => { const v = String(s.gunler[String(g)] || 0); return kh.haftaSonuMu(ay, g) ? { m: v, arka: TURUNCU } : v; }),
      { m: String(s.sefer), arka: "#dbeafe", kalin: true }, { m: kh.fiyatEtiketi(s.fiyat, s.kdv_orani, s.tevkifat), boyut: 6.5 }, { m: tl(s.tutar), arka: "#fed7aa", kalin: true, boyut: 8.5 }]);
    const o = kh.ozet(grup);
    b.tablo({
      boyut: 7, baslikYok: true, padXmm: 0.6, sutunlar, satirlar: [baslikSatiri, ...govde],
      toplam: ["TOPLAM", "", ...gunler.map(() => ""), String(o.sefer), "", tl(o.tutar)], toplamArka: "#e2e8f0",
    });
    if (o.kdv > 0) {
      // Son grupta genel toplam kutusu KDV özetiyle aynı satıra konur; ayrı satır olunca sayfayı taşırıp ikinci sayfaya düşüyordu
      const yanyana = sira === tumGruplar.length - 1;
      if (yanyana) b.kosulluSayfaSonu(24);
      const ustY = b.y;
      b.tablo({
        boyut: 8.5, baslikArka: "#334155", genislikMm: 160, hizala: "sol",
        sutunlar: [{ b: "Matrah", hiza: "sag" }, { b: "KDV", hiza: "sag" }, { b: "Tevkifat", hiza: "sag" }, { b: AYLIK_TOPLAM[yon], hiza: "sag" }],
        satirlar: [[tl(o.matrah), tl(o.kdv), tl(o.tevkifat), tl(o.tutar)]],
      });
      if (yanyana) {
        const altY = b.y;
        b.y = ustY;
        genelKutu();
        b.y = Math.max(b.y, altY);
        kutuYerlesti = true;
      }
    }
    for (const m of notlar(grup)) b.paragraf(m, { boyut: 9, renk: "#334155", sonrasi: 2 });
    b.bosluk(10);
  }
  if (!kutuYerlesti) genelKutu();
}

// Uygulamadaki hesapla() ile aynı adım adım yuvarlama.
const tutarFormulu = (sefer, fiyat, kdv, tev) => {
  const m = `ROUND(${sefer}*${fiyat},2)`, k = `ROUND(${m}*${kdv}/100,2)`;
  return `${m}+${k}-ROUND(${k}*${tev}/10,2)`;
};

export function kiralikXlsx(ctx, { ay, yon, satirlar }) {
  if (!satirlar.length) throw new Error(YOK());
  if (kh.sadeMi(yon)) return sadeXlsx({ ay, satirlar });
  const n = kh.gunSayisi(ay), m = matris(), birlestir = [], yukseklik = {};
  const cSefer = n + 3, cFiyat = n + 4, cKdv = n + 5, cTev = n + 6, cTutar = n + 7;
  const H = sutunHarfi;
  const kenar = { renk: "#7f7f7f" };
  let r = 1;
  const tutarHucreleri = [];
  for (const { firma, satirlar: grup } of gruplar(satirlar)) {
    birlestir.push([r, 1, r, cTutar]);
    yukseklik[r] = 26;
    yukseklik[r + 1] = 32;
    for (let c = 1; c <= cTutar; c++) m.koy(r, c, { v: c === 1 ? tabloBasligi(ay, firma) : "", b: true, boyut: 16, arka: "#92d050", hiza: "orta", kenar });
    r++;
    const basliklar = ["TARİH / ARAÇ", "PLAKA", ...Array.from({ length: n }, (_, i) => `${i + 1}\n${kh.GUNLER[kh.haftaGunu(ay, i + 1)]}`), "TOPLAM SEFER", "FİYAT (TL)", "KDV %", "TEVKİFAT (x/10)", GEREKLI_SUTUN[yon]];
    basliklar.forEach((v, i) => {
      const c = i + 1, gun = c - 2;
      const arka = c >= 3 && c <= n + 2 ? (kh.haftaSonuMu(ay, gun) ? "#ffc000" : undefined) : c === cSefer ? "#bdd7ee" : c === cTutar ? "#f4b183" : c >= cFiyat && c <= cTev ? "#fff2cc" : undefined;
      m.koy(r, c, { v, b: true, arka, hiza: "orta", sar: true, kenar, boyut: 10 });
    });
    r++;
    const ilk = r;
    for (const s of grup) {
      m.koy(r, 1, { v: s.arac.ad || "", b: true, kenar, sar: true });
      m.koy(r, 2, { v: s.arac.plaka || "-", kenar, hiza: "orta" });
      for (let g = 1; g <= n; g++) m.koy(r, g + 2, { v: s.gunler[String(g)] || 0, kenar, hiza: "orta", arka: kh.haftaSonuMu(ay, g) ? "#ffe699" : undefined });
      m.koy(r, cSefer, { v: s.sefer, f: `SUM(${H(3)}${r}:${H(n + 2)}${r})`, b: true, kenar, hiza: "orta" });
      m.koy(r, cFiyat, { v: s.fiyat, kenar, hiza: "orta", fmt: "#,##0.00" });
      m.koy(r, cKdv, { v: s.kdv_orani, kenar, hiza: "orta" });
      m.koy(r, cTev, { v: s.tevkifat, kenar, hiza: "orta" });
      m.koy(r, cTutar, { v: s.tutar, f: tutarFormulu(`${H(cSefer)}${r}`, `${H(cFiyat)}${r}`, `${H(cKdv)}${r}`, `${H(cTev)}${r}`), b: true, boyut: 12, kenar, hiza: "orta", fmt: '#,##0.00 "₺"' });
      r++;
    }
    const o = kh.ozet(grup);
    for (let c = 1; c <= cTutar; c++) m.koy(r, c, { v: "", kenar, arka: "#e2e8f0" });
    m.koy(r, 1, { v: "TOPLAM", b: true, kenar, arka: "#e2e8f0" });
    m.koy(r, cSefer, { v: o.sefer, f: `SUM(${H(cSefer)}${ilk}:${H(cSefer)}${r - 1})`, b: true, kenar, arka: "#e2e8f0", hiza: "orta" });
    m.koy(r, cTutar, { v: o.tutar, f: `SUM(${H(cTutar)}${ilk}:${H(cTutar)}${r - 1})`, b: true, boyut: 12, kenar, arka: "#e2e8f0", hiza: "orta", fmt: '#,##0.00 "₺"' });
    tutarHucreleri.push(`${H(cTutar)}${r}`);
    r++;
    for (const t of notlar(grup)) { m.koy(r, 1, { v: t, i: true }); r++; }
    r += 2;
  }
  // Excel'deki gibi sağ altta renkli genel toplam kutusu: gider kırmızı, gelir (hakediş) yeşil
  const kutuArka = yon === "gider" ? "#dc2626" : "#548235", kutu = (v, boyut, ek = {}) => ({ v, b: true, renk: "#ffffff", arka: kutuArka, hiza: "orta", boyut, ...ek });
  m.koy(r, cTutar - 1, kutu(AYLIK_TOPLAM[yon], 11));
  m.koy(r, cTutar, kutu("", 11));
  m.koy(r + 1, cTutar - 1, kutu(kh.ozet(satirlar).tutar, 14, { f: tutarHucreleri.join("+"), fmt: '#,##0.00 "₺"' }));
  m.koy(r + 1, cTutar, kutu("", 14));
  birlestir.push([r, cTutar - 1, r, cTutar], [r + 1, cTutar - 1, r + 1, cTutar]);
  yukseklik[r + 1] = 24;
  const s = m.satirlar();
  const genislik = [46, 14, ...Array.from({ length: n }, () => 4.6), 11, 14, 8, 11, 20];
  return [{ ad: `${kh.ayAdi(ay)} Puantaj`.slice(0, 31), satirlar: s, genislik, birlestir, yukseklik, dondur: 0 }];
}

// ── Sade puantaj (fiyatsız, yalnızca rakam): her firma/sayfa başlığı ayrı bir sayfa; satır toplamları ve genel toplam ──
function sadePdf(ctx, { ay, satirlar }) {
  const b = ctx.belge, n = kh.gunSayisi(ay);
  ctx.ust("", { donem: false });
  const gunler = Array.from({ length: n }, (_, i) => i + 1);
  const adG = 52, topG = 16, gunG = Math.min(7.5, (272 - adG - topG) / n), genis = adG + topG + gunG * n;
  const koyu = "#0f172a";
  const sutunlar = [{ b: "", g: adG, hiza: "sol" }, ...gunler.map(() => ({ b: "", g: gunG })), { b: "", g: topG }];
  const tumGruplar = gruplar(satirlar);
  for (const [sira, { firma, satirlar: grup }] of tumGruplar.entries()) {
    b.kosulluSayfaSonu(60);
    b.tablo({ boyut: 14, baslikYok: true, genislikMm: genis, hizala: "sol", sutunlar: [{ b: "", g: genis, hiza: "orta" }],
      satirlar: [[{ m: sadeBaslik(ay, firma), arka: SADE_YESIL, renk: koyu, kalin: true, boyut: 14 }]] });
    const gunAdi = (g) => ({ m: kh.GUNLER[kh.haftaGunu(ay, g)], kalin: true, boyut: 5.5, renk: koyu, arka: sadeHaftaSonu(ay, g) });
    const ust = [{ m: "ARAÇLAR", kalin: true, boyut: 10, renk: koyu }, ...gunler.map(gunAdi), { m: "TOPLAM", arka: SADE_TOPLAM, kalin: true, boyut: 8, renk: koyu }];
    const alt = ["", ...gunler.map((g) => ({ m: String(g), kalin: true, boyut: 6.5, arka: sadeHaftaSonu(ay, g) })), { m: "", arka: SADE_TOPLAM }];
    const govde = grup.map((s) => [{ m: s.arac.ad || "", kalin: true, boyut: 8 },
      ...gunler.map((g) => ({ m: String(s.gunler[String(g)] || 0), arka: sadeHaftaSonu(ay, g) })), { m: String(s.sefer), arka: SADE_TOPLAM, kalin: true, boyut: 9 }]);
    b.tablo({ boyut: 8, baslikYok: true, padXmm: 0.6, genislikMm: genis, hizala: "sol", sutunlar, satirlar: [ust, alt, ...govde] });
    b.bosluk(6);
    b.tablo({ boyut: 11, baslikYok: true, genislikMm: 60, hizala: "sag", sutunlar: [{ b: "", g: 60, hiza: "orta" }],
      satirlar: [[{ m: kh.buyuk(mb("kiralik_genel_toplam")), arka: SADE_GENEL, renk: "#ffffff", kalin: true, boyut: 9 }],
        [{ m: String(kh.ozet(grup).sefer), arka: SADE_GENEL, renk: "#ffffff", kalin: true, boyut: 14 }]] });
    if (sira < tumGruplar.length - 1) b.bosluk(14);
  }
}

function sadeXlsx({ ay, satirlar }) {
  const n = kh.gunSayisi(ay), H = sutunHarfi, kenar = { renk: "#000000", stil: "medium" };
  const cToplam = n + 2;
  return gruplar(satirlar).map(({ firma, satirlar: grup }) => {
    const m = matris(), birlestir = [[1, 1, 1, n + 1], [1, cToplam, 3, cToplam], [2, 1, 3, 1]];
    const yukseklik = { 1: 38, 2: 74, 3: 84 };
    for (let c = 1; c <= cToplam; c++) for (let r = 1; r <= 3; r++) m.koy(r, c, { v: "", kenar });
    m.koy(1, 1, { v: sadeBaslik(ay, firma), b: true, boyut: 20, arka: SADE_YESIL, hiza: "orta", kenar });
    for (let c = 2; c <= n + 1; c++) m.koy(1, c, { v: "", arka: SADE_YESIL, kenar });
    m.koy(1, cToplam, { v: "TOPLAM", b: true, boyut: 20, arka: SADE_TOPLAM, hiza: "orta", dondur: 90, kenar });
    m.koy(2, 1, { v: "ARAÇLAR", b: true, boyut: 22, hiza: "orta", kenar });
    for (let g = 1; g <= n; g++) {
      const arka = sadeHaftaSonu(ay, g);
      m.koy(2, g + 1, { v: GUN_ADLARI[kh.haftaGunu(ay, g)], b: true, boyut: 10, hiza: "orta", dondur: 90, kenar, arka });
      m.koy(3, g + 1, { v: sadeTarih(ay, g), boyut: 10, hiza: "orta", dondur: 90, kenar, arka });
    }
    let r = 4;
    const ilk = r;
    for (const s of grup) {
      m.koy(r, 1, { v: s.arac.ad || "", b: true, boyut: 11, kenar, sar: true, hiza: "orta" });
      for (let g = 1; g <= n; g++) m.koy(r, g + 1, { v: s.gunler[String(g)] || 0, boyut: 11, kenar, hiza: "orta", arka: sadeHaftaSonu(ay, g) });
      m.koy(r, cToplam, { v: s.sefer, f: `SUM(${H(2)}${r}:${H(n + 1)}${r})`, b: true, boyut: 18, arka: SADE_TOPLAM, kenar, hiza: "orta" });
      yukseklik[r] = 34;
      r++;
    }
    const toplam = kh.ozet(grup).sefer;
    r++;
    birlestir.push([r, cToplam - 3, r, cToplam - 1]);
    for (let c = cToplam - 3; c <= cToplam - 1; c++) m.koy(r, c, { v: c === cToplam - 3 ? kh.buyuk(mb("kiralik_genel_toplam")) : "", b: true, boyut: 14, renk: "#ffffff", arka: SADE_GENEL, hiza: "orta" });
    m.koy(r, cToplam, { v: toplam, f: `SUM(${H(cToplam)}${ilk}:${H(cToplam)}${r - 2})`, b: true, boyut: 20, renk: "#ffffff", arka: SADE_GENEL, hiza: "orta" });
    yukseklik[r] = 34;
    const genislik = [34, ...Array.from({ length: n }, () => 5.2), 11];
    return { ad: `${firma || "Puantaj"} ${kh.ayAdi(ay)}`.slice(0, 31), satirlar: m.satirlar(), genislik, birlestir, yukseklik, dondur: 0 };
  });
}
