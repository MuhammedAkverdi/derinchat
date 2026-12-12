// Logo ve giriş ekranlarının sol paneli
import { CheckCircle2 } from 'lucide-react';

export const Logo = ({ light, size = 28 }: { light?: boolean; size?: number }) => (
  <span className="inline-flex items-center gap-2.5">
    <img src="/derinmavi-emblem.png" width={size} height={size} alt="" className="shrink-0 object-contain transition-transform duration-150" />
    <span className={`text-[17px] font-bold tracking-tight ${light ? 'text-white' : 'text-ink'}`}>Derin<span className={light ? 'text-[#7da8ff]' : 'text-brand'}>Chat</span></span>
  </span>
);

/** Giriş sayfasındaki tanıtım: sohbetten todo'ya giden küçük bir sahne */
export function BrandPanel() {
  return (
    <aside className="relative hidden overflow-hidden bg-sidebar p-10 text-white lg:flex lg:flex-col">
      <div className="absolute -right-24 -top-24 size-96 rounded-full bg-[#2f6bff]/25 blur-3xl" />
      <div className="absolute -bottom-32 -left-20 size-96 rounded-full bg-[#14b8a6]/10 blur-3xl" />
      <Logo light />
      <div className="relative mt-auto mb-auto max-w-md">
        <p className="text-[34px] font-bold leading-[1.1] tracking-tight">Konuş, DerinAI işleri listeye yazsın.</p>
        <p className="mt-4 text-[15px] text-sidebar-text">Takımınla sohbet et, aklındakini AI'a anlat. Yapılacak bir iş geçtiğinde düzgün bir todo'ya çevrilip listeye eklenir.</p>
        <div className="fade-in mt-10 space-y-3">
          <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-brand-solid px-4 py-2.5 text-[14px] ring-1 ring-white/10">yarın giriş ekranına bi bakmam lazım galiba, cuma da sunum var</div>
          <div className="w-fit max-w-[90%] rounded-2xl rounded-bl-md bg-white/10 px-4 py-3 text-[14px] ring-1 ring-white/10 backdrop-blur">
            <p>İkisini de listene ekledim. Sunum için hazırlık notlarını da istersen çıkarabilirim.</p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {['Giriş ekranını gözden geçir (yarın)', 'Cuma sunumunu hazırla'].map(t => (
                <span key={t} className="inline-flex items-center gap-1.5 rounded-lg bg-[#16a34a]/20 px-2 py-1 text-[12.5px] text-[#86efac]"><CheckCircle2 className="size-3.5" />{t}</span>
              ))}
            </div>
          </div>
        </div>
      </div>
      <p className="relative text-xs text-sidebar-text/75">Takım sohbeti · DerinAI · Ortak todo listesi</p>
    </aside>
  );
}
