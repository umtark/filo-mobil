// Alt panel (bottom sheet) sürükleme fiziği.
// Parmağı 1:1 takip eder (translate3d); bırakınca hız ve mesafeye göre ya yay ivmesiyle yerine oturur ya da kayarak kapanır.
// Yalnızca transform kullanılır; tutamaç alanında touch-action: none olduğundan sayfa kaymaz.

const azaltilmis = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

const ESIK_PX = 6;            // sürüklemenin başlaması için gereken dikey hareket
const HIZ_ESIGI = 0.6;        // px/ms; bundan hızlı aşağı fırlatma panel kapatır
const MESAFE_ORANI = 0.4;     // panel yüksekliğinin bu oranından fazla çekilirse kapanır
const YAY = { k: 420, c: 34 }; // sertlik ve sönüm (hafif yaylanma, taşma yok denecek kadar az)

function yayla(panel, baslangic, hiz) {
  // Sönümlü yay: x'' = -k·x - c·x'  (x: panelin yerinden uzaklığı, px; hız: px/s)
  let x = baslangic, v = hiz * 1000, onceki = performance.now();
  const adim = (simdi) => {
    const dt = Math.min((simdi - onceki) / 1000, 0.032);
    onceki = simdi;
    v += (-YAY.k * x - YAY.c * v) * dt;
    x += v * dt;
    if (Math.abs(x) < 0.4 && Math.abs(v) < 8) { panel.style.transform = ""; return; }
    panel.style.transform = `translate3d(0, ${Math.max(x, -12)}px, 0)`;
    requestAnimationFrame(adim);
  };
  requestAnimationFrame(adim);
}

function kay(panel, mesafe, hiz, bitti) {
  // Kalan yolu mevcut hızla katet; süre 160–260 ms arasında tutulur.
  const kalan = Math.max(panel.offsetHeight - mesafe, 1);
  const sure = Math.min(260, Math.max(160, kalan / Math.max(hiz, 0.8)));
  const a = panel.animate(
    [{ transform: `translate3d(0, ${mesafe}px, 0)` }, { transform: `translate3d(0, ${panel.offsetHeight}px, 0)` }],
    { duration: sure, easing: "cubic-bezier(.22, 1, .36, 1)", fill: "forwards" });
  a.onfinish = bitti;
}

// tutamac: sürüklemeyi başlatan bölge (panel başlığı); kapat: paneli DOM'dan kaldıran işlev.
export function altPanelSurukle(panel, tutamac, kapat) {
  let aktif = false, basladi = false, id = 0, y0 = 0, dy = 0;
  let ornekler = [];

  tutamac.style.touchAction = "none";

  tutamac.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    aktif = true; basladi = false; id = e.pointerId; y0 = e.clientY; dy = 0;
    ornekler = [{ y: e.clientY, t: e.timeStamp }];
  });

  tutamac.addEventListener("pointermove", (e) => {
    if (!aktif || e.pointerId !== id) return;
    const fark = e.clientY - y0;
    if (!basladi) {
      if (Math.abs(fark) < ESIK_PX) return;
      basladi = true;
      panel.style.animation = "none";   // giriş animasyonu sürüklemeyle çakışmasın
      try { tutamac.setPointerCapture(id); } catch (_) { /* pointer artık yok */ }
    }
    // Yukarı çekişte direnç: panel parmağı takip eder ama lastik gibi zorlaşır.
    dy = fark >= 0 ? fark : -Math.sqrt(-fark) * 2;
    panel.style.transform = `translate3d(0, ${dy}px, 0)`;
    ornekler.push({ y: e.clientY, t: e.timeStamp });
    if (ornekler.length > 6) ornekler.shift();
  });

  const birak = (e) => {
    if (!aktif || e.pointerId !== id) return;
    aktif = false;
    if (!basladi) return;   // dokunuş: tıklama normal akışında kalır
    const ilk = ornekler[0], son = ornekler[ornekler.length - 1];
    const hiz = son.t > ilk.t ? (son.y - ilk.y) / (son.t - ilk.t) : 0;   // px/ms, aşağı +
    const kapansin = e.type !== "pointercancel" && (hiz > HIZ_ESIGI || (dy > panel.offsetHeight * MESAFE_ORANI && hiz > -0.2));
    if (kapansin) {
      if (azaltilmis()) { kapat(); return; }
      kay(panel, Math.max(dy, 0), hiz, kapat);
    } else if (azaltilmis()) {
      panel.style.transform = "";
    } else {
      yayla(panel, dy, hiz);
    }
  };
  tutamac.addEventListener("pointerup", birak);
  tutamac.addEventListener("pointercancel", birak);
}
