// Masaüstündeki yan menünün (fatura_masaustu.py: btn_menu_*) aynısı: aynı sıra, aynı ikonlar, aynı başlıklar (metin.js masaüstü metinlerinden üretilir).
// "izin": masaüstündeki yetki adı; "ikon": mobilv2/ikon/menu/<ad>.png (data/anim içindeki masaüstü ikonlarından küçültülmüştür).
import { baslik } from "./metin.js";

// Masaüstündeki her sayfanın sekmeleri (QTabWidget başlıkları); soldan açılan menüde modülün altında listelenir.
const ALT = {
  fatura: [["tum", baslik("tab_tm_kaytlar")], ["gelen", baslik("tab_gelen_faturalar")], ["giden", baslik("tab_giden_faturalar")], ["ozet", "Aylık Özet"]],
  arac: [["liste", "Araç Listesi"], ["yag", baslik("tab_yakt_kaytlar")], ["bakim", baslik("tab_bakm__servis")], ["harcama", baslik("tab_harcamalar")]],
  okul: [["ogrenciler", baslik("okul_tab_ogrenciler")], ["kullanmayan", baslik("okul_tab_srv_kullanmayan")], ["servisler", baslik("okul_tab_servisler")], ["tahsilat", baslik("okul_tab_tahsilat")], ["puantaj", baslik("okul_tab_puantaj")]],
  sirket_karti: [["kart", "Kart Hesabı"], ["yemek", "Yemek Puantajı"]],
  ayarlar: [["hesap", "Hesap"], ["kullanicilar", "Kullanıcılar"], ["yonetim", "Yönetim"]],
};

// Alt başlıkları etiket (çip) yerine açılır liste olarak gösterilen modüller (Puantajlar ekranındaki seçim gibi).
const ALT_ACILIR = new Set(["sirket_karti"]);

export const MENU = [
  { id: "dashboard", izin: "dashboard", ikon: "ana-sayfa", metin: "menu_dashboard" },
  // Kendi izni ('sirket_karti') ve kendi tablosu vardır.
  { id: "sirket_karti", izin: "sirket_karti", ikon: "sirket-karti", ad: "Şirket Kartı" },
  { id: "sirket_evrak", izin: "sirket_evrak", ikon: "sirket-evrak", metin: "menu_sirket_evrak" },
  { id: "fatura", izin: "fatura", ikon: "fatura", metin: "menu_fatura" },
  { id: "arac", izin: "arac", ikon: "arac", metin: "menu_arac" },
  { id: "kiralik", izin: "kiralik", ikon: "kiralik", metin: "menu_kiralik" },
  { id: "esnaf", izin: "esnaf", ikon: "esnaf", metin: "menu_esnaf" },
  { id: "petrol", izin: "petrol", ikon: "akaryakit", metin: "menu_petrol" },
  { id: "ic_hizmet", izin: "ic_hizmet", ikon: "ic-hizmet", metin: "menu_ic_hizmet" },
  { id: "okul", izin: "okul", ikon: "okul", metin: "menu_okul_servis" },
  { id: "ayarlar", izin: "ayarlar", ikon: "ayarlar", metin: "menu_ayarlar" },
].map((m) => ({ ...m, ad: m.ad || baslik(m.metin), resim: `ikon/menu/${m.ikon}.png`, alt: ALT[m.id] || [], altAcilir: ALT_ACILIR.has(m.id) }));

// Alt çubukta sık kullanılanlar durur (en çok 3); gerisi "Menü"dedir. Sıra: Ana Sayfa, Şirket Kartı, Okul Yönetimi, Fatura Yönetimi, Araç Yönetimi...
export const ALT_CUBUK_SIRASI = ["dashboard", "sirket_karti", "okul", "fatura", "arac", "kiralik", "petrol", "esnaf", "ic_hizmet", "sirket_evrak", "ayarlar"];
