import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import './index.css';
import { AppProvider, useApp } from './state/app';
import { ToastProvider, Spinner } from './components/ui';
import { AuthPage } from './pages/Auth';
import { Onboarding } from './pages/Onboarding';
import { JoinPage } from './pages/Join';
import { AppShell } from './components/AppShell';
import { AiChatPage } from './pages/AiChat';
import { ChannelPage } from './pages/Channel';
import { TodosPage } from './pages/Todos';
import { FeedbackPage } from './pages/Feedback';
import { SettingsPage } from './pages/Settings';
import { OpenRouterCallback } from './pages/OpenRouterCallback';
import { PrivacyPage, KvkkPage } from './pages/Legal';
import { initThemeListener } from './lib/theme';

initThemeListener();

function Gate({ children, needTeam = true }: { children: React.ReactNode; needTeam?: boolean }) {
  const { ready, session, team } = useApp();
  const loc = useLocation();
  if (!ready) return <div className="flex h-full items-center justify-center"><Spinner className="size-6" /></div>;
  if (!session) return <Navigate to={`/giris?sonra=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  if (needTeam && !team) return <Navigate to="/baslangic" replace />;
  return <>{children}</>;
}

function Root() {
  return (
    <Routes>
      <Route path="/giris" element={<AuthPage />} />
      <Route path="/gizlilik" element={<PrivacyPage />} />
      <Route path="/kvkk" element={<KvkkPage />} />
      <Route path="/katil/:code" element={<JoinPage />} />
      <Route path="/baslangic" element={<Gate needTeam={false}><Onboarding /></Gate>} />
      <Route path="/oauth/openrouter" element={<Gate><OpenRouterCallback /></Gate>} />
      <Route element={<Gate><AppShell /></Gate>}>
        <Route path="/ai" element={<AiChatPage />} />
        <Route path="/ai/:id" element={<AiChatPage />} />
        <Route path="/kanal/:name" element={<ChannelPage />} />
        <Route path="/todo" element={<TodosPage />} />
        <Route path="/geri-bildirim" element={<FeedbackPage />} />
        <Route path="/ayarlar" element={<SettingsPage />} />
        <Route path="/ayarlar/:tab" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/ai" replace />} />
    </Routes>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <AppProvider>
          <Root />
        </AppProvider>
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>,
);
