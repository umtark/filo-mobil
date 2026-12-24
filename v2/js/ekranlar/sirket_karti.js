// Şirket Kartı (masaüstündeki "Şirket Kartı" sayfasının aynısı): şirketin kartı olmadığı için personelin şahsi kartıyla yapılan harcamaların defteri.
// Harcama borcu artırır, ödeme (maaşa yatırma) bakiyeyi düşürür. Kartlar kendi `sirket_karti` tablosunda durur (kayıt = isim + islemler, esnaf defteriyle aynı biçim).
import { h, ikon, kart, segment, aramaKutusu, bosDurum, gunGruplu, sayfalamali, detayYenile, panelAc, toast, animOnay } from "../ui.js";
import * as veri from "../veri.js";
import { yurumeBakiyeleri } from "../hesap.js";
import { formAc, onayAc, trTarih } from "../form.js";
import { yapistirCoz, aylikHarcamaSerisi, islemSuz, sonHesapKapanisi, donemBaslangici, kapananIslemler, aralikToplami, taksitIslemi, taksitDurumu } from "../sirket_karti_hesap.js";
import { trendGrafigi, gecisliTutar, tl0 } from "../grafik.js";
import { ciktiDugmeleri } from "../cikti.js";
import { sirketKartiPdf } from "../cikti_muhasebe.js";
import { ayEtiketi } from "../ozet.js";
import { para, paraKesin, tarihYaz, sirala, isoTarih, bugun, ayAdi } from "../bicim.js";

// Tarih aralığı kart seçilince (sekme her açıldığında) son hesap kapanışının ertesinden otomatik gelir, bitiş sınırsızdır; kullanıcı istediği gibi değiştirebilir.
// otoKart: otomatik aralığın uygulandığı kart (ekran yenilense de kullanıcının değişikliği ezilmez); otoTarih: uygulanan başlangıç (ISO).
export const durum = { secili: "", tip: "hepsi", arama: "", bas: "", bit: "", otoKart: "", otoTarih: "", tikler: new Set() };
// Sekme yeniden açıldı: aralık bir sonraki çizimde kartın son kapanışına göre yeniden belirlenir; kontrol tikleri silinir.
export const sekmeAcildi = () => { durum.otoKart = ""; durum.tikler.clear(); };
// Kontrol tiki kaydedilmez; tutarı değişen kaydın tiki düşer.
const tikAnahtari = (i) => `${i.id}|${i.toplam}`;

const kalanTonu = (k) => (k > 0.005 ? "kirmizi" : k < -0.005 ? "yesil" : "kehribar");
const yenile = () => detayYenile({ kok: true });

// Kart (sirket_karti kaydı) ekle / adını düzenle / sil
function kartFormu(kart_) {
  formAc({
    baslik: kart_ ? "Kart adını düzenle" : "Yeni kart", deger: kart_ ? { isim: kart_.isim } : {},
    alanlar: [{ ad: "isim", etiket: "Kart sahibi / kart adı", zorunlu: true, yerTutucu: "Örn. Ali Yılmaz" }],
    kaydet: async (g) => {
      const tumu = await veri.sirketKartlari();
      if (tumu.some((k) => k.id !== (kart_ && kart_.id) && k.isim.toLocaleLowerCase("tr") === g.isim.toLocaleLowerCase("tr"))) throw new Error("Bu adla başka bir kart var.");
      const kayit = await veri.kayitKaydet("sirket_karti", kart_ ? kart_.id : null, (v) => ({ islemler: [], ...v, isim: g.isim }));
      if (!kart_) durum.secili = kayit.id;
      await yenile();
    },
  });
}

async function kartSil(kart_) {
  if (!(await onayAc("Silinsin mi?", `'${kart_.isim}' kartı ve tüm hareketleri silinsin mi?`))) return;
  try {
    await veri.kayitSil("sirket_karti", kart_.id);
  } catch (e) {
    return toast(e.message, "hata");
  }
  durum.secili = "";
  toast("Kart silindi", "basari");
  await yenile();
}

