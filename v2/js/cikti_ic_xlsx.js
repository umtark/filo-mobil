// İç Hizmetler Excel çıktısı: masaüstündeki ic_hizmet_excel_export (fatura_masaustu.py) ile BİREBİR aynı düzen, renk, kenarlık, satır yüksekliği,
// sütun genişliği, formül ve sayfa koruması. Masaüstünde değişiklik yapılırsa bu dosya da aynı şekilde güncellenmelidir.
import { matris, gg, toplamla } from "./cikti_yardim.js";
import { sayi } from "./bicim.js";
import { baslik as mb } from "./metin.js";

const YOK = "Dışa aktarılacak kayıt yok.";
const BOLUMLER = ["ÜRETİM", "GÜVENLİK", "IK", "BAKIM", "LOJİSTİK", "KALİTE", "CISG", "IT", "AGRO", "PROJE", "SATIN ALMA"];
const DEPT_RENK = ["808080", "AEAAAA", "ACB9CA", "F8CBAD", "FFD966", "C6E0B4", "C9C9C9", "A9D08E", "D9D9D9", "2E75B6", "FFFFFF"];
const MASRAF = { "ÜRETİM": "32010", "GÜVENLİK": "32230", IK: "32230", BAKIM: "32020", "LOJİSTİK": "32060", "KALİTE": "32040", CISG: "32030", IT: "32210", AGRO: "32130", PROJE: "", "SATIN ALMA": "32110" };
const PARA = '#,##0.00 "₺"';
const INCE = { renk: "666666" };   // normal_border
const p2 = (n) => String(n).padStart(2, "0");
const harf = (n) => { let s = ""; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
// Python str() uzunluğu (sütun genişliği hesabı masaüstüyle aynı kalsın): tam sayı değerler "400.0" yazılır.
const pyLen = (v) => (typeof v === "number" ? (Number.isInteger(v) ? String(v).length + 2 : String(v).length) : String(v).length);
const kod = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// Masaüstündeki _norm_aciklama + FAB kuralı: açıklama boşsa gidilen yerden MESAİ ÇIKIŞI / GELİŞİ üretilir; metin içindeki GELİŞ/ÇIKIŞ ifadesi düzeltilir.
function aciklamaXlsx(aciklama, yer) {
  let a = String(aciklama ?? "");
  if (!a.trim()) {
    const y = String(yer ?? "").toUpperCase().replace(/İ/g, "I").replace(/Ş/g, "S").replace(/Ğ/g, "G").replace(/Ü/g, "U").replace(/Ö/g, "O").replace(/Ç/g, "C");
    if (["FAB TARSUS", "FAB-TARSUS", "FAB MERSIN", "FAB-MERSIN"].some((k) => y.includes(k))) a = "MESAİ ÇIKIŞI";
    else if (["TARSUS FAB", "TARSUS-FAB", "MERSIN FAB", "MERSIN-FAB"].some((k) => y.includes(k))) a = "MESAİ GELİŞİ";
  }
  if (!a) return a;
  let u = a.replace(/i/g, "İ").replace(/ı/g, "I").toUpperCase();
  u = u.replace(/MESAI /g, "MESAİ ").replace(/MESAI/g, "MESAİ");
  if (/GEL[İI][ŞS]/.test(u)) u = u.replace(/(MESAİ\s+)?GEL[İI][ŞS][İI]?/g, "MESAİ GELİŞİ");
  if (/[ÇC][İI]K[İI][ŞS]/.test(u)) u = u.replace(/(MESAİ\s+)?[ÇC][İI]K[İI][ŞS][İI]?/g, "MESAİ ÇIKIŞI");
  return u;
}

// Masaüstündeki _route_sort: ADANA en sonda; sonra araç tipi (29 > 19 > diğer), bölge (MERSİN, TARSUS, ALAN), ad.
function guzergahAnahtari(yer) {
  const u = String(yer).toUpperCase();
  if (u.startsWith("ADANA")) return [99, 99, yer];
  const bolge = u.startsWith("ALAN") ? 3 : u.includes("TARSUS") ? 1 : 0;
  const tip = u.includes("29") ? 0 : u.includes("19") ? 1 : 2;
  return [tip, bolge, yer];
}
const guzergahSirala = (a, b) => { const x = guzergahAnahtari(a), y = guzergahAnahtari(b); return x[0] - y[0] || x[1] - y[1] || kod(x[2], y[2]); };

// Başlıktaki dönem (masaüstündeki _donem): seçilen aralık/ay; seçim yoksa ilk kaydın günü - son kaydın günü.ay.yıl.
function donemMetni(l, donem = {}) {
  const { bas, bit } = donem;
  if (bas && bit) {
    return bas.getMonth() === bit.getMonth() && bas.getFullYear() === bit.getFullYear()
      ? `${p2(bas.getDate())}-${p2(bit.getDate())}.${p2(bit.getMonth() + 1)}.${bit.getFullYear()}` : `${gg(bas)}-${gg(bit)}`;
  }
  if (donem.ay) {
    const y = Number(donem.ay.slice(0, 4)), a = Number(donem.ay.slice(5, 7));
    return `01-${p2(new Date(y, a, 0).getDate())}.${p2(a)}.${y}`;
  }
  const ilk = l[0].tarih, son = l[l.length - 1].tarih;
  return `${p2(ilk.getDate())}-${p2(son.getDate())}.${p2(son.getMonth() + 1)}.${son.getFullYear()}`;
}

const saatDk = (s) => { const p = String(s || "00:00").split(":"); return (parseInt(p[0], 10) || 0) * 60 + (parseInt(p[1], 10) || 0); };

export function icHizmetXlsx(ctx, liste, fiyatlar = []) {
  const l = liste.filter((r) => ctx.donem.icinde(r.tarih)).sort((a, b) => (a.tarih ? a.tarih.getTime() : 0) - (b.tarih ? b.tarih.getTime() : 0) || saatDk(a.saat) - saatDk(b.saat));
  if (!l.length) throw new Error(YOK);

  // ── Güzergah sütunları: fiyat listesindeki tüm güzergahlar (masaüstüyle aynı sıra) ──
  const fiyatHaritasi = new Map();
  for (const f of fiyatlar) if (String(f.guzergah ?? "").trim()) fiyatHaritasi.set(f.guzergah, sayi(f.birim_fiyat) || 0);
  const rotalar = [...fiyatHaritasi.keys()].sort(guzergahSirala);
  const R = rotalar.length;
  const TUTAR_C = 7 + R, GIRYER_C = TUTAR_C + 1, ACIKL_C = TUTAR_C + 2, FISNO_C = TUTAR_C + 3, KISIB_C = TUTAR_C + 4, DEPT_START = KISIB_C + 1;
  const N_DEPT = BOLUMLER.length, TOPLAM_SUTUN = DEPT_START + N_DEPT * 2 - 1;
  const VERI_BAS = 6, VERI_SON = VERI_BAS + l.length - 1, TOPLAM_ROW = VERI_SON + 1;
  const rotaSut = (j) => 7 + j;
  const yukseklik = { 1: 23.25, 2: 15.75, 3: 22, 4: 34.5, 5: 15 };
  const m = matris(), bir = [], genMax = {};

  // Hücre yazıcı (masaüstündeki _cell / _v / _top / _oz_cell / _yt_v): varsayılan beyaz zemin, siyah 9 punto Calibri, ortalı, ince kenar.
  const put = (r, c, { v = "", f, bg = "FFFFFF", fg = "000000", b = false, size = 9, hiza = "orta", sar = false, fmt, kenar = INCE, acik = false } = {}) => {
    m.koy(r, c, { v, ...(f ? { f } : {}), arka: `#${bg}`, renk: `#${fg}`, b, boyut: size, hiza, sar, ...(fmt ? { fmt } : {}), kenar, acik, yazi: "Calibri" });
    if (r <= TOPLAM_ROW) {   // sütun genişliği yalnızca TOPLAMLAR satırına kadar olan hücrelerden hesaplanır (masaüstüyle aynı)
      let u = f ? 10 : pyLen(v);
      if (sar) u = Math.min(u, 20);
      genMax[c] = Math.max(genMax[c] ?? 0, u);
    }
  };

  // ── Satır 1: bölüm adları (yalnızca ad sütununda, renkli) ──
  BOLUMLER.forEach((b, di) => { const c = DEPT_RENK[di]; put(1, DEPT_START + di * 2 + 1, { v: b, bg: c, fg: c === "2E75B6" ? "FFFFFF" : "000000", size: 8 }); });

  // ── Satır 3: sol başlık (birleşik) ve sağ "DEPARTMAN BÜTÇE PAYI" (birleşik) ──
  const donem = donemMetni(l, ctx.donem);
  const baslik = `${ctx.firma ? ctx.firma + "  |  " : ""}İÇ HİZMETLER  —  ${donem}`;
  bir.push([3, 1, 3, KISIB_C]);
  for (let c = 1; c <= KISIB_C; c++) put(3, c, { v: c === 1 ? baslik : "", b: c === 1, size: c === 1 ? 13 : 9, kenar: { renk: "666666", sol: c === 1, sag: c === KISIB_C } });
  bir.push([3, DEPT_START, 3, TOPLAM_SUTUN]);
  for (let c = DEPT_START; c <= TOPLAM_SUTUN; c++) put(3, c, { v: c === DEPT_START ? "DEPARTMAN BÜTÇE PAYI" : "", b: c === DEPT_START, size: 9, kenar: { renk: "666666", sol: c === DEPT_START, sag: c === TOPLAM_SUTUN } });

  // ── Satır 4: sütun başlıkları ──
  [[1, mb("ic_col_no")], [2, mb("tarih")], [3, mb("ic_col_saat")], [4, mb("plaka")], [5, mb("ic_col_personel")], [6, mb("ic_col_kisi")],
    [TUTAR_C, "TUTAR"], [GIRYER_C, "GİDİLEN YER"], [ACIKL_C, "AÇIKLAMA"], [FISNO_C, "FİŞ NO"], [KISIB_C, "KİŞİ BAŞI TUTAR"]]
    .forEach(([c, t]) => put(4, c, { v: t, b: true, sar: true }));
  rotalar.forEach((g, j) => put(4, rotaSut(j), { v: g, b: true, size: 8, sar: true }));
  BOLUMLER.forEach((b, di) => {
    const dc = DEPT_START + di * 2, c = DEPT_RENK[di], fg = c === "2E75B6" ? "FFFFFF" : "000000";
    put(4, dc, { v: "SAYI", bg: c, fg, b: true, size: 8 });
    put(4, dc + 1, { v: b, bg: c, fg, b: true, size: 8, sar: true });
  });

  // ── Satır 5: güzergah birim fiyatları ──
  rotalar.forEach((g, j) => { const f = fiyatHaritasi.get(g); put(5, rotaSut(j), { v: f || "", bg: "E6B8B7", b: true, fmt: PARA }); });
  for (const c of [1, 2, 3, 4, 5, 6, TUTAR_C, GIRYER_C, ACIKL_C, FISNO_C, KISIB_C]) put(5, c, {});
  BOLUMLER.forEach((_, di) => { const c = DEPT_RENK[di]; put(5, DEPT_START + di * 2, { bg: c }); put(5, DEPT_START + di * 2 + 1, { bg: c }); });

  // ── Veri satırları ──
  const rotaToplam = new Array(R).fill(0), rotaSefer = new Array(R).fill(0);
  const bolumSayi = new Array(N_DEPT).fill(0), bolumTutar = new Array(N_DEPT).fill(0);
  let kisiToplam = 0;
  l.forEach((s, sri) => {
    const dr = VERI_BAS + sri, zem = sri % 2 === 0 ? "FFFFFF" : "F2F2F2";
    yukseklik[dr] = 21.95;
    const tutar = Number(s.tutar) || 0, kisi = Math.round(Number(s.kisi)) || 1, bd = s.bolumDagilim || {};
    const gz = String(s.guzergah ?? "").trim(), rota = rotalar.indexOf(gz);
    kisiToplam += kisi;
    put(dr, 1, { v: sri + 1, bg: zem });
    put(dr, 2, { v: gg(s.tarih), bg: zem });
    put(dr, 3, { v: s.saat || "", bg: zem });
    put(dr, 4, { v: s.plaka || "", bg: zem });
    put(dr, 5, { v: s.personel || s.sofor || "", bg: zem, hiza: "sol", sar: true });
    put(dr, 6, { v: kisi, bg: zem });
    rotalar.forEach((_, j) => {
      if (j === rota) { put(dr, rotaSut(j), { v: tutar, bg: "E6B8B7", fmt: PARA }); rotaToplam[j] += tutar; if (tutar > 0) rotaSefer[j]++; }
      else put(dr, rotaSut(j), { v: "", bg: zem });
    });
    // TUTAR = güzergah sütunlarının toplamı. Güzergahı fiyat listesinde olmayan kayıtta tutar kaybolmasın diye değer olduğu gibi yazılır.
    if (R && rota >= 0) put(dr, TUTAR_C, { f: `SUM(${harf(rotaSut(0))}${dr}:${harf(rotaSut(R - 1))}${dr})`, v: tutar, bg: zem, fmt: PARA });
    else put(dr, TUTAR_C, { v: tutar, bg: zem, fmt: PARA });
    put(dr, GIRYER_C, { v: s.yer || "", bg: zem });
    put(dr, ACIKL_C, { v: aciklamaXlsx(s.aciklama, s.yer), bg: zem, hiza: "sol", sar: true });
    put(dr, FISNO_C, { v: s.fis || "", bg: zem });
    put(dr, KISIB_C, { f: `${harf(TUTAR_C)}${dr}/${harf(6)}${dr}`, v: tutar / kisi, bg: zem, fmt: PARA });
    BOLUMLER.forEach((b, di) => {
      const dc = DEPT_START + di * 2, c = DEPT_RENK[di], fg = c === "2E75B6" ? "FFFFFF" : "000000", bk = parseInt(bd[b] || 0, 10) || 0;
      put(dr, dc, { v: bk || "", bg: c, fg, acik: true });   // SAYI hücresi düzenlenebilir; tutar formülü otomatik hesaplar
      put(dr, dc + 1, { f: `IF(${harf(dc)}${dr}>0,${harf(dc)}${dr}*${harf(KISIB_C)}${dr},"")`, v: bk > 0 ? bk * (tutar / kisi) : "", bg: c, fg, fmt: "#,##0.00" });
      bolumSayi[di] += bk;
      if (bk > 0) bolumTutar[di] += bk * (tutar / kisi);
    });
  });

  // ── TOPLAMLAR satırı (kalın kenarlı) ──
  const tr = TOPLAM_ROW, KALIN = { renk: "555555", stil: "medium" };
  yukseklik[tr] = 20;
  bir.push([tr, 1, tr, 5]);
  for (let c = 1; c <= 5; c++) put(tr, c, { v: c === 1 ? "TOPLAMLAR :" : "", b: true, size: 11, kenar: { ...KALIN, sol: c === 1, sag: c === 5 } });
  const top = (c, o = {}) => put(tr, c, { b: true, size: 11, kenar: KALIN, ...o });
  top(6, { f: `SUM(${harf(6)}${VERI_BAS}:${harf(6)}${VERI_SON})`, v: kisiToplam });
  rotalar.forEach((_, j) => top(rotaSut(j), { f: `SUM(${harf(rotaSut(j))}${VERI_BAS}:${harf(rotaSut(j))}${VERI_SON})`, v: rotaToplam[j], fmt: PARA, bg: "AEAAAA" }));
  for (const c of [TUTAR_C, GIRYER_C, ACIKL_C, FISNO_C, KISIB_C]) top(c);
  BOLUMLER.forEach((_, di) => {
    const dc = DEPT_START + di * 2, tl = harf(dc + 1);
    top(dc);
    top(dc + 1, { f: `SUM(${tl}${VERI_BAS}:${tl}${VERI_SON})`, v: bolumTutar[di], fmt: "#,##0.00", bg: "70AD47" });
  });

  // ── Sütun genişlikleri (masaüstündeki otomatik hesap) ──
  const minW = { 1: 6, 2: 12, 3: 10, 4: 11, 5: 30, 6: 7, [TUTAR_C]: 12, [GIRYER_C]: 16, [ACIKL_C]: 16, [FISNO_C]: 8, [KISIB_C]: 12 };
  const sayiSutunu = (c) => BOLUMLER.some((_, di) => c === DEPT_START + di * 2);
  const genislik = Array.from({ length: TOPLAM_SUTUN }, (_, i) => {
    const c = i + 1;
    if (genMax[c] === undefined) return 9;
    return c === 1 || sayiSutunu(c) ? 6 : Math.max(minW[c] ?? 6, Math.min(genMax[c] + 2, 40));
  });

  // ── Özet: güzergah adları ve sefer sayıları (güzergah sütunlarının hizasında) ──
  yukseklik[tr + 1] = 28; yukseklik[tr + 2] = 22;
  rotalar.forEach((g, j) => {
    put(tr + 1, rotaSut(j), { v: g, b: true, size: 8, sar: true });
    const rl = harf(rotaSut(j));
    put(tr + 2, rotaSut(j), { f: `COUNTIF(${rl}${VERI_BAS}:${rl}${VERI_SON},">0")`, v: rotaSefer[j], bg: "70AD47", b: true, size: 10 });
  });

  // ── Özet tablo A: YER / SEFER / FİYAT / TUTAR (E sütunundan) ──
  const yBas = tr + 4;
  ["YER", "SEFER", "FİYAT", "TUTAR"].forEach((t, i) => put(yBas, 5 + i, { v: t, bg: "F2F2F2", b: true, sar: true }));
  let toplamTutarA = 0;
  rotalar.forEach((g, j) => {
    const r = yBas + 1 + j, rl = harf(rotaSut(j)), birim = fiyatHaritasi.get(g) || 0;
    put(r, 5, { v: g, bg: j % 2 === 0 ? "FFFFFF" : "F9F9F9" });
    put(r, 6, { f: `COUNTIF(${rl}${VERI_BAS}:${rl}${VERI_SON},">0")`, v: rotaSefer[j], bg: "92D050", b: true });
    put(r, 7, { v: birim, bg: "E6B8B7", fmt: PARA });
    put(r, 8, { f: `F${r}*G${r}`, v: rotaSefer[j] * birim, fmt: PARA });
    toplamTutarA += rotaSefer[j] * birim;
  });
  const yTop = yBas + 1 + R;
  put(yTop, 5, { v: "TOPLAM", bg: "F2F2F2", b: true });
  put(yTop, 6, { bg: "F2F2F2" });
  put(yTop, 7, { bg: "F2F2F2" });
  put(yTop, 8, R ? { f: `SUM(H${yBas + 1}:H${yBas + R})`, v: toplamTutarA, fmt: PARA, bg: "70AD47", fg: "FFFFFF", b: true, size: 11 } : { v: 0, fmt: PARA, bg: "70AD47", fg: "FFFFFF", b: true, size: 11 });

  // ── Özet tablo B: departman bazlı ──
  const dRow = yTop + 2;
  [["DEPARTMAN", 5], ["TUTAR", 6], ["MASRAF MERKEZİ", 7]].forEach(([t, c]) => put(dRow, c, { v: t, bg: "F2F2F2", b: true, sar: true }));
  BOLUMLER.forEach((b, di) => {
    const r = dRow + 1 + di, zem = di % 2 === 0 ? "FFFFFF" : "F2F2F2";
    put(r, 5, { v: b, bg: zem });
    put(r, 6, { f: `${harf(DEPT_START + di * 2 + 1)}${TOPLAM_ROW}`, v: bolumTutar[di], bg: "70AD47", fmt: PARA });
    put(r, 7, { v: MASRAF[b] || "", bg: zem });
  });
  const dTop = dRow + 1 + N_DEPT;
  put(dTop, 5, { v: "TOPLAMLAR", bg: "F2F2F2", b: true, size: 11 });
  put(dTop, 6, { f: `SUM(${BOLUMLER.map((_, di) => { const t = harf(DEPT_START + di * 2 + 1); return `${t}${VERI_BAS}:${t}${VERI_SON}`; }).join(",")})`, v: toplamla(bolumTutar, (x) => x), bg: "F2F2F2", b: true, size: 11, fmt: PARA });
  put(dTop, 7, { bg: "F2F2F2" });

  return [{ ad: "İç Hizmetler", satirlar: m.satirlar(), birlestir: bir, genislik, dondur: VERI_BAS - 1, sekmeRenk: "#0E9B9B", koruma: true, yukseklik }];
}
