// Ayarlar: profil, takım, AI hesapları, AI köprüsü, hafıza
import { useEffect } from 'react';
import { NavLink, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Settings as SettingsIcon, User, Users, Bot, Cable, Brain } from 'lucide-react';
import { useApp } from '../state/app';
import { cx } from '../lib/format';
import { PageHeader } from '../components/AppShell';
import { ProfileTab } from './settings/ProfileTab';
import { TeamTab } from './settings/TeamTab';
import { AccountsTab } from './settings/AccountsTab';
import { BridgeTab } from './settings/BridgeTab';
import { MemoryTab } from './settings/MemoryTab';

const TABS = [
  { key: 'profil', label: 'Profil', icon: User },
  { key: 'takim', label: 'Takım', icon: Users },
  { key: 'ai', label: 'AI hesapları', icon: Bot, captain: true },
  { key: 'kopru', label: 'AI köprüsü', icon: Cable, captain: true },
  { key: 'hafiza', label: 'Hafıza', icon: Brain },
];

export function SettingsPage() {
  const { tab = 'profil' } = useParams();
  const { role } = useApp();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const visible = TABS.filter(t => !t.captain || role === 'captain');
  useEffect(() => { if (!visible.some(t => t.key === tab)) nav('/ayarlar/profil', { replace: true }); }, [tab, visible, nav]);

  return (
    <>
      <PageHeader title="Ayarlar" icon={<SettingsIcon className="size-[18px]" />} noPanelToggle />
      <div className="scroll-thin flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-6 md:flex-row md:px-6">
          <nav className="flex gap-1 overflow-x-auto md:w-52 md:shrink-0 md:flex-col" aria-label="Ayar bölümleri">
            {visible.map(t => (
              <NavLink key={t.key} to={`/ayarlar/${t.key}`}
                className={({ isActive }) => cx('flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-[14px] font-medium',
                  isActive || (tab === t.key) ? 'bg-brand-soft text-brand' : 'text-muted hover:bg-surface-2 hover:text-ink')}>
                <t.icon className="size-4" />{t.label}
              </NavLink>
            ))}
          </nav>
          <div className="min-w-0 flex-1 space-y-5">
            {tab === 'profil' && <ProfileTab />}
            {tab === 'takim' && <TeamTab isNew={params.get('yeni') === '1'} />}
            {tab === 'ai' && role === 'captain' && <AccountsTab />}
            {tab === 'kopru' && role === 'captain' && <BridgeTab />}
            {tab === 'hafiza' && <MemoryTab />}
          </div>
        </div>
      </div>
    </>
  );
}