// Harcama ya da ödeme: masaüstüyle aynı kayıt biçimi (tarih gg.aa.yyyy, toplam = tutar)
function islemFormu(kartId, islemId, odeme) {
  veri.hamKayit("sirket_karti", kartId).then((k) => {
    if (!k) return;
    const eski = islemId ? (k.islemler || []).find((x) => x.id === islemId) : null;
    const odemeMi = eski ? Boolean(eski.is_odeme) : odeme;
    const taksitli = !eski && !odemeMi;
    formAc({
      baslik: `${eski ? "Kaydı düzenle" : odemeMi ? "Ödeme yap" : "Harcama ekle"} · ${k.isim}`,
      deger: eski ? { tarih: eski.tarih, aciklama: eski.aciklama, tutar: eski.toplam } : {},
      alanlar: [
        { ad: "tarih", etiket: "Tarih", tur: "tarih", zorunlu: true, bugun: true },
        { ad: "aciklama", etiket: "Açıklama", tur: "uzun", buyuk: true, satir: 2, varsayilan: "", yerTutucu: odemeMi ? "Örn. Maaşına yatırıldı" : "Örn. OFİS YEMEK ÜCRETİ" },
        { ad: "tutar", etiket: "Tutar (₺)", tur: "para", zorunlu: true, zorunluPozitif: true, ipucu: taksitli ? "Taksitliyse toplam tutarı yazın." : "" },
        ...(taksitli ? [{ yan: [
          { ad: "adet", etiket: "Taksit sayısı", tur: "sayi", tamSayi: true, yerTutucu: "Tek çekim" },
          { ad: "no", etiket: "Kaçıncı taksit", tur: "sayi", tamSayi: true, yerTutucu: "1" },
        ] }] : []),
      ],
      kaydet: async (g) => {
        const adet = taksitli ? g.adet : 0, no = g.no || 1;
        if (adet > 1 && (no < 1 || no > adet)) throw new Error(`Kaçıncı taksit 1 ile ${adet} arasında olmalı.`);
        const kayit = { tarih: g.tarih, plaka: "", islem_tipi: "", aciklama: g.aciklama, tutar: g.tutar, iscilik: 0, toplam: g.tutar, is_odeme: odemeMi };
        const plan = adet > 1 ? { id: veri.yeniKimlik(), aciklama: g.aciklama, toplam: g.tutar, adet, ilk: no, ilkTarih: g.tarih } : null;
        await veri.kayitKaydet("sirket_karti", kartId, (v) => {
          const liste = Array.isArray(v.islemler) ? v.islemler : (v.islemler = []);
          const i = eski ? liste.findIndex((x) => x.id === islemId) : -1;
          if (i >= 0) liste[i] = { ...liste[i], ...kayit };
          else if (plan) {
            v.taksitler = [...(v.taksitler || []).filter((p) => p.id !== plan.id), plan];
            liste.push(taksitIslemi(plan, no, g.tarih));
          } else liste.push({ id: veri.yeniKimlik(), ...kayit });
          return v;
        });
        await yenile();
      },
      sil: eski && (async () => {
        await veri.kayitKaydet("sirket_karti", kartId, (v) => { v.islemler = (v.islemler || []).filter((x) => x.id !== islemId); return v; });
        await yenile();
      }),
      silMesaj: "Bu işlem silinsin mi?",
    });
  });
}

// Sıradaki taksiti bugünün tarihiyle karta ekler; başka cihaz eklediyse ikinci kez eklenmez.
async function taksitEkle(kartId, planId, dugme) {
  dugme.disabled = true;
  try {
    let eklenen = null;
    await veri.kayitKaydet("sirket_karti", kartId, (v) => {
      const plan = (v.taksitler || []).find((p) => p.id === planId);
      const d = plan && taksitDurumu(plan, v.islemler || []);
      eklenen = d ? taksitIslemi(plan, d.no, trTarih(bugun())) : null;
      if (eklenen) v.islemler = [...(v.islemler || []), eklenen];
      return v;
    });
    if (eklenen) toast(`${eklenen.taksit_no}. taksit (${paraKesin(eklenen.toplam)}) eklendi`, "basari");
    await yenile();
  } catch (e) { toast(e.message, "hata"); dugme.disabled = false; }
}

