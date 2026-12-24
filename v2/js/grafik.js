// Ana sayfa grafikleri ve sayaç animasyonu. shadcn/ui Charts ve Tremor kurallarıyla: seri renkleri belirteçlerden (--g-gelir, --g-gider, --g-net),
// dokununca ayrıntı okuması (tooltip karşılığı), lejant, ince ızgara, alan dolgusu. Çizim SVG; animasyonlar CSS geçişi ve hareket azaltmada kapanır.
import { h, ikon } from "./ui.js";
import { para, sayiYaz, ayAdi, ayAnahtari, bugun } from "./bicim.js";
import { baslik } from "./metin.js";

const NS = "http://www.w3.org/2000/svg";
function s(ad, oz = {}, ...cocuk) {
  const e = document.createElementNS(NS, ad);
  for (const [k, v] of Object.entries(oz)) if (v !== null && v !== undefined && v !== false) e.setAttribute(k, v);
  const ekle = (c) => {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) c.forEach(ekle);
    else e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  };
  cocuk.forEach(ekle);
  return e;
}

export const hareketAzaltildi = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

// Öğe ekranda göründüğünde bir kez çalıştırır (ekran dışındaki grafik, kaydırınca çizilir).
export function gorununce(el, calistir) {
  if (typeof IntersectionObserver === "undefined") { calistir(); return; }
  const gozcu = new IntersectionObserver((k) => { if (k.some((x) => x.isIntersecting)) { gozcu.disconnect(); requestAnimationFrame(calistir); } }, { threshold: 0.15 });
  gozcu.observe(el);
}

// Öğeye .calis sınıfını görününce ekler; CSS geçişleri bu sınıfla başlar.
export const canlandir = (el) => gorununce(el, () => el.classList.add("calis"));

// Sayıyı önceki değerinden hedefe doğru sayarak gösterir. yaz(değer, bitti): metni üretir.
export function sayac(el, hedef, yaz, { sure = 1500 } = {}) {
  const baslangic = el._son ?? 0;
  el._son = hedef;
  el._sayacNo = (el._sayacNo || 0) + 1;
  const no = el._sayacNo;
  if (hareketAzaltildi() || baslangic === hedef) { el.textContent = yaz(hedef, true); return; }
  el.textContent = yaz(baslangic, false);
  gorununce(el, () => {
    const t0 = performance.now();
    const adim = (t) => {
      if (el._sayacNo !== no) return;
      const p = Math.min(1, (t - t0) / sure);
      el.textContent = p < 1 ? yaz(baslangic + (hedef - baslangic) * (1 - (1 - p) ** 4), false) : yaz(hedef, true);
      if (p < 1) requestAnimationFrame(adim);
    };
    requestAnimationFrame(adim);
  });
}
// Kayıttan sonra ekran baştan çizildiği için tutarın ekranda görünen son değeri burada tutulur; yeni öğe oradan hedefe sayar.
const gorunenTutarlar = new Map();

// Kayıt paneli açıkken sayım başlamaz (değişim panelin arkasında olup bitmesin). Ekrana hiç eklenmeyen öğe bir süre sonra bırakılır.
function panelKapaninca(el, calistir, bos = 0) {
  setTimeout(() => {
    if (el.isConnected && !document.querySelector(".arka")) return calistir();
    if (el.isConnected || bos < 20) panelKapaninca(el, calistir, el.isConnected ? 0 : bos + 1);
  }, 300);
}

// Tutar değiştiyse eskisinden yenisine sayar ve kısa süre büyür; farkYaz verilirse yanında "+250,00 ₺" etiketi belirir.
export function gecisliTutar(el, anahtar, hedef, yaz, { farkYaz } = {}) {
  const onceki = gorunenTutarlar.get(anahtar);
  if (onceki === undefined || Math.abs(hedef - onceki) < 0.005 || hareketAzaltildi()) {
    gorunenTutarlar.set(anahtar, hedef);
    el._hedef = hedef;
    el._sayacNo = (el._sayacNo || 0) + 1;   // süren sayım varsa durdur
    el.textContent = yaz(hedef);
    return el;
  }
  el.textContent = yaz(onceki);
  el._hedef = hedef;
  panelKapaninca(el, () => gorununce(el, () => {
    if (el._hedef !== hedef) return;   // beklerken tutar yeniden değişti
    const fark = hedef - onceki;
    el.classList.add("tutar-degisti", fark > 0 ? "artti" : "azaldi");
    if (farkYaz) el.dataset.fark = (fark > 0 ? "+" : "−") + farkYaz(Math.abs(fark));
    setTimeout(() => { el.classList.remove("tutar-degisti", "artti", "azaldi"); delete el.dataset.fark; }, 2800);
    el._son = onceki;
    sayac(el, hedef, (v) => { if (el.isConnected) gorunenTutarlar.set(anahtar, v); return yaz(v); }, { sure: 1200 });
  }));
  return el;
}

