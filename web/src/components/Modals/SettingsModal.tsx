import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  Eye,
  EyeOff,
  Globe,
  HardDrive,
  Loader2,
  Lock,
  Moon,
  Play,
  Plus,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { getTranslations } from '../../i18n/index.js';
import { detectLocalOllama } from '../../platform/desktop.js';
import {
  isSpeechSynthesisSupported,
  listSpeechVoices,
  speakText,
  stopSpeaking,
  subscribeVoicesChanged,
  type SpeechVoiceOption,
} from '../../platform/speech.js';
import { LLM_PROVIDER_PRESETS } from '../../presets/index.js';
import type { ApiProfile, AppLanguage, AppSettings, AppTheme } from '../../store/db.js';
import type { StorageBreakdown } from '../../store/useAppStore.js';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function isGenericProfileName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return true;
  if (trimmed === '默认配置' || trimmed === 'Default') return true;
  return /^(配置|Profile)\s*\d+$/i.test(trimmed);
}

function buildInitialProfiles(s: AppSettings): { profiles: ApiProfile[]; activeId: string } {
  if (s.apiProfiles && s.apiProfiles.length > 0) {
    const list = s.apiProfiles.map((p) => ({
      id: p.id,
      name: p.name,
      baseUrl: p.baseUrl,
      apiKey: p.apiKey,
      model: p.model,
      visionModel: p.visionModel ?? '',
      searchApiKey: p.searchApiKey ?? '',
    }));
    const activeId =
      s.activeApiProfileId && list.some((p) => p.id === s.activeApiProfileId)
        ? s.activeApiProfileId
        : list[0].id;
    return { profiles: list, activeId };
  }

  const matchedPreset = LLM_PROVIDER_PRESETS.find(
    (p) =>
      p.baseUrl.replace(/\/+$/, '').toLowerCase() === s.baseUrl.trim().replace(/\/+$/, '').toLowerCase() ||
      (s.model.trim() && p.defaultModel.toLowerCase() === s.model.trim().toLowerCase())
  );
  const inferredName = matchedPreset
    ? s.language === 'en'
      ? matchedPreset.nameEn
      : matchedPreset.name
    : s.language === 'en'
      ? 'Default'
      : '默认配置';

  const id = `prof_${Date.now()}_init`;
  return {
    profiles: [
      {
        id,
        name: inferredName,
        baseUrl: s.baseUrl,
        apiKey: s.apiKey,
        model: s.model,
        visionModel: s.visionModel ?? '',
        searchApiKey: s.searchApiKey ?? '',
      },
    ],
    activeId: id,
  };
}

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  onClose: () => void;
  onSave: (patch: Partial<Omit<AppSettings, 'id'>>) => Promise<void>;
  onTestConnection: (
    candidate: Pick<AppSettings, 'baseUrl' | 'apiKey' | 'model'>
  ) => Promise<{ ok: boolean; message: string }>;
  onLoadStorageBreakdown?: () => Promise<StorageBreakdown>;
  onExportWorkspace?: () => string;
  onImportWorkspace?: (rawJson: string) => Promise<string>;
}

