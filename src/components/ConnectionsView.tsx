import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Edit3,
  Plus,
  RefreshCw,
  Trash2,
  Wifi,
} from 'lucide-react';
import type {
  ArrType,
  IndexerOverride,
  MaskedArrInstance,
} from '../types';

interface ConnectionsViewProps {
  demoMode: boolean;
  onToggleDemoMode: (next: boolean) => Promise<void>;
  onInstancesChanged: () => Promise<void>;
}

export function ConnectionsView({
  demoMode,
  onToggleDemoMode,
  onInstancesChanged,
}: ConnectionsViewProps) {
  const [instances, setInstances] = useState<MaskedArrInstance[]>([]);
  const [mockInstances, setMockInstances] = useState<MaskedArrInstance[]>([]);
  const [indexers, setIndexers] = useState<IndexerOverride[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncingIndexers, setSyncingIndexers] = useState(false);

  // Add / Edit form state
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
    <div className="space-y-6">
      {/* Setup Banner */}
      <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-4 flex items-start gap-3">
        <AlertTriangle
          className="h-5 w-5 text-amber-300 shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <div className="space-y-1 text-xs">
          <div className="font-semibold text-amber-200">
            Important Radarr / Sonarr Indexer Configuration Before Leaving Dry-Run Mode
          </div>
          <p className="text-amber-100/80 leading-relaxed">
            Once you switch Scorecarrd from Dry-Run to Live Grab, disable{' '}
            <span className="font-semibold text-amber-100">
              Automatic Search
            </span>{' '}
            and <span className="font-semibold text-amber-100">RSS Sync</span>{' '}
            on your indexers inside Radarr and Sonarr while keeping{' '}
            <span className="font-semibold text-amber-100">
              Interactive Search
            </span>{' '}
            enabled. This prevents Radarr/Sonarr from grabbing inferior waterfall releases before Scorecarrd evaluates them.
          </p>
        </div>
      </div>

      {/* Demo Mock *arr Mode Card */}
      <div className="rounded-xl bg-slate-900 border border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-base font-semibold text-slate-100">
              Demo Mock *arr Mode
            </h2>
            <span
              className={`text-xs font-medium ${
                demoMode ? 'text-emerald-400' : 'text-slate-400'
              }`}
            >
              {demoMode ? 'Active' : 'Disabled'}
            </span>
          </div>
          <p className="text-xs text-slate-400 max-w-2xl">
            Simulates a connected Radarr v3 and Sonarr v4 instance with realistic indexers (BeyondHD, PTP, BTN, TorrentLeech, 1337x) and Wanted queues so you can test Interactive Search and Dry-Run daemon scans without local *arr containers.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={demoMode}
          onClick={() => onToggleDemoMode(!demoMode)}
          className={`px-4 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
            demoMode
              ? 'bg-emerald-500 text-slate-950 border-emerald-400 hover:bg-emerald-400'
              : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
          }`}
        >
          {demoMode ? 'Disable Demo *arr Mode' : 'Enable Demo *arr Mode'}
        </button>
      </div>

      {/* Instances Grid: Form + Connected List */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Add/Edit Form */}
        <form
          onSubmit={handleSubmit}
          className="xl:col-span-5 rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-100">
              {editingId ? 'Edit *arr Instance' : 'Add Radarr / Sonarr Instance'}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs text-slate-400 hover:text-slate-200"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="arr-type"
                className="block text-xs text-slate-300 mb-1"
              >
                Application
              </label>
              <select
                id="arr-type"
                value={formType}
                onChange={(e) => setFormType(e.target.value as ArrType)}
                className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-slate-100"
              >
                <option value="radarr">Radarr (v3+)</option>
                <option value="sonarr">Sonarr (v4)</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="arr-name"
                className="block text-xs text-slate-300 mb-1"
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
                className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="arr-url"
              className="block text-xs text-slate-300 mb-1"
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
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs font-mono text-slate-100 placeholder:text-slate-500"
            />
          </div>

          <div>
            <label
              htmlFor="arr-key"
              className="block text-xs text-slate-300 mb-1"
            >
              API Key
            </label>
            <input
              id="arr-key"
              type="password"
              value={formApiKey}
              onChange={(e) => setFormApiKey(e.target.value)}
              placeholder="Paste *arr Settings -> General API Key"
              required={!editingId}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs font-mono text-slate-100 placeholder:text-slate-500"
            />
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={formEnabled}
              onChange={(e) => setFormEnabled(e.target.checked)}
              className="accent-emerald-500"
            />
            Enable background daemon polling for this instance
          </label>

          {testResult && (
            <div
              className={`rounded-lg px-3 py-2 text-xs border ${
                testResult.ok
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
              }`}
            >
              {testResult.message}
            </div>
          )}

          {formError && (
            <div className="rounded-lg px-3 py-2 text-xs bg-rose-500/10 border border-rose-500/30 text-rose-300">
              {formError}
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={handleTestForm}
              disabled={testing || !formBaseUrl || !formApiKey}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-700 bg-slate-800 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50 transition-colors"
            >
              <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
              {testing ? 'Testing...' : 'Test Connection'}
            </button>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-50 transition-colors"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {submitting
                ? 'Saving...'
                : editingId
                  ? 'Save Changes'
                  : 'Add Instance'}
            </button>
          </div>
        </form>

        {/* Connected Instances List */}
        <div className="xl:col-span-7 space-y-5">
          <div className="rounded-xl bg-slate-900 border border-slate-800">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-100">
                Configured *arr Instances ({allDisplayedInstances.length})
              </h2>
              <span className="text-xs text-slate-400">
                API keys masked at rest
              </span>
            </div>

            {loading ? (
              <div className="p-6 text-sm text-slate-400">
                Loading instances...
              </div>
            ) : allDisplayedInstances.length === 0 ? (
              <div className="p-6 text-sm text-slate-400">
                No Radarr or Sonarr instances configured yet. Add one on the left or enable Demo Mock *arr Mode above.
              </div>
            ) : (
              <div className="divide-y divide-slate-800">
                {allDisplayedInstances.map((inst) => {
                  const isMock = inst.id < 0;
                  return (
                    <div
                      key={inst.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-semibold text-slate-100 text-sm">
                            {inst.name}
                          </span>
                          <span className="text-indigo-300 uppercase font-medium">
                            {inst.type}
                          </span>
                          <span className="text-slate-600" aria-hidden="true">
                            ·
                          </span>
                          <span
                            className={
                              inst.lastStatus === 'healthy'
                                ? 'text-emerald-400 inline-flex items-center gap-1'
                                : 'text-slate-400'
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

                        <div className="text-xs font-mono text-slate-400 flex flex-wrap items-center gap-2">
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
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-800 bg-slate-950 text-xs text-slate-300 hover:bg-slate-800"
                          >
                            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(inst)}
                            aria-label={`Delete ${inst.name}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-800 bg-slate-950 text-xs text-rose-300 hover:bg-rose-500/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Delete
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400 shrink-0">
                          Simulated Instance
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Webhook Integration Card */}
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <h3 className="text-sm font-semibold text-slate-100">
                Webhook Trigger (Radarr / Sonarr / Overseerr / Jellyseerr)
              </h3>
              <p className="text-xs font-mono text-slate-400 truncate">
                POST {webhookUrl}
              </p>
            </div>
            <button
              type="button"
              onClick={copyWebhook}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800 text-xs font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              {copiedWebhook ? 'Copied' : 'Copy Webhook URL'}
            </button>
          </div>
        </div>
      </div>

      {/* Synced Indexers Classification Table */}
      <section
        aria-label="Indexer classification overrides"
        className="rounded-xl bg-slate-900 border border-slate-800 overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Indexer Classification (Private vs. Public)
            </h2>
            <p className="text-xs text-slate-400">
              Explicitly override whether each synced *arr indexer receives Private tracker multiplier & trust bonuses or Freeleech defaults.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSyncIndexers}
            disabled={syncingIndexers}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-indigo-500 text-white text-xs font-semibold hover:bg-indigo-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${syncingIndexers ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {syncingIndexers ? 'Syncing Indexers...' : 'Sync Indexers from *arr'}
          </button>
        </div>

        {indexers.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            No indexers synced yet. Add an *arr instance (or enable Demo Mock *arr Mode) and click "Sync Indexers from *arr".
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                <tr>
                  <th className="py-3 px-4 font-medium">Indexer</th>
                  <th className="py-3 px-4 font-medium">Instance</th>
                  <th className="py-3 px-4 font-medium">Protocol</th>
                  <th className="py-3 px-4 font-medium">*arr Auto / RSS</th>
                  <th className="py-3 px-4 font-medium">Tracker Tier</th>
                  <th className="py-3 px-4 font-medium">Freeleech Default</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {indexers.map((idx) => (
                  <tr key={idx.id} className="hover:bg-slate-800/30">
                    <td className="py-3 px-4 font-medium text-slate-100">
                      {idx.name}
                    </td>
                    <td className="py-3 px-4 text-slate-300">
                      {idx.instanceName}
                    </td>
                    <td className="py-3 px-4 font-mono uppercase text-slate-400">
                      {idx.protocol}
                    </td>
                    <td className="py-3 px-4 text-slate-400">
                      {idx.enableAutomaticSearch || idx.enableRss ? (
                        <span className="text-amber-300">
                          {idx.enableRss ? 'RSS On' : ''}
                          {idx.enableRss && idx.enableAutomaticSearch ? ' · ' : ''}
                          {idx.enableAutomaticSearch ? 'Auto On' : ''}
                        </span>
                      ) : (
                        <span className="text-emerald-400">
                          Interactive Only
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() =>
                          handleToggleIndexer(idx, {
                            isPrivate: !idx.isPrivate,
                          })
                        }
                        aria-label={`Toggle Private status for ${idx.name}`}
                        className={`px-3 py-1 rounded-md text-xs font-medium border transition-colors ${
                          idx.isPrivate
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                            : 'bg-slate-950 border-slate-700 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {idx.isPrivate ? 'Private' : 'Public'}
                      </button>
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        disabled={!idx.isPrivate}
                        onClick={() =>
                          handleToggleIndexer(idx, {
                            defaultFreeleech: !idx.defaultFreeleech,
                          })
                        }
                        aria-label={`Toggle Freeleech default for ${idx.name}`}
                        className={`px-3 py-1 rounded-md text-xs font-medium border transition-colors disabled:opacity-40 ${
                          idx.defaultFreeleech && idx.isPrivate
                            ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-200'
                            : 'bg-slate-950 border-slate-700 text-slate-400 hover:bg-slate-800'
                        }`}
                      >
                        {idx.defaultFreeleech && idx.isPrivate
                          ? 'Always FL'
                          : 'Per-Release Flag'}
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
