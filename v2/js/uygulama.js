// Uygulama kabuğu: açılış, giriş, soldan açılan menü (masaüstündeki yan menü), sekme değişimi.
import * as api from "./api.js";
import * as veri from "./veri.js";
import { marka, markaDinle, markaOnbellektenYukle, sirketBaslangici, sirketBilgisiYukle, sirketKaydet } from "./marka.js";
import { sirketKodunuNormalle } from "./kimlik.js";
import { VARSAYILAN_MARKA } from "./marka_normal.js";
import { h, ikon, toast, panelAc, yukleniyor, hataGoster, kokYenileyiciAyarla, tumDetaylariKapat, detayYenile, sayfalamaHatirla, sayfalamaBirak, uyariKutusu, animOnay, parolaAlani, cipler, telif, kayitiVurgula } from "./ui.js";
import { mesajdanKayitlar } from "./bildirim_hedef.js";
import * as bugun from "./ekranlar/bugun.js";
import * as okul from "./ekranlar/okul.js";
import * as muhasebe from "./ekranlar/muhasebe.js";
import * as filo from "./ekranlar/filo.js";
import * as kiralik from "./ekranlar/kiralik.js";
import * as sirketKarti from "./ekranlar/sirket_karti.js";
import * as yemek from "./ekranlar/yemek.js";
import * as hesap from "./ekranlar/hesap.js";
import * as evrak from "./ekranlar/evrak.js";
import * as kullanicilar from "./ekranlar/kullanicilar.js";
import { zilDugmesi, okunmamisTazele, bildirimGitAyarla, bildirimIzniIste } from "./bildirim.js";
import * as yonetim from "./ekranlar/yonetim.js";
import * as sofor from "./ekranlar/sofor.js";
import * as konum from "./konum.js";
import { durumEkrani } from "./ekranlar/durum.js";
import { basvuruEkrani } from "./ekranlar/basvuru.js";
import { MENU, ALT_CUBUK_SIRASI } from "./menu.js";
import * as profil from "./profil.js";
import { metin, duz } from "./metin.js";
import { kurulumIpucu } from "./kurulum.js";
import { tercihYedekle } from "./yedek.js";
import { sekmeKaydet, geriYukle, sonDurum, durumuSil } from "./durum_koruma.js";
import { gecmisiHazirla, sekmeGecmisi, geriDinle } from "./gecmis.js";

const kok = document.getElementById("uygulama");
const HATIRLA_ANAHTARI = "filo2.hatirla";
const KULLANICI_ANAHTARI = "filo2.kullanici";
const depoOku = (a) => { try { return localStorage.getItem(a) || ""; } catch { return ""; } };
const depoYaz = (a, d) => { try { if (d) localStorage.setItem(a, d); else localStorage.removeItem(a); tercihYedekle(); } catch { /* depolama kapalı */ } };

// Masaüstündeki yan menüyle aynı modüller (menu.js) + yalnızca platform yöneticisine görünen Yönetim. Ayarlar herkese açık:
// mobilde hesap, lisans ve çıkış bilgisi içerir (masaüstündeki gibi yetkiye bağlı bir ayar sayfası yoktur).
const EKRANLAR = {
  dashboard: () => bugun.ciz(sekmeyeGit),
  sirket_evrak: () => evrak.ciz(),
  sirket_karti: (alt) => (alt === "yemek" ? yemek.ciz() : sirketKarti.ciz()),
  fatura: (alt) => muhasebe.faturaSayfasi(alt),
  arac: (alt) => filo.aracSayfasi(alt),
  kiralik: (alt) => kiralik.ciz(alt),
  esnaf: () => muhasebe.esnafSayfasi(),
  petrol: () => muhasebe.akaryakitSayfasi(),
  ic_hizmet: () => filo.icHizmetSayfasi(),
  okul: (alt) => okul.ciz(alt),
  ayarlar: (alt) => (alt === "kullanicilar" ? kullanicilar.ciz() : alt === "yonetim" && veri.baglam.platform ? yonetim.ciz({ yenile: yeniden }) : hesap.ciz({ cikis, yenile: tazele })),
};
// Yönetim (yalnızca platform yöneticisi) Ayarlar'ın üçüncü alt sekmesidir: Hesap, Kullanıcılar, Yönetim.
const SEKMELER = [
  ...MENU.map((m) => ({ ...m, goster: m.id === "ayarlar" ? () => veri.izinVar(m.izin) || veri.baglam.platform : () => veri.izinVar(m.izin), ciz: EKRANLAR[m.id] })),
  // Şoför hesabının tek ekranı: mesai ve konum paylaşımı (şoför işaretli kullanıcılarda görünür)
  { id: "sofor", ad: "Şoför", ikon: "konum", alt: [], goster: () => Boolean(veri.baglam.uye && veri.baglam.uye.sofor), ciz: () => sofor.ciz() },
];
const simge = (s, boyut) => (s.resim ? h("img", { class: "menu-resim", src: s.resim, alt: "", width: boyut, height: boyut, draggable: "false" }) : ikon(s.ikon, boyut));

