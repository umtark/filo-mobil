// Puantajlar (masaüstündeki "Puantajlar" sayfasının aynısı; eski adı Kiralık Araçlar): Gider (bizim ödediklerimiz) ve Gelir (bize ödenenler) puantajı, ay ay günlük sefer girişi,
// fiyat / KDV / tevkifat ile ay tutarı, ödeme planı, PDF ve Excel. Üçüncü sekme "Puantaj" fiyatsızdır: yalnızca günlük rakamlar girilir, satır ve genel toplam çıktı alınır
// (örn. Havalimanı puantajı). Hesap kuralları kiralik_hesap.js'dedir; kayıtlar masaüstüyle aynı tablolardadır.
import { h, ikon, kart, satir, bosDurum, panelAc, detayAc, detayYenile, geri, kokuYenile, toast, segment } from "../ui.js";
import * as veri from "../veri.js";
import { formAc, onayAc, ekleDugmesi, islemDugmeleri } from "../form.js";
import { ciktiDugmeleri } from "../cikti.js";
import { kiralikPdf, kiralikXlsx, gruplar, sadeBaslik } from "../cikti_kiralik.js";
import * as kh from "../kiralik_hesap.js";
import { degisimOzeti } from "../degisiklik.js";
import { paraKesin, sayi, sayiYaz } from "../bicim.js";
import { baslik as mb, etiket as me, duz, doldur } from "../metin.js";

export const durum = { ay: kh.bugunAy(), secim: "", gorunum: typeof window !== "undefined" && window.innerWidth < 700 ? "kart" : "tablo" };

const BOYAMA = [0, 1, 2, 3];
const BOYAMA_SADE = [0, 1, 2, 3];
let boyama = 1;   // gün hücresine dokununca yazılan sefer sayısı
// Sade puantajda "sefer" yerine düz "toplam" denir (fiyat ve tutar yoktur).
const birimEtiketi = (sade) => (sade ? me("kiralik_toplam") : me("kiralik_col_sefer"));

// ── Bekleyen yazımlar ───────────────────────────────────────────────────────
// Gün girişleri ekranda anında görünür, kısa bir bekleyişten sonra (aynı aracın birkaç gününü art arda girerken tek istek) kaydedilir. Bekleyenler ekran yeniden
// çizilse bile korunur ve gösterilen verinin üzerine uygulanır.
const bekleyen = new Map();   // puantaj kimliği -> { arac, ay, indeks, gunler: Map(gün -> sefer), alanlar }
const yazilan = new Map();    // kaydedilmekte olanlar: yazım sürerken ekran yeniden çizilirse rakamlar eskiye dönmesin
let zamanlayici = null;
let yazim = Promise.resolve();

const bekleyeniUygula = (p, b) => {
  const gunler = { ...(p.gunler || {}) };
  for (const [g, d] of b.gunler) { if (d > 0) gunler[g] = d; else delete gunler[g]; }
  return { ...p, ...(b.alanlar || {}), gunler: kh.gunleriTemizle(gunler, b.ay) };
};

function bekleyenleriGoster(araclar, indeks) {
  for (const b of [...yazilan.values(), ...bekleyen.values()]) {
    const arac = araclar.find((a) => a.id === b.arac.id) || b.arac;
    (indeks[arac.id] ||= {})[b.ay] = bekleyeniUygula(kh.puantajHazirla(arac, indeks, b.ay), b);
  }
}

function planla(arac, ay, indeks, degisiklik) {
  const id = kh.puantajId(arac.id, ay);
  const b = bekleyen.get(id) || { arac, ay, gunler: new Map(), alanlar: null };
  b.indeks = indeks;
  degisiklik(b);
  bekleyen.set(id, b);
  clearTimeout(zamanlayici);
  zamanlayici = setTimeout(bosalt, 800);
}

export function bosalt() {
  clearTimeout(zamanlayici);
  yazim = yazim.then(async () => {
    const isler = [...bekleyen.entries()];
    bekleyen.clear();
    let yazildi = false;
    for (const [id, b] of isler) {
      yazilan.set(id, b);
      try {
        let degisim = "";
        await veri.kiralikPuantajYaz(b.arac, b.ay, b.indeks, (p) => { const yeni = bekleyeniUygula(p, b); degisim = degisimOzeti(p, yeni); return yeni; });
        yazildi = true;
        // Gün girişleri tek tek değil, kaydedilen puantaj başına tek bildirim olarak gider
        if (degisim) veri.sahibeBildir("Kiralık Araç", `${[b.arac.ad, b.arac.firma].filter(Boolean).join(" · ")} puantajını güncelledi (${kh.ayAdi(b.ay)}): ${degisim}`.slice(0, 295), `kiralik_araclar/${b.arac.id}`);
      } catch (e) {
        toast(e.message, "hata");
        if (!bekleyen.has(id)) bekleyen.set(id, b);   // yeniden denenebilsin (bir sonraki girişte ya da elle)
      } finally {
        yazilan.delete(id);
      }
    }
    if (yazildi) kokuYenile();   // alttaki liste güncel tutarı göstersin
  });
  return yazim;
}
document.addEventListener("visibilitychange", () => { if (document.hidden && bekleyen.size) bosalt(); });

async function yukle() {
  const [araclar, puantajlar] = await Promise.all([veri.kiralikAraclar(), veri.kiralikPuantaj()]);
  const indeks = kh.indeksle(puantajlar);
  bekleyenleriGoster(araclar, indeks);
  return { araclar, indeks };
}

// ── Ay ve firma seçimi ──────────────────────────────────────────────────────
function aySecici() {
  const git = (n) => { durum.ay = kh.ayEkle(durum.ay, n); kokuYenile(); };
  return h("div", { class: "ay-cubugu" },
    h("button", { class: "ikon-dugme", type: "button", "aria-label": "Önceki ay", onclick: () => git(-1) }, ikon("geri")),
    h("button", { class: "ay-adi", type: "button", "aria-label": "Ay ve yıl seç", onclick: ayPaneli }, kh.ayAdi(durum.ay)),
    h("button", { class: "ikon-dugme", type: "button", "aria-label": "Sonraki ay", onclick: () => git(1) }, ikon("sag")));
}

