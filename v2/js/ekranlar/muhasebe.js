// Fatura Yönetimi, Esnaf Defteri ve Akaryakıt ekranları.
import { h, kart, satir, bilgiSatiri, cipler, segment, aramaKutusu, ayCubugu, sayfalamali, gunGruplu, bosDurum, detayAc, detayYenile, ikon, toast } from "../ui.js";
import * as veri from "../veri.js";
import { aylaraGore, yurumeBakiyeleri, faturaGelirMi, faturaIsaret } from "../hesap.js";
import { ekleDugmesi, islemDugmeleri } from "../form.js";
import * as duz from "../duzenle.js";
import { iceAktarDugmesi } from "../ice_aktar.js";
import { edmDugmeleri } from "../edm.js";
import { ciktiDugmeleri } from "../cikti.js";
import { faturaPdf, faturaXlsx, esnafPdf, esnafXlsx, esnaflarPdf, esnaflarXlsx, petrolPdf, petrolXlsx, istasyonSecenekleri, istasyonSuz } from "../cikti_muhasebe.js";
import { baslik as mb, etiket as me, duz as md } from "../metin.js";
import { para, paraKesin, sayiYaz, tarihYaz, tarihKisa, ayAdi, ayAnahtari, bugun, eslesir, sirala, isoTarih } from "../bicim.js";

// Esnaf süzgeci masaüstü gibi yılbaşından yılsonuna açılır; tarih kutuları boşaltılırsa sınır kalkar.
const buYil = new Date().getFullYear();
const durum = { fatura: { arama: "", tip: "hepsi" }, esnaf: { arama: "", secili: "", bas: `${buYil}-01-01`, bit: `${buYil}-12-31`, tip: "hepsi" }, petrol: { arama: "", ay: null } };

// Masaüstündeki gibi her modül kendi ekranıdır: Fatura Yönetimi, Esnaf Defteri, Akaryakıt.
export const faturaSayfasi = async (alt = "tum") => h("div", { class: "sayfa" }, await faturaEkrani(alt));
export const esnafSayfasi = async () => h("div", { class: "sayfa" }, await esnafEkrani());
export const akaryakitSayfasi = async () => h("div", { class: "sayfa" }, await akaryakitEkrani());

// ── Faturalar ───────────────────────────────────────────────────────────────
async function faturaEkrani(alt = "tum") {
  if (alt === "ozet") return faturaOzeti();
  // En yeni fatura üstte; aynı gün kesilenlerde (tarihte saat tutulmaz) fatura numarası büyük olan (son kesilen) üstte.
  const liste = (await veri.faturalar()).slice().sort((a, b) => (b.tarih ? b.tarih.getTime() : 0) - (a.tarih ? a.tarih.getTime() : 0)
    || String(b.no).localeCompare(String(a.no), "tr", { numeric: true }));
  const d = durum.fatura;
  d.tip = { tum: "hepsi", gelen: "gelen", giden: "giden" }[alt] || "hepsi";   // Tüm Kayıtlar / Gelen / Giden: masaüstündeki sekmeler
  const sonuc = h("div");
  const ozet = h("p", { class: "soluk ozet-satir" });
  const aktar = faturaCiktisi(liste);

  function guncelle() {
    const g = liste.filter((f) => (d.tip === "hepsi" || (d.tip === "giden") === f.giden) && (!d.arama || eslesir(`${f.firma} ${f.no} ${f.aciklama}`, d.arama)));
    const toplam = g.reduce((t, f) => t + f.toplam, 0);
    ozet.textContent = d.tip === "hepsi" ? `${g.length} fatura` : `${g.length} fatura · toplam ${para(toplam)}`;
    const gunOzeti = (gun) => (d.tip === "hepsi" ? `${gun.length} fatura` : `${gun.length} fatura · ${para(gun.reduce((t, f) => t + faturaIsaret(f) * f.toplam, 0))}`);
    sonuc.replaceChildren(g.length ? sayfalamali(g, gunGruplu(g, faturaSatiri, (f) => f.tarih, gunOzeti)) : bosDurum("Fatura bulunamadı."));
  }
  guncelle();
  return h("div", { class: "sayfa-ic" }, veri.yazabilir("fatura") && ekleDugmesi(md("yeni_fatura_ekle"), () => duz.faturaFormu(null)), iceAktarDugmesi("fatura"), edmDugmeleri(),
    aramaKutusu(d.arama, (v) => { d.arama = v; guncelle(); }, mb("flt_arama_placeholder")), h("div", { class: "ozet-sira" }, ozet, aktar), sonuc);
}