let aktif = null;
const aktifAlt = {};   // modül -> son açık alt başlık (masaüstündeki sekme seçimi gibi hatırlanır)
let cizimSirasi = 0;
let icerik, baslik, baslikIkonu, altCubugu, menuDugmesi, bildirim, gorunenSekmeler = [];
let kabukAcik = false;
let durumAcik = false;   // bloke / bakım ekranı gösteriliyor
let cekmece = null;
const yoneticiMi = () => ["sahip", "yonetici"].includes(veri.baglam.uye && veri.baglam.uye.rol);
const altlar = (s) => (s.alt || []).filter(([k]) => (k !== "kullanicilar" || yoneticiMi()) && (k !== "yonetim" || veri.baglam.platform));
const altSecimi = (s) => { const l = altlar(s); return (l.find(([k]) => k === aktifAlt[s.id]) || l[0] || [])[0]; };

// ── Açılış ──────────────────────────────────────────────────────────────────
async function baslat() {
  tumDetaylariKapat();
  const sirket = sirketBaslangici();
  markaOnbellektenYukle(sirket.kod);
  if (sirket.kod) sirketBilgisiYukle(sirket.kod);   // beklenmez: giriş ekranı son bilinen markayla anında açılır, taze marka gelince güncellenir
  if (!api.yapilandirildi()) return kurulumEkrani();
  if (!api.girisVar()) return girisEkrani();
  kok.replaceChildren(h("div", { class: "tam-ekran" }, yukleniyor(3)));
  try {
    if (!(await veri.baglamKur())) return hataEkrani("Bu hesap henüz bir işletmeye bağlı değil. Yöneticinizden hesabınızı işletmeye eklemesini isteyin.", false);
  } catch (e) {
    if (!api.girisVar() || e.durum === 401) return girisEkrani();
    return hataEkrani(e.message, true);
  }
  const durum = veri.durumTuru();
  if (durum) return durumGoster(durum);
  kabuk();
}

function durumGoster(tur) {
  cekmeceKapat(false);
  tumDetaylariKapat();
  kabukAcik = false;
  durumAcik = true;
  aktif = null;
  kok.replaceChildren(durumEkrani({ tur, mesaj: veri.baglam.bakim && veri.baglam.bakim.mesaj, yenile: baslat, cikis }));
  if (tur === "erisim") konum.surdur();   // hiçbir sekmeye izni olmayan üyenin konumu da paylaşılır (kabuk hiç kurulmaz)
}

function kurulumEkrani() {
  kok.replaceChildren(h("main", { class: "tam-ekran giris" },
    h("h1", {}, "Kurulum gerekli"),
    h("p", { class: "soluk" }, "mobilv2/js/config.js dosyasındaki ANON_KEY boş. Supabase panelinden Project Settings > API Keys bölümündeki anon public anahtarını yazın.")));
}

function hataEkrani(mesaj, tekrar) {
  kabukAcik = false;
  durumAcik = false;
  kok.replaceChildren(h("main", { class: "tam-ekran giris" }, h("h1", {}, "Açılamadı"), hataGoster({ message: mesaj }, tekrar ? baslat : null),
    h("button", { class: "dugme ikincil", onclick: cikis }, duz("settings_session_logout"))));
}

