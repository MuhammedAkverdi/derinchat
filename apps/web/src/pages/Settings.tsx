// Ayarlar: profil, takım, bağlayıcılar, hafıza
import { useEffect } from 'react';
import { NavLink, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Settings as SettingsIcon, User, Users, Plug, Brain } from 'lucide-react';
import { useApp } from '../state/app';
import { cx } from '../lib/format';
import { PageHeader } from '../components/AppShell';
import { ProfileTab } from './settings/ProfileTab';
import { TeamTab } from './settings/TeamTab';
import { AccountsTab } from './settings/AccountsTab';
import { MemoryTab } from './settings/MemoryTab';

const TABS = [
  { key: 'profil', label: 'Profil', icon: User },
  { key: 'takim', label: 'Takım', icon: Users },
  { key: 'ai', label: 'Bağlayıcılar', icon: Plug, captain: true },
  { key: 'hafiza', label: 'Hafıza', icon: Brain },
];

export function SettingsPage() {
  const { tab = 'profil' } = useParams();
  const { role } = useApp();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const visible = TABS.filter(t => !t.captain || role === 'captain');
  useEffect(() => {
    if (tab === 'kopru') { nav('/ayarlar/ai', { replace: true }); return; }
    if (!visible.some(t => t.key === tab)) nav('/ayarlar/profil', { replace: true });
  }, [tab, visible, nav]);

  return (
    <>
      <PageHeader title="Ayarlar" icon={<SettingsIcon className="size-[18px]" />} noPanelToggle />
      <div className="scroll-thin flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-7 md:flex-row md:px-6">
          <nav className="no-scrollbar flex gap-1 overflow-x-auto border-b border-line pb-2 md:w-44 md:shrink-0 md:flex-col md:border-b-0 md:pb-0" aria-label="Ayar bölümleri">
            {visible.map(t => (
              <NavLink key={t.key} to={`/ayarlar/${t.key}`}
                className={({ isActive }) => cx('flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition-colors duration-150 md:min-h-9 md:gap-2.5 md:px-3 md:py-2 md:text-[13.5px]',
                  isActive || (tab === t.key) ? 'bg-brand-soft text-brand font-medium' : 'text-muted hover:bg-surface-2 hover:text-ink')}>
                <t.icon className="size-4 shrink-0" />{t.label}
              </NavLink>
            ))}
          </nav>
          <div key={tab} className="fade-in min-w-0 flex-1 space-y-5">
            {tab === 'profil' && <ProfileTab />}
            {tab === 'takim' && <TeamTab isNew={params.get('yeni') === '1'} />}
            {tab === 'ai' && role === 'captain' && <AccountsTab />}
            {tab === 'hafiza' && <MemoryTab />}
          </div>
        </div>
      </div>
    </>
  );
}
