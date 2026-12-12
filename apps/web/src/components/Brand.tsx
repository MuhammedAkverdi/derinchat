// Logo ve giriş ekranlarının sol paneli
import { CheckCircle2, Sparkles } from 'lucide-react';

export const Logo = ({ light, size = 28 }: { light?: boolean; size?: number }) => (
  <span className="inline-flex items-center gap-2.5">
    <img src="/derinmavi-emblem.png" width={size} height={size} alt="" className="shrink-0 object-contain transition-transform duration-150" />
    <span className={`text-[17px] font-bold tracking-tight ${light ? 'text-white' : 'text-ink'}`}>Derin<span className={light ? 'text-[#7da8ff]' : 'text-brand'}>Chat</span></span>
  </span>
);

/** Giriş sayfasındaki tanıtım: sohbetten görev kartına giden sakin v2 sahnesi */
export function BrandPanel() {
  return (
    <aside className="hidden border-r border-line bg-sidebar p-10 text-ink lg:flex lg:flex-col">
      <Logo />
      <div className="my-auto max-w-md">
        <h2 className="text-[32px] font-bold leading-[1.12] tracking-[-0.02em] text-ink">
          Konuş, DerinAI işleri listeye yazsın.
        </h2>
        <p className="mt-3.5 text-[15px] leading-relaxed text-muted">
          Takımınla sohbet et, aklındakini AI&apos;a anlat. Yapılacak bir iş geçtiğinde düzgün bir göreve çevrilip ortak listeye eklenir.
        </p>

        <div className="fade-in mt-9 space-y-3">
          <div className="ml-auto w-fit max-w-[88%] rounded-2xl rounded-br-md border border-line bg-surface px-4 py-2.5 text-[13.5px] leading-relaxed text-ink shadow-card">
            yarın giriş ekranına bi bakmam lazım galiba, cuma da sunum var
          </div>

          <div className="w-full max-w-[92%] rounded-xl border border-line border-l-[3px] border-l-brand-solid bg-surface p-4 shadow-card">
            <div className="flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-wide text-brand">
              <Sparkles className="size-3.5" />
              <span>DerinAI · Görev çıkarımı</span>
            </div>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink">
              İkisini de listeye ekledim. İstersen sunum için hazırlık notlarını da çıkarabilirim.
            </p>
            <div className="mt-3 space-y-1.5">
              {[
                { title: 'Giriş ekranını gözden geçir', meta: 'Yarın' },
                { title: 'Cuma sunumunu hazırla', meta: 'Cuma' },
              ].map(t => (
                <div
                  key={t.title}
                  className="flex items-center justify-between gap-2 rounded-lg border border-line/70 bg-surface-2/60 px-2.5 py-1.5 text-[12.5px]"
                >
                  <span className="inline-flex min-w-0 items-center gap-2 font-medium text-ink">
                    <CheckCircle2 className="size-3.5 shrink-0 text-ok" />
                    <span className="truncate">{t.title}</span>
                  </span>
                  <span className="shrink-0 text-[11.5px] text-muted">{t.meta}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <p className="text-xs text-muted">Takım sohbeti · DerinAI · Ortak görev listesi</p>
    </aside>
  );
}