function girisEkrani(hata = "") {
  durumuSil();   // oturum yok: başka kullanıcıya eski ekran durumu gösterilmesin
  kabukAcik = false;
  durumAcik = false;
  const sirket = sirketBaslangici();
  const sirketGirdisi = h("input", { class: "girdi", type: "text", inputmode: "numeric", pattern: "[0-9]*", maxlength: "6", autocomplete: "off", spellcheck: "false", required: true,
    "aria-label": "Şirket kodu", placeholder: "Şirket kodu (6 haneli)", value: sirket.kod, readonly: sirket.kilitli });
  // "Beni hatırla" masaüstündeki gibi kullanıcı adını hatırlar; telefonda ayrıca oturumu cihazda açık tutar.
  const hatirlaAcik = depoOku(HATIRLA_ANAHTARI) !== "0";
  const kayitliAd = hatirlaAcik ? depoOku(KULLANICI_ANAHTARI) : "";
  const eposta = h("input", { class: "girdi", type: "text", autocomplete: "username", autocapitalize: "none", spellcheck: "false", required: true, "aria-label": metin("kullanici_ad_placeholder"), placeholder: metin("kullanici_ad_placeholder"), value: kayitliAd });
  const parola = h("input", { class: "girdi", type: "password", autocomplete: "current-password", required: true, "aria-label": metin("kullanici_sifre_placeholder"), placeholder: metin("kullanici_sifre_placeholder") });
  const hatirla = animOnay({ etiket: metin("login_hatirla"), isaretli: hatirlaAcik });
  const mesaj = h("p", { class: "hata-metin", role: "alert", hidden: !hata }, hata);
  const dugme = h("button", { class: "dugme birincil genis", type: "submit" }, metin("giris_yap"));
  // Şirket kodu yazılırken marka (ad + logo) canlı güncellenir; geçerli kod yoksa varsayılan görünüm kalır.
  let bekleme = null;
  sirketGirdisi.addEventListener("input", () => {
    clearTimeout(bekleme);
    bekleme = setTimeout(() => {
      const k = sirketKodunuNormalle(sirketGirdisi.value);
      if (k) { markaOnbellektenYukle(k); sirketBilgisiYukle(k); }
    }, 350);
  });
  const form = h("form", { class: "form", onsubmit: async (e) => {
    e.preventDefault();
    const kod = sirketKodunuNormalle(sirketGirdisi.value);
    const sifirla = () => { dugme.disabled = false; dugme.textContent = metin("giris_yap"); };
    const hataYaz = (m) => { sifirla(); mesaj.textContent = m; mesaj.hidden = false; };
    if (!kod) return hataYaz("Şirket kodunu yazın: 6 haneli rakam. Kodu yöneticiniz verir.");
    dugme.disabled = true; dugme.textContent = duz("giris_yapiliyor"); mesaj.hidden = true;
    const bilgi = await sirketBilgisiYukle(kod);
    if (bilgi.durum === "yok") {
      const basvuru = await api.rpc("sirket_basvuru_durumu", { p_kod: kod }).catch(() => null);
      if (basvuru === "bekliyor") return hataYaz("Bu şirket için başvurunuz alındı ve onay bekliyor. Onaylanınca aynı kodla giriş yapabilirsiniz.");
      if (basvuru === "reddedildi") return hataYaz("Bu şirket başvurusu kabul edilmedi. Ayrıntı için bizimle iletişime geçin.");
      return hataYaz("Şirket kodu bulunamadı. Kodu kontrol edin.");
    }
    if (bilgi.durum === "hata") return hataYaz(duz("login_hata_sunucu"));
    try {
      await api.girisYap(eposta.value.trim(), parola.value, bilgi.alan, hatirla.deger());
      sirketKaydet(kod);
      depoYaz(HATIRLA_ANAHTARI, hatirla.deger() ? "1" : "0");
      depoYaz(KULLANICI_ANAHTARI, hatirla.deger() ? eposta.value.trim() : "");
      await baslat();
      veri.sahibeBildir("Giriş", "uygulamaya giriş yaptı (mobil)");   // masaüstüyle aynı: sahip ve yöneticiler kimin girdiğini görür
    }
    catch (err) { hataYaz(err.message); }
  } }, sirketGirdisi, eposta, parolaAlani(parola), hatirla, mesaj, dugme);
  const logo = h("img", { class: "marka-logo", src: marka.logo, alt: "", height: "56" });
  const markaBasligi = h("h1", {}, marka.ad);
  const markaKabi = h("div", { class: "marka" }, logo, markaBasligi);
  const markaCiz = () => {
    logo.src = marka.logo;
    markaBasligi.textContent = marka.ad;
    markaKabi.classList.toggle("ozel", marka.logo !== VARSAYILAN_MARKA.logo);   // işletmenin kendi logosu: ortada büyük, ad alt yazı
  };
  markaCiz();
  markaDinle(() => {
    if (!logo.isConnected) return false;   // giriş ekranı kapandı
    markaCiz();
  });
  kok.replaceChildren(h("main", { class: "tam-ekran giris" }, markaKabi, form,
    h("button", { class: "baglanti-dugme", type: "button", onclick: () => kok.replaceChildren(basvuruEkrani({ geri: () => girisEkrani(), ad: "" })) }, "Yeni şirket başvurusu"), telif()));
  (kayitliAd ? parola : eposta).focus();   // masaüstündeki gibi: kayıtlı kullanıcı varsa şifreye odaklanır
}

function avatarOlustur(ad) {
  const el = h("span", { class: "avatar", "aria-hidden": "true" }, (ad[0] || "?").toLocaleUpperCase("tr"));
  profil.avatarUygula(el);
  return el;
}

// Menüdeki avatara dokununca: menü kapanır, fotoğraf seç / kaldır paneli açılır (menü yeniden açılınca avatar güncel fotoğrafı gösterir).
function profilPaneli(ad) {
  cekmeceKapat(false);
  panelAc("Profil fotoğrafı", h("div", { class: "form" }, profil.fotoBolumu(ad)));
}
// Menüde kullanıcıya dokununca: Ayarlar > Hesap (profil, rol, yetki, lisans) açılır; Ayarlar bu kullanıcıya kapalıysa (ör. şoför) yalnızca fotoğraf paneli açılır.
function profileGit(ad) {
  if (!gorunenSekmeler.some((s) => s.id === "ayarlar")) return profilPaneli(ad);
  cekmeceKapat(false);
  sekmeyeGit("ayarlar", "hesap");
}
async function cikis() {
  cekmeceKapat(false);
  if (konum.durumOku().acik) await konum.bitir();   // şoför çıkış yaparken mesai kapanır (oturum kapanmadan sunucuya bildirilir)
  if (kabukAcik) veri.cevrimdisiBildir();
  if (!api.kalicimi()) veri.kopyalariSil();   // "beni hatırla" kapalıysa cihazda veri bırakılmaz
  api.cikisYap();
  kullanicilar.cevrimiciSifirla();
  veri.onbellekTemizle();
  aktif = null;
  girisEkrani();
}