async function taksitSil(kartId, plan) {
  if (!(await onayAc("Plan silinsin mi?", `'${plan.aciklama || "Taksit"}' için kalan taksitler hatırlatılmaz; eklenmiş kayıtlar silinmez.`))) return;
  try {
    await veri.kayitKaydet("sirket_karti", kartId, (v) => { v.taksitler = (v.taksitler || []).filter((p) => p.id !== plan.id); return v; });
    await yenile();
  } catch (e) { toast(e.message, "hata"); }
}

// Süren taksit planları: ayı gelen öne alınır ve bölüm açık gelir.
function taksitKarti(ham, yaz) {
  const planlar = (ham && ham.taksitler || []).map((p) => ({ p, d: taksitDurumu(p, ham.islemler || []) })).filter((x) => x.d)
    .sort((a, b) => a.d.ay.localeCompare(b.d.ay));
  if (!planlar.length) return null;
  const vadesi = planlar.filter((x) => x.d.vadesi).length;
  return h("details", { class: "kart sk-detay sk-taksit", open: vadesi > 0 },
    h("summary", {}, vadesi ? `Taksitler · ${vadesi} tanesi eklenmeyi bekliyor` : `Taksitler (${planlar.length})`),
    planlar.map(({ p, d }) => h("div", { class: "sk-taksit-satir" },
      h("span", { class: "satir-baslik" }, p.aciklama || "Taksitli harcama"),
      h("span", { class: "satir-alt" }, `${d.no}/${p.adet}. taksit · ${paraKesin(d.tutar)} · ${ayAdi(d.ay)} · eklenmemiş toplam ${paraKesin(d.kalanTutar)}`),
      yaz && h("div", { class: "sk-arac" },
        h("button", { class: `dugme kucuk ${d.vadesi ? "harcama" : "ikincil"}`, type: "button", onclick: (e) => taksitEkle(ham.id, p.id, e.currentTarget) }, d.vadesi ? `${d.no}/${p.adet} taksiti ekle` : "Şimdi ekle"),
        h("button", { class: "dugme ikincil kucuk", type: "button", onclick: () => taksitSil(ham.id, p) }, "Planı sil")))));
}

// Excel'den kopyalanan satırları karta ekler (Tarih | Açıklama | Harcama | Ödeme | Bakiye); yapıştırınca okunan satırlar özetlenir.
function yapistirPaneli(k) {
  const metin = h("textarea", { class: "girdi metin-alani", rows: "8", "aria-label": "Excel satırları", placeholder: "11.12.2026\tÇARŞABUK LASTİK BORÇ KAPAMA\t14.000,00 ₺", spellcheck: "false" });
  const ozet = h("p", { class: "soluk" });
  const hata = h("p", { class: "hata-metin", role: "alert", hidden: true });
  const ekle = h("button", { class: "dugme birincil genis", type: "submit", disabled: true }, "İçe aktar");
  let okunan = [];
  metin.addEventListener("input", () => {
    const { islemler, atlanan } = yapistirCoz(metin.value, () => veri.yeniKimlik());
    okunan = islemler;
    const harcama = islemler.reduce((t, i) => t + (i.is_odeme ? 0 : i.toplam), 0), odeme = islemler.reduce((t, i) => t + (i.is_odeme ? i.toplam : 0), 0);
    ozet.textContent = metin.value.trim() ? `${islemler.length} satır okundu · Harcama ${para(harcama)} · Ödeme ${para(odeme)} · ${atlanan} satır atlandı` : "";
    ekle.disabled = !islemler.length;
  });
  const panel = panelAc(`Excel'den yapıştır · ${k.isim}`, h("form", { class: "form", onsubmit: async (e) => {
    e.preventDefault();
    ekle.disabled = true;
    try {
      await veri.kayitKaydet("sirket_karti", k.id, (v) => { v.islemler = [...(Array.isArray(v.islemler) ? v.islemler : []), ...okunan]; return v; });
      panel.kapat();
      toast(`${okunan.length} işlem karta eklendi`, "basari");
      await yenile();
    } catch (err) { hata.textContent = err.message; hata.hidden = false; ekle.disabled = false; }
  } },
  h("p", { class: "ipucu" }, "Excel'de satırları kopyalayıp aşağıya yapıştırın. Sütunlar: Tarih | Açıklama | Harcama | Ödeme. Bakiye sütunu ve tarihi/tutarı olmayan satırlar atlanır."),
  h("label", { class: "alan" }, h("span", {}, "Excel satırları"), metin), ozet, hata, ekle));
}

