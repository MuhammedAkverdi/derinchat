// Mobil geri bildirim ekranı: gönderme, kendi bildirimlerini izleme ve uygulama yöneticisi kutusu.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  FEEDBACK_KINDS,
  FEEDBACK_KIND_META,
  FEEDBACK_MAX_ADMIN_NOTE_LEN,
  FEEDBACK_MAX_MESSAGE_LEN,
  FEEDBACK_MAX_SCREENSHOTS,
  FEEDBACK_MIN_MESSAGE_LEN,
  FEEDBACK_STATUSES,
  FEEDBACK_STATUS_META,
  validateFeedbackMessage,
  type FeedbackKind,
  type FeedbackRow,
  type FeedbackStatus,
} from '@derinchat/core';
import { useApp } from '../state/app';
import { dayLabel, timeOf, useColors } from '../lib/theme';
import { errText } from '../lib/supabase';
import {
  collectMobileFeedbackMeta,
  fetchMobileFeedbackList,
  getMobileSignedUrls,
  pickFeedbackImages,
  submitMobileFeedback,
  updateMobileFeedbackAdmin,
  type PickedFeedbackImage,
} from '../lib/feedback';
import { Avatar, Badge, Button, Card, Empty, Input } from '../components/ui';

type FeedbackTab = 'send' | 'admin' | 'mine';

const KIND_ICON: Record<FeedbackKind, keyof typeof Ionicons.glyphMap> = {
  bug: 'bug-outline',
  idea: 'bulb-outline',
  other: 'chatbox-ellipses-outline',
};

const KIND_TONE: Record<FeedbackKind, 'danger' | 'brand' | 'neutral'> = {
  bug: 'danger',
  idea: 'brand',
  other: 'neutral',
};

const META_KEYS = ['platform', 'appVersion', 'theme'] as const;

function readMetaSummary(meta: Record<string, unknown> | null | undefined): { key: string; value: string }[] {
  if (!meta || typeof meta !== 'object') return [];
  const out: { key: string; value: string }[] = [];
  for (const key of META_KEYS) {
    const raw = meta[key];
    if (typeof raw === 'string' && raw.trim()) {
      out.push({ key, value: raw.trim() });
    }
  }
  return out;
}

function formatCreatedAt(iso: string): string {
  const day = dayLabel(iso);
  const time = timeOf(iso);
  if (day && time) return `${day} · ${time}`;
  return day || time || '';
}