// ── Kabuk ───────────────────────────────────────────────────────────────────
let geriYuklemeHakki = true;   // arka plandan bellekten silinip açılınca yalnızca ilk kabukta kalınan yere dönülür
function kabuk() {
  const bildirimAcilisi = /(^|[?&])[km]=/.test(location.search);
  const kayitliDurum = geriYuklemeHakki && !bildirimAcilisi ? sonDurum() : null;
  geriYuklemeHakki = false;
  cekmeceKapat(false);
  kabukAcik = true;
  durumAcik = false;
  konum.surdur();   // her üye: uygulama yenilenmişse ya da yeniden açılmışsa paylaşım kaldığı yerden sürer
  acilisKaydi();
  if (yoneticiMi()) kullanicilar.cevrimiciYukle();   // menüdeki çevrimiçi listesi, menü açılmadan önce hazırlanır
  const sekmeler = SEKMELER.filter((s) => s.goster());
  gorunenSekmeler = sekmeler;
  baslik = h("h1", {});
  baslikIkonu = h("span", { class: "ust-ikon" });
  icerik = h("main", { class: "icerik", id: "icerik" });
  const cekGosterge = h("div", { class: "cek-gosterge", "aria-hidden": "true" }, ikon("yenile", 22));
  bildirim = h("div");
  // Masaüstündeki yan menü soldan açılır; seçili modülün alt başlıkları (masaüstündeki sekmeler) başlığın altında çip olarak durur.
  altCubugu = h("nav", { class: "alt-cubugu", "aria-label": "Alt başlıklar", hidden: true });
  menuDugmesi = h("button", { class: "ikon-dugme", "aria-label": "Menü", "aria-haspopup": "dialog", "aria-expanded": "false", onclick: cekmeceAc }, ikon("menu", 26));
  const ustLogo = h("img", { class: "ust-logo", src: marka.logo, alt: "" });
  markaDinle(() => {
    if (!ustLogo.isConnected) return false;   // kabuk yeniden çizildi
    ustLogo.src = marka.logo;
  });
  kok.replaceChildren(
    h("header", { class: "ust" }, menuDugmesi, h("button", { class: "ust-logo-dugme", type: "button", "aria-label": `${marka.ad} - ana sayfa`, onclick: anaSayfa }, ustLogo), baslikIkonu, baslik, zilDugmesi()),
    altCubugu, bildirim, icerik, cekGosterge);
  asagiCekYenile(icerik, cekGosterge);
  kokYenileyiciAyarla(() => sekmeCiz(aktif, true));
  if (!veri.lisansAcik()) bildirim.append(uyariKutusu("İşletmenin lisans süresi dolmuş. Veriler gösterilmiyor; lisansı yenileyin."));
  const ipucu = kurulumIpucu();
  if (ipucu) bildirim.append(ipucu);
  if (!veri.durumTuru()) bildirimIzniIste();
  const [hamIstenen, hamAlt] = location.hash.slice(1).split("/");
  const [istenen, istenenAlt] = hamIstenen === "yonetim" ? ["ayarlar", "yonetim"] : [hamIstenen, hamAlt];   // eski bağlantılar: #yonetim artık Ayarlar > Yönetim
  const ilk = ALT_CUBUK_SIRASI.map((id) => sekmeler.find((s) => s.id === id)).find(Boolean) || sekmeler[0];
  gecmisiHazirla(anaSekme());   // geri tuşu için: geçmişin tabanında ana sayfa girişi (adreste istenen sekme yukarıda okundu)
  // Adreste sekme yoksa ve yakın zamanda kapanmış bir oturum varsa kaldığı sekme, açık detay/panel ve kaydırma konumu anında geri gelir.
  if (kayitliDurum && (!istenen || istenen === kayitliDurum.sekme) && sekmeler.some((s) => s.id === kayitliDurum.sekme)) { geriYukle(kayitliDurum, sekmeyeGit); return; }
  sekmeyeGit(sekmeler.some((s) => s.id === istenen) ? istenen : ilk.id, istenenAlt);
}

