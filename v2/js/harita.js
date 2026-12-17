// Kullanıcı konum haritası (yalnızca sahip). Birincil harita: MapLibre GL + OpenFreeMap (ücretsiz, anahtarsız vektör harita; vendor/maplibre).
// MapLibre/harita verisi yüklenemezse Leaflet + OpenStreetMap (vendor/leaflet) ile devam edilir. Kütüphaneler yalnızca harita açılınca yüklenir.
// Aşağıdaki "sahne" katmanı iki kütüphaneyi aynı arayüze çevirir; ekranlar kütüphaneyi bilmez.
// Veri: konum_son_listesi (her kullanıcının son konumu) ve konum_gecmisi (rota); ikisi de sunucuda yetki denetimli fonksiyonlardır.
import { h, panelAc } from "./ui.js";
import * as api from "./api.js";
import * as veri from "./veri.js";

const YENILE_MS = 20000;
const RENK = "#1a6fbf";
const STIL_URL = "https://tiles.openfreemap.org/styles/liberty";
let leafletSoz = null, maplibreSoz = null;

function betikYukle(css, js, olcu) {
  return new Promise((coz, red) => {
    const link = document.createElement("link");
    link.rel = "stylesheet"; link.href = css;
    const betik = document.createElement("script");
    betik.src = js;
    betik.onload = () => coz(olcu());
    betik.onerror = () => red(new Error("Harita yüklenemedi. Bağlantınızı kontrol edip yeniden deneyin."));
    document.head.append(link, betik);
  });
}

function leafletYukle() {
  if (window.L) return Promise.resolve(window.L);
  if (!leafletSoz) leafletSoz = betikYukle("vendor/leaflet/leaflet.css", "vendor/leaflet/leaflet.js", () => window.L).catch((e) => { leafletSoz = null; throw e; });
  return leafletSoz;
}

function maplibreYukle() {
  if (window.maplibregl) return Promise.resolve(window.maplibregl);
  if (!maplibreSoz) maplibreSoz = betikYukle("vendor/maplibre/maplibre-gl.css", "vendor/maplibre/maplibre-gl.js", () => window.maplibregl).catch((e) => { maplibreSoz = null; throw e; });
  return maplibreSoz;
}

const saat = (d) => new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit" }).format(d);
function gecenYaz(sn) {
  if (sn < 90) return "az önce";
  if (sn < 3600) return `${Math.round(sn / 60)} dk önce`;
  if (sn < 86400) return `${Math.round(sn / 3600)} sa önce`;
  return `${Math.round(sn / 86400)} gün önce`;
}
const gunBaslangici = (gunOnce = 0) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - gunOnce); return d; };

// ── Sahne: noktalar her yerde [enlem, boylam] ───────────────────────────────
// isaret(nokta, ad, canli) -> { tasi(nokta), guncelle(ad, canli), nokta(), kaldir() }; cizgi(noktalar) -> { ayarla(noktalar), kaldir() };
// baslangic(nokta) -> { kaldir() }; sigdir(noktalar, enFazlaYakin) tek noktada o noktaya gider, çoklu noktada hepsini sığdırır.
async function leafletSahne(alan) {
  const L = await leafletYukle();
  const harita = L.map(alan, { zoomControl: true, attributionControl: true }).setView([39, 35], 6);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(harita);
  setTimeout(() => harita.invalidateSize(), 250);
  const ikon = (ad, canli) => L.divIcon({ className: "konum-isaret-kap", iconSize: [0, 0],
    html: `<div class="konum-isaret${canli ? " canli" : ""}"><i></i><span>${String(ad).replace(/[<>&"]/g, "")}</span></div>` });
  return {
    isaret(nokta, ad, canli) {
      const m = L.marker(nokta, { icon: ikon(ad, canli) }).addTo(harita);
      return { tasi: (n) => m.setLatLng(n), guncelle: (a, c) => m.setIcon(ikon(a, c)), nokta: () => { const p = m.getLatLng(); return [p.lat, p.lng]; }, kaldir: () => m.remove() };
    },
    cizgi(noktalar) {
      const c = L.polyline(noktalar, { color: RENK, weight: 4, opacity: .75 }).addTo(harita);
      return { ayarla: (n) => c.setLatLngs(n), kaldir: () => c.remove() };
    },
    baslangic(nokta) {
      const c = L.circleMarker(nokta, { radius: 5, color: RENK, fillColor: "#fff", fillOpacity: 1, weight: 2 }).addTo(harita);
      return { kaldir: () => c.remove() };
    },
    sigdir(noktalar, enFazlaYakin) {
      if (noktalar.length === 1) harita.setView(noktalar[0], enFazlaYakin);
      else harita.fitBounds(L.latLngBounds(noktalar), { padding: [40, 40], maxZoom: enFazlaYakin });
    },
    kaldir: () => harita.remove(),
  };
}