// Aylık Özet: ayın gelen / giden toplamları ve KDV farkı (giden KDV - gelen KDV).
// Masaüstündeki Gelen / Giden Fatura Analizi: PDF (kayıtlar, firma cari durumu, özet) ve Excel (gelen/giden yan yana + özet, cari sayfası).
function faturaCiktisi(liste) {
  return ciktiDugmeleri({ dosya: "fatura_raporu", donem: true,
    pdf: { yatay: true, altSol: "Gelen / Giden Fatura Analizi", uret: (c) => faturaPdf(c, liste) },
    xlsx: { uret: (c) => faturaXlsx(c, liste) } });
}

async function faturaOzeti() {
  const tumFaturalar = await veri.faturalar();
  const aylar = aylaraGore(tumFaturalar);
  const sirali = [...aylar.keys()].sort().reverse();
  if (!sirali.length) return bosDurum("Fatura kaydı yok.");
  const toplamla = (liste) => {
    const t = { adet: liste.length, gelen: 0, giden: 0, gelenKdv: 0, gidenKdv: 0, tev: 0 };
    for (const f of liste) {
      const k = faturaIsaret(f);   // iade ters tarafa eksi yazılır
      if (faturaGelirMi(f)) { t.giden += k * f.toplam; t.gidenKdv += k * f.kdv; } else { t.gelen += k * f.toplam; t.gelenKdv += k * f.kdv; }
      t.tev += k * f.tevTutar;
    }
    return t;
  };
  const satirlar = sirali.map((a) => [a, toplamla(aylar.get(a))]);
  return h("div", {},
    faturaCiktisi(tumFaturalar),
    satirlar.map(([a, t]) => kart(h("h3", {}, ayAdi(a)), h("p", { class: "soluk" }, `${t.adet} fatura`),
      h("div", { class: "bilgi-grid" }, bilgiSatiri(mb("tip_gelen"), para(t.gelen)), bilgiSatiri(mb("tip_giden"), para(t.giden)),
        bilgiSatiri(`${mb("tip_gelen")} ${me("kdv_lbl")}`, para(t.gelenKdv)), bilgiSatiri(`${mb("tip_giden")} ${me("kdv_lbl")}`, para(t.gidenKdv)),
        bilgiSatiri(me("fatura_form_toplam_kdv_net_lbl"), para(t.gidenKdv - t.gelenKdv), t.gidenKdv - t.gelenKdv > 0 ? "kirmizi" : "yesil"), bilgiSatiri(mb("tevkifat_hdr"), para(t.tev))))));
}

function faturaSatiri(f) {
  return satir({
    baslik: f.firma || mb("firma_hdr"), alt: [tarihYaz(f.tarih), f.no].filter(Boolean).join(" · "),
    sag: para(f.toplam), sagAlt: tipYazi(f), ton: f.giden ? "yesil" : "", onclick: () => detayAc(f.firma || "Fatura", () => faturaDetay(f.id)), kayit: `faturalar/${f.id}`,
  });
}

const tipYazi = (f) => (f.iade ? "İade-" : "") + (f.giden ? mb("tip_giden") : mb("tip_gelen"));

// Bildirimden: faturayı doğrudan açar (kayıt silinmişse false).
export async function faturaKayitAc(id) {
  const f = (await veri.faturalar()).find((x) => x.id === id);
  if (f) detayAc(f.firma || "Fatura", () => faturaDetay(id));
  return Boolean(f);
}

