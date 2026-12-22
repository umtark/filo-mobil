// Uygulama kabuğunu çevrimdışı açar. Veri (Supabase) ve oturum istekleri ASLA önbelleğe alınmaz.
const SURUM = "filo2-v150";
const KABUK = [
  "./", "index.html", "stil.css", "manifest.webmanifest",
  "js/uygulama.js", "js/bildirim.js", "js/xlsx_oku.js", "js/xls_oku.js", "js/surum.js", "js/donem.js", "js/konum.js", "js/harita.js", "js/personel.js", "js/bildirim_hedef.js", "js/zip.js", "js/sure.js", "js/kalici_depo.js", "js/yedek.js", "js/ice_aktar.js", "js/edm.js", "js/api.js", "js/profil.js", "js/config.js", "js/veri.js", "js/hesap.js", "js/bicim.js", "js/ui.js", "js/anim/surukle.js", "js/anim/flip.js", "js/durum_koruma.js", "js/gecmis.js", "js/dosya.js", "js/goruntuleyici.js", "js/kurulum.js", "js/ozet.js", "js/grafik.js", "js/firma_suz.js", "js/marka.js", "js/marka_normal.js", "js/kimlik.js", "js/metin.js", "js/menu.js", "js/lottie.js", "js/form.js", "js/duzenle.js", "js/rapor.js", "js/puantaj.js",
  "js/cikti.js", "js/cikti_pdf.js", "js/cikti_xlsx.js", "js/cikti_yardim.js", "js/cikti_muhasebe.js", "js/cikti_filo.js", "js/cikti_ic_xlsx.js", "js/cikti_okul.js", "js/cikti_genel.js", "js/cikti_kiralik.js", "js/kiralik_hesap.js", "js/sirket_karti_hesap.js", "js/yemek_hesap.js",
  "js/ekranlar/bugun.js", "js/ekranlar/okul.js", "js/ekranlar/kiralik.js", "js/ekranlar/sirket_karti.js", "js/ekranlar/yemek.js", "js/ekranlar/muhasebe.js", "js/ekranlar/filo.js", "js/ekranlar/evrak.js", "js/ekranlar/hesap.js", "js/ekranlar/yonetim.js", "js/ekranlar/kullanicilar.js", "js/ekranlar/sofor.js", "js/ekranlar/basvuru.js", "js/ekranlar/durum.js",
  "yazi/Nunito-Regular.ttf", "yazi/Nunito-Bold.ttf", "yazi/manrope-latin.woff2", "yazi/manrope-latin-ext.woff2", "ikon/onay-animasyon.png", "ikon/goz-acik.png", "ikon/goz-kapali.png", "ikon/bakim-modu.png", "ikon/Bloke.png", "ikon-192.png", "ikon-512.png", "favicon-32.png", "apple-touch-icon.png",
  ...["ana-sayfa", "sirket-karti", "sirket-evrak", "fatura", "arac", "kiralik", "esnaf", "akaryakit", "ic-hizmet", "okul", "ayarlar"].map((a) => `ikon/menu/${a}.png`),
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SURUM).then((c) => c.addAll(KABUK)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((adlar) => Promise.all(adlar.filter((a) => a !== SURUM).map((a) => caches.delete(a)))).then(() => self.clients.claim()));
});

// Anlık bildirim (Web Push): sahibe masaüstündeki/telefondaki kullanıcı hareketlerini bildirir (bkz. supabase/functions/bildirim).
// Bildirimin kategorisinden (Fatura, Okul, ...) açılacak ekran bulunur; tıklayınca uygulama o ekrana gider.
// Türkçe harfler \u kaçışlarıyla yazılır (dosya kodlaması bozulursa eşleşme sessizce bozulmasın: Araç, Kiralık, İç Hizmet bildirimleri hiçbir yere gitmiyordu).
const HEDEFLER = [[/fatura/, "fatura"], [/irket kart|yemek/, "sirket_karti"], [/kiral[i\u0131]k/, "kiralik"], [/ara[c\u00e7]/, "arac"], [/esnaf/, "esnaf"], [/akaryak/, "petrol"], [/i[\u00e7c] hizmet/, "ic_hizmet"], [/okul|servis|\u00f6\u011frenci|mobil/, "okul"], [/evrak/, "sirket_evrak"], [/ayarlar|giri\u015f/, "ayarlar"]];
const hedefBul = (kategori) => {
  const k = String(kategori || "").toLocaleLowerCase("tr");
  const bulunan = HEDEFLER.find(([rx]) => rx.test(k));
  return bulunan ? bulunan[1] : "";
};

self.addEventListener("push", (e) => {
  let v = {};
  try { v = e.data ? e.data.json() : {}; } catch { v = { mesaj: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(v.baslik || "Filo Muhasebe", {
    body: v.mesaj || "", tag: v.etiket || "filo", renotify: true, icon: "ikon-192.png", badge: "favicon-32.png",
    vibrate: [200, 100, 200], silent: false, data: { hedef: hedefBul(v.etiket), kayit: v.hedef || "", mesaj: v.mesaj || "" },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const hedef = (e.notification.data && e.notification.data.hedef) || "";
  const kayit = (e.notification.data && e.notification.data.kayit) || "";
  const mesaj = (e.notification.data && e.notification.data.mesaj) || "";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((l) => {
    for (const c of l) if ("focus" in c) { c.postMessage({ tur: "git", hedef, kayit, mesaj }); return c.focus(); }
    const sorgu = [kayit && "k=" + encodeURIComponent(kayit), !kayit && mesaj && "m=" + encodeURIComponent(mesaj)].filter(Boolean).join("&");
    return self.clients.openWindow("./" + (sorgu ? "?" + sorgu : "") + (hedef ? "#" + hedef : ""));
  }));
});

self.addEventListener("fetch", (e) => {
  const istek = e.request;
  const url = new URL(istek.url);
  if (istek.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/rest/") || url.pathname.startsWith("/auth/")) return;
  // Önce ağ (güncel kod), ağ yoksa önbellek; başarılı yanıtlar önbelleği tazeler.
  e.respondWith(fetch(istek).then((yanit) => {
    if (yanit.ok) { const kopya = yanit.clone(); caches.open(SURUM).then((c) => c.put(istek, kopya)); }
    return yanit;
  }).catch(() => caches.match(istek).then((o) => o || caches.match("index.html"))));
});