// Herhangi bir ay ve yıl seçilebilir (sınır yok).
function ayPaneli() {
  const ay = h("select", { class: "girdi", "aria-label": "Ay" }, Array.from({ length: 12 }, (_, i) => h("option", { value: String(i + 1) }, kh.ayAdi(`2000-${String(i + 1).padStart(2, "0")}`).split(" ")[0])));
  ay.value = String(Number(durum.ay.slice(5, 7)));
  const yil = h("input", { class: "girdi", type: "text", inputmode: "numeric", maxlength: "4", "aria-label": "Yıl", value: durum.ay.slice(0, 4) });
  const hata = h("p", { class: "hata-metin", role: "alert", hidden: true });
  const panel = panelAc("Ay seç", h("div", { class: "form" }, h("div", { class: "iki-sutun" }, ay, yil), hata,
    h("button", { class: "dugme birincil genis", type: "button", onclick: () => {
      if (!/^\d{4}$/.test(yil.value.trim()) || Number(yil.value) < 1) { hata.textContent = "Yılı dört haneli yazın."; hata.hidden = false; return; }
      durum.ay = `${yil.value.trim()}-${ay.value.padStart(2, "0")}`;
      panel.kapat();
      kokuYenile();
    } }, "Göster")));
}

function puantajSecici(liste, secili, yaz, araclar) {
  const secim = h("select", { class: "girdi", onchange: (e) => { durum.secim = e.target.value; kokuYenile(); } },
    liste.map((p) => h("option", { value: p.anahtar }, p.ad)));
  secim.value = secili.anahtar;
  const satirVar = araclar.some((a) => a.yon === secili.yon && String(a.firma || "") === secili.firma);
  return h("div", { class: "puantaj-secim" },
    h("label", { class: "alan" }, h("span", {}, "Puantaj seçiniz"), secim),
    yaz && h("div", { class: "puantaj-islem" },
      satirVar && h("button", { class: "dugme ikincil", type: "button", onclick: () => puantajAdiPaneli(secili, araclar) }, "Adı düzenle"),
      h("button", { class: "dugme ikincil", type: "button", onclick: () => yeniPuantajPaneli(araclar) }, ikon("arti", 18), "Yeni puantaj")));
}

// Puantajın adı, satırlarının "firma" alanıdır: adı değiştirmek o puantajın tüm satırlarını yeni ada taşır.
function puantajAdiPaneli(secili, araclar) {
  const satirlar = araclar.filter((a) => a.yon === secili.yon && String(a.firma || "") === secili.firma);
  const ad = h("input", { class: "girdi", type: "text", maxlength: "60", autocomplete: "off", "aria-label": "Puantaj adı", value: secili.firma });
  const hata = h("p", { class: "hata-metin", role: "alert", hidden: true });
  const kaydet = h("button", { class: "dugme birincil genis", type: "submit" }, "Kaydet");
  const panel = panelAc("Puantaj adını düzenle", h("form", { class: "form", onsubmit: async (e) => {
    e.preventDefault();
    const yeni = ad.value.trim();
    if (!yeni) { hata.textContent = "Puantaj adını yazın."; hata.hidden = false; return; }
    if (yeni === secili.firma) { panel.kapat(); return; }
    if (kh.puantajlar(araclar).some((p) => p.yon === secili.yon && p.anahtar !== secili.anahtar && kh.buyuk(p.firma) === kh.buyuk(yeni))) { hata.textContent = "Bu adla başka bir puantaj var."; hata.hidden = false; return; }
    kaydet.disabled = true;
    try {
      for (const a of satirlar) await veri.kayitKaydet(kh.ARAC_TABLOSU, a.id, (v) => ({ ...v, firma: yeni }), { bildirimsiz: true });
      veri.sahibeBildir("Kiralık Araç", `${secili.ad} puantajının adını "${yeni}" yaptı`.slice(0, 295), "");
      durum.secim = kh.puantajAnahtari(secili.yon, yeni);
      panel.kapat();
      toast("Puantaj adı güncellendi", "basari");
      await detayYenile({ kok: true });
    } catch (err) { hata.textContent = err.message; hata.hidden = false; kaydet.disabled = false; }
  } }, h("label", { class: "alan" }, h("span", {}, "Puantaj adı"), ad), hata, kaydet));
}

const TURLER = [["gider", "Gider (ödediklerimiz)"], ["gelir", "Gelir (bize ödenenler)"], ["tablo", "Tablo (ödeme takibi yok)"], ["puantaj", "Sadece rakam"]];

// Yeni puantaj: ad ve tür seçilir, ardından ilk satırı eklenir (puantaj, satırları olunca üst başlıkta görünür).
function yeniPuantajPaneli(araclar) {
  let tur = "gider";
  const ad = h("input", { class: "girdi", type: "text", maxlength: "60", autocomplete: "off", "aria-label": "Puantaj adı", placeholder: "Puantaj adı" });
  const hata = h("p", { class: "hata-metin", role: "alert", hidden: true });
  const turSec = h("select", { class: "girdi", "aria-label": "Puantaj türü", onchange: (e) => { tur = e.target.value; turIpucu.textContent = ipucuYaz(); } },
    TURLER.map(([k, ad]) => h("option", { value: k }, ad)));
  turSec.value = tur;
  const ipucuYaz = () => (tur === "puantaj" ? "Fiyatsızdır: yalnızca günlük rakamlar girilir, satır ve genel toplam çıktı alınır." : tur === "tablo" ? "Fiyatlı tablodur (sefer, fiyat, tutar, toplam); ödeme/tahsilat takibi ve planı yoktur, rakamlar sunum içindir." : "Fiyat, KDV ve tevkifata göre ay tutarı hesaplanır.");
  const turIpucu = h("p", { class: "ipucu" }, ipucuYaz());
  const turAlani = h("label", { class: "alan" }, h("span", {}, "Puantaj türü"), turSec, turIpucu);
  const panel = panelAc("Yeni puantaj", h("form", { class: "form", onsubmit: (e) => {
    e.preventDefault();
    const firma = ad.value.trim();
    if (!firma) { hata.textContent = "Puantaj adını yazın."; hata.hidden = false; return; }
    const yon = tur === "tablo" ? "gelir" : tur;
    const var_ = kh.puantajlar(araclar).find((p) => p.yon === yon && kh.buyuk(p.firma) === kh.buyuk(firma));
    panel.kapat();
    if (var_) { durum.secim = var_.anahtar; toast("Bu puantaj zaten var", ""); kokuYenile(); return; }
    durum.secim = kh.puantajAnahtari(yon, firma);
    aracFormu(null, yon, araclar, false, { firma, odeme_takibi: tur !== "tablo" });
  } }, h("label", { class: "alan" }, h("span", {}, "Puantaj adı"), ad), turAlani, hata, h("button", { class: "dugme birincil genis", type: "submit" }, "Devam: ilk satırı ekle")), { odak: false });
}