export const tl0 = (v) => para(Math.round(v));
export const paraSayaci = (el, hedef) => sayac(el, hedef, (v) => tl0(v));
export const adetSayaci = (el, hedef, ek = "") => sayac(el, hedef, (v) => `${sayiYaz(Math.round(v))}${ek}`, { sure: 1200 });

const guzelAdim = (x) => { const p = 10 ** Math.floor(Math.log10(Math.max(x, 1))); const f = x / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; };

let sayi = 0;

// Aylık gelir/gider sütunları, net çizgisi ve altında çok hafif alan dolgusu. Sütun üstünde yazı yok (okunaklı kalsın): bir aya dokununca ayın tutarları üstte okunur.
// seri: [{ ay, etiket, gelir, gider, net }]; ad: seri adlarını (gelir, gider, net, baslik) değiştirir (örn. Şirket Kartı: Ödeme / Harcama / Kalan borç).
export function trendGrafigi(seri, secildi = null, ad = {}) {
  const AD = { gelir: baslik("dash_income_label"), gider: baslik("dash_expense_label"), net: baslik("dash_net_label"), baslik: baslik("dash_trend_title"), ...ad };
  const n = seri.length;
  const KOL = 46, G = Math.max(340, n * KOL + 20), Y = 232, SOL = 6, SAG = 6, UST = 16, ALT = 40;
  const enBuyuk = Math.max(1, ...seri.flatMap((x) => [x.gelir, x.gider, x.net]));
  const enKucuk = Math.min(0, ...seri.map((x) => x.net));
  const adim = guzelAdim((enBuyuk - enKucuk) / 3);
  const ust = Math.ceil(enBuyuk / adim) * adim, alt = enKucuk < 0 ? Math.floor(enKucuk / adim) * adim : 0;
  const y = (v) => UST + ((ust - v) / (ust - alt)) * (Y - UST - ALT);
  const gw = (G - SOL - SAG) / n, bw = Math.min(13, gw * 0.3);
  const cx = (i) => SOL + (i + 0.5) * gw;
  const kimlik = `g-alan-${++sayi}`;
  let secili = seri.reduce((son, x, i) => (x.gelir || x.gider ? i : son), n - 1);

  // Aylık ortalama çizgileri (gelir, gider): verisi olan aylardan; süren ay eksik olduğu için ortalamayı düşürmesin diye (başka ay varsa) dışarıda tutulur.
  const dolu = seri.filter((x) => x.gelir || x.gider), buAy = ayAnahtari(bugun());
  const olcu = dolu.length > 1 ? dolu.filter((x) => x.ay !== buAy) : dolu;
  const ort = (k) => olcu.reduce((t, x) => t + x[k], 0) / (olcu.length || 1);
  const ortGelir = ort("gelir"), ortGider = ort("gider"), ortVar = olcu.length >= 2;
  const izgara = [];
  for (let v = alt; v <= ust + adim / 2; v += adim) {
    izgara.push(s("line", { class: v === 0 ? "g-sifir" : "g-izgara", x1: SOL, x2: G - SAG, y1: y(v), y2: y(v) }));
  }
  const cubuk = (deger, sinif, x0, i) => {
    if (deger <= 0) return null;
    const ust0 = y(deger), yuk = Math.max(0, y(0) - ust0);
    // üstü yuvarlak, tabanı düz sütun
    const r = Math.min(4, bw / 2, yuk);
    const yol = `M${x0},${y(0)} V${ust0 + r} Q${x0},${ust0} ${x0 + r},${ust0} H${x0 + bw - r} Q${x0 + bw},${ust0} ${x0 + bw},${ust0 + r} V${y(0)} Z`;
    return s("path", { class: `g-cubuk ${sinif}`, d: yol, style: `--i:${i}` });
  };
  const kolonlar = seri.map((x, i) => {
    const yil = i === 0 || x.ay.endsWith("-01") ? `'${x.ay.slice(2, 4)}` : null;
    return s("g", { class: "g-kolon", role: "button", tabindex: 0, "aria-label": `${ayAdi(x.ay)}: ${AD.gelir} ${tl0(x.gelir)}, ${AD.gider} ${tl0(x.gider)}, ${AD.net} ${tl0(x.net)}` },
      s("rect", { class: "g-bant", x: cx(i) - gw / 2 + 1, y: 4, width: gw - 2, height: Y - 8, rx: 8 }),
      cubuk(x.gelir, "gelir", cx(i) - bw - 1.5, i), cubuk(x.gider, "gider", cx(i) + 1.5, i),
      s("text", { class: "g-eksen g-ay", x: cx(i), y: Y - 20, "text-anchor": "middle" }, x.etiket.slice(0, 3)),
      yil && s("text", { class: "g-eksen g-yil", x: cx(i), y: Y - 7, "text-anchor": "middle" }, yil),
      s("rect", { class: "g-hedef", x: cx(i) - gw / 2, y: 0, width: gw, height: Y }));
  });
  const noktalar = seri.map((x, i) => `${cx(i)},${y(x.net)}`);
  const alan = n > 1 && `M${cx(0)},${y(0)} L${noktalar.join(" L")} L${cx(n - 1)},${y(0)} Z`;
  const svg = s("svg", { viewBox: `0 0 ${G} ${Y}`, class: "grafik-svg", role: "group", "aria-label": AD.baslik, style: `min-width:${G}px` },
    s("defs", {}, s("linearGradient", { id: kimlik, x1: 0, y1: 0, x2: 0, y2: 1 }, s("stop", { offset: "0%", class: "g-alan-baslangic" }), s("stop", { offset: "100%", class: "g-alan-bitis" }))),
    izgara, alan && s("path", { class: "g-net-alan", d: alan, fill: `url(#${kimlik})` }), kolonlar,
    ortVar && ["gelir", "gider"].map((k) => s("line", { class: `g-ort ${k}`, x1: SOL, x2: G - SAG, y1: y(k === "gelir" ? ortGelir : ortGider), y2: y(k === "gelir" ? ortGelir : ortGider) })),
    n > 1 && s("path", { class: "g-net", d: `M${noktalar.join(" L")}`, pathLength: 1 }),
    seri.map((x, i) => s("circle", { class: "g-nokta", cx: cx(i), cy: y(x.net), r: 3.6 })));

  const hucre = (ad, sinif) => { const deger = h("strong", {}); return { deger, el: h("div", { class: `g-okuma-hucre ${sinif}` }, h("span", {}, ad), deger) }; };
  const gelir = hucre(AD.gelir, "gelir"), gider = hucre(AD.gider, "gider"), net = hucre(AD.net, "net");
  const donem = h("span", { class: "g-okuma-ay" });
  const okuma = h("div", { class: "g-okuma", "aria-live": "polite" }, donem, h("div", { class: "g-okuma-izgara" }, gelir.el, gider.el, net.el));
  const kolonEl = [...svg.querySelectorAll(".g-kolon")], noktaEl = [...svg.querySelectorAll(".g-nokta")];
  function sec(i) {
    secili = i;
    const x = seri[i];
    donem.textContent = ayAdi(x.ay);
    gelir.deger.textContent = tl0(x.gelir);
    gider.deger.textContent = tl0(x.gider);
    net.deger.textContent = tl0(x.net);
    kolonEl.forEach((k, j) => k.classList.toggle("secili", j === i));
    noktaEl.forEach((k, j) => k.classList.toggle("secili", j === i));
  }
  kolonEl.forEach((k, i) => {
    k.addEventListener("click", () => { sec(i); if (secildi) secildi(seri[i]); });
    k.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); sec(i); if (secildi) secildi(seri[i]); }
      // shadcn accessibilityLayer gibi: ok tuşlarıyla aylar arasında gezinilir
      else if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); const j = Math.min(n - 1, Math.max(0, i + (e.key === "ArrowRight" ? 1 : -1))); kolonEl[j].focus(); sec(j); if (secildi) secildi(seri[j]); }
    });
  });
  sec(secili);

  const kaydir = h("div", { class: "grafik-kaydir" }, svg);
  // Tremor lejantı gibi: bir seriye dokununca diğerleri soluklaşır, tekrar dokununca kalkar
  const lejantDugme = (sinif, ad) => {
    const d = h("button", { class: "lejant-dugme", type: "button", "aria-pressed": "false" }, h("i", { class: sinif }), ad);
    d.addEventListener("click", () => {
      const yeni = kap.dataset.seri === sinif ? "" : sinif;
      if (yeni) kap.dataset.seri = yeni; else delete kap.dataset.seri;
      lejant.querySelectorAll(".lejant-dugme").forEach((x) => x.setAttribute("aria-pressed", String(x === d && Boolean(yeni))));
    });
    return d;
  };
  const lejant = h("div", { class: "grafik-lejant" },   lejantDugme("gelir", AD.gelir), lejantDugme("gider", AD.gider), lejantDugme("net", AD.net));
    const ortNotu = ortVar && h("p", { class: "soluk g-ort-not" }, `Kesikli çizgiler aylık ortalama (${olcu.length} ay${olcu.length < dolu.length ? ", süren ay hariç" : ""}): ${AD.gelir} ${tl0(ortGelir)} · ${AD.gider} ${tl0(ortGider)}`);
  const kap = h("div", { class: "grafik" }, okuma, kaydir, lejant, ortNotu);
  gorununce(kap, () => { kap.classList.add("calis"); kaydir.scrollLeft = kaydir.scrollWidth; });
  requestAnimationFrame(() => { kaydir.scrollLeft = kaydir.scrollWidth; });
  return kap;
}

