// Durum koruma: uygulama arka plana atılıp telefon tarafından bellekten silinse bile kullanıcı kaldığı yere döner.
// Kaydedilen: sekme + alt başlık, kaydırma konumu, açık detay ekranı, açık panel ve panelde yazılanlar.
// Panel/detay kapanışlarla yeniden çizilemediğinden, onları açan düğme kaydedilir ve geri dönüşte aynı düğmeye programla dokunulur.
// Kayıt sessionStorage ve localStorage'a yazılır (Android PWA bellekten silinince sessionStorage kaybolabilir).

const ANAHTAR = "filo2.durum";
const GECERLILIK_MS = 30 * 60 * 1000;   // bundan eski kayıt uygulanmaz: uzun aradan sonra ana ekrandan başlanır
const ACAN_PENCERE_MS = 5000;           // paneli açan dokunuş ile panelin görünmesi arasında izin verilen süre

let durum = { t: 0, sekme: "", alt: "", kaydirma: 0, detay: null, panel: null, taslak: {} };
let kapaniyor = false;      // sayfa gizlenirken DOM kaldırmaları "kullanıcı kapattı" sayılmasın
let geriYukleniyor = false;
let sonDokunus = null;      // { acan, t }
let zamanlayici = 0;

// ── Depolama ────────────────────────────────────────────────────────────────
const oku = (depo) => { try { const v = JSON.parse(depo.getItem(ANAHTAR) || "null"); return v && typeof v === "object" ? v : null; } catch { return null; } };
function yaz() {
  durum.t = Date.now();
  const s = JSON.stringify(durum);
  try { sessionStorage.setItem(ANAHTAR, s); } catch { /* depolama kapalı */ }
  try { localStorage.setItem(ANAHTAR, s); } catch { /* depolama kapalı */ }
}
const ertele = () => { if (geriYukleniyor) return; clearTimeout(zamanlayici); zamanlayici = setTimeout(yaz, 250); };

export function durumuSil() {
  clearTimeout(zamanlayici);
  durum = { t: 0, sekme: "", alt: "", kaydirma: 0, detay: null, panel: null, taslak: {} };
  try { sessionStorage.removeItem(ANAHTAR); } catch { /* yok */ }
  try { localStorage.removeItem(ANAHTAR); } catch { /* yok */ }
}

// Yakın zamanda kaydedilmiş durum (yoksa null). En yeni olan, sessionStorage ya da localStorage'dan seçilir.
export function sonDurum() {
  const adaylar = [oku(sessionStorage), oku(localStorage)].filter((d) => d && d.sekme && Date.now() - d.t < GECERLILIK_MS);
  return adaylar.sort((a, b) => b.t - a.t)[0] || null;
}