// Satır adına / fiyata dokununca aracın ayrıntısı açılır: o ayın fiyatı, KDV, tevkifat, yakıt ve not buradan güncellenir.
const aracAc = (arac) => detayAc(arac.ad, () => detay(arac.id));

// ── Ana ekran: seçili puantaj ───────────────────────────────────────────────
export async function ciz() {
  const { araclar, indeks } = await yukle();
  const yaz = veri.yazabilir("kiralik");
  const liste = kh.puantajlar(araclar);
  const secili = liste.find((p) => p.anahtar === durum.secim) || liste[0];
  const { yon, firma } = secili;
  const sade = kh.sadeMi(yon);
  const satirlar = kh.liste(araclar, indeks, yon, durum.ay, firma);
  const o = kh.ozet(satirlar);
  const etiket = !secili.takip ? "Toplam tutar" : yon === "gider" ? me("kiralik_ozet_odenecek") : me("kiralik_ozet_tahsilat");
  const bilgi = (e, d, ton = "") => h("div", { class: "bilgi" }, h("span", { class: "bilgi-etiket" }, e), h("span", { class: "bilgi-deger " + ton }, d));

  const ozet = sade
    ? kart(h("p", { class: "kart-etiket" }, `${me("kiralik_genel_toplam")} (${kh.ayAdi(durum.ay)})`), h("p", { class: "buyuk-sayi" }, sayiYaz(o.sefer)), h("p", { class: "soluk" }, `${satirlar.length} satır`))
    : kart(
      h("p", { class: "kart-etiket" }, `${etiket} (${kh.ayAdi(durum.ay)})`),
      h("p", { class: "buyuk-sayi" }, paraKesin(o.tutar)),
      h("p", { class: "soluk" }, `${satirlar.length} kayıt · ${sayiYaz(o.sefer)} ${me("kiralik_col_sefer").toLocaleLowerCase("tr")}`),
      o.kdv > 0 && bilgi("Matrah", paraKesin(o.matrah)), o.kdv > 0 && bilgi("KDV", paraKesin(o.kdv)), o.tevkifat > 0 && bilgi(me("kiralik_tevkifat"), paraKesin(o.tevkifat), "kehribar"));

  const kayitlar = satirlar.length
    ? kart(h("div", { class: "liste liste-sakin" }, satirlar.map((s) => satir({
      baslik: s.arac.ad + (s.arac.aktif === false ? " (pasif)" : ""),
      alt: sade ? [s.arac.firma].filter(Boolean).join(" · ") : [s.arac.plaka, kh.fiyatEtiketi(s.fiyat, s.kdv_orani, s.tevkifat), kh.takipMi(s.arac) && `Ödeme: ${kh.ayAdi(s.odemeAy)}`].filter(Boolean).join(" · "),
      sag: sade ? sayiYaz(s.sefer) : paraKesin(s.tutar), sagAlt: sade ? "" : `${sayiYaz(s.sefer)} ${me("kiralik_col_sefer").toLocaleLowerCase("tr")}`,
      onclick: () => detayAc(s.arac.ad, () => detay(s.arac.id)), kayit: `kiralik_araclar/${s.arac.id}`,
    }))))
    : bosDurum(satirlar.length === 0 && araclar.some((a) => a.yon === yon && String(a.firma || "") === firma) ? "Bu ay için gösterilecek kayıt yok." : sade ? me("kiralik_sade_bos") : "Henüz kiralık araç eklenmemiş.");

  return h("div", { class: "sayfa" },
    puantajSecici(liste, secili, yaz, araclar),
    aySecici(),
    ozet,
    segment([["kart", "Kartlar"], ["tablo", "Tablo"], ["liste", "Liste"]], durum.gorunum, (k) => { durum.gorunum = k; kokuYenile(); }),
    yaz && ekleDugmesi(duz("kiralik_btn_ekle"), () => aracFormu(null, yon, araclar, false, { firma, odeme_takibi: secili.takip })),
    h("div", { class: "cikti-grup" },
      ciktiDugmeleri({ dosya: `kiralik_${yon}_${durum.ay}`, pdf: { ad: duz("kiralik_btn_pdf"), yatay: true, altSol: mb("kiralik_pdf_baslik"), uret: (c) => kiralikPdf(c, { ay: durum.ay, yon, satirlar }) } }),
      ciktiDugmeleri({ dosya: `kiralik_${yon}_${durum.ay}`, xlsx: { ad: duz("kiralik_btn_xlsx"), uret: (c) => kiralikXlsx(c, { ay: durum.ay, yon, satirlar }) } }),
      !sade && secili.takip && h("button", { class: "dugme ikincil kucuk", type: "button", onclick: () => planPaneli(yon, araclar, indeks) }, ikon("takvim", 18), duz(yon === "gider" ? "kiralik_plan_gider" : "kiralik_plan_gelir"))),
    durum.gorunum === "liste" || !satirlar.length ? kayitlar : sade ? sadeGruplar(satirlar, indeks, yaz, durum.gorunum) : durum.gorunum === "kart" ? puantajKartlari(satirlar, indeks, yon, yaz) : puantajTablosu(satirlar, indeks, yon, yaz));
}

