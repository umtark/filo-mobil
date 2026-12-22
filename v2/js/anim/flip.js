// Ortak öğe geçişi (FLIP: First, Last, Invert, Play).
// Dokunulan satır/kartın konumundan ve boyutundan büyüyerek açılır, kapanırken aynı karta geri küçülür.
// Yalnızca transform ve opacity canlandırılır.

const EGRI = "cubic-bezier(.32, .72, 0, 1)";   // başta hızlanıp sonda uzun uzun yavaşlayan yumuşak eğri
export const ACILIS_MS = 480, KAPANIS_MS = 300;
const azaltilmis = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

// Son dokunulan tıklanabilir öğeyi hatırla; detayAc() onclick içinden çağrıldığında kaynak olarak kullanılır.
let son = null;
if (typeof document !== "undefined") {
  document.addEventListener("pointerdown", (e) => {
    const el = e.target.closest && e.target.closest(".satir, .menu-kutu, .yontem-kart");
    son = el ? { el, t: performance.now() } : null;
  }, { capture: true, passive: true });
}

export function flipKaynagi() {
  if (!son || performance.now() - son.t > 1500 || !son.el.isConnected) return null;
  const r = son.el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? son.el : null;
}

function evir(hedef, kaynak) {
  const k = kaynak.getBoundingClientRect(), s = hedef.getBoundingClientRect();
  if (!k.width || !s.width || !s.height) return null;
  return `translate3d(${k.left - s.left}px, ${k.top - s.top}px, 0) scale(${k.width / s.width}, ${k.height / s.height})`;
}

// Açılış: hedef ekran, kaynak kartın dikdörtgeninden tam ekrana büyür; içerik ikinci yarıda belirir.
export function flipAc(hedef, kaynak) {
  if (azaltilmis() || !hedef.animate || document.body.classList.contains("geri-yukle")) return false;
  const baslangic = evir(hedef, kaynak);
  if (!baslangic) return false;
  hedef.classList.add("flip");
  hedef.style.transformOrigin = "0 0";
  const bitir = () => { hedef.classList.remove("flip"); hedef.style.transformOrigin = ""; };
  const a = hedef.animate([{ transform: baslangic, opacity: .6 }, { transform: "none", opacity: 1 }], { duration: ACILIS_MS, easing: EGRI });
  a.onfinish = bitir; a.oncancel = bitir;
  // Başlık ve içerik ölçeklenirken bozulmasın diye geç ve yumuşak belirir.
  for (const c of hedef.children) c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 170, easing: EGRI, fill: "backwards" });
  return true;
}

// Kapanış: ekran aynı karta geri küçülür (girişten kısa ama sert değil). Animasyonu döndürür ya da false.
export function flipKapat(hedef, kaynak) {
  if (azaltilmis() || !hedef.animate || !kaynak || !kaynak.isConnected) return false;
  const r = kaynak.getBoundingClientRect();
  if (r.bottom < 0 || r.top > innerHeight) return false;   // kart ekran dışına kaymış
  const bitis = evir(hedef, kaynak);
  if (!bitis) return false;
  hedef.classList.add("flip");
  hedef.style.transformOrigin = "0 0";
  return hedef.animate([{ transform: "none", opacity: 1 }, { transform: bitis, opacity: 0 }], { duration: KAPANIS_MS, easing: EGRI, fill: "forwards" });
}