async function maplibreSahne(alan) {
  const ml = await maplibreYukle();
  const harita = new ml.Map({ container: alan, style: STIL_URL, center: [35, 39], zoom: 5, attributionControl: { compact: true }, cooperativeGestures: false });
  harita.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
  try {
    await new Promise((coz, red) => {
      const sure = setTimeout(() => red(new Error("Harita verisi alınamadı.")), 12000);
      harita.once("style.load", () => { clearTimeout(sure); coz(); });
    });
  } catch (e) { harita.remove(); throw e; }
  // Kaynak bilgisi (lisans gereği durmalı) yalnızca "i" simgesi olarak görünür; dokununca açılır. MapLibre yeniden boyutlanma/yüklenmede açtığı için sonra da kapatılır.
  const kaynakKapat = () => { const k = alan.querySelector(".maplibregl-ctrl-attrib"); if (k) { k.removeAttribute("open"); k.classList.remove("maplibregl-compact-show"); } };
  kaynakKapat();
  setTimeout(() => { harita.resize(); kaynakKapat(); }, 250);
  harita.once("load", kaynakKapat);
  const ll = ([enlem, boylam]) => [boylam, enlem];
  const etiket = (ad, canli) => h("div", { class: `konum-isaret g${canli ? " canli" : ""}` }, h("span", {}, String(ad)), h("i", {}));
  let sayac = 0;
  const hat = (noktalar) => ({ type: "Feature", geometry: { type: "LineString", coordinates: (noktalar.length > 1 ? noktalar : [...noktalar, ...noktalar]).map(ll) } });
  return {
    isaret(nokta, ad, canli) {
      const kok = h("div", {}, etiket(ad, canli));   // dış öğeye MapLibre konum dönüşümü uygular; stil iç öğededir
      const m = new ml.Marker({ element: kok, anchor: "bottom" }).setLngLat(ll(nokta)).addTo(harita);
      let son = nokta;
      return { tasi: (n) => { son = n; m.setLngLat(ll(n)); }, guncelle: (a, c) => kok.replaceChildren(etiket(a, c)), nokta: () => son, kaldir: () => m.remove() };
    },
    cizgi(noktalar) {
      const kimlik = `rota-${sayac += 1}`;
      harita.addSource(kimlik, { type: "geojson", data: hat(noktalar) });
      harita.addLayer({ id: kimlik, type: "line", source: kimlik, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": RENK, "line-width": 5, "line-opacity": .85 } });
      return { ayarla: (n) => harita.getSource(kimlik).setData(hat(n)), kaldir: () => { if (harita.getLayer(kimlik)) harita.removeLayer(kimlik); if (harita.getSource(kimlik)) harita.removeSource(kimlik); } };
    },
    baslangic(nokta) {
      const m = new ml.Marker({ element: h("div", { class: "konum-baslangic" }), anchor: "center" }).setLngLat(ll(nokta)).addTo(harita);
      return { kaldir: () => m.remove() };
    },
    sigdir(noktalar, enFazlaYakin) {
      if (noktalar.length === 1) { harita.jumpTo({ center: ll(noktalar[0]), zoom: enFazlaYakin }); return; }
      const sinir = new ml.LngLatBounds();
      noktalar.forEach((n) => sinir.extend(ll(n)));
      harita.fitBounds(sinir, { padding: 40, maxZoom: enFazlaYakin, duration: 0 });
    },
    kaldir: () => harita.remove(),
  };
}

// Ortak iskelet: üstte durum satırı, altta harita. kur(sahne, durumYaz) harita hazır olunca çalışır ve yenileme fonksiyonu döndürür.
function haritaEkrani(ustOgeler, kur) {
  if (!veri.baglam.uye || veri.baglam.uye.rol !== "sahip") return h("div", { hidden: true });
  const durum = h("p", { class: "soluk harita-durum" }, "Harita yükleniyor");
  const alan = h("div", { class: "harita-alan", role: "application", "aria-label": "Konum haritası" });
  const kap = h("div", { class: "sayfa harita-sayfa" }, ...ustOgeler, durum, alan);
  let zamanlayici = null, kapali = false;
  const baslat = async () => {
    try {
      if (!kap.isConnected) return requestAnimationFrame(baslat);
      let sahne;
      try { sahne = await maplibreSahne(alan); }
      catch { sahne = await leafletSahne(alan); }   // vektör harita açılamadı (eski tarayıcı ya da harita verisine ulaşılamadı): OpenStreetMap ile devam edilir
      const yenile = await kur(sahne, (m) => { durum.textContent = m; });
      zamanlayici = setInterval(() => {
        if (!kap.isConnected) { clearInterval(zamanlayici); kapali = true; sahne.kaldir(); return; }
        if (!document.hidden) yenile().catch(() => {});
      }, YENILE_MS);
    } catch (e) { if (!kapali) durum.textContent = e.message || "Harita açılamadı."; }
  };
  requestAnimationFrame(baslat);
  return kap;
}

// Tek kullanıcı: son konum + seçilen günün rotası. Rota artımlı çekilir (yalnızca yeni noktalar).
// Gün seçimi tek bir günü gösterir (örn. "3 gün önce" = o günün rotası); hazır seçeneklerin dışında herhangi bir tarih de seçilebilir.
const GUN_SECENEKLERI = [[0, "Bugün"], [1, "Dün"], [3, "3 gün önce"], [7, "1 hafta önce"], [30, "1 ay önce"]];
const tarihYaz = (d) => new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long" }).format(d);
const tarihSaatYaz = (d) => new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(d);
const yerelTarih = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function soforHaritasi(ad) {
  let gun = 0;
  let yenileDis = null;
  const secici = h("div", { class: "harita-secici" });
  const sec = (n) => { gun = n; cizSecici(); if (yenileDis) yenileDis(true); };
  const tarihSec = () => {
    const girdi = h("input", { class: "girdi", type: "date", max: yerelTarih(new Date()), value: yerelTarih(gunBaslangici(gun)), "aria-label": "Tarih" });
    const panel = panelAc("Tarih seç", h("form", { class: "form", onsubmit: (e) => {
      e.preventDefault();
      const [y, a, g] = girdi.value.split("-").map(Number);
      if (!y) return;
      const fark = Math.round((gunBaslangici(0) - new Date(y, a - 1, g)) / 86400000);
      panel.kapat();
      sec(Math.max(0, fark));
    } }, h("label", { class: "alan" }, h("span", {}, "Konumunu görmek istediğiniz gün"), girdi), h("button", { class: "dugme birincil genis", type: "submit" }, "Göster")), { odak: false });
  };
  const cizSecici = () => {
    const hazir = GUN_SECENEKLERI.some(([n]) => n === gun);
    secici.replaceChildren(
      h("div", { class: "cipler cipler-sar", role: "group", "aria-label": "Gün" },
        ...GUN_SECENEKLERI.map(([n, etiket]) => h("button", { class: "cip" + (n === gun ? " secili" : ""), type: "button", "aria-pressed": String(n === gun), onclick: () => sec(n) }, etiket)),
        h("button", { class: "cip" + (hazir ? "" : " secili"), type: "button", "aria-pressed": String(!hazir), onclick: tarihSec }, hazir ? "Tarih seç…" : tarihYaz(gunBaslangici(gun)))),
      h("p", { class: "ipucu" }, "Konum, kullanıcı uygulamayı açıkken ve konum izni verilmişse yaklaşık 3 dakikada bir kaydedilir; kayıtlar 90 gün saklanır. Uygulama hiç açılmadığı günlerde kayıt olmaz. Bugünün konumu harita açıkken 20 saniyede bir kendiliğinden yenilenir."));
  };
  cizSecici();
  return haritaEkrani([secici], async (sahne, durumYaz) => {
    let isaretci = null, cizgi = null, baslangicNokta = null, noktalar = [], sonZaman = null, ilk = true;
    const yenile = async (sifirla = false) => {
      if (sifirla) { noktalar = []; sonZaman = null; if (cizgi) { cizgi.kaldir(); cizgi = null; } if (baslangicNokta) { baslangicNokta.kaldir(); baslangicNokta = null; } ilk = true; }
      const baslangic = sonZaman || gunBaslangici(gun).toISOString();
      const bitis = gun === 0 ? null : gunBaslangici(gun - 1).toISOString();
      const [liste, yeniNokta] = await Promise.all([
        api.rpc("konum_son_listesi", { p_isletme: veri.baglam.isletme }),
        api.rpc("konum_gecmisi", { p_isletme: veri.baglam.isletme, p_ad: ad, p_baslangic: baslangic, p_bitis: bitis }),
      ]);
      const s = (liste || []).find((x) => x.ad === ad);
      for (const n of yeniNokta) { noktalar.push([n.enlem, n.boylam]); sonZaman = n.zaman; }
      if (noktalar.length) {
        if (cizgi) cizgi.ayarla(noktalar); else cizgi = sahne.cizgi(noktalar);
        if (!baslangicNokta) baslangicNokta = sahne.baslangic(noktalar[0]);
      }
      if (gun === 0 && s && s.enlem != null) {
        const nokta = [s.enlem, s.boylam], canli = s.mesai;
        if (isaretci) { isaretci.tasi(nokta); isaretci.guncelle(ad, canli); } else isaretci = sahne.isaret(nokta, ad, canli);
        const sn = (Date.now() - Date.parse(s.zaman)) / 1000;
        durumYaz(`${canli ? "Konum paylaşılıyor" : "Mesai dışı"} · son konum ${saat(new Date(s.zaman))} (${gecenYaz(sn)})${s.hiz != null ? ` · ${Math.round(s.hiz)} km/sa` : ""}`);
      } else if (gun !== 0) {
        if (isaretci) { isaretci.kaldir(); isaretci = null; }
        const son = s && s.zaman ? ` En son kayıt: ${tarihSaatYaz(new Date(s.zaman))}.` : "";
        durumYaz(noktalar.length ? `${tarihYaz(gunBaslangici(gun))} · ${noktalar.length} rota noktası` : `${tarihYaz(gunBaslangici(gun))} için konum kaydı yok.${son}`);
      } else durumYaz("Bugün henüz konum alınmadı. Kullanıcı uygulamayı (güncel sürümle) açıp konum iznini verdiğinde burada görünür.");
      if (ilk && (isaretci || noktalar.length)) {
        ilk = false;
        const hedefler = [...noktalar]; if (isaretci) hedefler.push(isaretci.nokta());
        sahne.sigdir(hedefler, 17);
      }
    };
    yenileDis = yenile;
    await yenile();
    return yenile;
  });
}

// Tüm kullanıcılar: son konumlar tek haritada; isim etiketli, konum paylaşanlar vurgulu.
export function tumSoforHaritasi() {
  return haritaEkrani([], async (sahne, durumYaz) => {
    const isaretciler = new Map();
    let ilk = true;
    const yenile = async () => {
      let liste;
      try { liste = (await api.rpc("konum_son_listesi", { p_isletme: veri.baglam.isletme })) || []; }
      catch (e) {
        if (e.durum === 404) throw new Error("Konum özelliği sunucuda kurulu değil (sofor_konum.sql ve konum_herkes.sql uygulanmalı).");
        throw e;
      }
      if (!liste.length) { durumYaz("Henüz kullanıcı yok."); return; }
      const konumlu = liste.filter((x) => x.enlem != null);
      for (const s of konumlu) {
        const nokta = [s.enlem, s.boylam], m = isaretciler.get(s.ad);
        if (m) { m.tasi(nokta); m.guncelle(s.ad, s.mesai); } else isaretciler.set(s.ad, sahne.isaret(nokta, s.ad, s.mesai));
      }
      const canli = konumlu.filter((x) => x.mesai).length;
      durumYaz(`${liste.length} kullanıcı · ${canli} konum paylaşıyor${liste.length - konumlu.length ? ` · ${liste.length - konumlu.length} kişi henüz konum paylaşmadı` : ""}`);
      if (ilk && konumlu.length) {
        ilk = false;
        sahne.sigdir(konumlu.map((x) => [x.enlem, x.boylam]), konumlu.length === 1 ? 15 : 16);
      }
    };
    await yenile();
    return yenile;
  });
}