// Masaüstündeki yan menünün aynısı: soldan açılır, her modülün altında sekmeleri vardır; altta kullanıcı ve Çıkış Yap.
function cekmeceAc() {
  if (cekmece) return cekmeceKapat();
  const kullanici = api.kullanici();
  const ad = profil.gorunenAd();
  const u = veri.baglam.uye;
  const rol = (u && u.sofor ? "Şoför" : u && u.unvan === "muhasebeci" ? "Muhasebeci" : { patron: "Patron", sahip: "Üst Yönetici", yonetici: "Yönetici", kullanici: "Personel" }[u && u.rol]) || "";
  const acik = new Set();   // alt başlıklar yalnızca oka dokununca açılır; menü her seferinde kapalı gelir
  const liste = h("nav", { class: "cekmece-liste", "aria-label": "Ana bölümler" });

  function listeCiz() {
    liste.replaceChildren(...gorunenSekmeler.map((s) => {
      const alt = altlar(s);
      const grup = alt.length > 1;
      const seciliModul = s.id === aktif;
      const baslikDugmesi = h("button", { class: "cekmece-oge" + (seciliModul ? " secili" : ""), "aria-current": seciliModul && !grup ? "page" : undefined,
        onclick: () => { cekmeceKapat(false); sekmeyeGit(s.id); } },
        simge(s, 28), h("span", { class: "cekmece-ad" }, s.ad));
      // Alt sekmesi olan modüllerde ad dokununca modüle gider; ok yalnızca alt sekmeleri açıp kapatır.
      const ok = grup && h("button", { class: "cekmece-ok-dugme" + (acik.has(s.id) ? " acik" : ""), type: "button", "aria-expanded": String(acik.has(s.id)), "aria-label": `${s.ad} alt başlıkları`,
        onclick: () => { acik.has(s.id) ? acik.delete(s.id) : acik.add(s.id); listeCiz(); } }, ikon("sag", 18));
      return h("div", { class: "cekmece-grup" }, h("div", { class: "cekmece-satir" }, baslikDugmesi, ok),
        grup && acik.has(s.id) && h("div", { class: "cekmece-alt" }, alt.map(([k, adi]) =>
          h("button", { class: "cekmece-altoge" + (seciliModul && k === altSecimi(s) ? " secili" : ""), onclick: () => { cekmeceKapat(false); sekmeyeGit(s.id, k); } }, adi))));
    }));
  }
  listeCiz();

  const logo = h("img", { class: "cekmece-logo", src: marka.logo, alt: "" });
  const panel = h("aside", { class: "cekmece", role: "dialog", "aria-modal": "true", "aria-label": "Menü" },
    h("div", { class: "cekmece-ust" }, logo, h("span", { class: "cekmece-sirket" }, veri.baglam.isletmeAdi || marka.ad),
      h("button", { class: "ikon-dugme", "aria-label": "Kapat", onclick: () => cekmeceKapat() }, ikon("kapat"))),
    liste,
    h("div", { class: "cekmece-alt-kisim" },
      h("button", { class: "cekmece-kullanici", type: "button", "aria-label": "Profilim", onclick: () => profileGit(ad) }, avatarOlustur(ad),
        h("span", { class: "satir-metin" }, h("span", { class: "satir-baslik" }, ad), h("span", { class: "satir-alt" }, rol))),
      yoneticiMi() && kullanicilar.cevrimiciBolumu((kisi) => { cekmeceKapat(false); kullanicilar.profilAc(kisi).catch((e) => toast(e.message)); }),
      h("button", { class: "dugme tehlike genis", onclick: cikis }, metin("settings_session_logout"))));
  const arka = h("div", { class: "cekmece-arka", onclick: (e) => { if (e.target === arka) cekmeceKapat(); } }, panel);
  const tus = (e) => { if (e.key === "Escape") cekmeceKapat(); };
  let baslangicX = null;
  panel.addEventListener("touchstart", (e) => { baslangicX = e.touches[0].clientX; }, { passive: true });
  panel.addEventListener("touchend", (e) => { if (baslangicX !== null && e.changedTouches[0].clientX - baslangicX < -60) cekmeceKapat(); baslangicX = null; }, { passive: true });
  document.addEventListener("keydown", tus);
  document.body.append(arka);
  menuDugmesi.setAttribute("aria-expanded", "true");
  cekmece = { arka, tus };
  (panel.querySelector(".cekmece-oge.secili") || panel.querySelector(".cekmece-oge")).focus();
}

function cekmeceKapat(odak = true) {
  if (!cekmece) return;
  const { arka, tus } = cekmece;
  cekmece = null;
  arka.classList.add("kapaniyor");   // yumuşak kapanış; bitince DOM'dan kalkar
  setTimeout(() => arka.remove(), 240);
  document.removeEventListener("keydown", tus);
  if (menuDugmesi) { menuDugmesi.setAttribute("aria-expanded", "false"); if (odak) menuDugmesi.focus(); }
}

// Şirket logosu: ana sayfaya (yoksa ilk izinli sekmeye) götürür.
const anaSekme = () => (gorunenSekmeler.find((s) => s.id === "dashboard") || gorunenSekmeler[0] || {}).id;
function anaSayfa() {
  const hedef = anaSekme();
  if (hedef) sekmeyeGit(hedef);
}

export function sekmeyeGit(id, alt) {
  tumDetaylariKapat();
  if (id === "sirket_karti") { sirketKarti.sekmeAcildi(); yemek.sekmeAcildi(); }   // sekme açılınca tarih aralıkları yeniden belirlenir (yenileme ve veri tazelemede değil)
  if (alt) aktifAlt[id] = alt;
  const secili = aktifAlt[id];
  sekmeGecmisi(id, secili, anaSekme());
  sekmeKaydet(id, secili);
  return sekmeCiz(id);
}

// Geri tuşu: sekmedeyken ana sayfaya döner, ana sayfadayken uygulamadan çıkar (bkz. gecmis.js). Açık menü/panel varsa geri yalnızca onu kapatır.
geriDinle({
  hazir: () => kabukAcik && !document.body.classList.contains("detay-acik"),
  aktif: () => ({ id: aktif, alt: aktifAlt[aktif] }),
  var: (id) => gorunenSekmeler.some((s) => s.id === id),
  katmanKapat: () => {
    const panel = document.querySelector(".arka");
    if (!cekmece && !panel) return false;
    cekmeceKapat(false);
    if (panel) panel.remove();
    return true;
  },
  ac: (id, alt) => {
    if (alt) aktifAlt[id] = alt;
    if (id === "sirket_karti") { sirketKarti.sekmeAcildi(); yemek.sekmeAcildi(); }
    sekmeKaydet(id, aktifAlt[id]);
    sekmeCiz(id);
  },
});