// ── Ödeme / tahsilat planı ──────────────────────────────────────────────────
function planPaneli(yon, araclar, indeks) {
  let ay = kh.bugunAy();
  const kok = h("div", { class: "form" });
  const ciz = () => {
    const plan = kh.odemePlani(araclar, indeks, yon, ay);
    const toplam = kh.ozet(plan).tutar;
    kok.replaceChildren(
      h("div", { class: "ay-cubugu" },
        h("button", { class: "ikon-dugme", type: "button", "aria-label": "Önceki ay", onclick: () => { ay = kh.ayEkle(ay, -1); ciz(); } }, ikon("geri")),
        h("strong", {}, kh.ayAdi(ay)),
        h("button", { class: "ikon-dugme", type: "button", "aria-label": "Sonraki ay", onclick: () => { ay = kh.ayEkle(ay, 1); ciz(); } }, ikon("sag"))),
      h("p", { class: "soluk" }, yon === "gider" ? mb("kiralik_plan_ay") : mb("kiralik_plan_ay_gelir")),
      plan.length
        ? kart(h("div", { class: "liste liste-sakin" }, plan.map((s) => satir({ baslik: s.arac.ad, alt: [s.arac.plaka, `${kh.ayAdi(s.ay)} ${mb("kiralik_puantaj_ayi").toLocaleLowerCase("tr")}`, `${sayiYaz(s.sefer)} ${me("kiralik_col_sefer").toLocaleLowerCase("tr")}`].filter(Boolean).join(" · "), sag: paraKesin(s.tutar) }))))
        : bosDurum("Bu ay için ödeme/tahsilat yok."),
      h("p", { class: "buyuk-sayi baslik" }, paraKesin(toplam)),
      h("p", { class: "soluk" }, `${plan.length} kayıt · ${yon === "gider" ? me("kiralik_ozet_odenecek") : me("kiralik_ozet_tahsilat")}`));
  };
  ciz();
  panelAc(duz(yon === "gider" ? "kiralik_plan_gider" : "kiralik_plan_gelir"), kok);
}

// ── Araç detayı: günlük puantaj ─────────────────────────────────────────────
// Günlere dokununca yazılacak sefer sayısını seçtiren çipler (detay ve tablo görünümü ortak kullanır).
function boyamaSecici(sade = false) {
  const liste = sade ? BOYAMA_SADE : BOYAMA;
  const secenekler = h("div", { class: "cipler cipler-sar", role: "group", "aria-label": mb("kiralik_gunluk_sefer").replace(/:$/, "") });
  const secenekCiz = () => {
    const ozel = !liste.includes(boyama);
    secenekler.replaceChildren(...liste.map((d) => h("button", { class: "cip" + (d === boyama ? " secili" : ""), type: "button", "aria-pressed": String(d === boyama), onclick: () => { boyama = d; secenekCiz(); } }, String(d))),
      h("button", { class: "cip" + (ozel ? " secili" : ""), type: "button", "aria-pressed": String(ozel), onclick: ozelSefer }, ozel ? sayiYaz(boyama) : "Diğer…"));
  };
  function ozelSefer() {
    const g = h("input", { class: "girdi", type: "text", inputmode: "decimal", "aria-label": mb("kiralik_sefer_sayisi"), value: liste.includes(boyama) ? "" : sayiYaz(boyama) });
    const panel = panelAc(mb("kiralik_sefer_sayisi"), h("form", { class: "form", onsubmit: (e) => { e.preventDefault(); boyama = Math.max(0, sayi(g.value)); panel.kapat(); secenekCiz(); } },
      h("label", { class: "alan" }, h("span", {}, mb("kiralik_gunluk_sefer")), g), h("button", { class: "dugme birincil genis", type: "submit" }, "Tamam")));
  }
  secenekCiz();
  return secenekler;
}

// Gün hücresine basılı tutunca küçük bir sayı seçici açılır: üstteki rakam seçiciye dönmeden o güne istenen sayı yazılır.
function sayiPaneli(baslik, mevcut, uygula) {
  const girdi = h("input", { class: "girdi", type: "text", inputmode: "decimal", "aria-label": mb("kiralik_sefer_sayisi"), value: BOYAMA.includes(mevcut) ? "" : sayiYaz(mevcut) });
  const sec = (d) => { panel.kapat(); uygula(d); };
  const panel = panelAc(baslik, h("div", { class: "form" },
    h("div", { class: "cipler cipler-sar", role: "group" }, BOYAMA.map((d) => h("button", { class: "cip" + (d === mevcut ? " secili" : ""), type: "button", onclick: () => sec(d) }, String(d)))),
    h("form", { class: "form", onsubmit: (e) => { e.preventDefault(); sec(Math.max(0, sayi(girdi.value))); } },
      h("label", { class: "alan" }, h("span", {}, "Diğer"), girdi), h("button", { class: "dugme birincil genis", type: "submit" }, "Tamam"))), { odak: false });
}

function basiliTut(dugme, uzun) {
  let zaman = null, baslangic = null, tetiklendi = false;
  const iptal = () => { clearTimeout(zaman); zaman = null; };
  dugme.addEventListener("pointerdown", (e) => {
    tetiklendi = false;
    baslangic = { x: e.clientX, y: e.clientY };
    iptal();
    zaman = setTimeout(() => { zaman = null; tetiklendi = true; if (navigator.vibrate) navigator.vibrate(15); uzun(); }, 450);
  });
  dugme.addEventListener("pointermove", (e) => { if (baslangic && Math.hypot(e.clientX - baslangic.x, e.clientY - baslangic.y) > 10) iptal(); });
  for (const o of ["pointerup", "pointercancel", "pointerleave"]) dugme.addEventListener(o, iptal);
  dugme.addEventListener("contextmenu", (e) => e.preventDefault());
  dugme.addEventListener("click", (e) => { if (tetiklendi) { e.preventDefault(); e.stopImmediatePropagation(); tetiklendi = false; } }, true);
}

// Cumartesi açık, Pazar koyu ton (stil.css: .hafta-sonu.cmt / .hafta-sonu.paz)
const haftaSonuSinifi = (ay, g) => (!kh.haftaSonuMu(ay, g) ? "" : kh.haftaGunu(ay, g) === 5 ? " hafta-sonu cmt" : " hafta-sonu paz");

// ── Aylık puantaj tablosu (masaüstü / Excel düzeni): satır = araç, sütun = gün; boş şema her ay araçlardan kurulur ──
let tabloKaydirma = 0;   // yazım sonrası ekran yeniden çizilse de tablo kaldığı yerde dursun

