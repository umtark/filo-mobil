// Bildirimler: işletmede alıcı seçilmiş kullanıcıların (varsayılan sahip ve yöneticiler) yetkili olduğu modüllerdeki başkalarının işlemleri ve platform duyuruları;
// zil listesinde ve (açıksa) anlık bildirim olarak görünür. Kimin ne göreceğini sunucu (supabase/bildirim2.sql) belirler.
import * as api from "./api.js";
import * as veri from "./veri.js";
import { VAPID_ANAHTARI } from "./config.js";
import { h, ikon, kart, satir, panelAc, toast, bosDurum, animOnay } from "./ui.js";

const SAYFA = 50;
const SESSIZ_ANAHTARI = "filo2.bildirimSessiz";
// Kullanıcı bildirimleri bu cihazda susturabilir (ses, titreşim ve uyarı yazısı kapanır); zildeki okunmamış sayısı her zaman görünür.
const sessizMi = () => { try { return localStorage.getItem(SESSIZ_ANAHTARI) === "1"; } catch { return false; } };
const sessizYaz = (acik) => { try { if (acik) localStorage.setItem(SESSIZ_ANAHTARI, "1"); else localStorage.removeItem(SESSIZ_ANAHTARI); } catch { /* depolama kapalı */ } };
let rozet = null;
let sonZaman = null;      // bu oturumda görülen en yeni bildirimin zamanı (yeni gelen için toast)
let sonSorgu = 0;
let tabloYok = false;
let git = () => {};       // bildirimin ilgili ekranına (ve varsa kaydına) gider (uygulama.js kaydeder)
export const bildirimGitAyarla = (f) => { git = f; };

export const uyeMi = () => Boolean(veri.baglam.uye);

// Bildirim kategorisinden (Fatura, Okul, ...) açılacak ana ekran; sw.js içindeki aynı eşlemeyle tutarlı kalmalı.
const HEDEFLER = [[/fatura/, "fatura"], [/irket kart/, "sirket_karti"], [/kiral[iı]k/, "kiralik"], [/ara[cç]/, "arac"], [/esnaf/, "esnaf"], [/akaryak/, "petrol"], [/i[çc] hizmet/, "ic_hizmet"], [/okul|servis|öğrenci|mobil/, "okul"], [/evrak/, "sirket_evrak"], [/ayarlar|giriş/, "ayarlar"]];
export const bildirimHedefi = (kategori) => {
  const k = String(kategori || "").toLocaleLowerCase("tr");
  const b = HEDEFLER.find(([rx]) => rx.test(k));
  return b ? b[1] : "";
};

// Uygulama açıkken yeni bildirim gelince çalan zil sesi (iki notalı kısa çınlama) ve titreşim. Tarayıcılar sesi ilk dokunuştan sonra serbest bırakır.
let sesBaglami = null;
function sesHazirla() {
  const A = window.AudioContext || window.webkitAudioContext;
  if (!A) return null;
  if (!sesBaglami) sesBaglami = new A();
  if (sesBaglami.state === "suspended") sesBaglami.resume().catch(() => {});
  return sesBaglami;
}
document.addEventListener("pointerdown", () => { try { sesHazirla(); } catch { /* ses desteklenmiyor */ } }, { once: true });
function zilCal() {
  try {
    const c = sesHazirla();
    if (c && c.state === "running") {
      const t0 = c.currentTime;
      [880, 1320].forEach((frekans, i) => {
        const o = c.createOscillator(), g = c.createGain(), t = t0 + i * 0.18;
        o.type = "sine"; o.frequency.value = frekans;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.3, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
        o.connect(g); g.connect(c.destination);
        o.start(t); o.stop(t + 0.6);
      });
    }
    if (navigator.vibrate) navigator.vibrate([150, 80, 150]);
  } catch { /* ses çalınamadı; toast yine de görünür */ }
}

function rozetYaz(adet) {
  if (!rozet) return;
  rozet.hidden = adet <= 0;
  rozet.textContent = adet >= SAYFA ? `${SAYFA}+` : String(adet);
}

function zamanMetni(iso) {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return "";
  const iki = (n) => String(n).padStart(2, "0");
  return `${iki(t.getDate())}.${iki(t.getMonth() + 1)}.${t.getFullYear()} ${iki(t.getHours())}:${iki(t.getMinutes())}`;
}

async function okumaZamani() {
  const k = api.kullanici();
  const o = await api.sorgu(`bildirim_okuma?select=son_okuma&isletme_id=eq.${veri.baglam.isletme}&kullanici_id=eq.${encodeURIComponent(k.id)}`);
  return (o[0] && o[0].son_okuma) || null;
}