// tik: { acik, degisti(acik) } verilirse satırın soluna kontrol kutusu konur; tikli satır yeşil olur.
function islemSatiri({ i, kalan }, kartId, yaz, tik) {
  const [ok, ton] = kalan > 0.005 ? ["▲ ", "kirmizi"] : kalan < -0.005 ? ["▼ -", "yesil"] : ["", ""];
  const govde = [
    h("span", { class: "satir-metin" }, h("span", { class: "satir-baslik" }, i.aciklama || (i.odeme ? "Ödeme" : "-")), h("span", { class: "satir-alt" }, tarihYaz(i.tarih))),
    h("span", { class: "satir-sag " + (i.odeme ? "yesil" : "kirmizi") },
      h("span", { class: "satir-tutar" }, (i.odeme ? "" : "+") + paraKesin(i.toplam)),
      h("span", { class: "satir-alt " + ton }, `Kalan borç: ${ok}${paraKesin(Math.abs(kalan))}`)),
  ];
  const satir_ = yaz && i.id
    ? h("button", { class: "satir", type: "button", onclick: () => islemFormu(kartId, i.id), "data-kayit": `sirket_karti/${kartId}` }, [...govde, h("span", { class: "satir-ok" })])
    : h("div", { class: "satir", "data-kayit": `sirket_karti/${kartId}` }, govde);
  if (!tik) return satir_;
  const kap = h("div", { class: "sk-satir" + (tik.acik ? " tikli" : "") });
  const kutu = animOnay({ isaretli: tik.acik, degisti: (a) => { kap.classList.toggle("tikli", a); tik.degisti(a); } });
  kutu.setAttribute("aria-label", `Kontrol edildi: ${i.aciklama || paraKesin(i.toplam)}`);
  kap.append(kutu, satir_);
  return kap;
}