export function SettingsModal({
  open,
  settings,
  onClose,
  onSave,
  onTestConnection,
  onLoadStorageBreakdown,
  onExportWorkspace,
  onImportWorkspace,
}: SettingsModalProps) {
  const [language, setLanguage] = useState<AppLanguage>(settings.language ?? 'zh');
  const [theme, setTheme] = useState<AppTheme>(settings.theme ?? 'light');
  const [mode, setMode] = useState<'demo' | 'live'>(settings.mode);
  const [profiles, setProfiles] = useState<ApiProfile[]>(() => buildInitialProfiles(settings).profiles);
  const [activeProfileId, setActiveProfileId] = useState<string>(
    () => buildInitialProfiles(settings).activeId
  );
  const [ttsVoiceURI, setTtsVoiceURI] = useState(settings.ttsVoiceURI ?? '');
  const [ttsRate, setTtsRate] = useState(settings.ttsRate ?? 1.05);
  const [voices, setVoices] = useState<SpeechVoiceOption[]>([]);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [detectingOllama, setDetectingOllama] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [storageInfo, setStorageInfo] = useState<StorageBreakdown | null>(null);
  const [loadingStorage, setLoadingStorage] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupFeedback, setBackupFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);
  const [rendered, setRendered] = useState(open);
  const [isClosing, setIsClosing] = useState(false);
  const prevOpenRef = useRef(false);
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;
    if (open && !wasOpen) {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      setIsClosing(false);
      setRendered(true);
      setLanguage(settings.language ?? 'zh');
      setTheme(settings.theme ?? 'light');
      setMode(settings.mode);
      const seeded = buildInitialProfiles(settings);
      setProfiles(seeded.profiles);
      setActiveProfileId(seeded.activeId);
      setTtsVoiceURI(settings.ttsVoiceURI ?? '');
      setTtsRate(settings.ttsRate ?? 1.05);
      setTestResult(null);
      setBackupFeedback(null);
      if (onLoadStorageBreakdown) {
        setLoadingStorage(true);
        void onLoadStorageBreakdown()
          .then((info) => setStorageInfo(info))
          .catch(() => setStorageInfo(null))
          .finally(() => setLoadingStorage(false));
      }
    } else if (!open && wasOpen) {
      stopSpeaking();
      setIsClosing(true);
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null;
        setRendered(false);
        setIsClosing(false);
      }, 210);
    } else if (!open) {
      stopSpeaking();
    }
  }, [open, settings]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !isSpeechSynthesisSupported()) return;
    const refresh = () => setVoices(listSpeechVoices(language));
    refresh();
    return subscribeVoicesChanged(refresh);
  }, [open, language]);

  useEffect(() => {
    return () => {
      stopSpeaking();
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  if (!rendered) return null;

  const t = getTranslations(language);
  const activeProfile =
    profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? {
      id: activeProfileId,
      name: t.settingsProfileDefaultName,
      baseUrl: settings.baseUrl,
      apiKey: settings.apiKey,
      model: settings.model,
      visionModel: '',
      searchApiKey: '',
    };
  const baseUrl = activeProfile.baseUrl;
  const apiKey = activeProfile.apiKey;
  const model = activeProfile.model;
  const visionModel = activeProfile.visionModel ?? '';
  const searchApiKey = activeProfile.searchApiKey ?? '';

  const updateActiveProfile = (patch: Partial<ApiProfile>) => {
    setProfiles((prev) =>
      prev.map((p) => (p.id === activeProfile.id ? { ...p, ...patch } : p))
    );
  };

  const handleAddProfile = () => {
    const newId = `prof_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    const nextProfile: ApiProfile = {
      id: newId,
      name: t.settingsProfileNewName(profiles.length + 1),
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: '',
      model: 'deepseek-chat',
      visionModel: '',
      searchApiKey: '',
    };
    setProfiles((prev) => [...prev, nextProfile]);
    setActiveProfileId(newId);
    setTestResult(null);
  };

  const handleDeleteProfile = (id: string) => {
    if (profiles.length <= 1) return;
    const remaining = profiles.filter((p) => p.id !== id);
    setProfiles(remaining);
    if (activeProfileId === id) {
      setActiveProfileId(remaining[0].id);
    }
    setTestResult(null);
  };

  const handleLanguageChange = (nextLang: AppLanguage) => {
    setLanguage(nextLang);
    void onSave({ language: nextLang });
  };

  const handleThemeChange = (nextTheme: AppTheme) => {
    setTheme(nextTheme);
    void onSave({ theme: nextTheme });
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    const res = await onTestConnection({ baseUrl, apiKey, model });
    setTestResult(res);
    setTesting(false);
  };

  const handleDetectOllama = async () => {
    setDetectingOllama(true);
    setTestResult(null);
    const res = await detectLocalOllama(language);
    if (res.ok && res.models[0]) {
      updateActiveProfile({
        baseUrl: 'http://localhost:11434/v1',
        apiKey: 'ollama',
        model: res.models[0],
        ...(isGenericProfileName(activeProfile.name) ? { name: 'Ollama' } : {}),
      });
    }
    setTestResult({ ok: res.ok, message: res.message });
    setDetectingOllama(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedProfiles: ApiProfile[] = profiles.map((p) => ({
      id: p.id,
      name: p.name.trim() || p.model.trim() || t.settingsProfileDefaultName,
      baseUrl: p.baseUrl.trim(),
      apiKey: p.apiKey.trim(),
      model: p.model.trim(),
      visionModel: (p.visionModel ?? '').trim(),
      searchApiKey: (p.searchApiKey ?? '').trim(),
    }));
    const savedActive =
      cleanedProfiles.find((p) => p.id === activeProfile.id) ?? cleanedProfiles[0];
    await onSave({
      language,
      theme,
      mode,
      apiProfiles: cleanedProfiles,
      activeApiProfileId: savedActive.id,
      baseUrl: savedActive.baseUrl,
      apiKey: savedActive.apiKey,
      model: savedActive.model,
      visionModel: savedActive.visionModel ?? '',
      searchApiKey: savedActive.searchApiKey ?? '',
      ttsVoiceURI,
      ttsRate,
    });
    stopSpeaking();
    onClose();
  };

  const handleExportBackup = () => {
    if (!onExportWorkspace) return;
    try {
      const json = onExportWorkspace();
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const d = new Date();
      const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(
        d.getDate()
      ).padStart(2, '0')}`;
      const a = document.createElement('a');
      a.href = url;
      a.download = `ge-fera-backup-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setBackupFeedback({ ok: true, message: t.settingsBackupExported });
    } catch (err) {
      setBackupFeedback({
        ok: false,
        message: t.settingsBackupFailed(err instanceof Error ? err.message : String(err)),
      });
    }
  };

  const handleImportBackup = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file || !onImportWorkspace) return;
    setBackupBusy(true);
    setBackupFeedback(null);
    try {
      const raw = await file.text();
      const msg = await onImportWorkspace(raw);
      setBackupFeedback({ ok: true, message: msg });
      if (onLoadStorageBreakdown) {
        const refreshed = await onLoadStorageBreakdown();
        setStorageInfo(refreshed);
      }
    } catch (err) {
      setBackupFeedback({
        ok: false,
        message: t.settingsBackupFailed(err instanceof Error ? err.message : String(err)),
      });
    } finally {
      setBackupBusy(false);
    }
  };

  const storageTotal = storageInfo?.totalBytes ?? 0;
  const pdfPct = storageTotal > 0 ? ((storageInfo?.pdfBytes ?? 0) / storageTotal) * 100 : 0;
  const imgPct = storageTotal > 0 ? ((storageInfo?.imageBytes ?? 0) / storageTotal) * 100 : 0;
  const dataPct = storageTotal > 0 ? ((storageInfo?.dataBytes ?? 0) / storageTotal) * 100 : 0;

  return (
    <div
      onClick={onClose}
      className={`fixed inset-0 z-50 flex items-center justify-center bg-[#1c1917]/35 p-4 backdrop-blur-xs ${
        isClosing ? 'animate-gf-backdrop-out pointer-events-none' : 'animate-ea-fade-in'
      }`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-[#e7e0d9] bg-[#faf6f2] shadow-2xl ${
          isClosing ? 'animate-ea-modal-out' : 'animate-ea-modal'
        }`}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[#e7e0d9] bg-white px-6 py-4">
          <h3 className="text-base font-semibold text-[#1c1917]">{t.settingsTitle}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-[#78716c] hover:bg-[#f3eeea] hover:text-[#1c1917] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="min-h-0 flex-1 overflow-y-auto p-6 space-y-4">
          {/* Language Switcher */}
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#e7e0d9] bg-white px-4 py-2.5">
            <span className="inline-flex items-center gap-2 text-xs font-medium text-[#1c1917]">
              <Globe className="h-3.5 w-3.5 text-[#6e6760]" />
              {t.settingsLanguageLabel}
            </span>
            <div className="relative grid grid-cols-2 rounded-lg bg-[#ece6df] p-0.5 text-xs">
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-2px)] rounded-md bg-[#1c1917] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  language === 'en' ? 'translate-x-full' : 'translate-x-0'
                }`}
              />
              <button
                type="button"
                onClick={() => handleLanguageChange('zh')}
                className={`relative z-10 rounded-md px-3 py-1 font-medium transition-colors cursor-pointer ${
                  language === 'zh' ? 'text-white gf-pill-active' : 'text-[#6e6760] hover:text-[#1c1917]'
                }`}
              >
                中文
              </button>
              <button
                type="button"
                onClick={() => handleLanguageChange('en')}
                className={`relative z-10 rounded-md px-3 py-1 font-medium transition-colors cursor-pointer ${
                  language === 'en' ? 'text-white gf-pill-active' : 'text-[#6e6760] hover:text-[#1c1917]'
                }`}
              >
                English
              </button>
            </div>
          </div>

          {/* Appearance / Theme Switcher */}
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#e7e0d9] bg-white px-4 py-2.5">
            <span className="inline-flex items-center gap-2 text-xs font-medium text-[#1c1917]">
              <Moon className="h-3.5 w-3.5 text-[#6e6760]" />
              {t.settingsThemeLabel}
            </span>
            <div className="relative grid grid-cols-3 rounded-lg bg-[#ece6df] p-0.5 text-xs">
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc(33.333%-1.5px)] rounded-md bg-[#1c1917] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  theme === 'dark'
                    ? 'translate-x-full'
                    : theme === 'system'
                      ? 'translate-x-[200%]'
                      : 'translate-x-0'
                }`}
              />
              {(
                [
                  { id: 'light' as const, label: t.settingsThemeLight },
                  { id: 'dark' as const, label: t.settingsThemeDark },
                  { id: 'system' as const, label: t.settingsThemeSystem },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleThemeChange(opt.id)}
                  className={`relative z-10 whitespace-nowrap rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer ${
                    theme === opt.id ? 'text-white gf-pill-active' : 'text-[#6e6760] hover:text-[#1c1917]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Voice & Rate Picker (Zero-Token System / Neural Voices) */}
          {isSpeechSynthesisSupported() && (
            <div className="space-y-2.5 rounded-2xl border border-[#e7e0d9] bg-white px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex shrink-0 items-center gap-2 text-xs font-medium text-[#1c1917]">
                  <Volume2 className="h-3.5 w-3.5 text-[#6e6760]" />
                  {t.settingsVoiceLabel}
                </span>
                <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5">
                  <select
                    value={ttsVoiceURI}
                    onChange={(e) => setTtsVoiceURI(e.target.value)}
                    className="min-w-0 max-w-[260px] flex-1 truncate rounded-lg border border-[#e7e0d9] bg-[#faf6f2] px-2.5 py-1 text-xs text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                  >
                    <option value="">{t.settingsVoiceAuto}</option>
                    {voices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.isNatural ? `★ ${v.name}` : v.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      speakText(t.settingsVoiceSample, language, {
                        voiceURI: ttsVoiceURI,
                        rate: ttsRate,
                      })
                    }
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#e7e0d9] bg-[#faf6f2] px-2.5 py-1 text-[11px] font-medium text-[#1c1917] hover:border-[#1c1917] transition-colors cursor-pointer"
                  >
                    <Play className="h-3 w-3" />
                    {t.settingsVoicePreview}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-[11px] text-[#78716c] shrink-0">{t.settingsVoiceRate}</span>
                <input
                  type="range"
                  min={0.7}
                  max={1.5}
                  step={0.05}
                  value={ttsRate}
                  onChange={(e) => setTtsRate(Number(e.target.value))}
                  className="h-1.5 flex-1 accent-[#1c1917] cursor-pointer"
                />
                <span className="w-10 text-right font-mono text-[11px] text-[#44403c]">
                  {ttsRate.toFixed(2)}x
                </span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setMode('live')}
              className={`rounded-2xl border px-4 py-3 text-left transition-all cursor-pointer ${
                mode === 'live'
                  ? 'border-[#1c1917] bg-white copilot-card-shadow'
                  : 'border-[#e7e0d9] bg-white/60 hover:bg-white'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-semibold text-[#1c1917]">
                <span>{t.settingsModeLive}</span>
                {mode === 'live' && <Check className="h-3.5 w-3.5" />}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setMode('demo')}
              className={`rounded-2xl border px-4 py-3 text-left transition-all cursor-pointer ${
                mode === 'demo'
                  ? 'border-[#1c1917] bg-white copilot-card-shadow'
                  : 'border-[#e7e0d9] bg-white/60 hover:bg-white'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-semibold text-[#1c1917]">
                <span>{t.settingsModeDemo}</span>
                {mode === 'demo' && <Check className="h-3.5 w-3.5" />}
              </div>
            </button>
          </div>

          {mode === 'live' && (
            <div className="animate-ea-fade-up space-y-3.5 rounded-2xl border border-[#e7e0d9] bg-white p-4 copilot-card-shadow">
              {/* Saved API Profiles Strip */}
              <div className="space-y-2 border-b border-[#f0eae4] pb-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-[#78716c]">
                    {t.settingsProfilesLabel}
                  </span>
                  <button
                    type="button"
                    onClick={handleAddProfile}
                    className="inline-flex items-center gap-1 rounded-full border border-[#e7e0d9] bg-[#faf6f2] px-2.5 py-0.5 text-[11px] font-medium text-[#1c1917] transition-colors hover:border-[#1c1917] cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    {t.settingsProfileAdd}
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {profiles.map((prof) => {
                    const isActive = prof.id === activeProfile.id;
                    return (
                      <button
                        key={prof.id}
                        type="button"
                        onClick={() => {
                          setActiveProfileId(prof.id);
                          setTestResult(null);
                        }}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[#1c1917] text-white'
                            : 'border border-[#e7e0d9] bg-[#faf6f2] text-[#44403c] hover:border-[#1c1917] hover:text-[#1c1917]'
                        }`}
                      >
                        {prof.name.trim() || prof.model.trim() || t.settingsProfileDefaultName}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2 pt-0.5">
                  <input
                    type="text"
                    value={activeProfile.name}
                    onChange={(e) => updateActiveProfile({ name: e.target.value })}
                    placeholder={t.settingsProfileNamePlaceholder}
                    aria-label={t.settingsProfileName}
                    className="min-w-0 flex-1 rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-3 py-1.5 text-xs font-medium text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                  />
                  {profiles.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleDeleteProfile(activeProfile.id)}
                      title={t.settingsProfileDelete}
                      aria-label={t.settingsProfileDelete}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#e7e0d9] bg-[#faf6f2] text-[#78716c] transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-[11px] font-medium text-[#78716c]">
                  {t.settingsPresetsLabel}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {LLM_PROVIDER_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        const presetName = language === 'en' ? p.nameEn : p.name;
                        updateActiveProfile({
                          baseUrl: p.baseUrl,
                          model: p.defaultModel,
                          ...(p.id === 'ollama' && !apiKey ? { apiKey: 'ollama' } : {}),
                          ...(isGenericProfileName(activeProfile.name) ? { name: presetName } : {}),
                        });
                      }}
                      className="rounded-full border border-[#e7e0d9] bg-[#faf6f2] px-2.5 py-1 text-[11px] font-medium text-[#44403c] hover:border-[#1c1917] hover:text-[#1c1917] transition-colors cursor-pointer"
                    >
                      {language === 'en' ? p.nameEn : p.name}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#44403c]">Base URL</label>
                <input
                  type="url"
                  required
                  value={baseUrl}
                  onChange={(e) => updateActiveProfile({ baseUrl: e.target.value })}
                  placeholder="https://api.deepseek.com/v1"
                  className="w-full rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-3 py-2 font-mono text-xs text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#44403c]">
                    {t.settingsModelName}
                  </label>
                  <input
                    type="text"
                    required
                    value={model}
                    onChange={(e) => updateActiveProfile({ model: e.target.value })}
                    placeholder="deepseek-chat"
                    className="w-full rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-3 py-2 font-mono text-xs text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#44403c]">API Key</label>
                  <div className="relative">
                    <input
                      type={showKey ? 'text' : 'password'}
                      value={apiKey}
                      onChange={(e) => updateActiveProfile({ apiKey: e.target.value })}
                      placeholder="sk-..."
                      className="w-full rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-3 py-2 pr-9 font-mono text-xs text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((v) => !v)}
                      className="absolute right-2.5 top-2 text-[#9b938b] hover:text-[#1c1917] cursor-pointer"
                    >
                      {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#44403c]">
                    {t.settingsVisionModel}
                  </label>
                  <input
                    type="text"
                    value={visionModel}
                    onChange={(e) => updateActiveProfile({ visionModel: e.target.value })}
                    placeholder={t.settingsVisionPlaceholder}
                    className="w-full rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-3 py-2 font-mono text-xs text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#44403c]">
                    {t.settingsSearchKey}
                  </label>
                  <input
                    type="password"
                    value={searchApiKey}
                    onChange={(e) => updateActiveProfile({ searchApiKey: e.target.value })}
                    placeholder={t.settingsSearchKeyPlaceholder}
                    className="w-full rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-3 py-2 font-mono text-xs text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="inline-flex items-center gap-1.5 text-[11px] text-[#78716c]">
                  <Lock className="h-3 w-3 text-[#44403c]" />
                  {t.settingsLocalOnly}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={detectingOllama}
                    onClick={handleDetectOllama}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e0d9] bg-[#faf6f2] px-3 py-1 text-xs font-medium text-[#1c1917] hover:border-[#1c1917] disabled:opacity-50 cursor-pointer"
                  >
                    {detectingOllama && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {t.settingsDetectOllama}
                  </button>
                  <button
                    type="button"
                    disabled={testing || !baseUrl.trim() || !model.trim()}
                    onClick={handleTest}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e0d9] bg-[#faf6f2] px-3 py-1 text-xs font-medium text-[#1c1917] hover:border-[#1c1917] disabled:opacity-50 cursor-pointer"
                  >
                    {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {t.settingsTestConn}
                  </button>
                </div>
              </div>

              {testResult && (
                <div
                  className={`rounded-xl border px-3 py-2 text-xs ${
                    testResult.ok
                      ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                      : 'border-rose-200 bg-rose-50/70 text-rose-900'
                  }`}
                >
                  {testResult.message}
                </div>
              )}
            </div>
          )}

          {(onLoadStorageBreakdown || onExportWorkspace || onImportWorkspace) && (
            <div className="space-y-2.5 rounded-2xl border border-[#e7e0d9] bg-white p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#44403c]">
                  <HardDrive className="h-3.5 w-3.5 text-[#78716c]" />
                  {t.settingsStorageLabel}
                </span>
                <span className="font-mono text-xs font-medium text-[#1c1917]">
                  {loadingStorage && !storageInfo ? '…' : formatBytes(storageTotal)}
                </span>
              </div>

              {storageInfo && (
                <>
                  <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[#efeae4]">
                    {pdfPct > 0 && (
                      <div
                        className="h-full bg-amber-500 transition-all duration-300"
                        style={{ width: `${pdfPct}%` }}
                      />
                    )}
                    {imgPct > 0 && (
                      <div
                        className="h-full bg-teal-500 transition-all duration-300"
                        style={{ width: `${imgPct}%` }}
                      />
                    )}
                    {dataPct > 0 && (
                      <div
                        className="h-full bg-stone-400 transition-all duration-300"
                        style={{ width: `${dataPct}%` }}
                      />
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11px] text-[#6e6760]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-amber-500" />
                      {t.settingsStoragePdf} {formatBytes(storageInfo.pdfBytes)}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-teal-500" />
                      {t.settingsStorageImages} {formatBytes(storageInfo.imageBytes)}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-stone-400" />
                      {t.settingsStorageData} {formatBytes(storageInfo.dataBytes)}
                    </span>
                  </div>
                </>
              )}

              {(onExportWorkspace || onImportWorkspace) && (
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <input
                    ref={backupFileInputRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={(e) => {
                      void handleImportBackup(e.target.files);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                  {onExportWorkspace && (
                    <button
                      type="button"
                      onClick={handleExportBackup}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e0d9] bg-[#faf6f2] px-3 py-1.5 text-xs font-medium text-[#1c1917] transition-colors hover:border-[#1c1917] cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {t.settingsBackupExport}
                    </button>
                  )}
                  {onImportWorkspace && (
                    <button
                      type="button"
                      disabled={backupBusy}
                      onClick={() => backupFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e0d9] bg-[#faf6f2] px-3 py-1.5 text-xs font-medium text-[#1c1917] transition-colors hover:border-[#1c1917] disabled:opacity-50 cursor-pointer"
                    >
                      {backupBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      {t.settingsBackupImport}
                    </button>
                  )}
                </div>
              )}

              {backupFeedback && (
                <div
                  className={`rounded-xl border px-3 py-1.5 text-xs ${
                    backupFeedback.ok
                      ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                      : 'border-rose-200 bg-rose-50/70 text-rose-900'
                  }`}
                >
                  {backupFeedback.message}
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full px-4 py-2 text-xs font-medium text-[#6e6760] hover:bg-[#efeae4] cursor-pointer"
            >
              {t.settingsCancel}
            </button>
            <button
              type="submit"
              className="rounded-full bg-[#1c1917] px-5 py-2 text-xs font-medium text-white hover:bg-[#332e2b] cursor-pointer"
            >
              {t.settingsSave}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
