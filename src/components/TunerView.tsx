import { useMemo, useState } from 'react';
import { Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import {
  DEFAULT_WEIGHTS,
  SANDBOX_SCENARIOS,
  UTILITY_PRESETS,
  evaluateBatch,
  type ReleaseCandidate,
  type ReleaseResolution,
  type UtilityWeights,
  type VideoCodec,
} from '../shared/scoringEngine';
import { UtilityCharts } from './UtilityCharts';

interface TunerViewProps {
  savedWeights: UtilityWeights;
  draftWeights: UtilityWeights;
  onChangeDraft: (next: UtilityWeights) => void;
  onSaveWeights: (weights: UtilityWeights) => Promise<void>;
  saving: boolean;
}

interface SliderSpec {
  key: keyof UtilityWeights;
  label: string;
  min: number;
  max: number;
  step: number;
  unit?: string;
  hint: string;
}

const SWARM_SLIDERS: SliderSpec[] = [
  {
    key: 'swarmWeight',
    label: 'Swarm Max Points',
    min: 10,
    max: 70,
    step: 1,
    unit: 'pts',
    hint: 'Maximum utility points contributed by swarm velocity.',
  },
  {
    key: 'halfSatSeeders',
    label: 'K50 Half-Saturation Seeders',
    min: 5,
    max: 80,
    step: 1,
    hint: 'Effective seeders required to achieve 50% of Swarm Max Points.',
  },
  {
    key: 'privateMultiplier',
    label: 'Private Seedbox Multiplier',
    min: 1,
    max: 30,
    step: 1,
    unit: 'x',
    hint: '1 private tracker peer equals N public peers in effective swarm.',
  },
  {
    key: 'privateTrustBonus',
    label: 'Private Trust Bonus',
    min: 0,
    max: 30,
    step: 1,
    unit: 'pts',
    hint: 'Flat curation and reliability bonus for private trackers.',
  },
  {
    key: 'freeleechBonus',
    label: 'Freeleech Bonus',
    min: 0,
    max: 20,
    step: 1,
    unit: 'pts',
    hint: 'Ratio-economy bonus when private tracker release is Freeleech.',
  },
  {
    key: 'minPublicSeeders',
    label: 'Min Public Seeders Floor',
    min: 1,
    max: 25,
    step: 1,
    hint: 'Public torrents below this seeder count are rejected.',
  },
];

const SIZE_SLIDERS: SliderSpec[] = [
  {
    key: 'sizeWeight',
    label: 'Size Max Points',
    min: 10,
    max: 65,
    step: 1,
    unit: 'pts',
    hint: 'Maximum footprint score when GB/hr is at or below sweet spot.',
  },
  {
    key: 'sweetSpotGbPerHr',
    label: 'Sweet Spot Bitrate',
    min: 1.5,
    max: 10.0,
    step: 0.1,
    unit: 'GB/hr',
    hint: 'Target bitrate footprint (~7.2 GB for a 2h movie at 3.6 GB/hr).',
  },
  {
    key: 'bloatToleranceGbPerHr',
    label: 'Bloat Tolerance Slope',
    min: 4,
    max: 30,
    step: 1,
    unit: 'GB/hr',
    hint: 'Soft rational decay tolerance above the sweet spot (higher = gentler decay).',
  },
  {
    key: 'minQualityGbPerHr',
    label: 'Min Quality Starvation Floor',
    min: 0.5,
    max: 3.0,
    step: 0.05,
    unit: 'GB/hr',
    hint: 'Codec-adjusted x264-equivalent floor before starvation penalty triggers.',
  },
  {
    key: 'hevcEfficiencyMult',
    label: 'HEVC / AV1 Efficiency Mult',
    min: 1.0,
    max: 2.0,
    step: 0.05,
    unit: 'x',
    hint: 'Visual density multiplier awarded to HEVC/x265 and AV1 encodes.',
  },
  {
    key: 'bonus2160p',
    label: '2160p (4K) Uplift Bonus',
    min: 0,
    max: 35,
    step: 1,
    unit: 'pts',
    hint: 'Modest bonus so compact 4K beats 1080p while bloated 4K still yields.',
  },
  {
    key: 'minGrabScore',
    label: 'Daemon Min Grab Score',
    min: 0,
    max: 80,
    step: 1,
    unit: 'pts',
    hint: 'Minimum total utility score required for automatic grabbing.',
  },
];

export function TunerView({
  savedWeights,
  draftWeights,
  onChangeDraft,
  onSaveWeights,
  saving,
}: TunerViewProps) {
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>(
    SANDBOX_SCENARIOS[0].id
  );
  const [customCandidates, setCustomCandidates] = useState<
    Record<string, ReleaseCandidate[]>
  >({});
  const [showCustomForm, setShowCustomForm] = useState(false);

  const activeScenario = useMemo(
    () =>
      SANDBOX_SCENARIOS.find((s) => s.id === selectedScenarioId) ||
      SANDBOX_SCENARIOS[0],
    [selectedScenarioId]
  );

  // Custom torrent form state
  const [customTitle, setCustomTitle] = useState(
    'Custom.Release.2024.2160p.WEB-DL.x265-GRP'
  );
  const [customIndexer, setCustomIndexer] = useState('Aither');
  const [customSizeGb, setCustomSizeGb] = useState(11.5);
  const [customSeeders, setCustomSeeders] = useState(18);
  const [customPrivate, setCustomPrivate] = useState(true);
  const [customFreeleech, setCustomFreeleech] = useState(true);
  const [customResolution, setCustomResolution] =
    useState<ReleaseResolution>(2160);
  const [customCodec, setCustomCodec] = useState<VideoCodec>('hevc');
  const [customCf, setCustomCf] = useState(1250);

  const hasUnsavedChanges =
    JSON.stringify(savedWeights) !== JSON.stringify(draftWeights);

  const combinedCandidates = useMemo(() => {
    const added = customCandidates[activeScenario.id] || [];
    return [...activeScenario.candidates, ...added];
  }, [activeScenario, customCandidates]);

  const rankedResults = useMemo(
    () => evaluateBatch(combinedCandidates, draftWeights),
    [combinedCandidates, draftWeights]
  );

  const updateField = <K extends keyof UtilityWeights>(
    key: K,
    value: UtilityWeights[K]
  ) => {
    onChangeDraft({ ...draftWeights, [key]: value });
  };

  const handleAddCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const newCandidate: ReleaseCandidate = {
      id: `custom-${Date.now()}`,
      title: customTitle.trim() || 'Custom.Test.Release',
      indexer: customIndexer.trim() || 'CustomIndexer',
      protocol: 'torrent',
      sizeGb: Math.max(0.2, Number(customSizeGb) || 1),
      runtimeMin: activeScenario.runtimeMin,
      seeders: Math.max(0, Math.round(Number(customSeeders) || 0)),
      isPrivate: customPrivate,
      freeleech: customFreeleech,
      resolution: customResolution,
      codec: customCodec,
      customFormatScore: Number(customCf) || 0,
    };
    setCustomCandidates((prev) => ({
      ...prev,
      [activeScenario.id]: [...(prev[activeScenario.id] || []), newCandidate],
    }));
    setShowCustomForm(false);
  };

  const removeCustomCandidate = (id: string) => {
    setCustomCandidates((prev) => ({
      ...prev,
      [activeScenario.id]: (prev[activeScenario.id] || []).filter(
        (c) => c.id !== id
      ),
    }));
  };

  const renderSliderGroup = (title: string, specs: SliderSpec[]) => (
    <div className="space-y-4">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
        {title}
      </h3>
      <div className="space-y-3.5">
        {specs.map((spec) => {
          const val = Number(draftWeights[spec.key]);
          const inputId = `slider-${spec.key}`;
          return (
            <div key={spec.key} className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor={inputId}
                  className="text-xs font-medium text-slate-200"
                >
                  {spec.label}
                </label>
                <span className="font-mono tabular-nums text-xs font-semibold text-emerald-400">
                  {spec.step < 1 ? val.toFixed(2) : val}
                  {spec.unit ? ` ${spec.unit}` : ''}
                </span>
              </div>
              <input
                id={inputId}
                type="range"
                min={spec.min}
                max={spec.max}
                step={spec.step}
                value={val}
                onChange={(e) =>
                  updateField(
                    spec.key,
                    Number(e.target.value) as UtilityWeights[typeof spec.key]
                  )
                }
                className="scorecarrd-slider w-full"
              />
              <p className="text-[11px] text-slate-400 leading-snug">
                {spec.hint}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Presets & Save Bar */}
      <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="text-xs font-medium text-slate-400">
            Utility Engine Profile Presets
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {UTILITY_PRESETS.map((preset) => {
              const isCurrent =
                JSON.stringify(preset.weights) === JSON.stringify(draftWeights);
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onChangeDraft({ ...preset.weights })}
                  title={preset.description}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                    isCurrent
                      ? 'bg-indigo-500/20 border-indigo-500/50 text-indigo-200'
                      : 'bg-slate-950 border-slate-800 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {preset.name}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {hasUnsavedChanges ? (
            <span className="text-xs font-medium text-amber-300">
              Unsaved slider adjustments
            </span>
          ) : (
            <span className="text-xs text-slate-400">
              Daemon synced with SQLite weights
            </span>
          )}
          <button
            type="button"
            onClick={() => onChangeDraft({ ...DEFAULT_WEIGHTS })}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-800 bg-slate-950 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset Defaults
          </button>
          <button
            type="button"
            onClick={() => onSaveWeights(draftWeights)}
            disabled={saving || !hasUnsavedChanges}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-45 transition-colors whitespace-nowrap"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            {saving ? 'Saving...' : 'Save & Apply to Daemon'}
          </button>
        </div>
      </div>

      {/* Main 2-Column Tuner + Arena */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column: Sliders */}
        <div className="lg:col-span-5 rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-6">
          {renderSliderGroup('Swarm & Tracker Trust', SWARM_SLIDERS)}

          <div className="border-t border-slate-800 pt-5">
            {renderSliderGroup('Goldilocks Bitrate & Resolution', SIZE_SLIDERS)}
          </div>

          <div className="border-t border-slate-800 pt-4 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Resolution Eligibility Gates
            </h3>
            <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={draftWeights.rejectBelow1080p}
                onChange={(e) =>
                  updateField('rejectBelow1080p', e.target.checked)
                }
                className="mt-0.5 accent-emerald-500"
              />
              <span>
                <span className="font-medium text-slate-200">
                  Reject Below 1080p
                </span>
                <span className="block text-[11px] text-slate-400">
                  Hard-reject 720p and SD releases when HD is expected.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={draftWeights.allow720pFallback}
                onChange={(e) =>
                  updateField('allow720pFallback', e.target.checked)
                }
                className="mt-0.5 accent-emerald-500"
              />
              <span>
                <span className="font-medium text-slate-200">
                  Allow 720p Emergency Fallback (-45 pts)
                </span>
                <span className="block text-[11px] text-slate-400">
                  Only permits 720p with a -45 penalty when zero eligible 1080p+ torrents exist.
                </span>
              </span>
            </label>
          </div>
        </div>

        {/* Right Column: Live Dual SVG Curves + Sandbox Arena */}
        <div className="lg:col-span-7 space-y-5">
          <UtilityCharts weights={draftWeights} />

          <section
            aria-label="Interactive Sandbox Arena"
            className="rounded-xl bg-slate-900 border border-slate-800"
          >
            <div className="p-4 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-100">
                  Sandbox Arena
                </h2>
                <p className="text-xs text-slate-400">
                  {activeScenario.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCustomForm((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add Custom Torrent
              </button>
            </div>

            {/* Scenario Tabs */}
            <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center gap-2 bg-slate-950/50">
              {SANDBOX_SCENARIOS.map((sc) => {
                const active = sc.id === activeScenario.id;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => setSelectedScenarioId(sc.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : 'text-slate-300 hover:bg-slate-800 border border-transparent'
                    }`}
                  >
                    {sc.name}
                  </button>
                );
              })}
            </div>

            {showCustomForm && (
              <form
                onSubmit={handleAddCustom}
                className="p-4 border-b border-slate-800 bg-slate-950/70 grid grid-cols-1 sm:grid-cols-3 gap-3"
              >
                <div className="sm:col-span-2">
                  <label
                    htmlFor="custom-title"
                    className="block text-[11px] text-slate-400 mb-1"
                  >
                    Release Title
                  </label>
                  <input
                    id="custom-title"
                    type="text"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    className="w-full rounded-lg bg-slate-900 border border-slate-800 px-3 py-1.5 text-xs font-mono text-slate-100"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="custom-indexer"
                    className="block text-[11px] text-slate-400 mb-1"
                  >
                    Indexer
                  </label>
                  <input
                    id="custom-indexer"
                    type="text"
                    value={customIndexer}
                    onChange={(e) => setCustomIndexer(e.target.value)}
                    className="w-full rounded-lg bg-slate-900 border border-slate-800 px-3 py-1.5 text-xs text-slate-100"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="custom-size"
                    className="block text-[11px] text-slate-400 mb-1"
                  >
                    Size (GB)
                  </label>
                  <input
                    id="custom-size"
                    type="number"
                    step="0.1"
                    min="0.2"
                    value={customSizeGb}
                    onChange={(e) => setCustomSizeGb(Number(e.target.value))}
                    className="w-full rounded-lg bg-slate-900 border border-slate-800 px-3 py-1.5 text-xs font-mono text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="custom-seeders"
                    className="block text-[11px] text-slate-400 mb-1"
                  >
                    Seeders
                  </label>
                  <input
                    id="custom-seeders"
                    type="number"
                    min="0"
                    value={customSeeders}
                    onChange={(e) => setCustomSeeders(Number(e.target.value))}
                    className="w-full rounded-lg bg-slate-900 border border-slate-800 px-3 py-1.5 text-xs font-mono text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="custom-cf"
                    className="block text-[11px] text-slate-400 mb-1"
                  >
                    *arr CF Score
                  </label>
                  <input
                    id="custom-cf"
                    type="number"
                    value={customCf}
                    onChange={(e) => setCustomCf(Number(e.target.value))}
                    className="w-full rounded-lg bg-slate-900 border border-slate-800 px-3 py-1.5 text-xs font-mono text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="custom-res"
                    className="block text-[11px] text-slate-400 mb-1"
                  >
                    Resolution
                  </label>
                  <select
                    id="custom-res"
                    value={customResolution}
                    onChange={(e) =>
                      setCustomResolution(
                        Number(e.target.value) as ReleaseResolution
                      )
                    }
                    className="w-full rounded-lg bg-slate-900 border border-slate-800 px-3 py-1.5 text-xs text-slate-100"
                  >
                    <option value={2160}>2160p (4K)</option>
                    <option value={1080}>1080p</option>
                    <option value={720}>720p</option>
                    <option value={480}>480p</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="custom-codec"
                    className="block text-[11px] text-slate-400 mb-1"
                  >
                    Codec
                  </label>
                  <select
                    id="custom-codec"
                    value={customCodec}
                    onChange={(e) =>
                      setCustomCodec(e.target.value as VideoCodec)
                    }
                    className="w-full rounded-lg bg-slate-900 border border-slate-800 px-3 py-1.5 text-xs text-slate-100"
                  >
                    <option value="hevc">HEVC / x265</option>
                    <option value="av1">AV1</option>
                    <option value="x264">x264 / AVC</option>
                  </select>
                </div>
                <div className="flex items-center gap-4 pt-4">
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={customPrivate}
                      onChange={(e) => setCustomPrivate(e.target.checked)}
                      className="accent-emerald-500"
                    />
                    Private
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={customFreeleech}
                      onChange={(e) => setCustomFreeleech(e.target.checked)}
                      className="accent-emerald-500"
                    />
                    Freeleech
                  </label>
                </div>
                <div className="sm:col-span-3 flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowCustomForm(false)}
                    className="px-3 py-1.5 rounded-lg text-xs text-slate-300 hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                  >
                    Add to Scenario
                  </button>
                </div>
              </form>
            )}

            {/* Ranked Sandbox Candidates */}
            <div className="divide-y divide-slate-800">
              {rankedResults.map((res, idx) => {
                const isWinner =
                  idx === 0 && res.eligible && res.meetsGrabThreshold;
                const isCustom = res.candidate.id.startsWith('custom-');
                return (
                  <div
                    key={res.candidate.id}
                    className={`p-4 transition-colors ${
                      isWinner ? 'bg-emerald-500/5' : ''
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono tabular-nums font-bold text-slate-400">
                            #{idx + 1}
                          </span>
                          {isWinner && (
                            <span className="text-emerald-400 font-semibold">
                              Daemon Winner
                            </span>
                          )}
                          {!res.eligible && (
                            <span className="text-rose-400 font-medium">
                              {res.rejectReason}
                            </span>
                          )}
                          {res.eligible && !res.meetsGrabThreshold && (
                            <span className="text-amber-400 font-medium">
                              Below minGrabScore ({draftWeights.minGrabScore})
                            </span>
                          )}
                        </div>

                        <div className="font-mono text-xs text-slate-100 break-all">
                          {res.candidate.title}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                          <span className="text-slate-300">
                            {res.candidate.indexer}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {res.candidate.isPrivate ? 'Private' : 'Public'}
                            {res.candidate.freeleech ? ' · Freeleech' : ''}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {res.candidate.resolution}p {res.candidate.codec.toUpperCase()}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {res.candidate.sizeGb.toFixed(1)} GB ({res.breakdown.gbPerHr.toFixed(2)} GB/hr)
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {res.candidate.seeders} seeders
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            Native CF: {res.candidate.customFormatScore ?? 0}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-4 shrink-0">
                        {res.eligible ? (
                          <div className="flex items-center gap-3 font-mono tabular-nums text-xs">
                            <div className="text-right">
                              <div className="text-[10px] text-slate-500">Swarm</div>
                              <div className="text-slate-200">
                                {res.breakdown.swarmScore.toFixed(1)}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="text-[10px] text-slate-500">Trk</div>
                              <div className="text-slate-200">
                                {res.breakdown.trackerScore.toFixed(1)}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="text-[10px] text-slate-500">Size</div>
                              <div className="text-slate-200">
                                {res.breakdown.sizeScore.toFixed(1)}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="text-[10px] text-slate-500">Res</div>
                              <div className="text-slate-200">
                                {res.breakdown.resScore.toFixed(1)}
                              </div>
                            </div>
                            <div className="text-right pl-2 border-l border-slate-800">
                              <div className="text-[10px] text-slate-500">Total</div>
                              <div
                                className={`text-sm font-bold ${
                                  isWinner
                                    ? 'text-emerald-400'
                                    : 'text-slate-100'
                                }`}
                              >
                                {res.totalScore.toFixed(1)}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <span className="font-mono text-xs text-rose-400">
                            Excluded
                          </span>
                        )}

                        {isCustom && (
                          <button
                            type="button"
                            onClick={() =>
                              removeCustomCandidate(res.candidate.id)
                            }
                            aria-label={`Remove custom torrent ${res.candidate.title}`}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