async function faturaDetay(id) {
  const f = (await veri.faturalar()).find((x) => x.id === id);
  if (!f) return bosDurum("Fatura bulunamadı.");
  const yaz = veri.yazabilir("fatura");
  return h("div", { class: "sayfa" }, kart(
    h("p", { class: "kart-etiket" }, `${me("qlabel_fatura_tipi")}: ${tipYazi(f)}`),
    h("p", { class: "buyuk-sayi " + (f.giden ? "yesil" : "") }, paraKesin(f.toplam)),
    bilgiSatiri(me("qlabel_tarih"), tarihYaz(f.tarih)), bilgiSatiri(me("qlabel_fatura_no"), f.no), bilgiSatiri(me("qlabel_firma"), f.firma), bilgiSatiri(me("qlabel_aciklama"), f.aciklama),
    bilgiSatiri(me("qlabel_matrah"), paraKesin(f.matrah)), bilgiSatiri(me("kdv_lbl"), `${f.kdvOrani ? f.kdvOrani + " · " : ""}${paraKesin(f.kdv)}`),
    !f.tevkifat.startsWith("Yok") && bilgiSatiri(mb("tevkifat_hdr"), `${f.tevkifat} · ${paraKesin(f.tevTutar)}`)),
    yaz && islemDugmeleri({ duzenle: () => duz.faturaFormu(id, { detaydan: true }) }));
}

