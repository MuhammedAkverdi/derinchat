import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase, errText } from '../lib/supabase';
import { useApp } from '../state/app';
import { Button, Field, Input, Modal } from './ui';

export function NewChannelModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { team, reloadTeam } = useApp();
  const nav = useNavigate();
  const [name, setName] = useState('');
  const [topic, setTopic] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const clean = name.toLocaleLowerCase('tr').replace(/\s+/g, '-').replace(/[^a-z0-9ğüşıöç-]/g, '').slice(0, 32);

  async function save() {
    if (!team || !clean) return;
    setBusy(true); setErr('');
    const { error } = await supabase.from('channels').insert({ team_id: team.id, name: clean, topic: topic.trim() });
    setBusy(false);
    if (error) return setErr(/duplicate|unique/i.test(error.message) ? 'Bu adda bir kanal zaten var.' : errText(error));
    await reloadTeam(); onClose(); setName(''); setTopic(''); nav(`/kanal/${clean}`);
  }

  return (
    <Modal open={open} onClose={onClose} title="Yeni kanal"
      footer={<><Button variant="secondary" onClick={onClose}>Vazgeç</Button><Button onClick={save} loading={busy} disabled={!clean}>Oluştur</Button></>}>
      <div className="grid gap-4">
        <Field label="Kanal adı" hint={clean ? `#${clean}` : 'Küçük harf, rakam ve tire'}>
          <Input value={name} onChange={e => setName(e.target.value)} placeholder="tasarim" autoFocus onKeyDown={e => e.key === 'Enter' && save()} />
        </Field>
        <Field label="Konu (isteğe bağlı)"><Input value={topic} onChange={e => setTopic(e.target.value)} maxLength={200} placeholder="Bu kanal ne için?" /></Field>
        {err && <p className="text-[13px] text-danger">{err}</p>}
      </div>
    </Modal>
  );
}