// Giderin kaynağına göre bölünmüş tek çubuk ve her kaynak için tutar/yüzde satırı. parcalar: [{anahtar, ad, tutar}] (tutarlar > 0).
// git(anahtar) bir işlev döndürürse satır dokunulabilir olur (ilgili ekrana götürür); null ise düz satır kalır.
export function giderDagilimi(parcalar, git = () => null) {
  const top = parcalar.reduce((t, p) => t + p.tutar, 0);
  const yuzde = (v) => `%${((v / top) * 100).toFixed(1).replace(".", ",")}`;
  const kap = h("div", { class: "dagilim grafik" },
    h("div", { class: "dagilim-cubuk", role: "img", "aria-label": parcalar.map((p) => `${p.ad} ${yuzde(p.tutar)}`).join(", ") },
      parcalar.map((p) => h("i", { class: `k-${p.anahtar}`, style: `--w:${(p.tutar / top) * 100}` }))),
    parcalar.map((p) => {
      const ac = git(p.anahtar), icerik = [h("i"), h("span", {}, p.ad), h("strong", {}, tl0(p.tutar)), h("small", {}, yuzde(p.tutar)), ac && ikon("sag", 16)];
      return ac ? h("button", { class: `dagilim-satir kaynak-satir tikla k-${p.anahtar}`, type: "button", onclick: ac, "aria-label": `${p.ad}: ${tl0(p.tutar)}` }, icerik) : h("div", { class: `dagilim-satir kaynak-satir k-${p.anahtar}` }, icerik);
    }));
  canlandir(kap);
  return kap;
}