function puantajTablosu(satirlar, indeks, yon, yaz, ek = {}) {
  const ay = durum.ay, n = kh.gunSayisi(ay), sade = kh.sadeMi(yon);
  const takip = satirlar.some((s) => kh.takipMi(s.arac));
  const toplamAd = kh.buyuk(sade ? me("kiralik_genel_toplam") : !takip ? "Toplam tutar" : yon === "gider" ? me("kiralik_ozet_odenecek") : me("kiralik_ozet_tahsilat"));
  const satirRefleri = [];
  const toplamSefer = h("td", { class: "kt-sefer" }), toplamTutar = h("td", { class: "kt-tutar", colspan: "2" });
  const toplamlariYaz = () => {
    const o = kh.ozet(satirRefleri.map((r) => kh.satir(r.arac, indeks, ay)));
    toplamSefer.textContent = sayiYaz(o.sefer);
    toplamTutar.textContent = paraKesin(o.tutar);
  };
  const satirYaz = (r) => {
    const s = kh.satir(r.arac, indeks, ay);
    for (const [g, dugme] of r.gunler) { const v = Number(s.gunler[String(g)] || 0); dugme.textContent = sayiYaz(v); dugme.classList.toggle("dolu", v > 0); dugme.setAttribute("aria-label", `${r.arac.ad}, ${g} ${kh.ayAdi(ay)}: ${sayiYaz(v)} ${birimEtiketi(sade).toLocaleLowerCase("tr")}`); }
    r.sefer.textContent = sayiYaz(s.sefer);
    if (sade) return;
    r.fiyat.textContent = kh.fiyatEtiketi(s.fiyat, s.kdv_orani, s.tevkifat);
    r.tutar.textContent = paraKesin(s.tutar);
  };
  const gunYaz = (r, g, belli) => {
    const mevcut = Number(kh.satir(r.arac, indeks, ay).gunler[String(g)] || 0), deger = belli ?? (mevcut === boyama ? 0 : boyama);
    const p = kh.puantajHazirla(r.arac, indeks, ay);
    if (deger > 0) p.gunler[String(g)] = deger; else delete p.gunler[String(g)];
    (indeks[r.arac.id] ||= {})[ay] = p;
    planla(r.arac, ay, indeks, (b) => b.gunler.set(String(g), deger));
    satirYaz(r);
    toplamlariYaz();
  };
  const gunSec = (r, g) => sayiPaneli(`${r.arac.ad} · ${g} ${kh.ayAdi(ay)}`, Number(kh.satir(r.arac, indeks, ay).gunler[String(g)] || 0), (d) => gunYaz(r, g, d));

  const baslikSatiri = h("tr", {}, h("th", { class: "kt-ad" }, sade ? "ARAÇLAR" : me("kiralik_col_arac")), !sade && h("th", {}, mb("kiralik_plaka_kisa") || "Plaka"),
    Array.from({ length: n }, (_, i) => h("th", { class: "kt-gun" + haftaSonuSinifi(ay, i + 1) }, h("span", {}, String(i + 1)), h("small", {}, kh.GUNLER[kh.haftaGunu(ay, i + 1)]))),
    h("th", { class: "kt-sefer" }, kh.buyuk(birimEtiketi(sade))), !sade && h("th", {}, me("kiralik_col_fiyat")), !sade && h("th", { class: "kt-tutar" }, yon === "gider" ? me("kiralik_col_tutar_gider") : me("kiralik_col_tutar")));

  const govde = satirlar.map((s) => {
    const r = { arac: s.arac, gunler: new Map(), sefer: h("td", { class: "kt-sefer" }), fiyat: h("td", { class: "kt-fiyat tikla", title: "Fiyatı düzenle", onclick: () => aracAc(s.arac) }), tutar: h("td", { class: "kt-tutar" }) };
    satirRefleri.push(r);
    const tr = h("tr", {}, h("th", { class: "kt-ad tikla", scope: "row", title: "Fiyat ve ayar", onclick: () => aracAc(s.arac) }, s.arac.ad + (s.arac.aktif === false ? " (pasif)" : "")), !sade && h("td", { class: "kt-plaka" }, s.arac.plaka || "-"),
      Array.from({ length: n }, (_, i) => {
        const g = i + 1, dugme = h("button", { class: "kt-hucre", type: "button", disabled: !yaz, onclick: () => gunYaz(r, g) }, "0");
        if (yaz) basiliTut(dugme, () => gunSec(r, g));
        r.gunler.set(g, dugme);
        return h("td", { class: "kt-gun" + haftaSonuSinifi(ay, g) }, dugme);
      }), r.sefer, !sade && r.fiyat, !sade && r.tutar);
    satirYaz(r);
    return tr;
  });
  toplamlariYaz();

  const tablo = h("table", { class: "kiralik-tablo" },
    h("thead", {}, baslikSatiri), h("tbody", {}, govde),
    h("tfoot", {}, h("tr", {}, h("th", { class: "kt-ad", colspan: sade ? "1" : "2" }, toplamAd), h("td", { colspan: String(n) }), toplamSefer, !sade && toplamTutar)));
  const kap = h("div", { class: "kiralik-tablo-kap", role: "region", tabindex: "0", "aria-label": `${kh.ayAdi(ay)} puantaj tablosu`, onscroll: () => { tabloKaydirma = kap.scrollLeft; } }, tablo);
  requestAnimationFrame(() => { kap.scrollLeft = tabloKaydirma; });
  return kart(h("div", { class: "kiralik-tablo-baslik" }, ek.baslik || `${kh.buyuk(kh.ayAdi(ay))} PUANTAJ`),
    yaz && !ek.ipucuYok && h("p", { class: "ipucu" }, sade ? "Önce rakamı seçin, sonra gün hücrelerine dokunun. Aynı hücreye tekrar dokunmak sıfırlar." : "Önce sefer sayısını seçin, sonra gün hücrelerine dokunun. Aynı hücreye tekrar dokunmak sıfırlar. Fiyat, KDV ve tevkifatı değiştirmek için satır adına ya da fiyata dokunun."), yaz && !ek.ipucuYok && boyamaSecici(sade), kap);
}

