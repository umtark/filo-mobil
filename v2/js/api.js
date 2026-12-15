// Supabase ile konuşan tek katman: giriş (GoTrue) ve tablo/fonksiyon çağrıları (PostgREST). Kütüphane yok, derleme yok.
import { oturumYedekle } from "./yedek.js";   // ilk içe aktarma: localStorage silinmişse oturum çerez yedeğinden geri yüklenir (aşağıdaki okumadan önce)
import { SUPABASE_URL, ANON_KEY } from "./config.js";
import { kullaniciAdindanEposta } from "./kimlik.js";
import { duz } from "./metin.js";

const ANAHTAR = "filo2.oturum";
// "Beni hatırla" işaretliyse oturum cihazda kalıcıdır (localStorage); değilse yalnızca açık sekme/uygulama süresince (sessionStorage).
let kalici = true;
let oturum = null;
for (const depo of [localStorage, sessionStorage]) {
  try {
    const o = JSON.parse(depo.getItem(ANAHTAR) || "null");
    if (o) { oturum = o; kalici = depo === localStorage; break; }
  } catch { /* bozuk kayıt yok sayılır */ }
}

export class ApiHatasi extends Error {
  constructor(mesaj, durum) { super(mesaj); this.durum = durum; }
}

export const yapilandirildi = () => Boolean(ANON_KEY);
export const girisVar = () => Boolean(oturum && oturum.refresh_token);
export const kullanici = () => (oturum && oturum.user) || null;
export const kalicimi = () => kalici;

function oturumKaydet(o) {
  oturum = o;
  const [hedef, diger] = kalici ? [localStorage, sessionStorage] : [sessionStorage, localStorage];
  diger.removeItem(ANAHTAR);
  if (o) hedef.setItem(ANAHTAR, JSON.stringify({ access_token: o.access_token, refresh_token: o.refresh_token, expires_at: o.expires_at, user: { id: o.user.id, email: o.user.email } }));
  else hedef.removeItem(ANAHTAR);
  oturumYedekle(o, kalici);
}

function hataMetni(cevap, govde) {
  const m = (govde && (govde.error_description || govde.msg || govde.message)) || "";
  if (m === "Invalid login credentials") return duz("login_hata_sifre");
  if (cevap.status === 401) return "Oturum süresi doldu, tekrar giriş yapın.";
  if (cevap.status === 403 || (govde && govde.code === "42501")) return "Bu işlem için yetkiniz yok.";
  return m || `İşlem yapılamadı (${cevap.status}).`;
}

// Sürmekte olan yazma (GET dışı) istek sayısı: uygulama kendini yenilemeden önce işlemin bitmesini bekler.
let yazmaSayaci = 0;
export const yazmaSuruyor = () => yazmaSayaci > 0;

async function cagir(yol, { yontem = "GET", govde, ust = {}, jetonlu = true } = {}, tekrar = true) {
  const basliklar = { apikey: ANON_KEY, ...ust };
  const ham = typeof Blob !== "undefined" && govde instanceof Blob;   // dosya yükleme: gövde olduğu gibi gider
  if (govde !== undefined && !ham) basliklar["Content-Type"] = "application/json";
  if (jetonlu) {
    if (oturum && oturum.expires_at && oturum.expires_at - 30 < Date.now() / 1000) await yenile();
    // Yeni tip "publishable" anahtar JWT değildir; Authorization'a yalnızca kullanıcının oturum jetonu konur.
    if (oturum) basliklar.Authorization = `Bearer ${oturum.access_token}`;
  }
  let cevap;
  if (yontem !== "GET") yazmaSayaci++;
  try {
    cevap = await fetch(SUPABASE_URL + yol, { method: yontem, headers: basliklar, body: govde === undefined ? undefined : ham ? govde : JSON.stringify(govde) });
  } catch {
    throw new ApiHatasi(duz("login_hata_sunucu"), 0);
  } finally {
    if (yontem !== "GET") yazmaSayaci--;
  }
  let veri = null;
  try { veri = await cevap.json(); } catch { veri = null; }
  if (cevap.status === 401 && jetonlu && tekrar && oturum) {
    await yenile();
    return cagir(yol, { yontem, govde, ust, jetonlu }, false);
  }
  if (!cevap.ok) throw new ApiHatasi(hataMetni(cevap, veri), cevap.status);
  return veri;
}

