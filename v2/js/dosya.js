// Dosyayı uygulama içinde göstermek ya da indirmek için ortak yardımcılar (evrak, dekont ve rapor PDF'leri).
import { h, toast } from "./ui.js";
import { goruntuleyiciAc } from "./goruntuleyici.js";

const TUR = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", txt: "text/plain" };

// Tarayıcının dosyayı sayfada gösterebilmesi için doğru MIME türü gerekir; sunucu genel tür dönerse uzantıdan çıkarılır.
export function turlu(blob, dosyaAdi) {
  const tur = TUR[String(dosyaAdi || "").split(".").pop().toLowerCase()];
  return tur && (!blob.type || blob.type === "application/octet-stream") ? new Blob([blob], { type: tur }) : blob;
}

// Dosyanın gerçek türü ilk baytlarından anlaşılır (uzantı ya da sunucunun bildirdiği tür yanlış olabilir: ör. ".jpg" adlı PDF); tanınmazsa blob aynen döner.
const IMZALAR = [["application/pdf", [0x25, 0x50, 0x44, 0x46]], ["image/png", [0x89, 0x50, 0x4e, 0x47]], ["image/jpeg", [0xff, 0xd8, 0xff]], ["image/gif", [0x47, 0x49, 0x46, 0x38]]];
export async function icerikTuru(blob) {
  try {
    const b = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
    const bulunan = IMZALAR.find(([, imza]) => imza.every((x, i) => b[i] === x));
    const tur = bulunan ? bulunan[0] : (String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP" ? "image/webp" : "");
    return tur && tur !== blob.type ? new Blob([blob], { type: tur }) : blob;
  } catch { return blob; }
}

// Düğme çalışırken dönen halka ve yazı gösterir.
export async function dugmeIsi(dugme, yazi, is) {
  const eski = [...dugme.childNodes];
  dugme.disabled = true; dugme.classList.add("mesgul");
  dugme.replaceChildren(h("span", { class: "doner", "aria-hidden": "true" }), yazi);
  try { await is(); } finally { dugme.replaceChildren(...eski); dugme.classList.remove("mesgul"); dugme.disabled = false; }
}

export function blobIndir(blob, ad) {
  const adres = URL.createObjectURL(blob);
  const a = h("a", { href: adres, download: ad || "dosya", hidden: true });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(adres), 60000);
}

// Dosyayı uygulamanın içinde tam ekran görüntüleyicide açar (PDF, resim, metin); desteklenmeyen türde (Word, Excel...) indirir.
// blobAl: Promise<Blob> döndüren işlev.
export function goruntule(dugme, blobAl, ad) {
  return dugmeIsi(dugme, "Açılıyor", async () => {
    try {
      const ham = await blobAl();
      if (!ham.size) throw new Error("Bu dosya boş (0 KB). Dosyayı yeniden yükleyin.");
      const blob = await icerikTuru(turlu(ham, ad));
      if (!goruntuleyiciAc(blob, ad, () => blobIndir(blob, ad))) { toast("Bu dosya türü uygulamada gösterilemiyor; indiriliyor"); blobIndir(blob, ad); }
    } catch (e) { toast(e.message || "Dosya açılamadı", "hata"); }
  });
}
export function indir(dugme, blobAl, ad) {
  return dugmeIsi(dugme, "İndiriliyor", async () => {
    try { blobIndir(turlu(await blobAl(), ad), ad); toast("Dosya indirildi"); }
    catch (e) { toast(e.message || "Dosya indirilemedi", "hata"); }
  });
}