// İşletme bildirimleri (sunucu yalnızca bu kullanıcının alıcı olduğu ve yetkisi olduğu modüllerin kayıtlarını verir) ile platform duyuruları birlikte, yeniden eskiye.
async function bildirimSorgusu(filtre = "") {
  // "hedef" sütunu (unvan_bildirim.sql) yoksa sorgu 400 verir: sütunsuz yeniden denenir.
  const bildirimler = (alanlar) => api.sorgu(`bildirimler?select=${alanlar}&isletme_id=eq.${veri.baglam.isletme}${filtre}&order=olusturma.desc&limit=${SAYFA}`);
  const [b, d] = await Promise.all([
    bildirimler("id,kullanici_ad,kategori,mesaj,olusturma,hedef").catch((e) => { if (e.durum !== 400) throw e; return bildirimler("id,kullanici_ad,kategori,mesaj,olusturma"); }),
    api.sorgu(`duyurular?select=id,baslik,mesaj,olusturma${filtre}&order=olusturma.desc&limit=${SAYFA}`).catch(() => []),
  ]);
  return [...b, ...d.map((x) => ({ id: x.id, kullanici_ad: x.baslik || "Duyuru", kategori: "Duyuru", mesaj: x.mesaj, olusturma: x.olusturma }))]
    .sort((x, y) => Date.parse(y.olusturma) - Date.parse(x.olusturma)).slice(0, SAYFA);
}

// Okunmamış sayısını günceller; oturum açıkken yeni bir bildirim gelirse kısa bir uyarı gösterir. Çağıran en sık 20 saniyede bir çağırabilir.
export async function okunmamisTazele() {
  if (!uyeMi() || tabloYok || !rozet || Date.now() - sonSorgu < 20000) return;
  sonSorgu = Date.now();
  try {
    const son = await okumaZamani();
    const l = await bildirimSorgusu(son ? `&olusturma=gt.${encodeURIComponent(son)}` : "");
    rozetYaz(l.length);
    if (l.length && sonZaman && Date.parse(l[0].olusturma) > Date.parse(sonZaman) && !sessizMi()) { toast(`${l[0].kullanici_ad}: ${l[0].mesaj}`); zilCal(); }
    if (l.length) sonZaman = l[0].olusturma;
    else if (!sonZaman) sonZaman = new Date().toISOString();
  } catch (e) {
    if (e.durum === 404 || e.durum === 400) tabloYok = true;   // bildirim.sql uygulanmamış: zil sessiz kalır
  }
}

// ── Anlık bildirim (Web Push) ───────────────────────────────────────────────
const pushDestekli = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

function anahtarCevir(b64) {
  const dolgu = "=".repeat((4 - (b64.length % 4)) % 4);
  const ham = atob((b64 + dolgu).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(ham, (c) => c.charCodeAt(0));
}

const cihazAdi = () => {
  const u = navigator.userAgent || "";
  return (/iPhone|iPad/.test(u) ? "iPhone" : /Android/.test(u) ? "Android" : /Windows/.test(u) ? "Windows" : /Mac/.test(u) ? "Mac" : "Diğer").slice(0, 40);
};

async function mevcutAbonelik() {
  const kayit = await navigator.serviceWorker.ready;
  return kayit.pushManager.getSubscription();
}

async function aboneyiKaydet(ab) {
  const j = ab.toJSON();
  await api.rpc("push_kaydet", { p_isletme: veri.baglam.isletme, p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_cihaz: cihazAdi() });
}

async function pushAc() {
  const izin = await Notification.requestPermission();
  if (izin !== "granted") throw new Error("Bildirim izni verilmedi. Tarayıcı ayarlarından izin verin.");
  const kayit = await navigator.serviceWorker.ready;
  const ab = (await kayit.pushManager.getSubscription()) || (await kayit.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: anahtarCevir(VAPID_ANAHTARI) }));
  await aboneyiKaydet(ab);
}

async function pushKapat() {
  const ab = await mevcutAbonelik();
  if (!ab) return;
  await api.rpc("push_sil", { p_endpoint: ab.endpoint }).catch(() => {});
  await ab.unsubscribe();
}

// Önceden izin verilmişse abonelik oturum başında sunucuyla eşitlenir (cihaz başka kullanıcıyla kullanıldıysa bildirim doğru kişiye gider).
// İzin var ama abonelik yoksa (tarayıcı aboneliği düşürmüş olabilir) yeniden abone olunur; izin zaten verildiği için soru sorulmaz.
async function pushEsitle() {
  if (!pushDestekli() || Notification.permission !== "granted") return;
  try {
    const kayit = await navigator.serviceWorker.ready;
    const ab = (await kayit.pushManager.getSubscription()) || (await kayit.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: anahtarCevir(VAPID_ANAHTARI) }));
    await aboneyiKaydet(ab);
  } catch { /* sessiz */ }
}

