// "Beni hatırla" yedeği. Tarayıcı depolama sıkışınca ya da uzun süre kullanılmayınca sitenin localStorage/IndexedDB verisini topluca silebilir;
// o zaman oturum, şirket kodu ve kullanıcı adı birlikte gider. Çerezler bu temizliğe girmez, bu yüzden bu üçü küçük bir çerezde de tutulur ve
// localStorage boşsa açılışta (modül yüklenirken, diğer modüller okumadan önce) çerezden geri yazılır. Erişim jetonu yazılmaz; yenileme jetonu
// ilk istekte yeni erişim jetonu üretir.
const OTURUM = "filo2.oturum", TERCIH = "filo2.tercih";
const TERCIH_ANAHTARLARI = ["filo2.sirket", "filo2.kullanici", "filo2.hatirla"];
const OMUR = 400 * 24 * 3600;   // tarayıcıların izin verdiği en uzun süre
const YOL = (() => { try { return new URL("../", import.meta.url).pathname; } catch { return "/"; } })();

function cerezYaz(ad, deger) {
  try {
    const ek = `; Path=${YOL}; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
    document.cookie = deger === null ? `${ad}=; Max-Age=0${ek}` : `${ad}=${encodeURIComponent(JSON.stringify(deger))}; Max-Age=${OMUR}${ek}`;
  } catch { /* çerez kapalı: yedek alınamaz */ }
}

function cerezOku(ad) {
  try {
    for (const parca of document.cookie.split("; ")) {
      if (parca.startsWith(ad + "=")) return JSON.parse(decodeURIComponent(parca.slice(ad.length + 1)));
    }
  } catch { /* bozuk çerez yok sayılır */ }
  return null;
}

const depoOku = (a) => { try { return localStorage.getItem(a) || ""; } catch { return ""; } };

// Oturum açıkken yenileme jetonunu yedekler; "beni hatırla" kapalıysa ya da çıkışta yedek silinir.
export function oturumYedekle(o, kalici) {
  cerezYaz(OTURUM, o && kalici && o.refresh_token && o.user ? { r: o.refresh_token, u: o.user.id, e: o.user.email } : null);
}

// Şirket kodu, kullanıcı adı ve "beni hatırla" seçimi (localStorage'daki güncel değerler) yedeklenir.
export function tercihYedekle() {
  const t = {};
  for (const a of TERCIH_ANAHTARLARI) { const d = depoOku(a); if (d) t[a] = d; }
  cerezYaz(TERCIH, Object.keys(t).length ? t : null);
}

function geriYukle() {
  try {
    if (!localStorage.getItem(OTURUM) && !sessionStorage.getItem(OTURUM)) {
      const o = cerezOku(OTURUM);
      if (o && o.r && o.u) localStorage.setItem(OTURUM, JSON.stringify({ access_token: "", refresh_token: o.r, expires_at: 1, user: { id: o.u, email: o.e } }));   // süresi geçmiş sayılır: ilk istekte yenilenir
    }
    const t = cerezOku(TERCIH);
    if (t) for (const a of TERCIH_ANAHTARLARI) if (t[a] && !localStorage.getItem(a)) localStorage.setItem(a, String(t[a]));
  } catch { /* depolama kapalı */ }
}

geriYukle();
