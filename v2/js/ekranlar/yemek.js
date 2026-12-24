// Yemek Puantajı (Şirket Kartı'nın ikinci sekmesi): yemek söylenen yerlerin (kebapçı vb.) günlük adetleri, ürün fiyatları ve ödemeleri.
// Her yerin ödemesi birkaç haftada bir yapıldığından "dönem" son ödemenin kapattığı günden sonra başlar; dönemin adet x fiyat toplamı yemekçinin
// kestiği tutarla karşılaştırılır (sağlama). Kayıt biçimi ve hesaplar yemek_hesap.js'te; masaüstüyle aynı tabloyu (yemek_puantaj) kullanır.
import { h, ikon, kart, satir, bosDurum, sayfalamali, detayYenile, panelAc, toast } from "../ui.js";
import * as veri from "../veri.js";
import { formAc, onayAc, trTarih } from "../form.js";
import { yerKaydi, donemOzeti, sonKapsam, varsayilanBaslangic, toplamlar, aralikToplami, saglama, gunuYaz, fiyatiUygula } from "../yemek_hesap.js";
import { ciktiDugmeleri } from "../cikti.js";
import { yemekPdf, yemekXlsx } from "../cikti_muhasebe.js";
import { sayac as tutarSayaci, gecisliTutar, tl0 } from "../grafik.js";
import { paraKesin, sayi, bugun, isoTarih, tarihCoz, sirala } from "../bicim.js";

// otoYer: otomatik dönemin uygulandığı yer (ekran yenilense de kullanıcının seçtiği tarih ezilmez); otoTarih: uygulanan başlangıç.
export const durum = { secili: "", bas: "", bit: "", otoYer: "", otoTarih: "", kesilen: "" };
// Sekme yeniden açıldı: dönem bir sonraki çizimde yerin son ödemesine göre yeniden belirlenir.
export const sekmeAcildi = () => { durum.otoYer = ""; };

// Bildirimden: yer seçilir (kayıt silinmişse false); çağıran Yemek Puantajı sekmesine geçer.
export async function kayitAc(id) {
  if (!(await veri.yemekYerleri().catch(() => [])).some((k) => k.id === id)) return false;
  durum.secili = id;
  return true;
}

