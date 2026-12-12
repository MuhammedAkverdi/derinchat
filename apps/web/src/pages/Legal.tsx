// Gizlilik Politikası (/gizlilik) ve KVKK Aydınlatma Metni (/kvkk) — giriş gerektirmez
import { Link } from 'react-router-dom';
import { ArrowLeft, Shield, FileText } from 'lucide-react';
import { Logo } from '../components/Brand';
import { useApp } from '../state/app';
import { cx } from '../lib/format';

const CONTACT_EMAIL = 'iletisim@derinchat.app';

function LegalLayout({ active, title, updated, children }: {
  active: 'gizlilik' | 'kvkk';
  title: string;
  updated: string;
  children: React.ReactNode;
}) {
  const { session } = useApp();
  const backTo = session ? '/ai' : '/giris';
  const backLabel = session ? 'Uygulamaya dön' : 'Girişe dön';

  return (
    <div className="min-h-full bg-bg text-ink">
      <header className="sticky top-0 z-10 border-b border-line bg-surface/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-5 py-3">
          <Link to={backTo} className="inline-flex min-h-11 items-center gap-2 hover:opacity-90 sm:min-h-9">
            <Logo size={24} />
          </Link>
          <Link to={backTo} className="inline-flex min-h-11 items-center gap-1.5 rounded-[10px] px-2.5 text-[13px] font-medium text-muted transition-colors hover:bg-surface-2 hover:text-ink sm:min-h-9">
            <ArrowLeft className="size-4" />
            {backLabel}
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-5 py-8">
        <nav className="mb-6 flex flex-wrap gap-2" aria-label="Yasal metinler">
          <Link to="/gizlilik" className={cx(
            'inline-flex min-h-11 items-center gap-2 rounded-[10px] border px-3.5 py-2 text-[13.5px] font-medium transition-colors sm:min-h-10',
            active === 'gizlilik' ? 'border-brand/30 bg-brand-soft text-brand' : 'border-line bg-surface text-muted hover:bg-surface-2 hover:text-ink',
          )}>
            <Shield className="size-4" />
            Gizlilik Politikası
          </Link>
          <Link to="/kvkk" className={cx(
            'inline-flex min-h-11 items-center gap-2 rounded-[10px] border px-3.5 py-2 text-[13.5px] font-medium transition-colors sm:min-h-10',
            active === 'kvkk' ? 'border-brand/30 bg-brand-soft text-brand' : 'border-line bg-surface text-muted hover:bg-surface-2 hover:text-ink',
          )}>
            <FileText className="size-4" />
            KVKK Aydınlatma Metni
          </Link>
        </nav>

        <article className="rounded-2xl border border-line bg-surface p-6 shadow-card sm:p-8">
          <h1 className="text-2xl font-bold tracking-[-0.02em] text-ink">{title}</h1>
          <p className="mt-1 text-xs text-muted">Son güncelleme: {updated}</p>

          <div className="mt-6 space-y-6 text-[14.5px] leading-relaxed text-ink">
            {children}
          </div>

          <footer className="mt-8 border-t border-line pt-4 text-xs text-muted">
            Bu metin taslaktır, hukuki danışmanlık değildir.
          </footer>
        </article>
      </main>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-[16px] font-semibold text-ink">{title}</h2>
      <div className="space-y-2 text-ink/90">{children}</div>
    </section>
  );
}