// ── Esnaf ───────────────────────────────────────────────────────────────────
// Masaüstündeki Esnaf Yönetim Paneli'nin aynısı tek ekranda: esnaf seçimi (boşken "Tümü"), İşlem/Ödeme/Esnaf düğmeleri, üç özet kartı,
// tarih aralığı ve işlem tipi süzgeci, "Kalan Borç" (yürüyen bakiye) sütunlu işlem listesi, Excel / PDF / Tüm Esnafların PDF'i.
async function esnafEkrani() {
  const liste = (await veri.esnaflar()).slice().sort((a, b) => sirala(a.isim, b.isim));
  const d = durum.esnaf;
  const yaz = veri.yazabilir("esnaf");
  if (d.secili && !liste.some((e) => e.id === d.secili)) d.secili = "";
  const secili = () => liste.find((e) => e.id === d.secili) || null;
  const kalanTonu = (k) => (k > 0.005 ? "kirmizi" : k < -0.005 ? "yesil" : "kehribar");
  const bakiyeMetni = (e) => `${e.isim} — ${paraKesin(Math.abs(e.bakiye))} (${me(e.bakiye > 0.005 ? "esnaf_pdf_durum_borclu" : e.bakiye < -0.005 ? "esnaf_pdf_durum_alacakli" : "esnaf_pdf_durum_kapali")})`;

  // ── Esnaf seçimi: yazılan ada uyan tek esnaf otomatik seçilir; birden fazla uyuyorsa seçenekler açık liste olarak görünür (tıklamadan bulunur) ──
  const sec = h("select", { class: "girdi", "aria-label": me("esnaf_sec_lbl"), onchange: () => { d.secili = sec.value; d.oto = false; guncelle(); } });
  const aramayaUyan = () => liste.filter((e) => !d.arama || eslesir(e.isim, d.arama));
  function secenekleriDoldur() {
    const g = liste.filter((e) => e.id === d.secili || !d.arama || eslesir(e.isim, d.arama));
    sec.replaceChildren(h("option", { value: "" }, mb("esnaf_filter_tumu")), ...g.map((e) => h("option", { value: e.id }, bakiyeMetni(e))));
    sec.value = d.secili;
    const acik = Boolean(d.arama) && !d.secili && g.length > 1;
    sec.size = acik ? Math.min(g.length + 1, 6) : 0;
    sec.classList.toggle("esn-liste", acik);
  }
  function aramaYazildi(v) {
    d.arama = v;
    const g = aramayaUyan();
    if (v.trim() && g.length === 1) { d.secili = g[0].id; d.oto = true; }
    else if (d.oto) { d.secili = ""; d.oto = false; }
    guncelle();
  }
  secenekleriDoldur();

  // ── Süzgeç: tarih aralığı + işlem tipi (boş tarih = sınırsız) ──
  const tarihGirdisi = (alan, etiket) => {
    const g = h("input", { class: "girdi", type: "date", value: d[alan], "aria-label": etiket, onchange: () => { d[alan] = g.value; guncelle(); } });
    return h("label", { class: "alan" }, h("span", {}, etiket), g);
  };
  const tipKap = h("div");
  const tipCiz = () => tipKap.replaceChildren(segment([["hepsi", mb("esnaf_filter_tumu")], ["islem", mb("esnaf_filter_sadece_islem")], ["odeme", mb("esnaf_filter_sadece_odeme")]], d.tip,
    (k) => { d.tip = k; tipCiz(); guncelle(); }));
  tipCiz();

  const ust = h("div", { class: "form" });
  const alt = h("div", { class: "form" });
  const doldur = (kap, ...cocuklar) => kap.replaceChildren(...cocuklar.filter(Boolean));

  function islemAc(odeme) {
    const e = secili();
    if (!e) return toast(mb("esnaf_secin"), "hata");
    duz.esnafIslemFormu(e.id, null, { odeme });
  }

  function satirlar(e) {
    const sonuc = [];
    for (const es of e ? [e] : aramayaUyan()) {
      const bakiyeler = yurumeBakiyeleri(es.islemler);
      es.islemler.forEach((i, sira) => {
        if ((d.tip === "islem" && i.odeme) || (d.tip === "odeme" && !i.odeme)) return;
        const gun = i.tarih ? isoTarih(i.tarih) : "";
        if (gun && ((d.bas && gun < d.bas) || (d.bit && gun > d.bit))) return;
        sonuc.push({ i, es, kalan: bakiyeler.get(i), sira });
      });
    }
    // En yeni tarih üstte; aynı gün içinde sonradan girilen işlem üstte (yürüyen bakiyeyle de uyumlu).
    return sonuc.sort((a, b) => (b.i.tarih ? b.i.tarih.getTime() : 0) - (a.i.tarih ? a.i.tarih.getTime() : 0) || (a.es === b.es ? b.sira - a.sira : 0));
  }

  function guncelle() {
    secenekleriDoldur();
    const e = secili();
    const kart3 = (etiket, deger, ton, not) => h("section", { class: `kart esn-kpi ${ton}` }, h("p", { class: "kart-etiket" }, etiket), h("p", { class: "buyuk-sayi baslik" }, deger), not && h("p", { class: "soluk" }, not));
    doldur(ust,
      yaz && h("div", { class: "iki-sutun" },
        h("button", { class: "dugme birincil", type: "button", onclick: () => islemAc(false) }, mb("esnaf_islem_ekle")),
        h("button", { class: "dugme birincil", type: "button", onclick: () => islemAc(true) }, mb("esnaf_odeme_yap"))),
      yaz && ekleDugmesi(mb("esnaf_yeni_ekle"), () => duz.esnafFormu(null, { yeniOlunca: (id) => { d.secili = id; } })),
      yaz && e && islemDugmeleri({ duzenle: () => duz.esnafFormu(e.id), sil: () => duz.esnafSil(e.id) }),
      h("div", { class: "esn-kpi-grid" },
        kart3(mb("esnaf_dash_toplam_islem"), e ? paraKesin(e.borc) : "-", "kirmizi"),
        kart3(mb("esnaf_dash_toplam_odeme"), e ? paraKesin(e.odenen) : "-", "yesil"),
        kart3(mb("esnaf_dash_kalan_bakiye"), e ? paraKesin(Math.abs(e.bakiye)) : "-", e ? kalanTonu(e.bakiye) : "kehribar",
          e && me(e.bakiye > 0.005 ? "esnaf_pdf_durum_borclu" : e.bakiye < -0.005 ? "esnaf_pdf_durum_alacakli" : "esnaf_pdf_durum_kapali"))));

    const g = satirlar(e);
    const borc = g.reduce((t, x) => t + (x.i.odeme ? 0 : x.i.toplam), 0), odenen = g.reduce((t, x) => t + (x.i.odeme ? x.i.toplam : 0), 0);
    const suzgec = () => ({ bas: d.bas, bit: d.bit, tip: d.tip });
    // Rapor, düğmeye basıldığı andaki seçime ve süzgece göre üretilir: esnaf seçiliyse onun hesabı, değilse tüm esnaflar.
    const rapor = (tek, toplu) => (c) => { const s = secili(); const x = { ...c, esnafSuzgec: suzgec() }; return s ? tek(x, s) : toplu(x, aramayaUyan()); };
    doldur(alt,
      h("p", { class: "soluk ozet-satir" }, g.length ? `${g.length} işlem · Borç ${para(borc)} · ${mb("hr_odeme")} ${para(odenen)}` : "0 işlem"),
      h("div", { class: "cikti-grup" },
        ciktiDugmeleri({ dosya: "esnaf_defteri", donem: true,
          xlsx: { ad: mb("qpushbutton_excele_aktar_xlsx"), uret: rapor(esnafXlsx, esnaflarXlsx) },
          pdf: { yatay: true, ad: mb("qpushbutton_pdf_raporu_indir"), altSol: "Esnaf Hesap Raporu", uret: rapor(esnafPdf, esnaflarPdf) } }),
        ciktiDugmeleri({ dosya: "esnaf_defteri_tum", donem: true,
          pdf: { yatay: true, ad: mb("qpushbutton_tum_esnaf_pdf"), altSol: "Esnaf Hesap Raporu", uret: (c) => esnaflarPdf({ ...c, esnafSuzgec: suzgec() }, liste) } })),
      g.length ? sayfalamali(g, gunGruplu(g, (x) => islemSatiri(x, !e, yaz), (x) => x.i.tarih, (gun) => {
        const b = gun.reduce((t, x) => t + (x.i.odeme ? 0 : x.i.toplam), 0), o = gun.reduce((t, x) => t + (x.i.odeme ? x.i.toplam : 0), 0);
        return [b ? `Borç ${para(b)}` : "", o ? `${mb("hr_odeme")} ${para(o)}` : ""].filter(Boolean).join(" · ");
      })) : bosDurum(aramayaUyan().length || e ? "Seçilen aralıkta işlem yok." : "Esnaf bulunamadı."));
  }
  guncelle();

  return h("div", { class: "form" },
    h("div", { class: "karsilama" }, h("h2", {}, mb("esnaf_sayfa_baslik"))),
    kart(
      aramaKutusu(d.arama, (v) => aramaYazildi(v), mb("esnaf_ara_placeholder")),
      h("label", { class: "alan" }, h("span", {}, me("esnaf_sec_lbl")), sec)),
    ust,
    kart(h("div", { class: "alan" }, h("span", {}, me("esnaf_filter_tarih")), h("div", { class: "iki-sutun" }, tarihGirdisi("bas", "Başlangıç tarihi"), tarihGirdisi("bit", "Bitiş tarihi"))),
      h("div", { class: "alan" }, h("span", {}, me("esnaf_filter_tip")), tipKap)),
    alt);
}