// Dönem dağılımı: gelirin ve giderin payı tek yığılmış çubukta; altında tutar ve yüzde (aynı bilgiyi ikinci bir büyük grafikle tekrarlamaz).
export function dagilimCubugu(gelir, gider) {
  const top = gelir + gider;
  const g = (gelir / top) * 100;
  const yuzde = (v) => `%${((v / top) * 100).toFixed(1).replace(".", ",")}`;
  const satir = (ad, sinif, deger) => h("div", { class: `dagilim-satir ${sinif}` }, h("i"), h("span", {}, ad), h("strong", {}, tl0(deger)), h("small", {}, yuzde(deger)));
  const kap = h("div", { class: "dagilim grafik" },
    h("div", { class: "dagilim-cubuk", role: "img", "aria-label": `${baslik("dash_pie_title")}: ${baslik("dash_income_label")} ${yuzde(gelir)}, ${baslik("dash_expense_label")} ${yuzde(gider)}` },
      gelir > 0 && h("i", { class: "gelir", style: `--w:${g}` }), gider > 0 && h("i", { class: "gider", style: `--w:${100 - g}` })),
    satir(baslik("dash_income_label"), "gelir", gelir), satir(baslik("dash_expense_label"), "gider", gider));
  canlandir(kap);
  return kap;
}
