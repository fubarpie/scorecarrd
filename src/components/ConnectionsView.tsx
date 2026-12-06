import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  Wifi,
} from 'lucide-react';
import type {
  ArrType,
  IndexerOverride,
  MaskedArrInstance,
} from '../types';

interface ConnectionsViewProps {
  demoMode: boolean;
  configDir: string;
  onToggleDemoMode: (next: boolean) => Promise<void>;
  onInstancesChanged: () => Promise<void>;
}

export function ConnectionsView({
  demoMode,
  configDir,
  onToggleDemoMode,
  onInstancesChanged,
}: ConnectionsViewProps) {
  const [instances, setInstances] = useState<MaskedArrInstance[]>([]);
  const [mockInstances, setMockInstances] = useState<MaskedArrInstance[]>([]);
  const [indexers, setIndexers] = useState<IndexerOverride[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncingIndexers, setSyncingIndexers] = useState(false);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [formType, setFormType] = useState<ArrType>('radarr');
  const [formName, setFormName] = useState('');
  const [formBaseUrl, setFormBaseUrl] = useState('');
  const [formApiKey, setFormApiKey] = useState('');
  const [formEnabled, setFormEnabled] = useState(true);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [testing, setTesting] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [instRes, idxRes] = await Promise.all([
        fetch('/api/instances'),
        fetch('/api/indexers'),
      ]);
      const instData = await instRes.json();
      const idxData = await idxRes.json();
      setInstances(Array.isArray(instData.instances) ? instData.instances : []);
      setMockInstances(
        Array.isArray(instData.mockInstances) ? instData.mockInstances : []
      );
      setIndexers(Array.isArray(idxData.indexers) ? idxData.indexers : []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [demoMode]);

  const resetForm = () => {
    setEditingId(null);
    setFormType('radarr');
    setFormName('');
    setFormBaseUrl('');
    setFormApiKey('');
    setFormEnabled(true);
    setTestResult(null);
    setFormError(null);
  };

  const handleEdit = (inst: MaskedArrInstance) => {
    setEditingId(inst.id);
    setFormType(inst.type);
    setFormName(inst.name);
    setFormBaseUrl(inst.baseUrl);
    setFormApiKey('••••••••');
    setFormEnabled(inst.enabled);
    setTestResult(null);
    setFormError(null);
  };

  const handleTestForm = async () => {
    setTesting(true);
    setTestResult(null);
    setFormError(null);
    try {
      const res = await fetch('/api/instances/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseUrl: formBaseUrl,
          apiKey: formApiKey,
          instanceId: editingId,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        setTestResult({
          ok: true,
          message: `Connected to ${data.appName} v${data.version}`,
        });
      } else {
        setTestResult({
          ok: false,
          message: data.error || 'Connection failed',
        });
      }
    } catch {
      setTestResult({ ok: false, message: 'Network error testing connection' });
    } finally {
      setTesting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      const url = editingId
        ? `/api/instances/${editingId}`
        : '/api/instances';
      const method = editingId ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: formType,
          name: formName,
          baseUrl: formBaseUrl,
          apiKey: formApiKey,
          enabled: formEnabled,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || 'Failed to save instance');
        return;
      }
      resetForm();
      await loadData();
      await onInstancesChanged();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (inst: MaskedArrInstance) => {
    await fetch(`/api/instances/${inst.id}`, { method: 'DELETE' });
    if (editingId === inst.id) resetForm();
    await loadData();
    await onInstancesChanged();
  };

  const handleSyncIndexers = async () => {
    setSyncingIndexers(true);
    try {
      const res = await fetch('/api/indexers/sync', { method: 'POST' });
      const data = await res.json();
      setIndexers(Array.isArray(data.indexers) ? data.indexers : []);
    } finally {
      setSyncingIndexers(false);
    }
  };

  const handleToggleIndexer = async (
    idx: IndexerOverride,
    patch: { isPrivate?: boolean; defaultFreeleech?: boolean }
  ) => {
    const res = await fetch(`/api/indexers/${idx.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (Array.isArray(data.indexers)) {
      setIndexers(data.indexers);
    }
  };

  const handleExportBackup = () => {
    window.location.assign('/api/backup');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBackupStatus(null);
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const res = await fetch('/api/backup/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(json),
      });
      const data = await res.json();
      if (!res.ok) {
        setBackupStatus(data.error || 'Import failed');
        return;
      }
      setBackupStatus(`Restored ${data.restoredInstances ?? 0} instance(s) and settings`);
      await loadData();
      await onInstancesChanged();
    } catch {
      setBackupStatus('Invalid backup JSON file');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const webhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/webhook/trigger`
      : '/api/webhook/trigger';

  const copyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  const allDisplayedInstances = [...instances, ...mockInstances];

  return (
    <div className="space-y-4">
      {/* Configuration Notice */}
      <div className="rounded-[3px] bg-[#252116] border border-[#685221] px-4 py-3 flex items-start gap-3">
        <AlertTriangle
          className="h-4 w-4 text-[#ffc230] shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <div className="space-y-0.5 text-xs">
          <div className="font-semibold text-[#ffe08a]">
            Radarr / Sonarr Indexer Configuration Before Leaving Dry-Run Mode
          </div>
          <p className="text-[#d9c896] leading-relaxed">
            Disable <span className="font-semibold text-[#fff1c7]">Automatic Search</span> and{' '}
            <span className="font-semibold text-[#fff1c7]">RSS Sync</span> on indexers inside Radarr and Sonarr while keeping{' '}
            <span className="font-semibold text-[#fff1c7]">Interactive Search</span> enabled so Scorecarrd controls release selection.
          </p>
        </div>
      </div>

      {/* Config Storage & Backup Strip */}
      <div className="rounded-[3px] bg-[#202020] border border-[#323232] px-4 py-3 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-sm font-semibold text-[#f0f0f0]">
              Config Persistence & Backup
            </h2>
            <span className="font-mono text-[11px] text-[#35c5f4] truncate">
              {configDir}/scorecarrd.db
            </span>
          </div>
          <p className="text-xs text-[#9a9a9a]">
            {backupStatus ||
              'State flushes to SQLite and mirrors to scorecarrd.config.json inside CONFIG_DIR. In Docker, bind-mount a persistent host folder or named volume to /config (e.g. -v /appdata/scorecarrd:/config) so updates keep your instances.'}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportBackup}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[3px] border border-[#3a3a3a] bg-[#262626] text-xs font-medium text-[#e0e0e0] hover:bg-[#323232] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export Backup
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFile}
            className="hidden"
            aria-label="Import Scorecarrd config backup JSON"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[3px] border border-[#3a3a3a] bg-[#262626] text-xs font-medium text-[#e0e0e0] hover:bg-[#323232] whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Import Backup
          </button>
        </div>
      </div>

      {/* Demo Mock *arr Mode Strip */}
      <div className="rounded-[3px] bg-[#202020] border border-[#323232] px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2.5">
            <h2 className="font-display text-sm font-semibold text-[#f0f0f0]">
              Demo Mock *arr Mode
            </h2>
            <span
              className={`font-mono text-[11px] font-semibold ${
                demoMode ? 'text-[#27c24c]' : 'text-[#888888]'
              }`}
            >
              {demoMode ? 'ACTIVE' : 'DISABLED'}
            </span>
          </div>
          <p className="text-xs text-[#9a9a9a] max-w-2xl">
            Simulates Radarr v3 & Sonarr v4 queues with BeyondHD, PTP, BTN, TorrentLeech, and 1337x for testing without local containers.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={demoMode}
          onClick={() => onToggleDemoMode(!demoMode)}
          className={`px-3.5 py-1.5 rounded-[3px] text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
            demoMode
              ? 'bg-[#27c24c] text-[#111111] border-[#27c24c] hover:bg-[#34d45a]'
              : 'bg-[#262626] text-[#e0e0e0] border-[#3d3d3d] hover:bg-[#323232]'
          }`}
        >
          {demoMode ? 'Disable Demo *arr Mode' : 'Enable Demo *arr Mode'}
        </button>
      </div>

      {/* Instances Grid: Form + Configured Connections */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <form
          onSubmit={handleSubmit}
          className="xl:col-span-5 rounded-[3px] bg-[#202020] border border-[#323232] overflow-hidden"
        >
          <div className="px-4 py-2.5 bg-[#262626] border-b border-[#323232] flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-[#f0f0f0]">
              {editingId ? 'Edit *arr Connection' : 'Add Radarr / Sonarr Instance'}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs text-[#9a9a9a] hover:text-[#ffffff]"
              >
                Cancel
              </button>
            )}
          </div>

          <div className="p-4 space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="arr-type"
                  className="block text-xs text-[#cccccc] mb-1"
                >
                  Application
                </label>
                <select
                  id="arr-type"
                  value={formType}
                  onChange={(e) => setFormType(e.target.value as ArrType)}
                  className="w-full rounded-[2px] bg-[#151515] border border-[#3a3a3a] px-2.5 py-1.5 text-xs text-[#f0f0f0] focus:outline-none focus:border-[#35c5f4]"
                >
                  <option value="radarr">Radarr (v3+)</option>
                  <option value="sonarr">Sonarr (v4)</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="arr-name"
                  className="block text-xs text-[#cccccc] mb-1"
                >
                  Instance Name
                </label>
                <input
                  id="arr-name"
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g., Radarr 4K"
                  required
                  className="w-full rounded-[2px] bg-[#151515] border border-[#3a3a3a] px-2.5 py-1.5 text-xs text-[#f0f0f0] placeholder:text-[#666666] focus:outline-none focus:border-[#35c5f4]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="arr-url"
                className="block text-xs text-[#cccccc] mb-1"
              >
                Base URL
              </label>
              <input
                id="arr-url"
                type="url"
                value={formBaseUrl}
                onChange={(e) => setFormBaseUrl(e.target.value)}
                placeholder="http://radarr:7878"
                required
                className="w-full rounded-[2px] bg-[#151515] border border-[#3a3a3a] px-2.5 py-1.5 text-xs font-mono text-[#f0f0f0] placeholder:text-[#666666] focus:outline-none focus:border-[#35c5f4]"
              />
            </div>

            <div>
              <label
                htmlFor="arr-key"
                className="block text-xs text-[#cccccc] mb-1"
              >
                API Key
              </label>
              <input
                id="arr-key"
                type="password"
                value={formApiKey}
                onChange={(e) => setFormApiKey(e.target.value)}
                placeholder="Settings -> General API Key"
                required={!editingId}
                className="w-full rounded-[2px] bg-[#151515] border border-[#3a3a3a] px-2.5 py-1.5 text-xs font-mono text-[#f0f0f0] placeholder:text-[#666666] focus:outline-none focus:border-[#35c5f4]"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-[#d4d4d4] cursor-pointer">
              <input
                type="checkbox"
                checked={formEnabled}
                onChange={(e) => setFormEnabled(e.target.checked)}
                className="accent-[#35c5f4]"
              />
              Enable background daemon polling
            </label>

            {testResult && (
              <div
                className={`rounded-[2px] px-3 py-2 text-xs border ${
                  testResult.ok
                    ? 'bg-[#1a2b20] border-[#27c24c]/50 text-[#86efac]'
                    : 'bg-[#2a1a1a] border-[#f05050]/50 text-[#fca5a5]'
                }`}
              >
                {testResult.message}
              </div>
            )}

            {formError && (
              <div className="rounded-[2px] px-3 py-2 text-xs bg-[#2a1a1a] border border-[#f05050]/50 text-[#fca5a5]">
                {formError}
              </div>
            )}

            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={handleTestForm}
                disabled={testing || !formBaseUrl || !formApiKey}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[3px] border border-[#3a3a3a] bg-[#262626] text-xs font-medium text-[#e0e0e0] hover:bg-[#323232] disabled:opacity-45 transition-colors"
              >
                <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
                {testing ? 'Testing...' : 'Test'}
              </button>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[3px] text-xs font-semibold bg-[#27c24c] text-[#111111] hover:bg-[#34d45a] disabled:opacity-45 transition-colors"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {submitting
                  ? 'Saving...'
                  : editingId
                    ? 'Save Changes'
                    : 'Add Instance'}
              </button>
            </div>
          </div>
        </form>

        <div className="xl:col-span-7 space-y-4">
          <div className="rounded-[3px] bg-[#202020] border border-[#323232] overflow-hidden">
            <div className="px-4 py-2.5 bg-[#262626] border-b border-[#323232] flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-[#f0f0f0]">
                Configured *arr Connections ({allDisplayedInstances.length})
              </h2>
              <span className="text-[11px] font-mono text-[#8a8a8a]">
                Keys masked at rest
              </span>
            </div>

            {loading ? (
              <div className="p-5 text-xs text-[#9a9a9a]">
                Loading instances...
              </div>
            ) : allDisplayedInstances.length === 0 ? (
              <div className="p-5 text-xs text-[#9a9a9a]">
                No Radarr or Sonarr instances configured yet. Add one on the left or enable Demo Mock *arr Mode.
              </div>
            ) : (
              <div className="divide-y divide-[#2c2c2c]">
                {allDisplayedInstances.map((inst) => {
                  const isMock = inst.id < 0;
                  const isRadarr = inst.type === 'radarr';
                  return (
                    <div
                      key={inst.id}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`font-mono text-[11px] font-semibold uppercase ${
                              isRadarr ? 'text-[#ffc230]' : 'text-[#35c5f4]'
                            }`}
                          >
                            {inst.type}
                          </span>
                          <span className="font-semibold text-[#f0f0f0] text-[13px]">
                            {inst.name}
                          </span>
                          <span className="text-[#555555]">·</span>
                          <span
                            className={
                              inst.lastStatus === 'healthy'
                                ? 'text-[#27c24c] inline-flex items-center gap-1 font-mono text-[11px]'
                                : 'text-[#8a8a8a] font-mono text-[11px]'
                            }
                          >
                            {inst.lastStatus === 'healthy' && (
                              <CheckCircle2
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            )}
                            {inst.lastVersion || inst.lastStatus || 'Configured'}
                          </span>
                        </div>

                        <div className="text-[11px] font-mono text-[#8a8a8a] flex flex-wrap items-center gap-2">
                          <span>{inst.baseUrl}</span>
                          <span aria-hidden="true">·</span>
                          <span>Key: {inst.apiKey}</span>
                        </div>
                      </div>

                      {!isMock ? (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleEdit(inst)}
                            aria-label={`Edit ${inst.name}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[3px] border border-[#3a3a3a] bg-[#262626] text-xs text-[#e0e0e0] hover:bg-[#323232]"
                          >
                            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(inst)}
                            aria-label={`Delete ${inst.name}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[3px] border border-[#523030] bg-[#2a1a1a] text-xs text-[#f48b8b] hover:bg-[#382121]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Delete
                          </button>
                        </div>
                      ) : (
                        <span className="font-mono text-[11px] text-[#888888] shrink-0">
                          Simulated Instance
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-[3px] bg-[#202020] border border-[#323232] px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <h3 className="text-xs font-semibold text-[#f0f0f0]">
                Webhook Trigger (Radarr / Sonarr / Overseerr / Jellyseerr)
              </h3>
              <p className="text-[11px] font-mono text-[#9a9a9a] truncate">
                POST {webhookUrl}
              </p>
            </div>
            <button
              type="button"
              onClick={copyWebhook}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[3px] border border-[#3a3a3a] bg-[#262626] text-xs font-medium text-[#e0e0e0] hover:bg-[#323232] whitespace-nowrap shrink-0"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              {copiedWebhook ? 'Copied' : 'Copy Webhook URL'}
            </button>
          </div>
        </div>
      </div>

      {/* Synced Indexers Table */}
      <section
        aria-label="Indexer classification overrides"
        className="rounded-[3px] bg-[#202020] border border-[#323232] overflow-hidden"
      >
        <div className="px-4 py-2.5 bg-[#262626] border-b border-[#323232] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#f0f0f0]">
              Indexer Classification (Private vs. Public)
            </h2>
            <p className="text-[11px] text-[#9a9a9a]">
              Override Private tracker multiplier & trust bonuses or Freeleech defaults per synced indexer.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSyncIndexers}
            disabled={syncingIndexers}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[3px] bg-[#35c5f4] text-[#111111] text-xs font-semibold hover:bg-[#5cd0f7] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${syncingIndexers ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {syncingIndexers ? 'Syncing...' : 'Sync Indexers from *arr'}
          </button>
        </div>

        {indexers.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#9a9a9a]">
            No indexers synced yet. Add an *arr instance (or enable Demo Mock *arr Mode) and click "Sync Indexers from *arr".
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#1b1b1b] border-b border-[#323232] text-[#9a9a9a]">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Indexer</th>
                  <th className="py-2.5 px-4 font-medium">Instance</th>
                  <th className="py-2.5 px-4 font-medium">Protocol</th>
                  <th className="py-2.5 px-4 font-medium">*arr Auto / RSS</th>
                  <th className="py-2.5 px-4 font-medium">Tracker Tier</th>
                  <th className="py-2.5 px-4 font-medium">Freeleech Default</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2b2b2b]">
                {indexers.map((idx) => (
                  <tr key={idx.id} className="hover:bg-[#262626]">
                    <td className="py-2.5 px-4 font-medium text-[#f0f0f0]">
                      {idx.name}
                    </td>
                    <td className="py-2.5 px-4 text-[#cccccc]">
                      {idx.instanceName}
                    </td>
                    <td className="py-2.5 px-4 font-mono uppercase text-[#9a9a9a]">
                      {idx.protocol}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px]">
                      {idx.enableAutomaticSearch || idx.enableRss ? (
                        <span className="text-[#ffc230]">
                          {idx.enableRss ? 'RSS On' : ''}
                          {idx.enableRss && idx.enableAutomaticSearch ? ' · ' : ''}
                          {idx.enableAutomaticSearch ? 'Auto On' : ''}
                        </span>
                      ) : (
                        <span className="text-[#27c24c]">
                          Interactive Only
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4">
                      <button
                        type="button"
                        onClick={() =>
                          handleToggleIndexer(idx, {
                            isPrivate: !idx.isPrivate,
                          })
                        }
                        aria-label={`Toggle Private status for ${idx.name}`}
                        className={`px-2.5 py-1 rounded-[2px] text-xs font-medium border transition-colors ${
                          idx.isPrivate
                            ? 'bg-[#1a2b20] border-[#27c24c]/55 text-[#27c24c]'
                            : 'bg-[#181818] border-[#3d3d3d] text-[#cccccc] hover:bg-[#2c2c2c]'
                        }`}
                      >
                        {idx.isPrivate ? 'Private' : 'Public'}
                      </button>
                    </td>
                    <td className="py-2.5 px-4">
                      <button
                        type="button"
                        disabled={!idx.isPrivate}
                        onClick={() =>
                          handleToggleIndexer(idx, {
                            defaultFreeleech: !idx.defaultFreeleech,
                          })
                        }
                        aria-label={`Toggle Freeleech default for ${idx.name}`}
                        className={`px-2.5 py-1 rounded-[2px] text-xs font-medium border transition-colors disabled:opacity-40 ${
                          idx.defaultFreeleech && idx.isPrivate
                            ? 'bg-[#1a2930] border-[#35c5f4]/55 text-[#35c5f4]'
                            : 'bg-[#181818] border-[#3d3d3d] text-[#9a9a9a] hover:bg-[#2c2c2c]'
                        }`}
                      >
                        {idx.defaultFreeleech && idx.isPrivate
                          ? 'Always FL'
                          : 'Per-Release'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