export async function ciz() {
  const liste = (await veri.sirketKartlari()).slice().sort((a, b) => sirala(a.isim, b.isim));
  const yaz = veri.yazabilir("sirket_karti");
  if (!liste.some((k) => k.id === durum.secili)) durum.secili = liste[0] ? liste[0].id : "";
  const k = liste.find((x) => x.id === durum.secili) || null;

  const ust = [
    h("div", { class: "sk-ust" },
      h("div", { class: "karsilama" }, h("h2", {}, "Şirket Kartı")),
      yaz && h("button", { class: "dugme ekle kucuk", type: "button", onclick: () => kartFormu(null) }, ikon("arti", 16), "Yeni kart")),
    liste.length > 0 && kart(h("label", { class: "alan" }, h("span", {}, "Kart seçiniz"),
      h("select", { class: "girdi kart-sec", "aria-label": "Kart seçiniz", onchange: (e) => { durum.secili = e.target.value; durum.tikler.clear(); yenile(); } },
        liste.map((x) => h("option", { value: x.id, selected: x.id === durum.secili }, x.isim))),
      k && h("span", { class: "soluk kart-sec-not" }, `${k.isim.length > 22 ? `${k.isim} · ` : ""}${k.islemler.length} işlem`)),
    // Seyrek kullanılan kart işlemleri kapalı durur: son işlemler ekranda yukarıda kalır
    yaz && k && h("details", { class: "sk-detay" }, h("summary", {}, "Kart işlemleri"),
      h("div", { class: "sk-arac" },
        h("button", { class: "dugme ikincil kucuk", type: "button", onclick: () => yapistirPaneli(k) }, "Excel'den yapıştır"),
        h("button", { class: "dugme ikincil kucuk", type: "button", onclick: () => kartFormu(k) }, "Adı düzenle"),
        h("button", { class: "dugme tehlike kucuk", type: "button", onclick: () => kartSil(k) }, "Kartı sil")))),
  ];
  const duzen = yaz && k && h("div", { class: "sk-islem" },
    h("button", { class: "dugme harcama", type: "button", onclick: () => islemFormu(k.id, null, false) }, "Harcama ekle"),
    h("button", { class: "dugme odeme", type: "button", onclick: () => islemFormu(k.id, null, true) }, "Ödeme yap"));
  if (!k) return h("div", { class: "sayfa" }, h("div", { class: "form" }, ...ust, duzen, bosDurum("Henüz kart eklenmemiş.")));

  // Kalan borç kartın TÜM geçmişinden yürür; süzgeç (tip, arama, tarih aralığı) yalnızca satırları gizler. Aynı gün sonradan girilen üstte.
  const bakiyeler = yurumeBakiyeleri(k.islemler);
  const tumSatirlar = k.islemler.map((i, sira) => ({ i, kalan: bakiyeler.get(i), sira }))
    .sort((a, b) => (b.i.tarih ? b.i.tarih.getTime() : 0) - (a.i.tarih ? a.i.tarih.getTime() : 0) || b.sira - a.sira);
  const baslangic = donemBaslangici(k.islemler), oto = baslangic ? isoTarih(baslangic) : "";
  // Kullanıcı tarihe dokunmadıysa aralık yalnızca geriye genişler: kapanışla aynı gün girilen kayıt gizlenmesin
  if (durum.otoKart !== k.id || (durum.bas === durum.otoTarih && !durum.bit && oto < durum.otoTarih)) {
    durum.bas = durum.otoTarih = oto;
    durum.bit = "";
    durum.otoKart = k.id;
  }
  // Otomatik aralıkta kapatma ödemesi ve öncesi, aynı gün olsa da döneme girmez
  const kapanan = kapananIslemler(k.islemler);
  const haric = () => (oto && durum.bas === oto && durum.otoTarih === oto ? kapanan : null);
  const suz = () => islemSuz(tumSatirlar, { ...durum, haric: haric() });

  // Arama yazılırken ekran baştan çizilmez (odak kaybolmasın): yalnızca sonuç alanı yenilenir.
  const sonucKap = h("div", { class: "form" });
  // Kontrol şeridi: kaydırınca üstte sabit kalır; tikli kayıtların (kartın tamamında) ve listedeki tiksizlerin toplamı.
  const tikCubugu = h("div", { class: "sk-tik-cubugu", role: "status" });
  let listedekiler = [];
  const topla = (l, odeme) => l.reduce((t, i) => t + (i.odeme === odeme ? i.toplam : 0), 0);
  const tikYaz = () => {
    const tikli = k.islemler.filter((i) => durum.tikler.has(tikAnahtari(i)));
    const tiksiz = listedekiler.filter((i) => !durum.tikler.has(tikAnahtari(i)));
    tikCubugu.classList.toggle("dolu", tikli.length > 0);
    tikCubugu.replaceChildren(...[
      h("div", {},
        h("p", { class: "sk-tik-ana" }, tikli.length ? `${tikli.length} tikli · ${paraKesin(topla(tikli, false))}` : "Kontrol için satırları tikleyin"),
        h("p", { class: "satir-alt" }, [topla(tikli, true) ? `Tikli ödeme ${paraKesin(topla(tikli, true))}` : "", `Tiksiz ${tiksiz.length} işlem · ${paraKesin(topla(tiksiz, false))}`].filter(Boolean).join(" · "))),
      tikli.length > 0 && h("button", { class: "dugme ikincil kucuk", type: "button", onclick: () => { durum.tikler.clear(); yenile(); } }, "Temizle")].filter(Boolean));
  };
  const tikli = (x) => ({
    acik: durum.tikler.has(tikAnahtari(x.i)),
    degisti: (a) => { if (a) durum.tikler.add(tikAnahtari(x.i)); else durum.tikler.delete(tikAnahtari(x.i)); tikYaz(); },
  });
  const sonucCiz = () => {
    const satirlar = suz();
    listedekiler = satirlar.map((x) => x.i);
    tikYaz();
    sonucKap.replaceChildren(
      h("p", { class: "soluk ozet-satir" }, `${satirlar.length} işlem`),
      satirlar.length
        ? sayfalamali(satirlar, gunGruplu(satirlar, (x) => islemSatiri(x, k.id, yaz, x.i.id ? tikli(x) : null), (x) => x.i.tarih, (gun) => {
          const b = gun.reduce((t, x) => t + (x.i.odeme ? 0 : x.i.toplam), 0), o = gun.reduce((t, x) => t + (x.i.odeme ? x.i.toplam : 0), 0);
          return [b ? `Harcama ${para(b)}` : "", o ? `Ödeme ${para(o)}` : ""].filter(Boolean).join(" · ");
        }), 15)
        : bosDurum("Bu görünümde işlem yok."));
  };
  const tarihKutulari = [];
  const gg = (s) => (s ? s.split("-").reverse().join(".") : "");
  const tarihOzeti = () => (durum.bas && durum.bit ? `${gg(durum.bas)} – ${gg(durum.bit)}` : durum.bas ? `${gg(durum.bas)} ve sonrası` : durum.bit ? `${gg(durum.bit)} ve öncesi` : "Tüm kayıtlar");
  const tarihOzetYazi = h("span", { class: "soluk" }, tarihOzeti());
  const otoNot = h("p", { class: "ipucu" });
  const kapanis = sonHesapKapanisi(k.islemler);
  const notuYaz = () => { otoNot.textContent = kapanis && durum.otoTarih && durum.bas === durum.otoTarih && !durum.bit ? `Son hesap kapanışına (${gg(isoTarih(kapanis))}) göre otomatik seçildi; değiştirebilirsiniz.` : ""; otoNot.hidden = !otoNot.textContent; };
  notuYaz();
  // Özet kartında harcama ve ödeme seçili tarih aralığını, kalan borç tüm kayıtları gösterir
  const harcamaYazi = h("p", { class: "sk-toplam-tutar kirmizi" }), odemeYazi = h("p", { class: "sk-toplam-tutar yesil" });
  const aralikNotu = h("p", { class: "ipucu" }), devirNotu = h("p", { class: "ipucu" });
  const ozetYaz = () => {
    const t = aralikToplami(k.islemler, durum.bas, durum.bit, haric());
    gecisliTutar(harcamaYazi, `${k.id}:harcama`, t.harcama, tl0);
    gecisliTutar(odemeYazi, `${k.id}:odeme`, t.odeme, tl0);
    aralikNotu.textContent = `Harcama ve ödeme: ${haric() && kapanis ? `${gg(isoTarih(kapanis))} hesap kapatmasından sonrası` : durum.bas || durum.bit ? tarihOzeti() : "tüm kayıtlar"}`;
    devirNotu.textContent = t.devreden ? `Önceki dönemden devreden ${t.devreden > 0 ? "borç" : "fazla ödeme"}: ${paraKesin(Math.abs(t.devreden))}` : "";
    devirNotu.hidden = !t.devreden;
  };
  ozetYaz();
  const tarihGuncelle = () => { tarihOzetYazi.textContent = tarihOzeti(); notuYaz(); ozetYaz(); sonucCiz(); };
  const tarihGirdisi = (alan, etiket) => {
    const g = h("input", { class: "girdi", type: "date", value: durum[alan], "aria-label": etiket, onchange: () => { durum[alan] = g.value; tarihGuncelle(); } });
    tarihKutulari.push([alan, g]);
    return h("label", { class: "alan" }, h("span", {}, etiket), g);
  };
  // Boş tarih = sınırsız: tüm kayıtlar görünür
  const tumKayitlar = () => { durum.bas = durum.bit = ""; tarihKutulari.forEach(([, g]) => { g.value = ""; }); tarihGuncelle(); };
  const tipKap = h("div");
  const tipCiz = () => tipKap.replaceChildren(segment([["hepsi", "Tümü"], ["harcama", "Harcamalar"], ["odeme", "Ödemeler"]], durum.tip, (t) => { durum.tip = t; tipCiz(); sonucCiz(); }));
  tipCiz();
  sonucCiz();

  const aylik = aylikHarcamaSerisi(k.islemler).map((x) => ({ ...x, etiket: ayEtiketi(x.ay) }));
  const ham = await veri.hamKayit("sirket_karti", k.id);

  return h("div", { class: "sayfa" }, h("div", { class: "form" }, ...ust, duzen,
    // Tek özet kartı: kalan borç büyük, toplamlar altında küçük; işlemler hemen arkasından başlar
    h("section", { class: `kart esn-kpi sk-ozet ${kalanTonu(k.bakiye)}` },
      h("p", { class: "kart-etiket" }, k.bakiye < -0.005 ? "Güncel kalan borç · Fazla ödeme" : "Güncel kalan borç"),
      gecisliTutar(h("p", { class: "buyuk-sayi" }), `${k.id}:kalan`, k.bakiye, (v) => paraKesin(Math.abs(v)), { farkYaz: paraKesin }),
      h("div", { class: "sk-toplam" },
        h("div", {}, h("p", { class: "kart-etiket" }, "Toplam harcama"), harcamaYazi),
        h("div", {}, h("p", { class: "kart-etiket" }, "Toplam ödeme"), odemeYazi)),
      aralikNotu, devirNotu),
    taksitKarti(ham, yaz),
    h("h3", { class: "sk-baslik" }, "Son işlemler"),
    kart(aramaKutusu(durum.arama, (v) => { durum.arama = v; sonucCiz(); }, "Açıklama, tarih, tutar ara"),
      tipKap,
      h("details", { class: "sk-detay" }, h("summary", {}, "Tarih aralığı: ", tarihOzetYazi),
        h("div", { class: "alan" }, otoNot,
          h("div", { class: "iki-sutun sk-tarih" }, tarihGirdisi("bas", "Başlangıç tarihi"), tarihGirdisi("bit", "Bitiş tarihi")),
          h("div", { class: "sk-tarih-ust" }, h("button", { class: "dugme ikincil kucuk", type: "button", onclick: tumKayitlar }, "Tüm kayıtlar")))),
      // PDF, o an süzülmüş (tarih aralığı, tür, arama) satırları basar; bu yüzden süzgeçlerin hemen altında durur
      h("div", { class: "cikti-grup" },
        ciktiDugmeleri({ dosya: `sirket_karti_${k.isim.replace(/[^\p{L}\p{N}]+/gu, "_")}`, pdf: { yatay: true, altSol: "Şirket Kartı Hesap Ekstresi", uret: (c) => sirketKartiPdf(c, k, suz(), tarihOzeti()) } }))),
    tikCubugu,
    sonucKap,
    aylik.length > 0 && h("details", { class: "kart sk-detay sk-grafik" }, h("summary", {}, "Aylık harcama grafiği"),
      trendGrafigi(aylik, null, { gelir: "Ödeme", gider: "Harcama", net: "Kalan borç", baslik: "Aylık harcama ve ödeme" }))));
}

// Bildirimden: kart seçilir (kayıt silinmişse false).
export async function kayitAc(id) {
  if (!(await veri.sirketKartlari()).some((k) => k.id === id)) return false;
  durum.secili = id;
  return true;
}