const yeniden = () => sekmeCiz(aktif, true);

// Yenile düğmesi yerine: sayfa başındayken aşağı çekip bırakınca veriler yeniden okunur; uygulamaya 1 dakikadan uzun süre sonra dönülünce de kendiliğinden tazelenir.
function asagiCekYenile(alan, gosterge) {
  const ESIK = 64;
  let y0 = null, cekilen = 0, yenileniyor = false;
  const ciz = (px, donuyor = false) => {
    gosterge.style.opacity = px > 6 || donuyor ? "1" : "0";
    gosterge.style.transform = `translate(-50%, ${px}px) rotate(${donuyor ? 0 : px * 4}deg)`;
    gosterge.classList.toggle("doner", donuyor);
  };
  alan.addEventListener("touchstart", (e) => { y0 = alan.scrollTop <= 0 && !yenileniyor && e.touches.length === 1 ? e.touches[0].clientY : null; cekilen = 0; }, { passive: true });
  alan.addEventListener("touchmove", (e) => {
    if (y0 === null) return;
    const dy = e.touches[0].clientY - y0;
    if (dy <= 0 || alan.scrollTop > 0) { y0 = null; ciz(0); return; }
    cekilen = Math.min(dy * 0.5, ESIK + 24);
    ciz(cekilen);
  }, { passive: true });
  alan.addEventListener("touchend", async () => {
    if (y0 === null) return;
    y0 = null;
    if (cekilen < ESIK) return ciz(0);
    yenileniyor = true;
    ciz(ESIK / 2, true);
    try { await tazele(); } finally { yenileniyor = false; ciz(0); }
  });
}

let gizlendi = 0;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { gizlendi = Date.now(); if (kabukAcik) veri.cevrimdisiBildir(); return; }
  if (!gizlendi || Date.now() - gizlendi < 60000 || !kabukAcik) return;
  gizlendi = 0;
  if (document.body.classList.contains("detay-acik")) veri.onbellekEskit();   // açık ekran bozulmasın; sonraki açılışlar güncel gelir
  else tazele();
});
window.addEventListener("pagehide", () => { if (kabukAcik) veri.cevrimdisiBildir(); });
function tazele() {
  veri.onbellekEskit();   // veriler korunur; yalnızca değişen satırlar yeniden indirilir
  return sekmeCiz(aktif);
}

async function sekmeCiz(id, kaydirmayiKoru = false) {
  const sekme = SEKMELER.find((s) => s.id === id);
  if (!sekme || !icerik) return;
  const sira = ++cizimSirasi;
  const eski = kaydirmayiKoru ? icerik.scrollTop : 0;
  aktif = id;
  baslik.textContent = sekme.ad;
  baslikIkonu.replaceChildren(simge(sekme, 30));
  const altListe = altlar(sekme);
  const alt = altSecimi(sekme);
  altCubugu.hidden = altListe.length < 2;
  // Açılır liste (Şirket Kartı: Kart Hesabı / Yemek Puantajı) ya da çipler
  const altSecici = () => {
    if (!sekme.altAcilir) return cipler(altListe, alt, (k) => sekmeyeGit(id, k));
    const secim = h("select", { class: "girdi", "aria-label": "Bölüm seçiniz", onchange: (e) => sekmeyeGit(id, e.target.value) }, altListe.map(([k, ad]) => h("option", { value: k }, ad)));
    secim.value = alt;
    return h("label", { class: "alan" }, h("span", {}, "Bölüm seçiniz"), secim);
  };
  altCubugu.replaceChildren(...(altListe.length > 1 ? [altSecici()] : []));
  if (!kaydirmayiKoru) icerik.replaceChildren(yukleniyor());
  else sayfalamaHatirla(icerik);   // canlı yenilemede "Daha fazla göster" ile açılan kayıt sayısı korunur
  try {
    const dugum = await sekme.ciz(alt);
    if (sira !== cizimSirasi) return;
    icerik.replaceChildren(dugum, telif());
    icerik.scrollTop = eski;
  } catch (e) {
    if (sira !== cizimSirasi) return;
    if (e.durum === 401 && !api.girisVar()) return girisEkrani("Oturum süresi doldu, tekrar giriş yapın.");
    icerik.replaceChildren(hataGoster(e, () => sekmeCiz(id)));
  } finally {
    sayfalamaBirak();
  }
}

// ── Canlı veri ──────────────────────────────────────────────────────────────
// Masaüstünde ya da başka telefonda yapılan değişiklik, bu ekran açıkken en geç yaklaşık 30 saniyede görünür (yetkiIzle).
// Form/panel açıksa yazılanlar bozulmasın diye yenileme panel kapanana kadar bekler.
let yenilemeBekliyor = false;
async function canliTazele() {
  if ((await veri.degisenTablolar()).length) yenilemeBekliyor = true;
  const yaziliyor = /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "");   // arama kutusunda yazarken ekran yenilenip klavye kapanmasın
  if (!yenilemeBekliyor || !kabukAcik || document.querySelector(".arka") || yaziliyor) return;
  yenilemeBekliyor = false;
  if (document.body.classList.contains("detay-acik")) await detayYenile({ kok: true });
  else await sekmeCiz(aktif, true);
}