function oturumAyarla(v) {
  oturumKaydet({ ...v, expires_at: v.expires_at || Math.floor(Date.now() / 1000) + (v.expires_in || 3600) });
}

// Kullanıcı kullanıcı adını yazar; giriş e-postası işletmenin alan adıyla kurulur (kimlik.js). Alan adı, şirket kodundan marka_getir ile bulunur.
export { epostadanKullaniciAdi } from "./kimlik.js";

export async function girisYap(kullaniciAdi, parola, alan, kalicilik = true) {
  kalici = kalicilik;
  const v = await cagir("/auth/v1/token?grant_type=password", { yontem: "POST", govde: { email: kullaniciAdindanEposta(kullaniciAdi, alan), password: parola }, jetonlu: false });
  oturumAyarla(v);
  depoyuKoru();
}

let yenileniyor = null;
// Supabase her yenilemede yenileme jetonunu değiştirir; eski jetonu ikinci kez kullanan (örn. aynı anda açık başka sekme/pencere) oturumu sunucuda iptal ettirir.
// Bu yüzden yenilemeden önce ve hata sonrası depoya bakılır: başka pencere oturumu yenilediyse onun yeni jetonu benimsenir, oturum silinmez.
const depoOturumu = () => {
  try {
    const o = JSON.parse((kalici ? localStorage : sessionStorage).getItem(ANAHTAR) || "null");
    return o && o.refresh_token && o.user ? o : null;
  } catch { return null; }
};
function depoyuBenimse() {
  const d = depoOturumu();
  if (d && oturum && d.refresh_token !== oturum.refresh_token && (d.expires_at || 0) >= (oturum.expires_at || 0)) { oturum = d; return true; }
  return false;
}
window.addEventListener("storage", (e) => { if (e.key === ANAHTAR) depoyuBenimse(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) depoyuBenimse(); });

const kilitle = (fn) => (navigator.locks && navigator.locks.request ? navigator.locks.request("filo2.oturum.yenile", fn) : fn());

async function yenile() {
  if (!oturum) return;
  yenileniyor = yenileniyor || kilitle(async () => {
    if (depoyuBenimse()) return;   // başka pencere az önce yeniledi
    const kullanilan = oturum.refresh_token;
    try {
      oturumAyarla(await cagir("/auth/v1/token?grant_type=refresh_token", { yontem: "POST", govde: { refresh_token: kullanilan }, jetonlu: false }));
    } catch (e) {
      // Oturum yalnızca sunucu yenileme jetonunu reddederse ve depoda daha yeni bir jeton yoksa silinir; bağlantı kopması ya da geçici sunucu hatasında kullanıcı çıkış yapmış olmaz ("Beni hatırla").
      if ([400, 401, 403].includes(e.durum)) {
        if (depoyuBenimse()) return;
        oturumKaydet(null);
        throw new ApiHatasi("Oturum süresi doldu, tekrar giriş yapın.", 401);
      }
      throw e;
    }
  }).finally(() => { yenileniyor = null; });
  return yenileniyor;
}

// Tarayıcıdan, depolanan verinin (oturum, şirket kodu) boşluk nedeniyle silinmemesini ister (Chrome/Android ve yeni Safari).
export const depoyuKoru = () => { try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch { /* desteklenmiyor */ } };
depoyuKoru();

export function cikisYap() { oturumKaydet(null); }

export const sorgu = (yol) => cagir("/rest/v1/" + yol);