export function PrivacyPage() {
  return (
    <LegalLayout active="gizlilik" title="Gizlilik Politikası" updated="11 Aralık 2026">
      <p>
        DerinChat, takımların sohbet etmesine, yapay zeka asistanı DerinAI ile çalışmasına ve ortak yapılacaklar
        listesini (todo) yönetmesine yardımcı olur. Bu metin hangi verileri topladığımızı, nerede sakladığımızı
        ve nasıl koruduğumuzu sade bir dille açıklar.
      </p>

      <Section title="1. Hangi verileri topluyoruz?">
        <ul className="list-disc space-y-1 pl-5">
          <li><strong>Hesap bilgileri:</strong> E-posta adresin ve görünen adın.</li>
          <li><strong>Takım ve sohbet içeriği:</strong> Kanallarda yazdığın mesajlar ve DerinAI ile yaptığın görüşmeler.</li>
          <li><strong>Görevler (Todo):</strong> Oluşturduğun, atadığın veya tamamladığın yapılacaklar listesi kayıtları.</li>
          <li><strong>AI hafıza notları:</strong> DerinAI'ın takım bağlamını hatırlaması için kaydedilen kısa hafıza notları.</li>
          <li><strong>Bildirim jetonu:</strong> Mobil uygulamada anlık bildirim gönderebilmek için cihaza özel push bildirim jetonu.</li>
        </ul>
      </Section>

      <Section title="2. Verileri hangi amaçla kullanıyoruz?">
        <p>
          Verilerin yalnızca DerinChat hizmetini sunmak için kullanılır: hesabına giriş yapmanı sağlamak, takım
          arkadaşlarınla mesajlaşmanı ve ortak todo listesini yürütmeni desteklemek, DerinAI yanıtlarını ve görev
          önerilerini üretmek, bildirim göndermek ve hizmet güvenliğini korumak. Verilerin reklam amaçlı satılmaz
          veya üçüncü taraflarla paylaşılmaz.
        </p>
      </Section>

      <Section title="3. Veriler nerede saklanır ve AI nasıl işler?">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Veri tabanı ve kimlik doğrulama:</strong> Hesap, mesaj, todo, hafıza notu ve bildirim jetonu
            verileri Avrupa Birliği (Frankfurt, Almanya) bölgesindeki <strong>Supabase</strong> sunucularında saklanır.
          </li>
          <li>
            <strong>Yapay zeka işleme:</strong> DerinAI istekleri <strong>Google Cloud Vertex AI</strong> üzerinden
            işlenir ve Google&apos;ın küresel (<code>global</code>) altyapısında (AB dışı dahil) işlenebilir. Yanıt
            üretimi amacıyla mesaj içerikleri bu kapsamda Google&apos;a iletilir. Google&apos;ın beyanına göre,
            Vertex AI veri koşulları gereği müşteri verileri model eğitiminde kullanılmaz.
          </li>
          <li>
            <strong>Takımın bağladığı AI hesapları (isteğe bağlı):</strong> Takım kaptanı kendi <strong>ChatGPT</strong> veya{' '}
            <strong>Gemini</strong> hesabını bağlarsa, ilgili AI istekleri takımın seçtiği bu hesap üzerinden ilgili
            sağlayıcıya iletilir.
          </li>
        </ul>
      </Section>

      <Section title="4. Yurt dışına veri aktarımı">
        <p>
          Altyapımız Avrupa Birliği bölgesindeki bulut sunucularında (Supabase Frankfurt), Google&apos;ın küresel
          altyapısında (AB dışı dahil) çalışan <strong>Google Cloud Vertex AI</strong> servisinde ve isteğe bağlı
          olarak bağlanan ChatGPT/Gemini servislerinde çalıştığı için verilerin AB dışı dahil yurt dışında işlenir.
          Kayıt sırasında bu aktarım için açık rızan alınır.
        </p>
      </Section>

      <Section title="5. Saklama süresi ve silme talebi">
        <p>
          Verilerin hesabın ve takımın aktif olduğu sürece saklanır. Hesabının, mesajlarının veya diğer kişisel
          verilerinin silinmesini istediğin zaman{' '}
          <a href={`mailto:${CONTACT_EMAIL}`} className="text-brand hover:underline">{CONTACT_EMAIL}</a> adresine
          yazarak talep edebilirsin; talebin makul süre içinde işleme alınır.
        </p>
      </Section>

      <Section title="6. İletişim">
        <p>
          Gizlilikle ilgili soru ve taleplerin için bize{' '}
          <a href={`mailto:${CONTACT_EMAIL}`} className="text-brand hover:underline">{CONTACT_EMAIL}</a> adresinden
          ulaşabilirsin.
        </p>
      </Section>
    </LegalLayout>
  );
}