// ── Düğme imzası: açan düğme sonradan yeniden bulunabilsin ─────────────────
const metinOzeti = (el) => (el.textContent || el.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim().slice(0, 60);
const kapsamOf = (el) => (el.closest("#detay") ? "detay" : "icerik");
const adaylar = (kapsam) => [...document.querySelectorAll(`${kapsam === "detay" ? "#detay" : "#icerik"} button, ${kapsam === "detay" ? "#detay" : "#icerik"} [role="button"]`)];
function imzaOlustur(dugme) {
  const kapsam = kapsamOf(dugme), metin = metinOzeti(dugme);
  const kayitli = dugme.closest("[data-kayit]") || dugme;
  const ayni = adaylar(kapsam).filter((d) => metinOzeti(d) === metin);
  return { kapsam, metin, kayit: kayitli.getAttribute("data-kayit") || "", indeks: Math.max(ayni.indexOf(dugme), 0) };
}
function imzaBul(imza) {
  if (!imza) return null;
  if (imza.kayit) { const k = document.querySelector(`${imza.kapsam === "detay" ? "#detay" : "#icerik"} [data-kayit="${CSS.escape(imza.kayit)}"]`); if (k) return k.matches("button") ? k : k.querySelector("button") || k; }
  return adaylar(imza.kapsam).filter((d) => metinOzeti(d) === imza.metin)[imza.indeks] || null;
}

// ── Kayıt: izleyiciler ──────────────────────────────────────────────────────
const alanAnahtari = (el, i) => `${i}|${el.getAttribute("aria-label") || el.placeholder || el.name || el.type}`;
function panelAlanlari(panel) { return [...panel.querySelectorAll("input, textarea, select")].filter((e) => !["password", "file", "hidden", "button", "submit"].includes(e.type)); }

function gorunumuKaydet() {
  const icerik = document.getElementById("icerik");
  if (icerik) durum.kaydirma = icerik.scrollTop;
  const di = document.querySelector("#detay:not([hidden]) .detay-icerik");
  if (durum.detay) durum.detay.kaydirma = di ? di.scrollTop : 0;
}

export function sekmeKaydet(sekme, alt) {
  if (geriYukleniyor) return;
  if (durum.sekme !== sekme) { durum.detay = null; durum.panel = null; durum.taslak = {}; durum.kaydirma = 0; }
  durum.sekme = sekme; durum.alt = alt || "";
  ertele();
}

function dugumDegisti(kayitlar) {
  if (geriYukleniyor) return;
  for (const k of kayitlar) {
    for (const d of k.addedNodes) if (d.nodeType === 1 && d.classList.contains("arka")) panelAcildi(d);
    for (const d of k.removedNodes) if (d.nodeType === 1 && d.classList.contains("arka") && !kapaniyor) { durum.panel = null; durum.taslak = {}; ertele(); }
  }
  const acik = document.body.classList.contains("detay-acik");
  if (acik && !durum.detay && sonDokunus && Date.now() - sonDokunus.t < ACAN_PENCERE_MS && sonDokunus.acan.kapsam === "icerik") {
    durum.detay = { acan: sonDokunus.acan, kaydirma: 0 }; ertele();
  } else if (!acik && durum.detay && !kapaniyor) { durum.detay = null; durum.panel = null; durum.taslak = {}; ertele(); }
}

function panelAcildi(arka) {
  const p = arka.querySelector(".panel[role=dialog]");
  if (!p || !sonDokunus || Date.now() - sonDokunus.t > ACAN_PENCERE_MS) return;
  durum.panel = { baslik: p.getAttribute("aria-label") || "", acan: sonDokunus.acan };
  durum.taslak = {};
  ertele();
}

function baslat() {
  // Açan düğmeyi, tıklama gerçekleşmeden hemen önce (capture) imzala.
  document.addEventListener("click", (e) => {
    if (geriYukleniyor) return;
    const d = e.target.closest && e.target.closest("button, [role=button]");
    if (d && (d.closest("#icerik") || d.closest("#detay"))) sonDokunus = { acan: imzaOlustur(d), t: Date.now() };
  }, { capture: true, passive: true });

  new MutationObserver(dugumDegisti).observe(document.body, { childList: true });
  new MutationObserver(dugumDegisti).observe(document.body, { attributes: true, attributeFilter: ["class"] });

  // Kaydırma (sayfa ve detay) ve form alanları
  document.addEventListener("scroll", (e) => { const t = e.target; if (t && t.id === "icerik" || t.classList?.contains("detay-icerik")) { gorunumuKaydet(); ertele(); } }, { capture: true, passive: true });
  document.addEventListener("input", (e) => {
    const t = e.target, panel = t.closest && t.closest(".arka .panel");
    if (!panel || geriYukleniyor || !durum.panel) return;
    const alanlar = panelAlanlari(panel), i = alanlar.indexOf(t);
    if (i < 0) return;
    durum.taslak[alanAnahtari(t, i)] = t.type === "checkbox" || t.type === "radio" ? String(t.checked) : t.value;
    ertele();
  }, true);

  // Arka plana atılırken ve sayfa kapanırken anında yaz.
  const hemenYaz = () => { gorunumuKaydet(); yaz(); };
  document.addEventListener("visibilitychange", () => { if (document.hidden) { kapaniyor = true; hemenYaz(); } else kapaniyor = false; });
  window.addEventListener("pagehide", () => { kapaniyor = true; hemenYaz(); });
  window.addEventListener("pageshow", () => { kapaniyor = false; });   // geri-ileri önbelleğinden dönüş: sayfa zaten olduğu gibi duruyor
}
if (typeof document !== "undefined") baslat();

// ── Geri yükleme ────────────────────────────────────────────────────────────
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
async function kosulBekle(f, ms = 3000) {
  const b = Date.now();
  while (Date.now() - b < ms) { const s = f(); if (s) return s; await bekle(60); }
  return null;
}
// Liste "Daha fazla göster" ile sayfalıysa, hedef konuma ulaşılana kadar satırlar açılır.
async function konumaKaydir(kap, hedef) {
  for (let i = 0; i < 25 && kap.scrollHeight - kap.clientHeight < hedef; i++) {
    const daha = [...kap.querySelectorAll(".liste > button.dugme")].find((b) => !b.hidden && /^Daha fazla göster/.test(b.textContent));
    if (!daha) break;
    daha.click(); await bekle(40);
  }
  kap.scrollTop = hedef;
}

// sekmeyeGit: kabuktaki sekme geçişi (çizim bitince çözülen söz döndürür). Animasyonsuz ve anında uygulanır.
export async function geriYukle(kayit, sekmeyeGit) {
  if (!kayit || geriYukleniyor) return;
  geriYukleniyor = true;
  document.body.classList.add("geri-yukle");
  try {
    await sekmeyeGit(kayit.sekme, kayit.alt || undefined);
    const icerik = document.getElementById("icerik");
    if (icerik && kayit.kaydirma) await konumaKaydir(icerik, kayit.kaydirma);

    if (kayit.detay) {
      const dugme = await kosulBekle(() => imzaBul(kayit.detay.acan), 2000);
      if (dugme) {
        dugme.click();
        const di = await kosulBekle(() => { const x = document.querySelector("#detay:not([hidden]) .detay-icerik"); return x && !x.querySelector(".yukleniyor") ? x : null; }, 5000);
        if (di && kayit.detay.kaydirma) await konumaKaydir(di, kayit.detay.kaydirma);
      }
    }
    if (kayit.panel && (!kayit.panel.acan || kayit.panel.acan.kapsam === "icerik" || document.querySelector("#detay:not([hidden])"))) {
      const dugme = await kosulBekle(() => imzaBul(kayit.panel.acan), 2000);
      if (dugme) {
        dugme.click();
        const panel = await kosulBekle(() => document.querySelector(".arka .panel[role=dialog]"), 3000);
        if (panel && panel.getAttribute("aria-label") === kayit.panel.baslik) {
          panelAlanlari(panel).forEach((el, i) => {
            const v = kayit.taslak && kayit.taslak[alanAnahtari(el, i)];
            if (v === undefined) return;
            if (el.type === "checkbox" || el.type === "radio") el.checked = v === "true"; else el.value = v;
            el.dispatchEvent(new Event("input", { bubbles: true }));
          });
        } else if (panel) {
          panel.closest(".arka").remove();   // farklı bir panel açıldı: yanlış formu bırakma
        }
      }
    }
  } finally {
    await bekle(60);
    document.body.classList.remove("geri-yukle");
    geriYukleniyor = false;
    durum = { ...kayit, t: Date.now() };
    yaz();
  }
}