// Supabase Storage (özel kova): dosya yükleme ve kısa ömürlü okuma bağlantısı. Yol parçaları ASCII olmalıdır.
export const depoYukle = (kova, yol, dosya, ek = {}) => cagir(`/storage/v1/object/${kova}/${yol}`, { yontem: "POST", govde: dosya, ust: { "Content-Type": dosya.type || "application/octet-stream", ...ek } });
export const depoSil = (kova, yol) => cagir(`/storage/v1/object/${kova}/${yol}`, { yontem: "DELETE" });
// Evrakı doğrudan Google Drive'a koyan Supabase fonksiyonu (supabase/functions/evrak_drive). Dönen: { id, dosya }.
export const evrakDriveYukle = (isletme, yol, dosya) => cagir("/functions/v1/evrak_drive", { yontem: "POST", govde: dosya, ust: { "Content-Type": dosya.type || "application/octet-stream", "x-isletme": isletme, "x-yol": encodeURIComponent(yol) } });
// Drive'daki evrak dosyasını (herkese açık bağlantı olmadan) fonksiyon üzerinden indirir; yetki sunucuda denetlenir. Dönen: Blob.
async function driveYanit(ust) {
  if (oturum && oturum.expires_at && oturum.expires_at - 30 < Date.now() / 1000) await yenile();
  let cevap;
  try {
    cevap = await fetch(SUPABASE_URL + "/functions/v1/evrak_drive", {
      method: "POST",
      headers: { apikey: ANON_KEY, Authorization: `Bearer ${oturum && oturum.access_token}`, ...ust },
    });
  } catch { throw new ApiHatasi(duz("login_hata_sunucu"), 0); }
  if (!cevap.ok) {
    let m = null;
    try { m = (await cevap.json()).mesaj; } catch { m = null; }
    throw new ApiHatasi(m || `Dosya açılamadı (${cevap.status}).`, cevap.status);
  }
  return cevap;
}
const driveIndir = async (ust) => (await driveYanit(ust)).blob();
export const evrakDriveIndir = (isletme, kayit) => driveIndir({ "x-islem": "indir", "x-isletme": isletme, "x-kayit": encodeURIComponent(kayit) });
// Araç ve şoför evrakları (Drive: Evraklar/Araçlar/<plaka>, Evraklar/Şoförler/<şoför>); klasör adı sunucuda aracın kaydından çıkarılır, istemciden yol alınmaz.
// Liste: { arac: [{ ad, boyut, tarih }], sofor: [...] }
export const aracEvrakListe = async (isletme, aracId) => (await driveYanit({ "x-islem": "arac_liste", "x-isletme": isletme, "x-kayit": encodeURIComponent(aracId) })).json();
export const aracEvrakIndir = (isletme, aracId, tur, ad) => driveIndir({ "x-islem": "arac_indir", "x-isletme": isletme, "x-kayit": encodeURIComponent(aracId), "x-tur": tur, "x-dosya": encodeURIComponent(ad) });
// Telefondan araç ya da şoför evrakı ekleme (tur: "arac" | "sofor"): dosya aracın Drive klasörüne konur, listede hemen görünür. Dönen: { ad }.
export const aracEvrakYukle = (isletme, aracId, tur, dosya) => cagir("/functions/v1/evrak_drive", { yontem: "POST", govde: dosya, ust: { "Content-Type": dosya.type || "application/octet-stream", "x-islem": "arac_yukle", "x-isletme": isletme, "x-kayit": encodeURIComponent(aracId), "x-tur": tur, "x-ad": encodeURIComponent(dosya.name) } });
// Araç/şoför evrakını Drive çöpüne alır ya da yeniden adlandırır (yazma yetkisi sunucuda denetlenir). Adlandırmada dönen: { ad }.
export const aracEvrakSil = async (isletme, aracId, tur, ad) => (await driveYanit({ "x-islem": "arac_sil", "x-isletme": isletme, "x-kayit": encodeURIComponent(aracId), "x-tur": tur, "x-dosya": encodeURIComponent(ad) })).json();
export const aracEvrakAdlandir = async (isletme, aracId, tur, ad, yeniAd) => (await driveYanit({ "x-islem": "arac_ad", "x-isletme": isletme, "x-kayit": encodeURIComponent(aracId), "x-tur": tur, "x-dosya": encodeURIComponent(ad), "x-yeni": encodeURIComponent(yeniAd) })).json();
// Okul ödemesine eklenmiş dekont (Drive: Evraklar/Okul_Dekont/<öğrenci>/<dosya>); yetki ve yolun o öğrencinin kaydında geçmesi sunucuda denetlenir.
export const dekontDriveIndir = (isletme, ogrenci, yol) => driveIndir({ "x-islem": "dekont", "x-isletme": isletme, "x-kayit": encodeURIComponent(ogrenci), "x-dosya": encodeURIComponent(yol) });
// Telefondan dekont ekleme: dosya Drive'daki Evraklar/Okul_Dekont/<öğrenci adı> klasörüne konur. Dönen: { yol } (ödeme kaydına yazılacak göreli yol).
export const dekontDriveYukle = (isletme, ogrenci, dosya) => cagir("/functions/v1/evrak_drive", { yontem: "POST", govde: dosya, ust: { "Content-Type": dosya.type || "application/octet-stream", "x-islem": "dekont_yukle", "x-isletme": isletme, "x-kayit": encodeURIComponent(ogrenci), "x-ad": encodeURIComponent(dosya.name) } });
// Personel maaş belgesi (bordro/dekont) (Drive: Evraklar/Personel_Belge/<çalışan adı>/<dosya>); yetki kişi bazlıdır (sunucuda denetlenir).
export const personelBelgeDriveIndir = (isletme, ad, yol) => driveIndir({ "x-islem": "personel_belge", "x-isletme": isletme, "x-kayit": encodeURIComponent(ad), "x-dosya": encodeURIComponent(yol) });
// Telefondan personel belgesi ekleme: dosya Drive'daki Evraklar/Personel_Belge/<çalışan adı> klasörüne konur. Dönen: { yol }.
export const personelBelgeDriveYukle = (isletme, ad, dosya) => cagir("/functions/v1/evrak_drive", { yontem: "POST", govde: dosya, ust: { "Content-Type": dosya.type || "application/octet-stream", "x-islem": "personel_belge_yukle", "x-isletme": isletme, "x-kayit": encodeURIComponent(ad), "x-ad": encodeURIComponent(dosya.name) } });
export async function depoBaglantisi(kova, yol, saniye = 600) {
  const v = await cagir(`/storage/v1/object/sign/${kova}/${yol}`, { yontem: "POST", govde: { expiresIn: saniye } });
  return `${SUPABASE_URL}/storage/v1${v.signedURL}`;
}
export const rpc = (ad, govde) => cagir("/rest/v1/rpc/" + ad, { yontem: "POST", govde });
// Sayfa arka plana atılırken / kapanırken bile tamamlanan (keepalive) tek yönlü çağrı; yanıt beklenmez, hata yutulur.
export function rpcArka(ad, govde) {
  if (!oturum || !oturum.access_token) return;
  try {
    fetch(SUPABASE_URL + "/rest/v1/rpc/" + ad, { method: "POST", keepalive: true, headers: { apikey: ANON_KEY, Authorization: `Bearer ${oturum.access_token}`, "Content-Type": "application/json" }, body: JSON.stringify(govde) }).catch(() => {});
  } catch { /* gönderilemezse sunucu zaman aşımıyla çevrimdışı sayar */ }
}
export const fonksiyon = (ad, govde) => cagir("/functions/v1/" + ad, { yontem: "POST", govde });
const DONUS = { Prefer: "return=representation" };
export const ekle = (tablo, satir) => cagir("/rest/v1/" + tablo, { yontem: "POST", govde: satir, ust: DONUS });
export const guncelle = (tablo, filtre, govde) => cagir(`/rest/v1/${tablo}?${filtre}`, { yontem: "PATCH", govde, ust: DONUS });