// ── Yetki izleme ────────────────────────────────────────────────────────────
// Yönetici yetkiyi değiştirince ya da hesabı kaldırınca açık oturum yeniden giriş beklemeden güncellenir.
let yetkiKontrolSuruyor = false;
let sonYetkiKontrolu = 0;
const YETKI_ARALIGI = 30000;   // tam kontrol (yetki, değişen tablolar) en sık 30 sn'de bir; 10 sn'lik zamanlayıcı yalnızca engelli ekranı açık tutar
const BOSTA_ARALIK = 120000;   // 3 dakikadır ekrana dokunulmadıysa kontrol 2 dakikada bir yapılır (veri tüketimi); dokunuşta hemen yenilenir
const DURUM_ARALIGI = 120000;  // lisans/bakım durumu en sık 2 dakikada bir sorulur
let sonEtkilesim = Date.now();
let sonDurumKontrolu = 0;
for (const ad of ["pointerdown", "keydown", "touchstart", "wheel"]) {
  window.addEventListener(ad, () => {
    const bostaydi = Date.now() - sonEtkilesim > 180000;
    sonEtkilesim = Date.now();
    if (bostaydi) yetkiIzle(true);
  }, { passive: true, capture: true });
}
async function yetkiIzle(zorla = false) {
  if ((!kabukAcik && !durumAcik) || yetkiKontrolSuruyor || document.hidden) return;
  const aralik = Date.now() - sonEtkilesim > 180000 ? BOSTA_ARALIK : YETKI_ARALIGI;
  if (!durumAcik && zorla !== true && Date.now() - sonYetkiKontrolu < aralik - 1000) return;
  sonYetkiKontrolu = Date.now();
  yetkiKontrolSuruyor = true;
  try {
    if (durumAcik) {   // bloke kalkınca, bakım bitince ya da yönetici izin verince ekran kendiliğinden açılır
      if ((await veri.yetkiKontrol()) === "kaldirildi") {
        veri.kopyalariSil(); api.cikisYap(); veri.onbellekTemizle(); kullanicilar.cevrimiciSifirla(); aktif = null; tumDetaylariKapat();
        return girisEkrani("Hesabınızın bu işletmeye erişimi kaldırıldı.");
      }
      if (!(await veri.durumTazele())) baslat();
      return;
    }
    veri.nabiz();
    if (yoneticiMi()) kullanicilar.cevrimiciYukle();   // menüdeki çevrimiçi listesi açılınca hazır olsun
    okunmamisTazele();
    const durum = await veri.yetkiKontrol();
    if (!kabukAcik) return;
    const durumSirasi = zorla === true || Date.now() - sonDurumKontrolu >= DURUM_ARALIGI;
    if (durumSirasi) sonDurumKontrolu = Date.now();
    const yeniDurum = durumSirasi ? await veri.durumTazele() : null;
    if (yeniDurum) return durumGoster(yeniDurum);
    if (durum === "kaldirildi") {
      veri.kopyalariSil(); api.cikisYap(); veri.onbellekTemizle(); kullanicilar.cevrimiciSifirla(); aktif = null; tumDetaylariKapat();
      return girisEkrani("Hesabınızın bu işletmeye erişimi kaldırıldı.");
    }
    if (durum === "degisti") { tumDetaylariKapat(); kabuk(); toast("Yetkileriniz güncellendi"); }
    else if (durum === "ad") {
      // Kullanıcı adı yöneticice değiştirildi: giriş adı da yeni ada geçer; "beni hatırla" açıksa kayıtlı ad güncellenir, ekranlar yeni adı gösterir.
      if (depoOku(KULLANICI_ANAHTARI)) depoYaz(KULLANICI_ANAHTARI, veri.baglam.uye.ad);
      toast(`Kullanıcı adınız değiştirildi: ${veri.baglam.uye.ad}`);
      if (!document.querySelector(".arka")) await sekmeCiz(aktif, true);
    }
    else await canliTazele();
  } catch (e) {
    if (e.durum === 401 && !api.girisVar()) girisEkrani("Oturum süresi doldu, tekrar giriş yapın.");
  } finally { yetkiKontrolSuruyor = false; }
}
setInterval(yetkiIzle, 10000);
document.addEventListener("visibilitychange", () => yetkiIzle(true));
window.addEventListener("focus", () => yetkiIzle(true));
window.addEventListener("online", () => yetkiIzle(true));

// Kritik düğmelere (kaydet, ekle, sil) basılınca hafif titreşim: yalnızca destekleyen cihazlarda ve hareket azaltma kapalıyken.
const hareketAzalt = window.matchMedia("(prefers-reduced-motion: reduce)");
document.addEventListener("pointerdown", (e) => {
  if (e.pointerType === "mouse" || hareketAzalt.matches) return;
  const d = e.target.closest && e.target.closest(".dugme.birincil, .dugme.ekle, .dugme.tehlike");
  if (d && !d.disabled) navigator.vibrate?.(10);
}, { passive: true });