// Masaüstündeki tablo satırı: tarih, plaka (Tümü görünümünde esnaf adıyla), işlem tipi / açıklama, tutar ve işçilik, borç (kırmızı) ya da ödeme (+ yeşil), kalan borç (▲ borç, ▼ alacak).
function islemSatiri({ i, es, kalan }, tumEsnaf, yaz) {
  const aciklama = [i.tip, i.aciklama].filter((x) => x && String(x).trim()).join(" - ") || (i.odeme ? mb("hr_odeme") : "");
  const ust = [tarihYaz(i.tarih), tumEsnaf ? es.isim : "", i.plaka].filter(Boolean).join(" · ");
  const parcalar = i.odeme ? "" : [i.parca ? `${me("hr_parca")} ${paraKesin(i.parca)}` : "", i.iscilik ? `${me("hr_iscilik")} ${paraKesin(i.iscilik)}` : ""].filter(Boolean).join(" · ");
  const [ok, ton] = kalan > 0.005 ? ["▲ ", "kirmizi"] : kalan < -0.005 ? ["▼ -", "yesil"] : ["", ""];
  const govde = [
    h("span", { class: "satir-metin" }, h("span", { class: "satir-baslik" }, aciklama || "-"), h("span", { class: "satir-alt" }, ust), parcalar && h("span", { class: "satir-alt" }, parcalar)),
    h("span", { class: "satir-sag " + (i.odeme ? "yesil" : "kirmizi") },
      h("span", { class: "satir-tutar" }, (i.odeme ? "+" : "") + paraKesin(i.toplam)),
      h("span", { class: "satir-alt " + ton }, `${me("hr_kalan_borc")}: ${ok}${paraKesin(Math.abs(kalan))}`)),
    yaz && i.id && h("span", { class: "satir-ok" }, ikon("sag", 18)),
  ];
  return yaz && i.id
    ? h("button", { class: "satir", type: "button", onclick: () => duz.esnafIslemFormu(es.id, i.id), "data-kayit": `esnaflar/${es.id}` }, govde)
    : h("div", { class: "satir", "data-kayit": `esnaflar/${es.id}` }, govde);
}