// PostgREST bir istekte en çok 1000 satır döndürür; sayfa sayfa hepsini alır.
export async function hepsi(tablo, isletme) {
  const sonuc = [];
  for (let ofset = 0; ; ofset += 1000) {
    const sayfa = await sorgu(`${tablo}?select=id,data&isletme_id=eq.${isletme}&silindi=eq.false&order=id&limit=1000&offset=${ofset}`);
    for (const s of sayfa) sonuc.push({ ...s.data, id: s.id });
    if (sayfa.length < 1000) return sonuc;
  }
}

// Artımlı yenileme: verilen zamandan beri eklenen, değişen ya da silinen satırlar (silinenler silindi:true ile gelir). Tablonun tamamını yeniden indirmez.
export async function degisenSatirlar(tablo, isletme, imlec) {
  const sonuc = [];
  for (let ofset = 0; ; ofset += 1000) {
    const sayfa = await sorgu(`${tablo}?select=id,data,silindi,guncelleme&isletme_id=eq.${isletme}&guncelleme=gte.${encodeURIComponent(imlec)}&order=guncelleme.asc,id.asc&limit=1000&offset=${ofset}`);
    sonuc.push(...sayfa);
    if (sayfa.length < 1000) return sonuc;
  }
}

export async function tek(tablo, isletme, id) {
  const s = await sorgu(`${tablo}?select=id,data&isletme_id=eq.${isletme}&silindi=eq.false&id=eq.${encodeURIComponent(id)}`);
  return s.length ? { ...s[0].data, id: s[0].id } : null;
}