function ChipButton({
  label,
  selected,
  disabled,
  icon,
  onPress,
}: {
  label: string;
  selected: boolean;
  disabled?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled: Boolean(disabled) }}
      style={({ pressed }) => ({
        minHeight: 44,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 10,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        backgroundColor: selected ? c.brandSolid : c.surface,
        borderWidth: selected ? 0 : 1,
        borderColor: c.border,
        opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
      })}
    >
      {icon && <Ionicons name={icon} size={16} color={selected ? '#fff' : c.text} />}
      <Text
        numberOfLines={1}
        style={{
          color: selected ? '#fff' : c.text,
          fontSize: 13.5,
          fontWeight: '600',
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function AdminControls({
  row,
  onUpdated,
}: {
  row: FeedbackRow;
  onUpdated: (updated: FeedbackRow) => void;
}) {
  const c = useColors();
  const [statusDraft, setStatusDraft] = useState<FeedbackStatus>(row.status);
  const [noteDraft, setNoteDraft] = useState(row.admin_note ?? '');
  const [saving, setSaving] = useState(false);
  const saveRef = useRef(false);

  useEffect(() => {
    setStatusDraft(row.status);
    setNoteDraft(row.admin_note ?? '');
  }, [row.id, row.status, row.admin_note]);

  const normalizedDraft = noteDraft.trim();
  const normalizedCurrent = (row.admin_note ?? '').trim();
  const dirty = statusDraft !== row.status || normalizedDraft !== normalizedCurrent;

  async function handleSave() {
    if (saveRef.current || saving || !dirty) return;
    saveRef.current = true;
    setSaving(true);
    try {
      const updated = await updateMobileFeedbackAdmin(row.id, statusDraft, normalizedDraft);
      onUpdated({ ...row, ...updated });
      Alert.alert('Kaydedildi', 'Geri bildirim güncellendi.');
    } catch (err) {
      Alert.alert('Hata', errText(err));
    } finally {
      saveRef.current = false;
      setSaving(false);
    }
  }

  return (
    <View
      style={{
        marginTop: 4,
        padding: 12,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: c.border,
        backgroundColor: c.surface2,
        gap: 10,
      }}
    >
      <Text style={{ color: c.text, fontSize: 13, fontWeight: '600' }}>Durum</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {FEEDBACK_STATUSES.map(status => (
          <ChipButton
            key={status}
            label={FEEDBACK_STATUS_META[status].label}
            selected={statusDraft === status}
            disabled={saving}
            onPress={() => setStatusDraft(status)}
          />
        ))}
      </View>

      <Input
        label="Yönetici notu"
        value={noteDraft}
        onChangeText={setNoteDraft}
        maxLength={FEEDBACK_MAX_ADMIN_NOTE_LEN}
        placeholder="Kısa not (isteğe bağlı)..."
        editable={!saving}
      />

      <Button
        title="Kaydet"
        onPress={handleSave}
        loading={saving}
        disabled={saving || !dirty}
      />
    </View>
  );
}

function FeedbackCard({
  row,
  isAdminView,
  signedUrls,
  loadingUrls,
  onOpenLightbox,
  onUpdated,
}: {
  row: FeedbackRow;
  isAdminView: boolean;
  signedUrls: Record<string, string>;
  loadingUrls: boolean;
  onOpenLightbox: (url: string, label: string) => void;
  onUpdated: (updated: FeedbackRow) => void;
}) {
  const c = useColors();
  const statusMeta = FEEDBACK_STATUS_META[row.status];
  const metaSummary = useMemo(
    () => (isAdminView ? readMetaSummary(row.meta) : []),
    [isAdminView, row.meta],
  );
  const createdLabel = formatCreatedAt(row.created_at);

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <Badge tone={KIND_TONE[row.kind]} label={FEEDBACK_KIND_META[row.kind].label} />
          <Badge tone={statusMeta.tone} label={statusMeta.label} />
        </View>
        {!!createdLabel && (
          <Text style={{ color: c.muted, fontSize: 12 }}>{createdLabel}</Text>
        )}
      </View>

      {isAdminView && (
        <View
          style={{
            gap: 8,
            paddingBottom: 10,
            borderBottomWidth: 1,
            borderColor: c.border,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Avatar
              name={row.author_name || row.author_email || '?'}
              color={row.author_color || undefined}
              size={34}
            />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: c.text, fontSize: 14, fontWeight: '600' }} numberOfLines={1}>
                {row.author_name || row.author_email || 'Kullanıcı'}
              </Text>
              {!!row.author_email && !!row.author_name && (
                <Text style={{ color: c.muted, fontSize: 12 }} numberOfLines={1}>
                  {row.author_email}
                </Text>
              )}
              {!!row.team_name && (
                <Text style={{ color: c.muted, fontSize: 12 }} numberOfLines={1}>
                  Takım: {row.team_name}
                </Text>
              )}
            </View>
          </View>

          {metaSummary.length > 0 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {metaSummary.map(item => (
                <Badge key={item.key} tone="neutral" label={`${item.key}: ${item.value}`} />
              ))}
            </View>
          )}
        </View>
      )}

      <Text selectable style={{ color: c.text, fontSize: 15, lineHeight: 22 }}>
        {row.message}
      </Text>

      {row.screenshot_paths?.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {row.screenshot_paths.map((path, idx) => {
            const url = signedUrls[path];
            const label = `Ekran görüntüsü ${idx + 1}`;
            if (!url) {
              return (
                <View
                  key={path}
                  style={{
                    width: 96,
                    height: 72,
                    borderRadius: 10,
                    borderWidth: 1,
                    borderColor: c.border,
                    backgroundColor: c.surface2,
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                  }}
                >
                  <Ionicons name="image-outline" size={18} color={c.muted} />
                  <Text style={{ color: c.muted, fontSize: 11 }}>
                    {loadingUrls ? 'Yükleniyor' : 'Görsel'}
                  </Text>
                </View>
              );
            }
            return (
              <Pressable
                key={path}
                onPress={() => onOpenLightbox(url, label)}
                accessibilityRole="button"
                accessibilityLabel={`${label} büyüt`}
                style={({ pressed }) => ({
                  width: 96,
                  height: 72,
                  minWidth: 44,
                  minHeight: 44,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: c.border,
                  backgroundColor: c.surface2,
                  overflow: 'hidden',
                  opacity: pressed ? 0.85 : 1,
                })}
              >
                <Image source={{ uri: url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
              </Pressable>
            );
          })}
        </View>
      )}

      {!isAdminView && !!row.admin_note?.trim() && (
        <View
          style={{
            borderRadius: 12,
            borderWidth: 1,
            borderColor: c.brand,
            backgroundColor: c.brandSoft,
            padding: 12,
            gap: 4,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="shield-checkmark-outline" size={15} color={c.brand} />
            <Text style={{ color: c.brand, fontSize: 12.5, fontWeight: '700' }}>Yönetici notu</Text>
          </View>
          <Text selectable style={{ color: c.text, fontSize: 14, lineHeight: 20 }}>
            {row.admin_note}
          </Text>
        </View>
      )}

      {isAdminView && <AdminControls row={row} onUpdated={onUpdated} />}
    </Card>
  );
}

export default function GeriBildirimScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { session, team, isAppAdmin } = useApp();

  const [tab, setTab] = useState<FeedbackTab>('send');
  const activeTab: FeedbackTab = !isAppAdmin && tab === 'admin' ? 'send' : tab;

  // Gönder formu durumu
  const [kind, setKind] = useState<FeedbackKind>('bug');
  const [message, setMessage] = useState('');
  const [images, setImages] = useState<PickedFeedbackImage[]>([]);
  const [picking, setPicking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const busyRef = useRef(false);

  // Liste & yönetim durumu
  const [statusFilter, setStatusFilter] = useState<FeedbackStatus | ''>('');
  const [kindFilter, setKindFilter] = useState<FeedbackKind | ''>('');
  const [rows, setRows] = useState<FeedbackRow[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingUrls, setLoadingUrls] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const [lightbox, setLightbox] = useState<{ url: string; label: string } | null>(null);

  const reqSeqRef = useRef(0);
  const signedUrlsRef = useRef<Record<string, string>>({});

  useEffect(() => {
    signedUrlsRef.current = signedUrls;
  }, [signedUrls]);

  const loadList = useCallback(
    async (targetTab: 'admin' | 'mine') => {
      const scope = targetTab === 'admin' && isAppAdmin ? 'all' : 'mine';
      const seq = ++reqSeqRef.current;
      setLoadingList(true);
      setListError(null);
      try {
        const filters =
          scope === 'all' ? { status: statusFilter, kind: kindFilter } : undefined;
        const list = await fetchMobileFeedbackList(scope, filters);
        if (seq !== reqSeqRef.current) return;
        setRows(list);

        const missingPaths = Array.from(
          new Set(list.flatMap(r => r.screenshot_paths ?? []).filter(Boolean)),
        ).filter(path => !signedUrlsRef.current[path]);

        if (missingPaths.length > 0) {
          setLoadingUrls(true);
          try {
            const urls = await getMobileSignedUrls(missingPaths);
            if (seq !== reqSeqRef.current) return;
            setSignedUrls(prev => ({ ...prev, ...urls }));
          } catch {
            // İmzalı görsel yüklenemezse liste görünümü yine de bozulmasın
          } finally {
            if (seq === reqSeqRef.current) {
              setLoadingUrls(false);
            }
          }
        } else if (seq === reqSeqRef.current) {
          setLoadingUrls(false);
        }
      } catch (err) {
        if (seq !== reqSeqRef.current) return;
        setListError(errText(err));
      } finally {
        if (seq === reqSeqRef.current) {
          setLoadingList(false);
        }
      }
    },
    [isAppAdmin, statusFilter, kindFilter],
  );

  useEffect(() => {
    if (activeTab === 'admin' || activeTab === 'mine') {
      void loadList(activeTab);
    }
  }, [activeTab, loadList]);

  const handlePickImages = async () => {
    if (submitting || picking || images.length >= FEEDBACK_MAX_SCREENSHOTS) return;
    setPicking(true);
    try {
      const res = await pickFeedbackImages(images.length);
      if (res.error) {
        Alert.alert('Bilgi', res.error);
      }
      if (res.items.length > 0) {
        setImages(prev => [...prev, ...res.items].slice(0, FEEDBACK_MAX_SCREENSHOTS));
      }
    } catch (err) {
      Alert.alert('Hata', errText(err));
    } finally {
      setPicking(false);
    }
  };

  const removeImage = (id: string) => {
    if (submitting) return;
    setImages(prev => prev.filter(item => item.id !== id));
  };

  const handleSubmit = async () => {
    const uid = session?.user.id;
    if (busyRef.current || submitting || !uid) return;

    const msgCheck = validateFeedbackMessage(message);
    if (!msgCheck.ok) {
      Alert.alert('Bilgi', msgCheck.error);
      return;
    }

    busyRef.current = true;
    setSubmitting(true);
    try {
      const meta = collectMobileFeedbackMeta();
      await submitMobileFeedback({
        userId: uid,
        teamId: team?.id ?? null,
        kind,
        message: msgCheck.text,
        images,
        meta,
      });
      setKind('bug');
      setMessage('');
      setImages([]);
      Alert.alert('Teşekkürler', 'Geri bildirimin iletildi.');
      if (activeTab === 'mine') {
        void loadList('mine');
      } else {
        setTab('mine');
      }
    } catch (err) {
      Alert.alert('Hata', errText(err));
    } finally {
      busyRef.current = false;
      setSubmitting(false);
    }
  };

  const handleRowUpdated = useCallback((updated: FeedbackRow) => {
    setRows(prev => prev.map(item => (item.id === updated.id ? updated : item)));
  }, []);

  const trimmedLen = message.trim().length;
  const canSubmit =
    !submitting &&
    Boolean(session?.user.id) &&
    trimmedLen >= FEEDBACK_MIN_MESSAGE_LEN &&
    trimmedLen <= FEEDBACK_MAX_MESSAGE_LEN;

  const tabs: readonly { key: FeedbackTab; label: string }[] = isAppAdmin
    ? [
        { key: 'send', label: 'Gönder' },
        { key: 'admin', label: 'Yönetim' },
        { key: 'mine', label: 'Bildirimlerim' },
      ]
    : [
        { key: 'send', label: 'Gönder' },
        { key: 'mine', label: 'Bildirimlerim' },
      ];

  const hasAdminFilters = activeTab === 'admin' && Boolean(statusFilter || kindFilter);

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.bg }}
      behavior="padding"
      automaticOffset
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: 16,
          gap: 14,
          paddingBottom: Math.max(28, insets.bottom + 16),
        }}
      >
        <View
          style={{
            backgroundColor: c.sidebar,
            borderRadius: 12,
            padding: 3,
            flexDirection: 'row',
            gap: 4,
          }}
        >
          {tabs.map(t => {
            const selected = activeTab === t.key;
            return (
              <Pressable
                key={t.key}
                onPress={() => setTab(t.key)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                style={({ pressed }) => ({
                  flex: 1,
                  minHeight: 44,
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                  borderRadius: 9,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: selected ? c.brandSolid : 'transparent',
                  opacity: pressed ? 0.85 : 1,
                })}
              >
                <Text
                  numberOfLines={1}
                  style={{
                    color: selected ? '#fff' : c.muted,
                    fontSize: 13.5,
                    fontWeight: '600',
                  }}
                >
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {activeTab === 'send' && (
          <Card>
            <View style={{ gap: 8 }}>
              <Text style={{ color: c.text, fontSize: 13, fontWeight: '600' }}>Tür</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {FEEDBACK_KINDS.map(k => (
                  <ChipButton
                    key={k}
                    label={FEEDBACK_KIND_META[k].label}
                    icon={KIND_ICON[k]}
                    selected={kind === k}
                    disabled={submitting}
                    onPress={() => setKind(k)}
                  />
                ))}
              </View>
            </View>

            <View style={{ gap: 6 }}>
              <Input
                label="Açıklama"
                value={message}
                onChangeText={setMessage}
                multiline
                maxLength={FEEDBACK_MAX_MESSAGE_LEN}
                placeholder={FEEDBACK_KIND_META[kind].placeholder}
                editable={!submitting}
                textAlignVertical="top"
                style={{ minHeight: 120 }}
              />
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <Text style={{ color: c.muted, fontSize: 12, flex: 1 }}>
                  {trimmedLen < FEEDBACK_MIN_MESSAGE_LEN
                    ? `En az ${FEEDBACK_MIN_MESSAGE_LEN} karakter yaz (${FEEDBACK_MIN_MESSAGE_LEN - trimmedLen} kaldı)`
                    : `En az ${FEEDBACK_MIN_MESSAGE_LEN} karakter sağlandı`}
                </Text>
                <Text style={{ color: c.muted, fontSize: 12, fontVariant: ['tabular-nums'] }}>
                  {trimmedLen}/{FEEDBACK_MAX_MESSAGE_LEN}
                </Text>
              </View>
            </View>

            <View style={{ gap: 10 }}>
              <Button
                title={`Ekran görüntüsü ekle (${images.length}/${FEEDBACK_MAX_SCREENSHOTS})`}
                variant="secondary"
                onPress={handlePickImages}
                loading={picking}
                disabled={submitting || picking || images.length >= FEEDBACK_MAX_SCREENSHOTS}
              />

              {images.length > 0 && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                  {images.map((img, idx) => (
                    <View
                      key={img.id}
                      style={{
                        width: 100,
                        height: 80,
                        borderRadius: 12,
                        borderWidth: 1,
                        borderColor: c.border,
                        backgroundColor: c.surface2,
                        overflow: 'hidden',
                        position: 'relative',
                      }}
                    >
                      <Image
                        source={{ uri: img.uri }}
                        style={{ width: '100%', height: '100%' }}
                        resizeMode="cover"
                        accessibilityLabel={img.fileName || `Seçilen görsel ${idx + 1}`}
                      />
                      <Pressable
                        onPress={() => removeImage(img.id)}
                        disabled={submitting}
                        accessibilityRole="button"
                        accessibilityLabel="Görseli kaldır"
                        style={{
                          position: 'absolute',
                          top: 0,
                          right: 0,
                          width: 44,
                          height: 44,
                          alignItems: 'flex-end',
                          justifyContent: 'flex-start',
                          padding: 4,
                        }}
                      >
                        <View
                          style={{
                            width: 26,
                            height: 26,
                            borderRadius: 13,
                            backgroundColor: c.brandSolid,
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Ionicons name="close" size={16} color="#fff" />
                        </View>
                      </Pressable>
                    </View>
                  ))}
                </View>
              )}
            </View>

            <Button
              title="Gönder"
              onPress={handleSubmit}
              loading={submitting}
              disabled={!canSubmit}
            />
          </Card>
        )}

        {(activeTab === 'admin' || activeTab === 'mine') && (
          <>
            {activeTab === 'admin' && (
              <Card>
                <View style={{ gap: 8 }}>
                  <Text style={{ color: c.text, fontSize: 13, fontWeight: '600' }}>Durum filtresi</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    <ChipButton
                      label="Tümü"
                      selected={statusFilter === ''}
                      onPress={() => setStatusFilter('')}
                    />
                    {FEEDBACK_STATUSES.map(status => (
                      <ChipButton
                        key={status}
                        label={FEEDBACK_STATUS_META[status].label}
                        selected={statusFilter === status}
                        onPress={() => setStatusFilter(status)}
                      />
                    ))}
                  </View>
                </View>

                <View style={{ gap: 8 }}>
                  <Text style={{ color: c.text, fontSize: 13, fontWeight: '600' }}>Tür filtresi</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    <ChipButton
                      label="Tümü"
                      selected={kindFilter === ''}
                      onPress={() => setKindFilter('')}
                    />
                    {FEEDBACK_KINDS.map(k => (
                      <ChipButton
                        key={k}
                        label={FEEDBACK_KIND_META[k].shortLabel}
                        selected={kindFilter === k}
                        onPress={() => setKindFilter(k)}
                      />
                    ))}
                  </View>
                </View>
              </Card>
            )}

            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <Text style={{ color: c.muted, fontSize: 13 }}>
                {loadingList
                  ? 'Yükleniyor...'
                  : `${rows.length} ${activeTab === 'admin' ? 'geri bildirim' : 'kaydın'}`}
              </Text>
              <Button
                title="Yenile"
                variant="secondary"
                onPress={() => void loadList(activeTab)}
                disabled={loadingList}
              />
            </View>

            {loadingList && rows.length === 0 ? (
              <Card>
                <View style={{ paddingVertical: 24, alignItems: 'center', gap: 10 }}>
                  <ActivityIndicator size="large" color={c.brand} />
                  <Text style={{ color: c.muted, fontSize: 14 }}>Geri bildirimler yükleniyor...</Text>
                </View>
              </Card>
            ) : listError && rows.length === 0 ? (
              <Card>
                <Empty
                  icon="alert-circle-outline"
                  title="Liste yüklenemedi"
                  text={listError}
                />
                <Button
                  title="Yenile"
                  variant="secondary"
                  onPress={() => void loadList(activeTab)}
                />
              </Card>
            ) : rows.length === 0 ? (
              <Card>
                <Empty
                  icon="chatbox-ellipses-outline"
                  title={
                    hasAdminFilters
                      ? 'Filtrelerle eşleşen geri bildirim yok'
                      : activeTab === 'admin'
                        ? 'Henüz geri bildirim gelmedi'
                        : 'Henüz geri bildirim göndermedin'
                  }
                  text={
                    hasAdminFilters
                      ? 'Farklı bir durum veya tür seçerek yeniden deneyebilirsin.'
                      : 'Karşılaştığın bir hatayı ya da ürün fikrini Gönder sekmesinden iletebilirsin.'
                  }
                />
                <Button
                  title={hasAdminFilters ? 'Filtreleri temizle' : 'Yenile'}
                  variant="secondary"
                  onPress={() => {
                    if (hasAdminFilters) {
                      setStatusFilter('');
                      setKindFilter('');
                    } else {
                      void loadList(activeTab);
                    }
                  }}
                />
              </Card>
            ) : (
              <View style={{ gap: 12 }}>
                {rows.map(row => (
                  <FeedbackCard
                    key={row.id}
                    row={row}
                    isAdminView={activeTab === 'admin'}
                    signedUrls={signedUrls}
                    loadingUrls={loadingUrls}
                    onOpenLightbox={(url, label) => setLightbox({ url, label })}
                    onUpdated={handleRowUpdated}
                  />
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>

      <Modal
        visible={Boolean(lightbox)}
        transparent
        animationType="fade"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setLightbox(null)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.92)',
            paddingTop: Math.max(16, insets.top + 8),
            paddingBottom: Math.max(16, insets.bottom + 8),
            paddingHorizontal: 16,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <Text style={{ color: '#fff', fontSize: 15, fontWeight: '600', flex: 1 }} numberOfLines={1}>
              {lightbox?.label ?? 'Ekran görüntüsü'}
            </Text>
            <Pressable
              onPress={() => setLightbox(null)}
              accessibilityRole="button"
              accessibilityLabel="Kapat"
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                backgroundColor: c.brandSolid,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="close" size={22} color="#fff" />
            </Pressable>
          </View>
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            {lightbox && (
              <Image
                source={{ uri: lightbox.url }}
                style={{ width: '100%', height: '100%' }}
                resizeMode="contain"
                accessibilityLabel={lightbox.label}
              />
            )}
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}