// Sade puantaj: her firma/sayfa başlığı kendi tablosu ve genel toplamıyla gösterilir; rakam seçici hepsi için bir kez çıkar.
function sadeGruplar(satirlar, indeks, yaz, gorunum) {
  const ay = durum.ay;
  return h("div", { class: "kiralik-kartlar" },
    yaz && h("p", { class: "ipucu" }, "Önce rakamı seçin, sonra günlere dokunun. Aynı güne tekrar dokunmak sıfırlar."), yaz && boyamaSecici(true),
    gruplar(satirlar).map((g) => (gorunum === "kart"
      ? puantajKartlari(g.satirlar, indeks, "puantaj", yaz, { baslik: sadeBaslik(ay, g.firma), ipucuYok: true })
      : puantajTablosu(g.satirlar, indeks, "puantaj", yaz, { baslik: sadeBaslik(ay, g.firma), ipucuYok: true }))));
}

// ── Aylık puantaj kartları (dar / dikey ekran): her araç ayın takvimiyle bir kart; 31 sütunlu tablo dikey ekrana sığmıyordu ──
function puantajKartlari(satirlar, indeks, yon, yaz, ek = {}) {
  const ay = durum.ay, n = kh.gunSayisi(ay), sade = kh.sadeMi(yon);
  const refler = [];
  const toplamSefer = h("strong"), toplamTutar = h("strong");
  const toplamlariYaz = () => {
    const o = kh.ozet(refler.map((r) => kh.satir(r.arac, indeks, ay)));
    toplamSefer.textContent = sayiYaz(o.sefer);
    toplamTutar.textContent = paraKesin(o.tutar);
  };
  const satirYaz = (r) => {
    const s = kh.satir(r.arac, indeks, ay);
    for (const [g, dugme] of r.gunler) {
      const v = Number(s.gunler[String(g)] || 0);
      dugme.querySelector(".kg-deger").textContent = sayiYaz(v);
      dugme.classList.toggle("dolu", v > 0);
      dugme.setAttribute("aria-label", `${r.arac.ad}, ${g} ${kh.ayAdi(ay)}: ${sayiYaz(v)} ${birimEtiketi(sade).toLocaleLowerCase("tr")}`);
    }
    r.sefer.textContent = sayiYaz(s.sefer);
    if (sade) return;
    r.fiyat.textContent = kh.fiyatEtiketi(s.fiyat, s.kdv_orani, s.tevkifat);
    r.tutar.textContent = paraKesin(s.tutar);
  };
  const gunYaz = (r, g, belli) => {
    const mevcut = Number(kh.satir(r.arac, indeks, ay).gunler[String(g)] || 0), deger = belli ?? (mevcut === boyama ? 0 : boyama);
    const p = kh.puantajHazirla(r.arac, indeks, ay);
    if (deger > 0) p.gunler[String(g)] = deger; else delete p.gunler[String(g)];
    (indeks[r.arac.id] ||= {})[ay] = p;
    planla(r.arac, ay, indeks, (b) => b.gunler.set(String(g), deger));
    satirYaz(r);
    toplamlariYaz();
  };
  const gunSec = (r, g) => sayiPaneli(`${r.arac.ad} · ${g} ${kh.ayAdi(ay)}`, Number(kh.satir(r.arac, indeks, ay).gunler[String(g)] || 0), (d) => gunYaz(r, g, d));

  const kartlar = satirlar.map((s) => {
    const r = { arac: s.arac, gunler: new Map(), sefer: h("strong"), fiyat: h("button", { class: "cip kk-fiyat", type: "button", "aria-label": "Fiyat ve ayarı düzenle", onclick: () => aracAc(s.arac) }), tutar: h("strong", { class: "kk-tutar" }) };
    refler.push(r);
    const izgara = h("div", { class: "kiralik-izgara", role: "grid", "aria-label": `${s.arac.ad} ${kh.ayAdi(ay)} günlük sefer sayıları` });
    kh.GUNLER.forEach((g) => izgara.append(h("span", { class: "kiralik-baslik" }, g)));
    for (let i = 0; i < kh.haftaGunu(ay, 1); i++) izgara.append(h("span"));
    for (let g = 1; g <= n; g++) {
      const dugme = h("button", { class: "kiralik-gun" + haftaSonuSinifi(ay, g), type: "button", disabled: !yaz, onclick: () => gunYaz(r, g) },
        h("span", { class: "kg-no" }, String(g)), h("strong", { class: "kg-deger" }, "0"));
      if (yaz) basiliTut(dugme, () => gunSec(r, g));
      r.gunler.set(g, dugme);
      izgara.append(dugme);
    }
    satirYaz(r);
    return h("div", { class: "kart kiralik-kart" },
      h("div", { class: "kk-ust" }, h("strong", { class: "kk-ad tikla", onclick: () => aracAc(s.arac) }, s.arac.ad + (s.arac.aktif === false ? " (pasif)" : "")), !sade && h("span", { class: "soluk" }, s.arac.plaka || "-")),
      !sade && r.fiyat, izgara,
      h("div", { class: "kk-alt" }, h("span", {}, `${birimEtiketi(sade)}: `, r.sefer), !sade && r.tutar));
  });
  toplamlariYaz();

  return h("div", { class: "kiralik-kartlar" },
    h("div", { class: "kiralik-tablo-baslik" }, ek.baslik || `${kh.buyuk(kh.ayAdi(ay))} PUANTAJ`),
    yaz && !ek.ipucuYok && h("p", { class: "ipucu" }, sade ? "Önce rakamı seçin, sonra gün kutularına dokunun. Aynı güne tekrar dokunmak sıfırlar." : "Önce sefer sayısını seçin, sonra gün kutularına dokunun. Aynı güne tekrar dokunmak sıfırlar. Fiyatı değiştirmek için kartın üstündeki fiyat düğmesine dokunun."),
    yaz && !ek.ipucuYok && h("div", { class: "kk-secici" }, boyamaSecici(sade)),
    kartlar,
    h("div", { class: "kiralik-toplam" }, h("span", {}, sade ? kh.buyuk(me("kiralik_genel_toplam")) : "TOPLAM"), sade ? toplamSefer : [h("span", {}, `${me("kiralik_col_sefer")}: `, toplamSefer), toplamTutar]));
}

