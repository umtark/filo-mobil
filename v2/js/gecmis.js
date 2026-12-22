// Geri tuşu: tarayıcı geçmişi "ana sayfa girişi" ({ ana }) ve onun üstüne açılan tek bir "sekme girişi" ({ sekme }) olarak tutulur.
// Bir sekmedeyken geri ana sayfaya döner; ana sayfadayken geri uygulamadan çıkarır. Sekmeler arası geçiş girişleri çoğaltmaz (yerine geçer).
// Detay ekranları ve görüntüleyici kendi girişlerini ui.js'te ekler ({ d } / { gor }); bu dosya onlara dokunmaz.

const adres = (id, alt) => "#" + id + (alt ? "/" + alt : "");
const durumu = () => history.state || {};

// Oturum açılışında: geçmişin tabanında ana sayfa girişi olsun (adreste doğrudan bir sekme istenmiş olsa bile geri ana sayfaya götürsün).
export function gecmisiHazirla(anaId) {
  const d = durumu();
  if (d.ana || d.sekme) return;
  history.replaceState({ ana: 1 }, "", adres(anaId));
}

// Sekmeye geçilirken adres/geçmiş güncellenir. Ana sayfaya dönerken açık sekme girişi atılır (history.back); yoksa ana giriş güncellenir.
export function sekmeGecmisi(id, alt, anaId) {
  if (id === anaId) {
    if (durumu().sekme) history.back();
    else history.replaceState({ ana: 1 }, "", adres(id, alt));
  } else if (durumu().ana) history.pushState({ sekme: 1 }, "", adres(id, alt));
  else history.replaceState({ sekme: 1 }, "", adres(id, alt));
}

// Geri tuşuyla adres değişince (ui.js detay/görüntüleyiciyi zaten ele aldıktan sonra) gösterilen sekme adresteki sekmeyle uyumlu hale getirilir.
// hazir(): kabuk açık ve detay ekranı kapalı mı; aktif(): { id, alt }; var(id): sekme izinli mi; katmanKapat(): açık menü/paneli kapatır, kapattıysa true;
// ac(id, alt): sekmeyi (geçmişe dokunmadan) çizer.
export function geriDinle({ hazir, aktif, var: sekmeVar, katmanKapat, ac }) {
  window.addEventListener("popstate", () => {
    if (!hazir()) return;
    const [hedef, alt] = location.hash.slice(1).split("/");
    const simdi = aktif();
    if (!hedef || hedef === simdi.id || !sekmeVar(hedef)) return;
    if (katmanKapat()) {   // açık menü/panel varsa geri yalnızca onu kapatır, sekmede kalınır
      history.pushState({ sekme: 1 }, "", adres(simdi.id, simdi.alt));
      return;
    }
    ac(hedef, alt);
  });
}