// Uygulama kapalıyken bildirime dokunulduysa adreste ?k=tablo/kimlik bulunur: kabuk kurulunca o kayıt açılır.
function acilisKaydi() {
  const q = new URLSearchParams(location.search), k = q.get("k"), m = q.get("m");
  if (!k && !m) return;
  q.delete("k"); q.delete("m");
  history.replaceState(history.state, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash);
  const modul = location.hash.slice(1).split("/")[0] || "";
  setTimeout(async () => {
    const tablo = MODUL_TABLO[modul];
    if (tablo) veri.tabloTazele(tablo);
    const hedefler = k ? [k] : await mesajdanHedefler(modul, m);
    const [hTablo, hKimlik] = String(hedefler[0] || "").split("/");
    const alt = hKimlik && KAYIT_ALTI[hTablo] ? await KAYIT_ALTI[hTablo](hKimlik).catch(() => undefined) : undefined;
    if (alt && alt !== (location.hash.split("/")[1] || "")) await sekmeyeGit(modul, alt);
    if (hedefler.length && !(await kayitiVurgula(hedefler))) await kayitAc(hedefler[0]);
  }, 400);
}

// Bildirime dokununca (zil listesi ya da sistem bildirimi): ilgili modül açılır, bildirim bir kayda aitse (tablo/kimlik) o kaydın detayı da açılır;
// kayıt silinmişse modül ekranında kalınır.
const KAYIT_ACICI = { okul_ogrenciler: okul.kayitAc, araclar: filo.aracKayitAc, ic_hizmetler: filo.seferKayitAc, faturalar: muhasebe.faturaKayitAc, esnaflar: muhasebe.esnafKayitAc, sirket_karti: async (id) => { if (await sirketKarti.kayitAc(id)) await sekmeyeGit("sirket_karti"); }, yemek_puantaj: async (id) => { if (await yemek.kayitAc(id)) await sekmeyeGit("sirket_karti", "yemek"); }, sirket_evraklari: evrak.kayitAc };
async function kayitAc(hedef) {
  const [tablo, kimlik] = String(hedef || "").split("/");
  const ac = KAYIT_ACICI[tablo];
  if (ac && kimlik) await ac(kimlik).catch(() => {});
}
// Masaüstü bildirimleri kayıt kimliği taşımaz: ilgili kayıt bildirim metninden bulunur (bildirim_hedef.js).
const MODUL_TABLO = { okul: "okul_ogrenciler", arac: "araclar", esnaf: "esnaflar", sirket_karti: "sirket_karti", fatura: "faturalar", ic_hizmet: "ic_hizmetler", sirket_evrak: "sirket_evraklari" };
async function mesajdanHedefler(modul, mesaj) {
  const tablo = MODUL_TABLO[modul];
  if (!tablo || !mesaj) return [];
  try { return mesajdanKayitlar(tablo, mesaj, await veri.hamListe(tablo)).map((k) => `${tablo}/${k}`); } catch { return []; }
}
// Modül açılır, ilgili kayıt listede bulunup yeşilce yanıp söner; listede görünmüyorsa (süzgeç, başka ay, arşiv) kaydın detayı açılır.
// Güncelleme bildirimlerinde kayıt az önce değişmiştir: önbellekteki eski hâliyle aranmasın diye tablo önce tazelenir.
const KAYIT_ALTI = { okul_ogrenciler: okul.kayitAlti, yemek_puantaj: async (id) => { await yemek.kayitAc(id); return "yemek"; } };   // yemek: ilgili yer seçilir, sekme Yemek Puantajı açılır
async function bildirimdenGit(id, kayit = "", mesaj = "") {
  if (!(kabukAcik && id && gorunenSekmeler.some((s) => s.id === id))) return;
  const tablo = MODUL_TABLO[id];
  if (tablo) veri.tabloTazele(tablo);
  const kayitTablosu = String(kayit || "").split("/")[0];
  if (kayitTablosu && kayitTablosu !== tablo) veri.tabloTazele(kayitTablosu);   // kayıt başka tabloda olabilir (yemek_puantaj, Şirket Kartı modülünde)
  const hedefler = kayit ? [kayit] : await mesajdanHedefler(id, mesaj);
  const [hTablo, hKimlik] = String(hedefler[0] || "").split("/");
  const alt = hKimlik && KAYIT_ALTI[hTablo] ? await KAYIT_ALTI[hTablo](hKimlik).catch(() => undefined) : undefined;
  await sekmeyeGit(id, alt);
  if (!hedefler.length) return;
  if (await kayitiVurgula(hedefler)) return;
  await kayitAc(hedefler[0]);
}
bildirimGitAyarla(bildirimdenGit);

if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
  navigator.serviceWorker.addEventListener("message", (e) => { if (e.data && e.data.tur === "git") bildirimdenGit(e.data.hedef, e.data.kayit, e.data.mesaj); });
  // Yeni sürüm arka planda hazırlanır; sayfa ZORLA yenilenmez (kullanıcı bölünmez). Yeni dosyalar bir sonraki açılışta kullanılır
  // (sw.js önce ağı dener, eski modüller zaten bellekte yüklüdür).
  navigator.serviceWorker.register("sw.js").then((kayit) => {
    document.addEventListener("visibilitychange", () => { if (!document.hidden) kayit.update().catch(() => {}); });
  }).catch(() => {});
}

baslat();
