import { evaluateRelease, type UtilityWeights } from '../shared/scoringEngine';

interface UtilityChartsProps {
  weights: UtilityWeights;
}

export function UtilityCharts({ weights }: UtilityChartsProps) {
  const swarmW = 460;
  const swarmH = 185;
  const padL = 38;
  const padR = 14;
  const padT = 16;
  const padB = 28;
  const plotW = swarmW - padL - padR;
  const plotH = swarmH - padT - padB;

  const maxSeeders = 80;
  const maxSwarmY = Math.max(weights.swarmWeight + 5, 45);

  const swarmX = (s: number) => padL + (s / maxSeeders) * plotW;
  const swarmY = (score: number) =>
    padT + plotH - (Math.max(0, Math.min(score, maxSwarmY)) / maxSwarmY) * plotH;

  const privatePoints: string[] = [];
  const publicPoints: string[] = [];

  for (let s = 1; s <= maxSeeders; s += 1) {
    const privEff = s * weights.privateMultiplier;
    const privScore =
      weights.swarmWeight *
      (privEff / (privEff + Math.max(weights.halfSatSeeders, 1)));
    privatePoints.push(
      `${s === 1 ? 'M' : 'L'}${swarmX(s).toFixed(1)},${swarmY(privScore).toFixed(1)}`
    );

    if (s >= weights.minPublicSeeders) {
      const pubScore =
        weights.swarmWeight *
        (s / (s + Math.max(weights.halfSatSeeders, 1)));
      publicPoints.push(
        `${publicPoints.length === 0 ? 'M' : 'L'}${swarmX(s).toFixed(1)},${swarmY(pubScore).toFixed(1)}`
      );
    }
  }

  const k50PublicX = swarmX(Math.min(weights.halfSatSeeders, maxSeeders));
  const halfScoreY = swarmY(weights.swarmWeight * 0.5);

  const sizeW = 460;
  const sizeH = 185;
  const maxGbHr = 24;
  const minSizeY = -30;
  const maxSizeY = Math.max(weights.sizeWeight + 8, 45);

  const sizeX = (g: number) => padL + (g / maxGbHr) * plotW;
  const sizeY = (score: number) => {
    const clamped = Math.max(minSizeY, Math.min(score, maxSizeY));
    return (
      padT +
      plotH -
      ((clamped - minSizeY) / (maxSizeY - minSizeY)) * plotH
    );
  };

  const hevcPoints: string[] = [];
  const x264Points: string[] = [];

  for (let i = 0; i <= 96; i += 1) {
    const gbHr = 0.4 + (i / 96) * (maxGbHr - 0.4);
    const hevcRes = evaluateRelease(
      {
        id: 'curve-hevc',
        title: 'Curve',
        indexer: 'Curve',
        protocol: 'torrent',
        sizeGb: gbHr * 2,
        runtimeMin: 120,
        seeders: 25,
        isPrivate: true,
        freeleech: false,
        resolution: 1080,
        codec: 'hevc',
      },
      weights
    );
    const x264Res = evaluateRelease(
      {
        id: 'curve-x264',
        title: 'Curve',
        indexer: 'Curve',
        protocol: 'torrent',
        sizeGb: gbHr * 2,
        runtimeMin: 120,
        seeders: 25,
        isPrivate: true,
        freeleech: false,
        resolution: 1080,
        codec: 'x264',
      },
      weights
    );

    hevcPoints.push(
      `${i === 0 ? 'M' : 'L'}${sizeX(gbHr).toFixed(1)},${sizeY(hevcRes.breakdown.sizeScore).toFixed(1)}`
    );
    x264Points.push(
      `${i === 0 ? 'M' : 'L'}${sizeX(gbHr).toFixed(1)},${sizeY(x264Res.breakdown.sizeScore).toFixed(1)}`
    );
  }

  const sweetX = sizeX(Math.min(weights.sweetSpotGbPerHr, maxGbHr));
  const floorX = sizeX(Math.min(weights.minQualityGbPerHr, maxGbHr));
  const zeroY = sizeY(0);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      <div className="rounded-[3px] bg-[#202020] border border-[#323232] overflow-hidden">
        <div className="px-3.5 py-2.5 bg-[#262626] border-b border-[#323232] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-[13px] font-semibold text-[#f0f0f0] whitespace-nowrap">
              Swarm Saturation
            </h3>
            <p className="text-[11px] text-[#9a9a9a] truncate">
              Private ({weights.privateMultiplier}x) vs. Public seeders
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-[#cccccc] shrink-0">
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="h-2 w-2 rounded-[1px] bg-[#27c24c]" />
              Private
            </span>
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="h-2 w-2 rounded-[1px] bg-[#35c5f4]" />
              Public
            </span>
          </div>
        </div>

        <div className="p-3 bg-[#191919]">
          <svg
            viewBox={`0 0 ${swarmW} ${swarmH}`}
            className="w-full aspect-[460/185] overflow-visible"
            role="img"
            aria-label="Swarm saturation curve comparing private and public seeders"
          >
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const val = t * maxSwarmY;
              const y = swarmY(val);
              return (
                <g key={t}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={swarmW - padR}
                    y2={y}
                    stroke="#2a2a2a"
                    strokeDasharray="2 2"
                  />
                  <text
                    x={padL - 6}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-[#7c7c7c] text-[10px] font-mono"
                  >
                    {Math.round(val)}
                  </text>
                </g>
              );
            })}

            {[0, 20, 40, 60, 80].map((s) => (
              <text
                key={s}
                x={swarmX(s)}
                y={swarmH - 8}
                textAnchor="middle"
                className="fill-[#7c7c7c] text-[10px] font-mono"
              >
                {s}
              </text>
            ))}

            <line
              x1={swarmX(weights.minPublicSeeders)}
              y1={padT}
              x2={swarmX(weights.minPublicSeeders)}
              y2={padT + plotH}
              stroke="#ffc230"
              strokeOpacity="0.5"
              strokeDasharray="3 3"
            />

            <line
              x1={k50PublicX}
              y1={halfScoreY}
              x2={k50PublicX}
              y2={padT + plotH}
              stroke="#35c5f4"
              strokeOpacity="0.45"
              strokeDasharray="2 2"
            />
            <rect
              x={k50PublicX - 3}
              y={halfScoreY - 3}
              width="6"
              height="6"
              fill="#35c5f4"
            />
            <text
              x={Math.min(k50PublicX + 7, swarmW - 72)}
              y={halfScoreY + 13}
              paintOrder="stroke"
              stroke="#191919"
              strokeWidth="3"
              className="fill-[#35c5f4] text-[10px] font-mono"
            >
              K50={weights.halfSatSeeders}
            </text>

            <path
              d={publicPoints.join(' ')}
              fill="none"
              stroke="#35c5f4"
              strokeWidth="2"
            />
            <path
              d={privatePoints.join(' ')}
              fill="none"
              stroke="#27c24c"
              strokeWidth="2.25"
            />

            <text
              x={swarmW / 2}
              y={swarmH}
              textAnchor="middle"
              className="fill-[#7c7c7c] text-[10px]"
            >
              Seeders
            </text>
          </svg>
        </div>
      </div>

      <div className="rounded-[3px] bg-[#202020] border border-[#323232] overflow-hidden">
        <div className="px-3.5 py-2.5 bg-[#262626] border-b border-[#323232] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-[13px] font-semibold text-[#f0f0f0] whitespace-nowrap">
              Goldilocks Bitrate Curve
            </h3>
            <p className="text-[11px] text-[#9a9a9a] truncate">
              Sweet {weights.sweetSpotGbPerHr.toFixed(1)} GB/hr · HEVC {weights.hevcEfficiencyMult.toFixed(2)}x
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-[#cccccc] shrink-0">
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="h-2 w-2 rounded-[1px] bg-[#35c5f4]" />
              x265
            </span>
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="h-2 w-2 rounded-[1px] bg-[#ffc230]" />
              x264
            </span>
          </div>
        </div>

        <div className="p-3 bg-[#191919]">
          <svg
            viewBox={`0 0 ${sizeW} ${sizeH}`}
            className="w-full aspect-[460/185] overflow-visible"
            role="img"
            aria-label="Goldilocks bitrate curve comparing x265 and x264 GB per hour"
          >
            {[-20, 0, 20, 40].map((v) => {
              if (v > maxSizeY || v < minSizeY) return null;
              const y = sizeY(v);
              return (
                <g key={v}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={sizeW - padR}
                    y2={y}
                    stroke={v === 0 ? '#3e3e3e' : '#2a2a2a'}
                    strokeDasharray={v === 0 ? undefined : '2 2'}
                  />
                  <text
                    x={padL - 6}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-[#7c7c7c] text-[10px] font-mono"
                  >
                    {v}
                  </text>
                </g>
              );
            })}

            {[0, 4, 8, 12, 16, 20, 24].map((g) => (
              <text
                key={g}
                x={sizeX(g)}
                y={sizeH - 8}
                textAnchor="middle"
                className="fill-[#7c7c7c] text-[10px] font-mono"
              >
                {g}
              </text>
            ))}

            <line
              x1={floorX}
              y1={padT}
              x2={floorX}
              y2={padT + plotH}
              stroke="#f05050"
              strokeOpacity="0.5"
              strokeDasharray="3 3"
            />

            <line
              x1={sweetX}
              y1={padT}
              x2={sweetX}
              y2={padT + plotH}
              stroke="#27c24c"
              strokeOpacity="0.55"
              strokeDasharray="3 3"
            />
            <rect
              x={sweetX - 3}
              y={sizeY(weights.sizeWeight) - 3}
              width="6"
              height="6"
              fill="#27c24c"
            />
            <text
              x={Math.min(sweetX + 7, sizeW - 90)}
              y={padT + 10}
              className="fill-[#27c24c] text-[10px] font-mono"
            >
              Sweet {weights.sweetSpotGbPerHr.toFixed(1)}
            </text>

            <line
              x1={padL}
              y1={zeroY}
              x2={sizeW - padR}
              y2={zeroY}
              stroke="#444444"
              strokeWidth="1"
            />

            <path
              d={x264Points.join(' ')}
              fill="none"
              stroke="#ffc230"
              strokeWidth="1.75"
              strokeDasharray="4 3"
            />
            <path
              d={hevcPoints.join(' ')}
              fill="none"
              stroke="#35c5f4"
              strokeWidth="2.25"
            />

            <text
              x={sizeW / 2}
              y={sizeH}
              textAnchor="middle"
              className="fill-[#7c7c7c] text-[10px]"
            >
              GB / hour
            </text>
          </svg>
        </div>
      </div>
    </div>
  );
}