const yenile = () => detayYenile({ kok: true });
const TABLO = "yemek_puantaj";
const gg = (iso) => (iso ? iso.split("-").reverse().join(".") : "");
const gunAdi = (iso) => { const d = tarihCoz(iso); return d ? new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", weekday: "long" }).format(d) : iso; };
const kalanTonu = (k) => (k > 0.005 ? "kirmizi" : k < -0.005 ? "yesil" : "kehribar");
const fiyatMetni = (u) => (u.fiyatlar.length === 1 ? `${paraKesin(u.fiyatlar[0])}` : `${paraKesin(Math.min(...u.fiyatlar))} – ${paraKesin(Math.max(...u.fiyatlar))}`);

// ── Yer (kebapçı vb.) ───────────────────────────────────────────────────────
function yerFormu(yer) {
  formAc({
    baslik: yer ? "Yer adını düzenle" : "Yeni yer", deger: yer ? { isim: yer.isim } : {},
    alanlar: [
      { ad: "isim", etiket: "Yer adı", zorunlu: true, yerTutucu: "Örn. Çarşı Kebap" },
      ...(yer ? [] : [
        { ad: "urun", etiket: "İlk ürün (isteğe bağlı)", yerTutucu: "Örn. Kebap" },
        { ad: "fiyat", etiket: "Birim fiyat (₺)", tur: "para" },
      ]),
    ],
    kaydet: async (g) => {
      const tumu = await veri.yemekYerleri();
      if (tumu.some((k) => k.id !== (yer && yer.id) && k.isim.toLocaleLowerCase("tr") === g.isim.toLocaleLowerCase("tr"))) throw new Error("Bu adla başka bir yer var.");
      const kayit = await veri.kayitKaydet(TABLO, yer ? yer.id : null, (v) => {
        const yeni = { urunler: [], gunler: {}, odemeler: [], ...v, isim: g.isim };
        if (!yer && g.urun && g.urun.trim()) yeni.urunler = [{ id: veri.yeniKimlik(), ad: g.urun.trim(), fiyat: g.fiyat || 0 }];
        return yeni;
      });
      if (!yer) durum.secili = kayit.id;
      await yenile();
    },
  });
}

async function yerSil(yer) {
  if (!(await onayAc("Silinsin mi?", `'${yer.isim}' yeri, tüm günlük kayıtları ve ödemeleri silinsin mi?`))) return;
  try { await veri.kayitSil(TABLO, yer.id); } catch (e) { return toast(e.message, "hata"); }
  durum.secili = "";
  toast("Yer silindi", "basari");
  await yenile();
}

// ── Ürünler ve fiyatlar ─────────────────────────────────────────────────────
// Fiyat değişince "şu günden itibaren" geçerli olur: önceki günler eski fiyatıyla kalır (yemek_hesap.fiyatiUygula).
function urunFormu(yer, urun) {
  formAc({
    baslik: urun ? `Ürünü düzenle · ${urun.ad}` : `Yeni ürün · ${yer.isim}`, deger: urun ? { ad: urun.ad, fiyat: urun.fiyat, gecerlilik: isoTarih(bugun()) } : {},
    alanlar: [
      { ad: "ad", etiket: "Ürün adı", zorunlu: true, yerTutucu: "Örn. Kebap, Ayran" },
      { ad: "fiyat", etiket: "Birim fiyat (₺)", tur: "para", zorunlu: true, zorunluPozitif: true },
      ...(urun ? [{ ad: "gecerlilik", etiket: "Yeni fiyat şu günden itibaren geçerli", tur: "tarih", iso: true, bugun: true, ipucu: "Fiyatı değiştirdiyseniz: bu günden önceki günler eski fiyatıyla kalır." }] : []),
    ],
    kaydet: async (g) => {
      await veri.kayitKaydet(TABLO, yer.id, (v) => {
        const liste = Array.isArray(v.urunler) ? v.urunler : (v.urunler = []);
        if (liste.some((x) => x.id !== (urun && urun.id) && String(x.ad).toLocaleLowerCase("tr") === g.ad.toLocaleLowerCase("tr"))) throw new Error("Bu adla başka bir ürün var.");
        if (!urun) { liste.push({ id: veri.yeniKimlik(), ad: g.ad, fiyat: g.fiyat }); return v; }
        const i = liste.findIndex((x) => x.id === urun.id);
        if (i < 0) throw new Error("Ürün bulunamadı; başkası silmiş olabilir.");
        const fiyatDegisti = sayi(liste[i].fiyat) !== g.fiyat;
        liste[i] = { ...liste[i], ad: g.ad, fiyat: g.fiyat };
        if (fiyatDegisti) v.gunler = fiyatiUygula(v.gunler || {}, urun.id, g.fiyat, g.gecerlilik);
        return v;
      }, { bildirimsiz: true });
      await yenile();
    },
    sil: urun && (async () => {
      await veri.kayitKaydet(TABLO, yer.id, (v) => { v.urunler = (v.urunler || []).filter((x) => x.id !== urun.id); return v; }, { bildirimsiz: true });
      await yenile();
    }),
    silMesaj: "Bu ürün silinsin mi? Geçmiş günlerdeki kayıtları ve tutarları korunur; yalnızca yeni girişlerde çıkmaz.",
  });
}

// ── Günlük giriş ────────────────────────────────────────────────────────────
// Adet sayacı: büyük − / + düğmeleri ve elle yazılabilir kutu (telefonda tek elle "bugün 3 tane" girilir).
function sayac(ilk, degisti) {
  const girdi = h("input", { class: "girdi", type: "text", inputmode: "numeric", autocomplete: "off", value: String(ilk), "aria-label": "Adet" });
  const al = () => Math.max(0, Math.round(sayi(girdi.value)));
  const yaz = (n) => { girdi.value = String(Math.max(0, n)); degisti(); };
  girdi.addEventListener("input", degisti);
  return {
    kok: h("div", { class: "sayac" },
      h("button", { class: "ikon-dugme dolu", type: "button", "aria-label": "Azalt", onclick: () => yaz(al() - 1) }, ikon("eksi", 20)), girdi,
      h("button", { class: "ikon-dugme dolu", type: "button", "aria-label": "Artır", onclick: () => yaz(al() + 1) }, ikon("arti", 20))),
    deger: al, yaz,
  };
}

// iso: girilecek gün. Tarih değişince o günün kayıtlı adetleri gelir; kaydedince yalnızca o gün yazılır (başkasının girdiği diğer günler korunur).
async function gunPaneli(yerId, iso) {
  const ham = await veri.hamKayit(TABLO, yerId);
  if (!ham) return;
  const yer = yerKaydi(ham);
  if (!yer.urunler.length) { toast("Önce ürün ekleyin", "hata"); return; }
  const tarih = h("input", { class: "girdi", type: "date", value: iso, "aria-label": "Gün" });
  const sayaclar = new Map(yer.urunler.map((u) => [u.id, sayac(0, ozetle)]));
  const ozet = h("p", { class: "soluk" });
  const ozetTutar = h("span");
  const hata = h("p", { class: "hata-metin", role: "alert", hidden: true });
  const kaydet = h("button", { class: "dugme birincil genis", type: "submit" }, "Kaydet");
  const sil = h("button", { class: "dugme tehlike genis", type: "button", hidden: true, onclick: () => adetleriYaz(true) }, "Bu günü sil");
  const mevcut = () => (ham.gunler && ham.gunler[tarih.value]) || {};
  // O günde kayıtlı fiyat korunur; kayıtlı değilse ürünün şu anki fiyatı gösterilir (gunuYaz ile aynı kural)
  const fiyatOf = (u) => { const m = mevcut()[u.id]; return m && Number.isFinite(Number(m.fiyat)) ? Number(m.fiyat) : u.fiyat; };
  function ozetle() {
    const adet = yer.urunler.reduce((t, u) => t + sayaclar.get(u.id).deger(), 0);
    const tutar = yer.urunler.reduce((t, u) => t + sayaclar.get(u.id).deger() * fiyatOf(u), 0);
    if (!adet) { ozetTutar._son = 0; ozet.textContent = "Bu güne adet girilmedi"; return; }
    ozet.replaceChildren(`Toplam ${adet} adet · `, ozetTutar);
    tutarSayaci(ozetTutar, tutar, paraKesin, { sure: 450 });
  }
  function doldur() {
    for (const u of yer.urunler) { const m = mevcut()[u.id]; sayaclar.get(u.id).yaz(m ? Math.round(sayi(m.adet)) : 0); }
    sil.hidden = !Object.keys(mevcut()).length;
    ozetle();
  }
  tarih.addEventListener("change", () => { if (tarih.value) doldur(); });
  async function adetleriYaz(temizle = false) {
    if (!tarih.value) { hata.textContent = "Gün seçin."; hata.hidden = false; return; }
    const adetler = Object.fromEntries(yer.urunler.map((u) => [u.id, temizle ? 0 : sayaclar.get(u.id).deger()]));
    kaydet.disabled = true; hata.hidden = true;
    try {
      await veri.kayitKaydet(TABLO, yerId, (v) => { v.gunler = gunuYaz(v.gunler || {}, v.urunler || [], tarih.value, adetler); return v; }, { bildirimsiz: true });
      panel.kapat();
      toast(temizle ? "Gün silindi" : "Kaydedildi", "basari");
      await yenile();
    } catch (e) { hata.textContent = e.message; hata.hidden = false; kaydet.disabled = false; }
  }
  const bugunIso = isoTarih(bugun());
  const dun = new Date(bugun()); dun.setDate(dun.getDate() - 1);
  const hizli = (ad, v) => h("button", { class: "dugme ikincil kucuk", type: "button", onclick: () => { tarih.value = v; doldur(); } }, ad);
  const panel = panelAc(`Yemek girişi · ${yer.isim}`, h("form", { class: "form", onsubmit: (e) => { e.preventDefault(); adetleriYaz(); } },
    h("div", { class: "alan" }, h("span", {}, "Gün"), tarih, h("div", { class: "yemek-hizli" }, hizli("Bugün", bugunIso), hizli("Dün", isoTarih(dun)))),
    yer.urunler.map((u) => h("div", { class: "yemek-satir" },
      h("span", { class: "yemek-ad" }, h("span", { class: "satir-baslik" }, u.ad), h("span", { class: "satir-alt" }, `${paraKesin(u.fiyat)} / adet`)), sayaclar.get(u.id).kok)),
    ozet, hata, kaydet, sil), { odak: false });
  doldur();
}

// ── Ödeme ───────────────────────────────────────────────────────────────────
// kapsam: bu ödemenin kapattığı son gün; sonraki dönem ondan sonraki günden başlar.
function odemeFormu(yer, odemeId, varsayilan = {}) {
  const eski = odemeId ? yer.odemeler.find((o) => o.id === odemeId) : null;
  formAc({
    baslik: `${eski ? "Ödemeyi düzenle" : "Ödeme yap"} · ${yer.isim}`,
    deger: eski ? { tarih: eski.tarih ? trTarih(eski.tarih) : "", tutar: eski.tutar, kapsam: eski.kapsam || (eski.tarih ? isoTarih(eski.tarih) : ""), aciklama: eski.aciklama } : varsayilan,
    alanlar: [
      { ad: "tarih", etiket: "Ödeme tarihi", tur: "tarih", zorunlu: true, bugun: true },
      { ad: "tutar", etiket: "Tutar (₺)", tur: "para", zorunlu: true, zorunluPozitif: true },
      { ad: "kapsam", etiket: "Şu güne kadar olan yemekleri kapatır", tur: "tarih", iso: true, zorunlu: true, bugun: true, ipucu: "Sonraki dönem bu günden sonra başlar." },
      { ad: "aciklama", etiket: "Açıklama", tur: "uzun", buyuk: true, satir: 2, varsayilan: "", yerTutucu: "İsteğe bağlı" },
    ],
    kaydet: async (g) => {
      const kayit = { tarih: g.tarih, tutar: g.tutar, kapsam: g.kapsam, aciklama: g.aciklama };
      await veri.kayitKaydet(TABLO, yer.id, (v) => {
        const liste = Array.isArray(v.odemeler) ? v.odemeler : (v.odemeler = []);
        const i = eski ? liste.findIndex((x) => x.id === odemeId) : -1;
        if (i >= 0) liste[i] = { ...liste[i], ...kayit }; else liste.push({ id: veri.yeniKimlik(), ...kayit });
        return v;
      });
      durum.otoYer = "";   // dönem yeni ödemeye göre yeniden belirlenir
      await yenile();
    },
    sil: eski && (async () => {
      await veri.kayitKaydet(TABLO, yer.id, (v) => { v.odemeler = (v.odemeler || []).filter((x) => x.id !== odemeId); return v; });
      durum.otoYer = "";
      await yenile();
    }),
    silMesaj: "Bu ödeme silinsin mi?",
  });
}

// ── Ekran ───────────────────────────────────────────────────────────────────
const tabloYokMesaji = () => h("div", { class: "sayfa" }, h("div", { class: "form" }, h("div", { class: "karsilama" }, h("h2", {}, "Yemek Puantajı")),
  bosDurum("Yemek puantajı sunucuda henüz kurulu değil. Yöneticinin supabase\\yemek_puantaj.sql dosyasını uygulaması gerekir.")));

export async function ciz() {
  let liste;
  try { liste = (await veri.yemekYerleri()).slice().sort((a, b) => sirala(a.isim, b.isim)); }
  catch (e) { if (e.durum === 404) return tabloYokMesaji(); throw e; }
  const yaz = veri.yazabilir("sirket_karti");
  if (!liste.some((k) => k.id === durum.secili)) durum.secili = liste[0] ? liste[0].id : "";
  const yer = liste.find((x) => x.id === durum.secili) || null;

  const baslik = h("div", { class: "sk-ust" }, h("div", { class: "karsilama" }, h("h2", {}, "Yemek Puantajı")),
    yaz && h("button", { class: "dugme ekle kucuk", type: "button", onclick: () => yerFormu(null) }, ikon("arti", 16), "Yeni yer"));
  if (!yer) return h("div", { class: "sayfa" }, h("div", { class: "form" }, baslik, bosDurum("Henüz yer eklenmemiş. Yemek söylediğiniz yeri ekleyin; ürünlerini ve fiyatlarını girip günlük adetleri tutun.")));

  if (durum.otoYer !== yer.id) {
    durum.bas = durum.otoTarih = varsayilanBaslangic(yer);
    durum.bit = "";
    durum.otoYer = yer.id;
  }
  const t = toplamlar(yer);

  const secici = kart(h("label", { class: "alan" }, h("span", {}, "Yer seçiniz"),
    h("select", { class: "girdi kart-sec", "aria-label": "Yer seçiniz", onchange: (e) => { durum.secili = e.target.value; durum.kesilen = ""; yenile(); } },
      liste.map((x) => h("option", { value: x.id, selected: x.id === durum.secili }, x.isim))),
    h("span", { class: "soluk kart-sec-not" }, `${yer.urunler.length} ürün · ${yer.gunler.length} gün kaydı`)),
  yaz && h("details", { class: "sk-detay" }, h("summary", {}, "Yer işlemleri"),
    h("div", { class: "sk-arac" },
      h("button", { class: "dugme ikincil kucuk", type: "button", onclick: () => yerFormu(yer) }, "Adı düzenle"),
      h("button", { class: "dugme tehlike kucuk", type: "button", onclick: () => yerSil(yer) }, "Yeri sil"))));

  const islem = yaz && h("div", { class: "sk-islem" },
    h("button", { class: "dugme harcama", type: "button", onclick: () => (yer.urunler.length ? gunPaneli(yer.id, isoTarih(bugun())) : urunFormu(yer, null)) }, yer.urunler.length ? "Yemek ekle" : "Ürün ekle"),
    h("button", { class: "dugme odeme", type: "button", onclick: () => odemeFormu(yer, null, { tutar: donem().tutar || "", kapsam: durum.bit || isoTarih(bugun()) }) }, "Ödeme yap"));

  // Özet kartında yemek ve ödeme seçili dönemi, kalan borç tüm kayıtları gösterir
  const yemekYazi = h("p", { class: "sk-toplam-tutar kirmizi" }), odemeYazi = h("p", { class: "sk-toplam-tutar yesil" });
  const aralikNotu = h("p", { class: "ipucu" }), devirNotu = h("p", { class: "ipucu" });
  const ozetKarti = h("section", { class: `kart esn-kpi sk-ozet ${kalanTonu(t.kalan)}` },
    h("p", { class: "kart-etiket" }, t.kalan < -0.005 ? "Güncel kalan borç · Fazla ödeme" : "Güncel kalan borç"),
    gecisliTutar(h("p", { class: "buyuk-sayi" }), `${yer.id}:kalan`, t.kalan, (v) => paraKesin(Math.abs(v)), { farkYaz: paraKesin }),
    h("div", { class: "sk-toplam" },
      h("div", {}, h("p", { class: "kart-etiket" }, "Toplam yemek"), yemekYazi),
      h("div", {}, h("p", { class: "kart-etiket" }, "Toplam ödeme"), odemeYazi)),
    aralikNotu, devirNotu);

  // Ürünler ve fiyatlar: dokununca düzenlenir; eklemek yazma yetkisi ister
  const urunKarti = kart(h("div", { class: "kart-baslik" }, h("h3", {}, "Ürünler ve fiyatlar"),
    yaz && h("button", { class: "dugme ekle kucuk", type: "button", onclick: () => urunFormu(yer, null) }, ikon("arti", 16), "Ekle")),
  yer.urunler.length
    ? h("div", { class: "liste" }, yer.urunler.map((u) => satir({ baslik: u.ad, sag: paraKesin(u.fiyat), sagAlt: "/ adet", onclick: yaz ? () => urunFormu(yer, u) : undefined })))
    : bosDurum("Henüz ürün yok."));

  // Dönem: tarih aralığı ve sağlama; her değişiklikte yalnızca bu bölüm yenilenir (yazılırken ekran baştan çizilmez)
  const donem = () => donemOzeti(yer, durum.bas, durum.bit);
  const donemKap = h("div", { class: "form" });
  const tarihKutulari = [];
  const aralikMetni = () => (durum.bas && durum.bit ? `${gg(durum.bas)} – ${gg(durum.bit)}` : durum.bas ? `${gg(durum.bas)} ve sonrası` : durum.bit ? `${gg(durum.bit)} ve öncesi` : "Tüm kayıtlar");
  const aralikYazi = h("span", { class: "soluk" }, aralikMetni());
  const otoNot = h("p", { class: "ipucu" });
  const notuYaz = () => {
    const son = sonKapsam(yer);
    otoNot.textContent = son && durum.otoTarih && durum.bas === durum.otoTarih && !durum.bit ? `Son ödemenin kapattığı günden (${gg(son)}) sonrası otomatik seçildi; değiştirebilirsiniz.` : "";
    otoNot.hidden = !otoNot.textContent;
  };
  const ozetYaz = () => {
    const d = aralikToplami(yer, durum.bas, durum.bit);
    gecisliTutar(yemekYazi, `${yer.id}:yemek`, d.tutar, tl0);
    gecisliTutar(odemeYazi, `${yer.id}:odeme`, d.odenen, tl0);
    aralikNotu.textContent = `Yemek ve ödeme: ${durum.bas || durum.bit ? aralikMetni() : "tüm kayıtlar"}`;
    devirNotu.textContent = d.devreden ? `Önceki dönemden devreden ${d.devreden > 0 ? "borç" : "fazla ödeme"}: ${paraKesin(Math.abs(d.devreden))}` : "";
    devirNotu.hidden = !d.devreden;
  };
  const guncelle = () => { aralikYazi.textContent = aralikMetni(); notuYaz(); ozetYaz(); donemCiz(); };
  const tarihGirdisi = (alan, etiket) => {
    const g = h("input", { class: "girdi", type: "date", value: durum[alan], "aria-label": etiket, onchange: () => { durum[alan] = g.value; guncelle(); } });
    tarihKutulari.push([alan, g]);
    return h("label", { class: "alan" }, h("span", {}, etiket), g);
  };
  const tumKayitlar = () => { durum.bas = durum.bit = ""; tarihKutulari.forEach(([, g]) => { g.value = ""; }); guncelle(); };

  function donemCiz() {
    const d = donem();
    const sonuc = h("div", { class: "saglama-sonuc", role: "status" });
    const girdi = h("input", { class: "girdi", type: "text", inputmode: "decimal", autocomplete: "off", placeholder: "Örn. 12.450,00", value: durum.kesilen, "aria-label": "Yemekçinin kestiği tutar" });
    const sonucYaz = () => {
      durum.kesilen = girdi.value;
      const kesilen = sayi(girdi.value);
      sonuc.hidden = !girdi.value.trim();
      if (sonuc.hidden) return;
      const s = saglama(d.tutar, kesilen);
      sonuc.className = `saglama-sonuc ${s.durum}`;
      sonuc.textContent = s.durum === "esit" ? "Tutarlar eşit ✓" : s.durum === "fazla" ? `Yemekçi bizim hesabımızdan ${paraKesin(s.fark)} fazla yazmış` : `Yemekçi bizim hesabımızdan ${paraKesin(-s.fark)} eksik yazmış`;
    };
    girdi.addEventListener("input", sonucYaz);
    donemKap.replaceChildren(
      d.gunler.length
        ? h("div", { class: "liste" },
          d.urunler.map((u) => satir({ baslik: u.ad, alt: `${u.adet} adet × ${fiyatMetni(u)}`, sag: paraKesin(u.tutar) })),
          satir({ baslik: "Dönem toplamı", alt: `${d.adet} adet · ${d.gunler.length} gün`, sag: paraKesin(d.tutar), ton: "kirmizi" }))
        : bosDurum("Bu dönemde yemek kaydı yok."),
      h("label", { class: "alan" }, h("span", {}, "Yemekçinin kestiği tutar (sağlama)"), girdi,
        h("span", { class: "ipucu" }, "Yemekçinin faturadaki ya da söylediği tutarı yazın; bizim adet × fiyat toplamımızla karşılaştırılır.")),
      sonuc);
    sonucYaz();
    dokumListesi();
  }

  // Döküm: dönemdeki günler ile ödemeler tek listede, yeniden eskiye (aynı günde ödeme günün üstünde: ödeme o günü kapatır). Günler seçili dönemle sınırlıdır; ödemelerin tümü görünür.
  const gunKap = h("div");
  function dokumListesi() {
    const gunler = donem().gunler.map((g) => ({ tur: "gun", sira: g.gun, g }));
    const odemeler = yer.odemeler.map((o) => ({ tur: "odeme", sira: o.tarih ? isoTarih(o.tarih) : "", o }));
    const hepsi = [...gunler, ...odemeler].sort((a, b) => (a.sira !== b.sira ? (a.sira < b.sira ? 1 : -1) : (b.tur === "odeme") - (a.tur === "odeme")));
    gunKap.replaceChildren(hepsi.length
      ? sayfalamali(hepsi, (x) => {
        if (x.tur === "gun") {
          return satir({
            baslik: gunAdi(x.g.gun), alt: x.g.satirlar.map((s) => `${s.adet} ${s.ad}`).join(" · "), sag: paraKesin(x.g.tutar),
            onclick: yaz ? () => gunPaneli(yer.id, x.g.gun) : undefined, kayit: `yemek_puantaj/${yer.id}`,
          });
        }
        return satir({
          baslik: `Ödeme${x.o.aciklama ? ` · ${x.o.aciklama}` : ""}`, alt: [x.sira ? gg(x.sira) : "-", x.o.kapsam && x.o.kapsam !== x.sira ? `${gg(x.o.kapsam)} gününe kadar` : ""].filter(Boolean).join(" · "),
          sag: paraKesin(x.o.tutar), ton: "yesil", onclick: yaz ? () => odemeFormu(yer, x.o.id) : undefined, kayit: `yemek_puantaj/${yer.id}`,
        });
      }, 7)   // ilk açılışta 7 kayıt; "Daha fazla göster" 7'şer ekler
      : bosDurum("Bu dönemde kayıt yok."));
  }

  const donemKarti = kart(h("h3", {}, "Dönem özeti"),
    h("details", { class: "sk-detay" }, h("summary", {}, "Dönem: ", aralikYazi),
      h("div", { class: "alan" }, otoNot,
        h("div", { class: "iki-sutun sk-tarih" }, tarihGirdisi("bas", "Başlangıç tarihi"), tarihGirdisi("bit", "Bitiş tarihi")),
        h("div", { class: "sk-tarih-ust" }, h("button", { class: "dugme ikincil kucuk", type: "button", onclick: tumKayitlar }, "Tüm kayıtlar")))),
    // Çıktı, ekrandaki dönemi ve girilen sağlama tutarını basar; bu yüzden dönem ayarlarının hemen altında durur
    h("div", { class: "cikti-grup" },
      ciktiDugmeleri({ dosya: `yemek_${yer.isim.replace(/[^\p{L}\p{N}]+/gu, "_")}`,
        pdf: { yatay: false, altSol: "Yemek Puantajı", uret: (c) => yemekPdf(c, yer, donem(), aralikMetni(), sayi(durum.kesilen) || null) },
        xlsx: { uret: (c) => yemekXlsx(c, yer, donem(), aralikMetni(), sayi(durum.kesilen) || null) } })),
    donemKap);
  notuYaz();
  ozetYaz();
  donemCiz();

  // Sıra: kalan borç özeti, Döküm (günler + ödemeler), Ürünler ve fiyatlar, en altta Dönem özeti (tarih aralığı, çıktı ve sağlama)
  return h("div", { class: "sayfa" }, h("div", { class: "form" }, baslik, secici, islem, ozetKarti,
    h("h3", { class: "sk-baslik" }, "Döküm"), kart(gunKap), urunKarti, donemKarti));
}