// Bildirimden: esnaf seçilir, ekran onun işlemleriyle yenilenir (kayıt silinmişse false).
export async function esnafKayitAc(id) {
  const e = (await veri.esnaflar()).find((x) => x.id === id);
  if (!e) return false;
  durum.esnaf.secili = id;
  await detayYenile({ kok: true });
  return true;
}

// ── Akaryakıt ───────────────────────────────────────────────────────────────
async function akaryakitEkrani() {
  const liste = await veri.akaryakit();
  const aylar = aylaraGore(liste);
  const sirali = [...aylar.keys()].sort().reverse();
  const d = durum.petrol;
  const bu = ayAnahtari(bugun());
  const yeni = veri.yazabilir("petrol") && h("div", { class: "form" }, ekleDugmesi(mb("petrol_yeni_alim_ekle"), () => duz.akaryakitFormu(null)), iceAktarDugmesi("akaryakit"));
  if (!sirali.length) return h("div", { class: "sayfa-ic" }, yeni, bosDurum("Akaryakıt kaydı yok."));
  if (!sirali.includes(d.ay)) d.ay = sirali.includes(bu) ? bu : sirali[0];

  const kap = h("div", { class: "sayfa-ic" });
  const ISTASYON_BASLIK = "Çıktısı alınacak petrol ofisleri";
  const istasyonlar = async () => istasyonSecenekleri(liste);
  const ciktiKayitlari = (c) => istasyonSuz(liste.filter((r) => !d.arama || eslesir(`${r.plaka} ${r.istasyon}`, d.arama)), c.firmaSecim);
  function guncelle() {
    const ay = (aylar.get(d.ay) || []);
    const alim = ay.filter((r) => !r.odeme);
    const tutar = alim.reduce((t, r) => t + r.tutar, 0);
    const litre = alim.reduce((t, r) => t + r.litre, 0);
    kap.replaceChildren(
      yeni,
      ayCubugu(sirali, d.ay, (a) => { d.ay = a; guncelle(); }, ayAdi),
      kart(h("p", { class: "kart-etiket" }, me("petrol_toplam_borc")), h("p", { class: "buyuk-sayi" }, para(tutar)), h("p", { class: "soluk" }, `${alim.length} alım${litre ? ` · ${sayiYaz(litre)} lt` : ""}`)),
      aramaKutusu(d.arama, (v) => { d.arama = v; ara(); }, mb("ara_istasyon")),
      ciktiDugmeleri({ dosya: "akaryakit_ekstre", donem: true, varsayilanAy: () => d.ay,
        pdf: { yatay: false, altSol: "Akaryakıt Hesap Ekstresi", firmaBaslik: ISTASYON_BASLIK, firmalar: istasyonlar, borcGirisi: true,
          uret: (c) => petrolPdf(c, ciktiKayitlari(c), { istasyon: c.firmaSecim.length === 1 ? c.firmaSecim[0] : "", manuelBorc: c.manuelBorc }) },
        xlsx: { firmaBaslik: ISTASYON_BASLIK, firmalar: istasyonlar, uret: (c) => petrolXlsx(c, ciktiKayitlari(c)) } }),
      h("div", { id: "yakit-liste" }));
    ara();
  }
  function ara() {
    const ay = aylar.get(d.ay) || [];
    const g = ay.filter((r) => !d.arama || eslesir(`${r.plaka} ${r.istasyon}`, d.arama));
    const alan = kap.querySelector("#yakit-liste");
    alan.replaceChildren(g.length ? sayfalamali(g, (r) => satir({
      baslik: r.plaka || mb("plaka"), alt: [tarihKisa(r.tarih), r.istasyon, r.litre ? `${sayiYaz(r.litre)} lt` : ""].filter(Boolean).join(" · "),
      sag: para(r.tutar), sagAlt: r.odeme ? mb("hr_odeme") : "", ton: r.odeme ? "yesil" : "",
      onclick: veri.yazabilir("petrol") ? () => duz.akaryakitFormu(r.id) : undefined })) : bosDurum("Kayıt bulunamadı."));
  }
  guncelle();
  return kap;
}