async function detay(aracId) {
  const { araclar, indeks } = await yukle();
  const arac = araclar.find((a) => a.id === aracId);
  if (!arac) return bosDurum("Kayıt bulunamadı.");
  const yaz = veri.yazabilir("kiralik"), ay = durum.ay, n = kh.gunSayisi(ay), sade = kh.sadeMi(arac.yon);
  let p = kh.puantajHazirla(arac, indeks, ay);
  const hesap = () => kh.satir(arac, { ...indeks, [arac.id]: { ...(indeks[arac.id] || {}), [ay]: p } }, ay);

  const tutar = h("p", { class: "buyuk-sayi" }), sefer = h("span", { class: "bilgi-deger" }), fiyat = h("span", { class: "bilgi-deger" }), odeme = h("span", { class: "bilgi-deger" });
  const bilgi = (e, d) => h("div", { class: "bilgi" }, h("span", { class: "bilgi-etiket" }, e), d);
  function toplamlar() {
    const s = hesap();
    tutar.textContent = paraKesin(s.tutar);
    sefer.textContent = sayiYaz(s.sefer);
    fiyat.textContent = kh.fiyatEtiketi(s.fiyat, s.kdv_orani, s.tevkifat);
    odeme.textContent = kh.ayAdi(s.odemeAy);
  }

  // Takvim: dokunulan güne seçili sefer sayısı yazılır; aynı değere tekrar dokunmak günü sıfırlar.
  const hucreler = new Map();
  const izgara = h("div", { class: "kiralik-izgara", role: "grid", "aria-label": `${kh.ayAdi(ay)} günlük sefer sayıları` });
  kh.GUNLER.forEach((g) => izgara.append(h("span", { class: "kiralik-baslik" }, g)));
  for (let i = 0; i < kh.haftaGunu(ay, 1); i++) izgara.append(h("span"));
  const goster = (g) => {
    const d = hucreler.get(g), v = Number(p.gunler[String(g)] || 0);
    d.dugme.querySelector(".kg-deger").textContent = sayiYaz(v);
    d.dugme.classList.toggle("dolu", v > 0);
    d.dugme.setAttribute("aria-label", `${g} ${kh.ayAdi(ay)}: ${sayiYaz(v)} ${birimEtiketi(sade).toLocaleLowerCase("tr")}`);
  };
  const gunYaz = (g, deger) => {
    const gunler = { ...p.gunler };
    if (deger > 0) gunler[String(g)] = deger; else delete gunler[String(g)];
    p = { ...p, gunler };
    planla(arac, ay, indeks, (b) => b.gunler.set(String(g), deger));
    goster(g);
  };
  for (let g = 1; g <= n; g++) {
    const dugme = h("button", { class: "kiralik-gun" + haftaSonuSinifi(ay, g), type: "button", disabled: !yaz,
      onclick: () => { const mevcut = Number(p.gunler[String(g)] || 0); gunYaz(g, mevcut === boyama ? 0 : boyama); toplamlar(); } },
    h("span", { class: "kg-no" }, String(g)), h("strong", { class: "kg-deger" }, "0"));
    hucreler.set(g, { dugme });
    if (yaz) basiliTut(dugme, () => sayiPaneli(`${arac.ad} · ${g} ${kh.ayAdi(ay)}`, Number(p.gunler[String(g)] || 0), (d) => { gunYaz(g, d); toplamlar(); }));
    izgara.append(dugme);
    goster(g);
  }
  const doldur_ = (sadeceIsGunu) => { for (let g = 1; g <= n; g++) if (!(sadeceIsGunu && kh.haftaSonuMu(ay, g))) gunYaz(g, boyama); toplamlar(); };

  const secenekler = boyamaSecici(sade);
  // Bu ayın değerleri: fiyat değişimi geçmiş ayları etkilemez
  const alan = (etiket, girdi) => h("label", { class: "alan" }, h("span", {}, etiket), girdi);
  const para = (v) => h("input", { class: "girdi", type: "text", inputmode: "decimal", autocomplete: "off", value: v ? String(v).replace(".", ",") : "" });
  const gFiyat = para(p.fiyat), gKdv = para(p.kdv_orani), gYakit = para(p.yakit);
  const gTev = h("select", { class: "girdi", "aria-label": me("kiralik_tevkifat") }, kh.TEVKIFAT_SECENEKLERI.map(([k, ad]) => h("option", { value: String(k) }, ad)));
  gTev.value = String(p.tevkifat);
  const gNot = h("input", { class: "girdi", type: "text", maxlength: "300", value: p.not || "", placeholder: mb("kiralik_not_ph") });
  const kaydet = h("button", { class: "dugme birincil genis", type: "button" }, duz("kiralik_uygula"));
  kaydet.onclick = async () => {
    const alanlar = { fiyat: Math.max(0, sayi(gFiyat.value)), kdv_orani: Math.max(0, sayi(gKdv.value)), tevkifat: Number(gTev.value), yakit: Math.max(0, sayi(gYakit.value)), not: gNot.value.trim() };
    p = { ...p, ...alanlar };
    planla(arac, ay, indeks, (b) => { b.alanlar = { ...(b.alanlar || {}), ...alanlar }; });
    toplamlar();
    kaydet.disabled = true;
    try { await bosalt(); toast(mb("kiralik_kaydedildi"), "basari"); } finally { kaydet.disabled = false; }
  };

  toplamlar();
  return h("div", { class: "sayfa" },
    kart(
      h("p", { class: "soluk" }, (sade ? [arac.firma] : [arac.plaka, arac.firma]).filter(Boolean).join(" · ")),
      h("p", { class: "kart-etiket" }, `${sade ? me("kiralik_toplam") : yonuOku(arac) === "gider" ? me("kiralik_ozet_odenecek") : me("kiralik_ozet_tahsilat")} · ${kh.ayAdi(ay)}`), sade ? h("p", { class: "buyuk-sayi" }, sefer) : tutar,
      !sade && bilgi(me("kiralik_col_sefer"), sefer), !sade && bilgi(me("kiralik_col_fiyat"), fiyat), !sade && kh.takipMi(arac) && bilgi(me("kiralik_odeme_zamani"), odeme)),
    kart(h("h3", {}, mb("kiralik_gunluk_sefer").replace(/:$/, "")), yaz && h("p", { class: "ipucu" }, sade ? "Önce rakamı seçin, sonra günlere dokunun. Aynı güne tekrar dokunmak sıfırlar." : "Önce sefer sayısını seçin, sonra günlere dokunun. Aynı güne tekrar dokunmak sıfırlar."), yaz && secenekler, izgara,
      yaz && h("div", { class: "dugme-sirasi" },
        h("button", { class: "dugme ikincil kucuk", type: "button", onclick: () => doldur_(true) }, duz("kiralik_menu_is_gunu")),
        h("button", { class: "dugme ikincil kucuk", type: "button", onclick: () => doldur_(false) }, duz("kiralik_menu_tum_gunler")),
        h("button", { class: "dugme ikincil kucuk", type: "button", onclick: () => { const t = boyama; boyama = 0; doldur_(false); boyama = t; } }, duz("kiralik_menu_temizle")))),
    yaz && !sade && kart(h("h3", {}, `${kh.ayAdi(ay)} · Ayın değerleri`),
      h("div", { class: "iki-sutun" }, alan(me("kiralik_fiyat"), gFiyat), alan("KDV (%)", gKdv)),
      h("div", { class: "iki-sutun" }, alan(me("kiralik_tevkifat"), gTev), alan(mb("kiralik_yakit").trim(), gYakit)),
      alan(me("kiralik_not"), gNot), kaydet),
    yaz && islemDugmeleri({ duzenle: () => aracFormu(arac, arac.yon, araclar, true), sil: () => aracSil(arac, indeks) }));
}

