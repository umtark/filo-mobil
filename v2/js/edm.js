// EDM e-Fatura otomatik aktarımı (yalnızca işletmenin sahibi/yöneticisi): ayar paneli ve "şimdi çek".
// Çekimi sunucudaki edm_fatura fonksiyonu yapar (telefon ya da bilgisayar açık olmasa da çalışır); EDM şifresi sunucuda şifreli durur, telefona inmez.
import { h, toast } from "./ui.js";
import * as api from "./api.js";
import * as veri from "./veri.js";
import { formAc } from "./form.js";
import { sonra } from "./duzenle.js";

const yonetebilir = () => Boolean(veri.baglam.uye) && ["sahip", "yonetici"].includes(veri.baglam.uye.rol) && !veri.baglam.uye.salt_okunur;

const ozetMetni = (o) => (!o ? "Kaydedildi" : o.eklenen ? `EDM'den ${o.eklenen} yeni fatura eklendi (${o.gelen} gelen, ${o.giden} giden)` : "EDM'de eklenecek yeni fatura yok");
const zaman = (z) => (z ? new Date(z).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" }) : "");

async function durumOku() {
  try { return (await api.rpc("edm_durum", { p_isletme: veri.baglam.isletme })) || {}; } catch { return {}; }
}

async function ayarFormu() {
  const d = await durumOku();
  const durumYazisi = d.son_kontrol ? `Son kontrol: ${zaman(d.son_kontrol)} — ${d.son_durum || "tamam"}` : "Henüz kontrol edilmedi.";
  formAc({
    baslik: "EDM e-Fatura",
    deger: { etkin: Boolean(d.etkin), kullanici: d.kullanici || "", baslangic: d.baslangic || `${new Date().getFullYear()}-01-01` },
    alanlar: [
      { ad: "etkin", etiket: "EDM'den yeni faturaları otomatik aktar", tur: "onay" },
      { ad: "kullanici", etiket: "EDM kullanıcı adı", tur: "metin", uzunluk: 100 },
      { ad: "sifre", etiket: "EDM şifresi", tur: "parola", yerTutucu: d.sifre_var ? "Kayıtlı. Değiştirmek için yeni şifreyi yazın" : "" },
      { ad: "baslangic", etiket: "Şu tarihten itibaren çek", tur: "tarih", iso: true, bosDeger: "" },
      { ad: "bilgi", tur: "ozel", kur: () => ({ kok: h("p", { class: "soluk" }, "Yeni gelen ve giden faturalar yaklaşık 10 dakikada bir kontrol edilir; yalnızca uygulamada olmayanlar eklenir. " + durumYazisi), oku: () => undefined, bos: () => false }) },
    ],
    kaydet: async (g) => {
      if (g.etkin && !g.kullanici) throw new Error("EDM kullanıcı adı gerekli.");
      if (g.etkin && !g.sifre && !d.sifre_var) throw new Error("EDM şifresi gerekli.");
      const r = await api.fonksiyon("edm_fatura", { islem: "kaydet", isletme: veri.baglam.isletme, etkin: g.etkin, kullanici: g.kullanici, sifre: g.sifre, baslangic: g.baslangic });
      veri.tabloTazele("faturalar");
      if (r && r.ozet) toast(ozetMetni(r.ozet), "basari");
      await sonra();
    },
  });
}

async function simdiCek(dugme) {
  const etiket = dugme.textContent;
  dugme.disabled = true;
  dugme.textContent = "Çekiliyor...";
  try {
    const r = await api.fonksiyon("edm_fatura", { islem: "simdi", isletme: veri.baglam.isletme });
    veri.tabloTazele("faturalar");
    toast(ozetMetni(r && r.ozet), "basari");
    await sonra();
  } catch (e) {
    toast((e && e.message) || "EDM'den fatura çekilemedi", "hata");
  } finally {
    dugme.disabled = false;
    dugme.textContent = etiket;
  }
}

// Fatura Yönetimi ekranındaki düğme çifti; yetkisi olmayana hiç gösterilmez.
export function edmDugmeleri() {
  if (!yonetebilir()) return null;
  const simdi = h("button", { class: "dugme ikincil", type: "button", onclick: () => simdiCek(simdi) }, "Şimdi Çek");
  return h("div", { class: "iki-sutun" }, h("button", { class: "dugme ikincil", type: "button", onclick: ayarFormu }, "EDM Ayarları"), simdi);
}