// İlk açılışta bir kez (kullanıcı başına, bu cihazda) anlık bildirim izni sorulur. Cevap ne olursa olsun tekrar gösterilmez; sonradan zil menüsünden açılabilir.
// İzin penceresi tarayıcı kuralı gereği yalnızca düğmeye dokununca açılır. Desteklenmeyen (ör. ana ekrana eklenmemiş iPhone) ya da daha önce karar verilmiş cihazlarda hiçbir şey çıkmaz.
export function bildirimIzniIste() {
  const k = api.kullanici();
  if (!k || !uyeMi() || !pushDestekli() || Notification.permission !== "default") return;
  const anahtar = `filo2.bildirimSoruldu.${k.id}`;
  try { if (localStorage.getItem(anahtar)) return; } catch { return; }
  setTimeout(() => {
    if (document.hidden || document.querySelector(".arka") || Notification.permission !== "default") return;
    try { localStorage.setItem(anahtar, "1"); } catch { return; }
    const mesaj = h("p", { class: "hata-metin", role: "alert", hidden: true });
    const ac = h("button", { class: "dugme birincil genis", type: "button" }, "Bildirimleri aç");
    const sonra = h("button", { class: "dugme ikincil genis", type: "button" }, "Şimdi değil");
    const panel = panelAc("Bildirimlere izin verin", h("div", { class: "form" },
      h("p", {}, "Duyurular ve önemli gelişmeler uygulama kapalıyken de telefonunuza bildirim olarak gelsin."),
      h("p", { class: "ipucu" }, "Bu pencere yalnızca bir kez gösterilir. İsterseniz sonra sağ üstteki zil menüsünden de açabilirsiniz."),
      ac, sonra, mesaj));
    sonra.addEventListener("click", panel.kapat);
    ac.addEventListener("click", async () => {
      ac.disabled = true; mesaj.hidden = true;
      try { await pushAc(); panel.kapat(); toast("Bildirimler açıldı"); }
      catch (e) { mesaj.textContent = e.message; mesaj.hidden = false; ac.disabled = false; }
    });
  }, 3000);
}

// ── Arayüz ──────────────────────────────────────────────────────────────────
function pushDugmesi() {
  // Uygulama içi ses ve uyarı: yalnızca bu cihazı etkiler; kapalıyken de zildeki sayı güncellenir.
  const sesAnahtari = animOnay({ etiket: "Uygulamada ses ve uyarı", isaretli: !sessizMi(), degisti: (acik) => sessizYaz(!acik) });
  const sesAlani = h("div", {}, sesAnahtari, h("p", { class: "ipucu" }, "Kapalıyken bildirimler sessiz gelir; zilin üstündeki sayı yine görünür."));
  if (!pushDestekli()) return h("div", { class: "form" }, h("p", { class: "soluk" }, "Anlık bildirim için uygulamayı ana ekrana ekleyin."), sesAlani);
  const dugme = h("button", { class: "dugme ikincil genis", type: "button" });
  const mesaj = h("p", { class: "hata-metin", role: "alert", hidden: true });
  const ciz = async () => {
    const acik = Notification.permission === "granted" && Boolean(await mevcutAbonelik().catch(() => null));
    dugme.textContent = acik ? "Anlık bildirimi kapat" : "Anlık bildirimi aç";
    dugme.dataset.acik = acik ? "1" : "0";
  };
  dugme.addEventListener("click", async () => {
    dugme.disabled = true; mesaj.hidden = true;
    try { if (dugme.dataset.acik === "1") await pushKapat(); else await pushAc(); }
    catch (e) { mesaj.textContent = e.message; mesaj.hidden = false; }
    finally { dugme.disabled = false; ciz(); }
  });
  ciz();
  return h("div", { class: "form" }, dugme, mesaj, sesAlani);
}

async function listePaneli() {
  const icerik = h("div", { class: "form" }, h("p", { class: "soluk" }, "Yükleniyor"));
  const panel = panelAc("Bildirimler", icerik);
  try {
    const son = await okumaZamani().catch(() => null);
    const l = await bildirimSorgusu();
    const yeniMi = (b) => !son || Date.parse(b.olusturma) > Date.parse(son);
    icerik.replaceChildren(
      pushDugmesi(),
      l.length
        ? kart(l.map((b) => {
          const hedef = bildirimHedefi(b.kategori);
          return satir({ baslik: b.kullanici_ad || "Kullanıcı", alt: b.kategori ? `${b.kategori}: ${b.mesaj}` : b.mesaj, sag: zamanMetni(b.olusturma), ton: yeniMi(b) ? "yesil" : "",
            onclick: hedef ? () => { panel.kapat(); git(hedef, b.hedef, b.mesaj); } : undefined });
        }))
        : bosDurum("Bildirim yok"));
    rozetYaz(0);
    if (l.length) sonZaman = l[0].olusturma;
    await api.rpc("bildirim_okundu", { p_isletme: veri.baglam.isletme }).catch(() => {});
  } catch (e) {
    icerik.replaceChildren(h("p", { class: "hata-metin", role: "alert" }, e.message));
  }
}

// Başlık çubuğundaki zil düğmesi; her işletme üyesinde vardır (alıcı değilse liste boş kalır, duyurular yine görünür).
export function zilDugmesi() {
  if (!uyeMi() || tabloYok) return null;
  rozet = h("span", { class: "zil-rozet", hidden: true });
  const dugme = h("button", { class: "ikon-dugme zil-dugme", type: "button", "aria-label": "Bildirimler", onclick: listePaneli }, ikon("zil", 24), rozet);
  sonSorgu = 0;
  okunmamisTazele();
  pushEsitle();
  return dugme;
}