const yonuOku = (arac) => (arac.yon === "gelir" ? "gelir" : "gider");

// ── Araç kaydı ──────────────────────────────────────────────────────────────
function aracFormu(arac, yonu, araclar, detaydan = false, ilk = {}) {
  const k = arac || { ...kh.yeniArac(yonu, ""), ...ilk };
  const sade = kh.sadeMi(yonu);
  const sira = arac ? kh.yeniArac(yonu, "").sira : Math.max(0, ...araclar.filter((a) => a.yon === yonu).map((a) => sayi(a.sira))) + 1;
  formAc({
    baslik: mb("kiralik_dlg_baslik"), deger: { ...k, sira: arac ? k.sira : sira, tevkifat: String(k.tevkifat || 0), odeme_takibi: kh.takipMi(k) },
    alanlar: sade ? [
      { ad: "ad", etiket: me("kiralik_satir_adi"), zorunlu: true, buyuk: false },
      { ad: "firma", etiket: me("kiralik_firma_sade"), liste: kh.firmalar(araclar, yonu), ipucu: "Çıktıda sayfa başlığı olarak kullanılır." },
      { ad: "sira", etiket: me("kiralik_sira"), tur: "sayi", tamSayi: true, sifirGoster: true },
      { ad: "aktif", etiket: mb("kiralik_aktif"), tur: "onay" },
    ] : [
      { ad: "ad", etiket: me("kiralik_ad"), zorunlu: true, buyuk: false, yerTutucu: mb("kiralik_ad_ph") },
      { yan: [{ ad: "plaka", etiket: me("kiralik_plaka") }, { ad: "firma", etiket: me("kiralik_firma"), liste: kh.firmalar(araclar, yonu), ipucu: mb("kiralik_firma_ipucu") }] },
      { yan: [{ ad: "fiyat", etiket: me("kiralik_fiyat"), tur: "para" }, { ad: "kdv_orani", etiket: `${me("kiralik_kdv")} (%)`, tur: "para", ipucu: mb("kiralik_kdv_ipucu") }] },
      { yan: [{ ad: "tevkifat", etiket: me("kiralik_tevkifat"), tur: "secim", bos: false, secenekler: kh.TEVKIFAT_SECENEKLERI.map(([v, ad]) => [String(v), ad]) },
        { ad: "odeme_gecikme", etiket: `${me("kiralik_odeme_zamani")} (${mb("kiralik_ay_sonra").trim()})`, tur: "sayi", tamSayi: true, sifirGoster: true, ipucu: mb("kiralik_gecikme_ipucu") }] },
      { ad: "sira", etiket: me("kiralik_sira"), tur: "sayi", tamSayi: true, sifirGoster: true },
      { ad: "odeme_takibi", etiket: "Ödeme/tahsilat planına dahil et (kapalıysa yalnızca tablo)", tur: "onay" },
      { ad: "aktif", etiket: mb("kiralik_aktif"), tur: "onay" },
      { ad: "not", etiket: me("kiralik_not"), tur: "uzun", satir: 2 },
    ],
    kaydet: async (g) => {
      const alanlar = sade
        ? { ad: g.ad, firma: g.firma, sira: Math.max(0, g.sira), aktif: g.aktif }
        : { ...g, tevkifat: Number(g.tevkifat), fiyat: Math.max(0, g.fiyat), kdv_orani: Math.max(0, g.kdv_orani), odeme_gecikme: Math.max(0, g.odeme_gecikme), sira: Math.max(0, g.sira) };
      if (arac) await veri.kayitKaydet(kh.ARAC_TABLOSU, arac.id, (v) => ({ ...v, ...alanlar }));
      else await veri.kayitKaydet(kh.ARAC_TABLOSU, null, () => ({ ...kh.yeniArac(yonu, veri.yeniKimlik()), ...alanlar }));
      await detayYenile({ kok: true });
    },
    sil: undefined,
  });
}

async function aracSil(arac, indeks) {
  const aylar = Object.values(indeks[arac.id] || {});
  if (!(await onayAc("Silinsin mi?", doldur("kiralik_sil_onay", { ad: arac.ad, n: aylar.length })))) return;
  try {
    await bosalt();
    for (const p of aylar) await veri.kayitSil(kh.PUANTAJ_TABLOSU, p.id, { bildirimsiz: true });
    await veri.kayitSil(kh.ARAC_TABLOSU, arac.id);
    toast("Silindi", "basari");
    geri();
    await new Promise((r) => setTimeout(r, 150));
    await detayYenile({ kok: true });
  } catch (e) { toast(e.message, "hata"); }
}
