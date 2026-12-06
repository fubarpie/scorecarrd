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
    hint: 'Effective seeders required to reach 50% of Swarm Max Points.',
  },
  {
    key: 'privateMultiplier',
    label: 'Private Seedbox Multiplier',
    min: 1,
    max: 30,
    step: 1,
    unit: 'x',
    hint: '1 private peer equals N public peers in effective swarm.',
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
    hint: 'Ratio-economy bonus when private release is Freeleech.',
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
    unit: 'GB/h',
    hint: 'Target bitrate footprint (~7.2 GB for a 2h movie at 3.6 GB/h).',
  },
  {
    key: 'bloatToleranceGbPerHr',
    label: 'Bloat Tolerance Slope',
    min: 4,
    max: 30,
    step: 1,
    unit: 'GB/h',
    hint: 'Soft rational decay slope above the sweet spot.',
  },
  {
    key: 'minQualityGbPerHr',
    label: 'Starvation Quality Floor',
    min: 0.5,
    max: 3.0,
    step: 0.05,
    unit: 'GB/h',
    hint: 'Codec-adjusted x264 floor before starvation penalty triggers.',
  },
  {
    key: 'hevcEfficiencyMult',
    label: 'HEVC / AV1 Efficiency Mult',
    min: 1.0,
    max: 2.0,
    step: 0.05,
    unit: 'x',
    hint: 'Visual density credit awarded to HEVC/x265 and AV1 encodes.',
  },
  {
    key: 'bonus2160p',
    label: '2160p (4K) Uplift Bonus',
    min: 0,
    max: 35,
    step: 1,
    unit: 'pts',
    hint: 'Modest bonus so compact 4K beats 1080p while bloated 4K yields.',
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

  const [customTitle, setCustomTitle] = useState(
    'Dune.Part.Two.2024.2160p.WEB-DL.x265-CUSTOM'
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
    () =>
      evaluateBatch(combinedCandidates, draftWeights, activeScenario.target),
    [combinedCandidates, draftWeights, activeScenario.target]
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
      title: customTitle.trim() || `${activeScenario.target.title}.Release`,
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
    <div className="rounded-[3px] bg-[#202020] border border-[#323232] overflow-hidden">
      <div className="px-4 py-2.5 bg-[#262626] border-b border-[#323232]">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#d4d4d4]">
          {title}
        </h3>
      </div>
      <div className="p-4 space-y-4">
        {specs.map((spec) => {
          const val = Number(draftWeights[spec.key]);
          const sliderId = `slider-${spec.key}`;
          const numId = `num-${spec.key}`;
          return (
            <div key={spec.key} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor={sliderId}
                  className="text-xs font-medium text-[#e0e0e0]"
                >
                  {spec.label}
                </label>
                <div className="flex items-center gap-1.5 shrink-0">
                  <input
                    id={numId}
                    type="number"
                    aria-label={`${spec.label} numeric value`}
                    min={spec.min}
                    max={spec.max}
                    step={spec.step}
                    value={val}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      if (Number.isFinite(next)) {
                        const clamped = Math.min(
                          spec.max,
                          Math.max(spec.min, next)
                        );
                        updateField(
                          spec.key,
                          clamped as UtilityWeights[typeof spec.key]
                        );
                      }
                    }}
                    className="w-16 rounded-[2px] bg-[#151515] border border-[#383838] px-1.5 py-0.5 text-right font-mono tabular-nums text-xs text-[#35c5f4] focus:outline-none focus:border-[#35c5f4]"
                  />
                  {spec.unit && (
                    <span className="font-mono text-[11px] text-[#888888] w-9">
                      {spec.unit}
                    </span>
                  )}
                </div>
              </div>
              <input
                id={sliderId}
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
                className="arr-slider w-full"
              />
              <p className="text-[11px] text-[#8a8a8a] leading-snug">
                {spec.hint}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Quality Profile Preset & Sync Toolbar */}
      <div className="rounded-[3px] bg-[#202020] border border-[#323232] overflow-hidden">
        <div className="px-4 py-3 bg-[#262626] flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-[#9a9a9a] mr-1">
              Profiles:
            </span>
            {UTILITY_PRESETS.map((preset) => {
              const isCurrent =
                JSON.stringify(preset.weights) === JSON.stringify(draftWeights);
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onChangeDraft({ ...preset.weights })}
                  title={preset.description}
                  className={`px-3 py-1.5 rounded-[3px] text-xs font-medium border transition-colors whitespace-nowrap ${
                    isCurrent
                      ? 'bg-[#1a2b32] border-[#35c5f4] text-[#35c5f4]'
                      : 'bg-[#1a1a1a] border-[#3a3a3a] text-[#d4d4d4] hover:bg-[#2d2d2d]'
                  }`}
                >
                  {preset.name}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {hasUnsavedChanges ? (
              <span className="font-mono text-xs text-[#ffc230]">
                Unsaved edits
              </span>
            ) : (
              <span className="font-mono text-xs text-[#8a8a8a]">
                Synced with SQLite
              </span>
            )}
            <button
              type="button"
              onClick={() => onChangeDraft({ ...DEFAULT_WEIGHTS })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[3px] border border-[#3a3a3a] bg-[#1a1a1a] text-xs font-medium text-[#d4d4d4] hover:bg-[#2c2c2c] transition-colors whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset Defaults
            </button>
            <button
              type="button"
              onClick={() => onSaveWeights(draftWeights)}
              disabled={saving || !hasUnsavedChanges}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[3px] text-xs font-semibold bg-[#27c24c] text-[#111111] hover:bg-[#34d45a] disabled:opacity-45 transition-colors whitespace-nowrap"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              {saving ? 'Saving...' : 'Save & Apply'}
            </button>
          </div>
        </div>
      </div>

      {/* Main 2-Column Profile Settings + Curves/Sandbox */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Column: Precision Settings */}
        <div className="lg:col-span-5 xl:col-span-4 space-y-4">
          {renderSliderGroup('Swarm & Tracker Trust', SWARM_SLIDERS)}
          {renderSliderGroup('Goldilocks Bitrate & Resolution', SIZE_SLIDERS)}

          <div className="rounded-[3px] bg-[#202020] border border-[#323232] overflow-hidden">
            <div className="px-4 py-2.5 bg-[#262626] border-b border-[#323232]">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#d4d4d4]">
                Resolution Gates
              </h3>
            </div>
            <div className="p-4 space-y-3">
              <label className="flex items-start gap-2.5 text-xs text-[#d4d4d4] cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftWeights.rejectBelow1080p}
                  onChange={(e) =>
                    updateField('rejectBelow1080p', e.target.checked)
                  }
                  className="mt-0.5 accent-[#35c5f4]"
                />
                <span>
                  <span className="font-medium text-[#f0f0f0]">
                    Reject Below 1080p
                  </span>
                  <span className="block text-[11px] text-[#8a8a8a]">
                    Hard-reject 720p and SD releases when HD is expected.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 text-xs text-[#d4d4d4] cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftWeights.allow720pFallback}
                  onChange={(e) =>
                    updateField('allow720pFallback', e.target.checked)
                  }
                  className="mt-0.5 accent-[#35c5f4]"
                />
                <span>
                  <span className="font-medium text-[#f0f0f0]">
                    Allow 720p Emergency Fallback (-45 pts)
                  </span>
                  <span className="block text-[11px] text-[#8a8a8a]">
                    Permits 720p with a -45 penalty only when zero eligible 1080p+ torrents exist.
                  </span>
                </span>
              </label>
            </div>
          </div>
        </div>

        {/* Right Column: Live Dual Engineering Plots + Sandbox Matrix */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-4">
          <UtilityCharts weights={draftWeights} />

          <section
            aria-label="Interactive Sandbox Arena"
            className="rounded-[3px] bg-[#202020] border border-[#323232] overflow-hidden"
          >
            <div className="px-4 py-2.5 bg-[#262626] border-b border-[#323232] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-semibold text-[#f0f0f0]">
                  Sandbox Evaluation Matrix
                </h2>
                <p className="text-[11px] text-[#9a9a9a]">
                  {activeScenario.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCustomForm((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[3px] border border-[#3a3a3a] bg-[#1a1a1a] text-xs font-medium text-[#e0e0e0] hover:bg-[#2d2d2d] transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add Custom Release
              </button>
            </div>

            {/* Scenario Tabs */}
            <div className="px-4 py-2 border-b border-[#323232] flex flex-wrap items-center gap-1.5 bg-[#1b1b1b]">
              {SANDBOX_SCENARIOS.map((sc) => {
                const active = sc.id === activeScenario.id;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => setSelectedScenarioId(sc.id)}
                    className={`px-2.5 py-1 rounded-[2px] text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#1a2b32] text-[#35c5f4] border border-[#35c5f4]/60'
                        : 'text-[#b5b5b5] hover:bg-[#292929] border border-transparent'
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
                className="p-4 border-b border-[#323232] bg-[#181818] grid grid-cols-1 sm:grid-cols-3 gap-3"
              >
                <div className="sm:col-span-2">
                  <label
                    htmlFor="custom-title"
                    className="block text-[11px] text-[#9a9a9a] mb-1"
                  >
                    Release Title
                  </label>
                  <input
                    id="custom-title"
                    type="text"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    className="w-full rounded-[2px] bg-[#121212] border border-[#3a3a3a] px-2.5 py-1.5 text-xs font-mono text-[#f0f0f0]"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="custom-indexer"
                    className="block text-[11px] text-[#9a9a9a] mb-1"
                  >
                    Indexer
                  </label>
                  <input
                    id="custom-indexer"
                    type="text"
                    value={customIndexer}
                    onChange={(e) => setCustomIndexer(e.target.value)}
                    className="w-full rounded-[2px] bg-[#121212] border border-[#3a3a3a] px-2.5 py-1.5 text-xs text-[#f0f0f0]"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="custom-size"
                    className="block text-[11px] text-[#9a9a9a] mb-1"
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
                    className="w-full rounded-[2px] bg-[#121212] border border-[#3a3a3a] px-2.5 py-1.5 text-xs font-mono text-[#f0f0f0]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="custom-seeders"
                    className="block text-[11px] text-[#9a9a9a] mb-1"
                  >
                    Seeders
                  </label>
                  <input
                    id="custom-seeders"
                    type="number"
                    min="0"
                    value={customSeeders}
                    onChange={(e) => setCustomSeeders(Number(e.target.value))}
                    className="w-full rounded-[2px] bg-[#121212] border border-[#3a3a3a] px-2.5 py-1.5 text-xs font-mono text-[#f0f0f0]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="custom-cf"
                    className="block text-[11px] text-[#9a9a9a] mb-1"
                  >
                    *arr CF Score
                  </label>
                  <input
                    id="custom-cf"
                    type="number"
                    value={customCf}
                    onChange={(e) => setCustomCf(Number(e.target.value))}
                    className="w-full rounded-[2px] bg-[#121212] border border-[#3a3a3a] px-2.5 py-1.5 text-xs font-mono text-[#f0f0f0]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="custom-res"
                    className="block text-[11px] text-[#9a9a9a] mb-1"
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
                    className="w-full rounded-[2px] bg-[#121212] border border-[#3a3a3a] px-2.5 py-1.5 text-xs text-[#f0f0f0]"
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
                    className="block text-[11px] text-[#9a9a9a] mb-1"
                  >
                    Codec
                  </label>
                  <select
                    id="custom-codec"
                    value={customCodec}
                    onChange={(e) =>
                      setCustomCodec(e.target.value as VideoCodec)
                    }
                    className="w-full rounded-[2px] bg-[#121212] border border-[#3a3a3a] px-2.5 py-1.5 text-xs text-[#f0f0f0]"
                  >
                    <option value="hevc">HEVC / x265</option>
                    <option value="av1">AV1</option>
                    <option value="x264">x264 / AVC</option>
                  </select>
                </div>
                <div className="flex items-center gap-4 pt-4">
                  <label className="inline-flex items-center gap-1.5 text-xs text-[#d4d4d4] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={customPrivate}
                      onChange={(e) => setCustomPrivate(e.target.checked)}
                      className="accent-[#35c5f4]"
                    />
                    Private
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs text-[#d4d4d4] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={customFreeleech}
                      onChange={(e) => setCustomFreeleech(e.target.checked)}
                      className="accent-[#35c5f4]"
                    />
                    Freeleech
                  </label>
                </div>
                <div className="sm:col-span-3 flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowCustomForm(false)}
                    className="px-3 py-1.5 rounded-[3px] text-xs text-[#cccccc] hover:bg-[#2a2a2a]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 rounded-[3px] text-xs font-semibold bg-[#35c5f4] text-[#111111] hover:bg-[#5cd0f7]"
                  >
                    Add to Scenario
                  </button>
                </div>
              </form>
            )}

            {/* Dense Ranked Sandbox Matrix */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px] border-collapse">
                <thead className="bg-[#1b1b1b] border-b border-[#323232] text-[#9a9a9a]">
                  <tr>
                    <th className="py-2 pl-3 pr-1.5 font-medium w-6">#</th>
                    <th className="py-2 px-1.5 font-medium">Release</th>
                    <th className="py-2 px-1.5 font-medium text-right">Size</th>
                    <th className="py-2 px-1.5 font-medium text-right">Seeds</th>
                    <th className="py-2 px-1.5 font-medium text-right">CF</th>
                    <th className="py-2 px-1.5 font-medium text-right">Swarm</th>
                    <th className="py-2 px-1.5 font-medium text-right">Trk</th>
                    <th className="py-2 px-1.5 font-medium text-right">SizeSc</th>
                    <th className="py-2 px-1.5 font-medium text-right">Res</th>
                    <th className="py-2 pl-1.5 pr-3 font-medium text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2b2b2b]">
                  {rankedResults.map((res, idx) => {
                    const isWinner =
                      idx === 0 && res.eligible && res.meetsGrabThreshold;
                    const isCustom = res.candidate.id.startsWith('custom-');
                    return (
                      <tr
                        key={res.candidate.id}
                        className={
                          isWinner
                            ? 'bg-[#1a2b20]/65'
                            : 'hover:bg-[#262626]'
                        }
                      >
                        <td className="py-2.5 pl-3 pr-1.5 font-mono tabular-nums text-[#8a8a8a] align-top">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-1.5 max-w-[205px]">
                          <div className="flex items-center gap-1.5">
                            {isWinner && (
                              <span className="font-mono text-[10px] font-bold uppercase text-[#27c24c] shrink-0">
                                [WIN]
                              </span>
                            )}
                            <span className="font-mono text-[11px] text-[#f0f0f0] truncate">
                              {res.candidate.title}
                            </span>
                            {isCustom && (
                              <button
                                type="button"
                                onClick={() =>
                                  removeCustomCandidate(res.candidate.id)
                                }
                                aria-label={`Remove custom torrent ${res.candidate.title}`}
                                className="p-0.5 text-[#8a8a8a] hover:text-[#f05050] shrink-0"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                          <div className="text-[11px] text-[#9a9a9a] mt-0.5 truncate">
                            {res.candidate.indexer} ·{' '}
                            {res.candidate.isPrivate ? 'Priv' : 'Pub'}
                            {res.candidate.freeleech ? ' · FL' : ''} ·{' '}
                            {res.candidate.resolution}p{' '}
                            {res.candidate.codec.toUpperCase()} ·{' '}
                            {res.breakdown.gbPerHr.toFixed(2)} GB/h
                          </div>
                          {!res.eligible && res.rejectReason && (
                            <div className="text-[11px] text-[#f05050] mt-0.5 whitespace-normal break-words">
                              {res.rejectReason}
                            </div>
                          )}
                          {res.eligible && !res.meetsGrabThreshold && (
                            <div className="text-[11px] text-[#ffc230] mt-0.5">
                              Below minGrabScore ({draftWeights.minGrabScore})
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-1.5 text-right font-mono tabular-nums text-[#cccccc] whitespace-nowrap">
                          {res.candidate.sizeGb.toFixed(1)}G
                        </td>
                        <td className="py-2.5 px-1.5 text-right font-mono tabular-nums text-[#cccccc]">
                          {res.candidate.seeders}
                        </td>
                        <td className="py-2.5 px-1.5 text-right font-mono tabular-nums text-[#9a9a9a]">
                          {res.candidate.customFormatScore ?? 0}
                        </td>
                        <td className="py-2.5 px-1.5 text-right font-mono tabular-nums text-[#cccccc]">
                          {res.eligible ? res.breakdown.swarmScore.toFixed(1) : '—'}
                        </td>
                        <td className="py-2.5 px-1.5 text-right font-mono tabular-nums text-[#cccccc]">
                          {res.eligible ? res.breakdown.trackerScore.toFixed(1) : '—'}
                        </td>
                        <td className="py-2.5 px-1.5 text-right font-mono tabular-nums text-[#cccccc]">
                          {res.eligible ? res.breakdown.sizeScore.toFixed(1) : '—'}
                        </td>
                        <td className="py-2.5 px-1.5 text-right font-mono tabular-nums text-[#cccccc]">
                          {res.eligible ? res.breakdown.resScore.toFixed(1) : '—'}
                        </td>
                        <td className="py-2.5 pl-1.5 pr-3 text-right font-mono tabular-nums font-bold whitespace-nowrap">
                          {res.eligible ? (
                            <span
                              className={
                                isWinner ? 'text-[#27c24c]' : 'text-[#f0f0f0]'
                              }
                            >
                              {res.totalScore.toFixed(1)}
                            </span>
                          ) : (
                            <span className="text-[#f05050] font-medium">
                              Rej
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