export function KvkkPage() {
  return (
    <LegalLayout active="kvkk" title="KVKK Aydınlatma Metni" updated="11 Aralık 2026">
      <p>
        6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) kapsamında, DerinChat uygulamasını kullanırken
        işlenen kişisel verilerin hakkında seni bilgilendirmek istiyoruz.
      </p>

      <Section title="1. Veri Sorumlusu ve İletişim">
        <p>
          DerinChat kapsamında işlenen kişisel verilerle ilgili tüm başvuru ve soruların için iletişim e-posta
          adresi: <a href={`mailto:${CONTACT_EMAIL}`} className="text-brand hover:underline">{CONTACT_EMAIL}</a>.
        </p>
      </Section>

      <Section title="2. İşlenen Kişisel Veriler">
        <ul className="list-disc space-y-1 pl-5">
          <li><strong>Kimlik ve iletişim:</strong> Görünen ad, hesap e-posta adresi.</li>
          <li><strong>İçerik ve işlem verileri:</strong> Takım kanalı mesajları, DerinAI sohbet mesajları, todo kayıtları ve AI hafıza notları.</li>
          <li><strong>Cihaz verisi:</strong> Mobil anlık bildirimlerin iletilmesi için bildirim jetonu.</li>
        </ul>
      </Section>

      <Section title="3. Kişisel Verilerin İşlenme Amaçları">
        <p>
          Kişisel verilerin; kullanıcı hesabının oluşturulması ve doğrulanması, takım içi iletişim ve görev
          takibinin sağlanması, DerinAI üzerinden sohbet ve görev çıkarımı yapılması, mobil bildirimlerin
          gönderilmesi ve sistem güvenliğinin sürdürülmesi amaçlarıyla işlenir.
        </p>
      </Section>

      <Section title="4. Yurt Dışına Aktarım ve Açık Rıza">
        <p>
          DerinChat verileri Avrupa Birliği bölgesindeki <strong>Supabase</strong> (Frankfurt) sunucularında
          barındırılır. Yapay zeka yanıtları <strong>Google Cloud Vertex AI</strong> üzerinden işlenir ve
          Google&apos;ın küresel altyapısında (AB dışı dahil) işlenebilir; mesaj içerikleri bu amaçla Google&apos;a
          iletilir (Google&apos;ın beyanına göre Vertex AI veri koşulları gereği müşteri verileri model eğitiminde
          kullanılmaz). Takımın isteğe bağlı olarak kendi <strong>ChatGPT</strong> veya <strong>Gemini</strong>{' '}
          hesabını bağlaması durumunda ilgili AI istekleri bu sağlayıcıların sunucularına aktarılır.
        </p>
        <p>
          KVKK&apos;nın 9. maddesi uyarınca kişisel verilerinin AB dışı dahil yurt dışındaki bu hizmet sağlayıcılara
          aktarılması kayıt sırasında verdiğin <strong>açık rızaya</strong> dayanır. Açık rızanı dilediğin zaman geri
          çekebilir ve hesabının silinmesini talep edebilirsin.
        </p>
      </Section>

      <Section title="5. Saklama Süresi ve İmha">
        <p>
          Kişisel verilerin, hizmeti kullandığın ve hesabın aktif kaldığı süre boyunca saklanır. Hesap kapatma veya
          silme talebi iletildiğinde, yasal yükümlülükler saklı kalmak kaydıyla verilerin silinir veya anonim hale
          getirilir.
        </p>
      </Section>

      <Section title="6. KVKK Madde 11 Kapsamındaki Hakların">
        <p>
          KVKK'nın 11. maddesi gereği; kişisel verilerinin işlenip işlenmediğini öğrenme, işlenmişse bilgi talep
          etme, amacına uygun kullanılıp kullanılmadığını öğrenme, eksik veya yanlış işlenmişse düzeltilmesini
          isteme ve silinmesini veya yok edilmesini talep etme haklarına sahipsin.
        </p>
        <p>
          Bu haklarını kullanmak veya verilerinin silinmesini istemek için{' '}
          <a href={`mailto:${CONTACT_EMAIL}`} className="text-brand hover:underline">{CONTACT_EMAIL}</a> adresine
          e-posta gönderebilirsin.
        </p>
      </Section>
    </LegalLayout>
  );
}
