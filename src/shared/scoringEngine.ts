export type ReleaseResolution = 2160 | 1080 | 720 | 480;
export type VideoCodec = 'av1' | 'hevc' | 'x264';

export interface UtilityWeights {
  swarmWeight: number;
  halfSatSeeders: number;
  privateMultiplier: number;
  privateTrustBonus: number;
  freeleechBonus: number;
  minPublicSeeders: number;
  sizeWeight: number;
  sweetSpotGbPerHr: number;
  bloatToleranceGbPerHr: number;
  minQualityGbPerHr: number;
  hevcEfficiencyMult: number;
  bonus2160p: number;
  rejectBelow1080p: boolean;
  allow720pFallback: boolean;
  minGrabScore: number;
}

export const DEFAULT_WEIGHTS: UtilityWeights = {
  swarmWeight: 40,
  halfSatSeeders: 18,
  privateMultiplier: 12,
  privateTrustBonus: 14,
  freeleechBonus: 8,
  minPublicSeeders: 5,
  sizeWeight: 35,
  sweetSpotGbPerHr: 3.6,
  bloatToleranceGbPerHr: 12,
  minQualityGbPerHr: 1.35,
  hevcEfficiencyMult: 1.45,
  bonus2160p: 12,
  rejectBelow1080p: true,
  allow720pFallback: false,
  minGrabScore: 25,
};

export interface WeightPreset {
  id: string;
  name: string;
  description: string;
  weights: UtilityWeights;
}

export const UTILITY_PRESETS: WeightPreset[] = [
  {
    id: 'balanced-private-compact',
    name: 'Balanced Private + Compact',
    description:
      'Default curve favoring private swarm velocity, freeleech economy, and ~3.6 GB/hr transparent encodes.',
    weights: { ...DEFAULT_WEIGHTS },
  },
  {
    id: 'space-saver-1080p',
    name: 'Space Saver 1080p',
    description:
      'Prioritizes lean HEVC/AV1 1080p releases around 2.2 GB/hr with strict bloat drag and minimal 4K uplift.',
    weights: {
      ...DEFAULT_WEIGHTS,
      sizeWeight: 46,
      sweetSpotGbPerHr: 2.2,
      bloatToleranceGbPerHr: 6,
      minQualityGbPerHr: 1.05,
      hevcEfficiencyMult: 1.55,
      bonus2160p: 3,
      swarmWeight: 32,
      allow720pFallback: true,
    },
  },
  {
    id: 'compact-4k-lover',
    name: 'Compact 4K Lover',
    description:
      'Boosts 2160p utility so well-seeded HEVC 4K WEB/encodes beat 1080p while bloated 80 GB remuxes still yield.',
    weights: {
      ...DEFAULT_WEIGHTS,
      bonus2160p: 24,
      sweetSpotGbPerHr: 5.5,
      bloatToleranceGbPerHr: 15,
      minQualityGbPerHr: 1.45,
      sizeWeight: 34,
      swarmWeight: 38,
    },
  },
];

export interface MediaTarget {
  mediaType: 'movie' | 'episode' | 'season';
  title: string;
  year?: number;
  externalId?: number;
  seriesId?: number;
  seasonNumber?: number;
  episodeNumber?: number;
}

export interface ReleaseCandidate {
  id: string;
  title: string;
  indexer: string;
  protocol: string;
  sizeGb: number;
  runtimeMin: number;
  seeders: number;
  leechers?: number;
  isPrivate: boolean;
  freeleech: boolean;
  resolution: ReleaseResolution;
  codec: VideoCodec;
  customFormatScore?: number;
  guid?: string;
  indexerId?: number;
  fullSeason?: boolean;
  episodeCount?: number;
  seasonNumber?: number;
  episodeNumbers?: number[];
  arrRejected?: boolean;
  arrRejections?: string[];
  arrMovieId?: number | null;
  arrSeriesId?: number | null;
  arrMappedTitle?: string | null;
}

export interface ScoreBreakdown {
  swarmScore: number;
  swarmSaturation: number;
  effectiveSeeders: number;
  trackerScore: number;
  sizeScore: number;
  footprintScore: number;
  starvationPenalty: number;
  resScore: number;
  resPenalty: number;
  gbPerHr: number;
  effectiveQualityGbHr: number;
  hours: number;
}

export interface EvaluationResult {
  candidate: ReleaseCandidate;
  eligible: boolean;
  rejectReason: string | null;
  totalScore: number;
  meetsGrabThreshold: boolean;
  breakdown: ScoreBreakdown;
}

export interface EvaluateOptions {
  hasEligibleHD?: boolean;
  target?: MediaTarget;
}

const STOP_MARKER_RE =
  /^(2160p|1080[pi]|720p|480p|576p|4k|uhd|bluray|bdrip|brrip|web|webdl|webrip|hdtv|dvdrip|remux|x264|x265|h264|h265|hevc|av1|xvid|aac|ddp?\d|dts|truehd|atmos|flac|internal|proper|repack|complete|season|s\d{1,2}(?:e\d{1,3})?|\d{1,2}x\d{1,2})$/i;

const NUMBER_WORD_MAP: Record<string, string> = {
  '1': 'one',
  '2': 'two',
  '3': 'three',
  '4': 'four',
  '5': 'five',
  '6': 'six',
  '7': 'seven',
  '8': 'eight',
  '9': 'nine',
  '10': 'ten',
  i: 'one',
  ii: 'two',
  iii: 'three',
  iv: 'four',
  v: 'five',
  part: 'part',
  pt: 'part',
};

const COUNTRY_OR_TAG_NOISE = new Set(['us', 'uk', 'au', 'ca', 'nz']);

function normalizeTokens(raw: string): string[] {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function canonicalToken(token: string): string {
  return NUMBER_WORD_MAP[token] || token;
}

function extractReleaseHeaderTokens(
  releaseTitle: string,
  targetTokens: string[]
): string[] {
  const tokens = normalizeTokens(releaseTitle);
  const targetTokenSet = new Set(targetTokens.map(canonicalToken));
  const header: string[] = [];

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (STOP_MARKER_RE.test(tok)) break;

    if (/^(19\d\d|20\d\d)$/.test(tok)) {
      const isPartOfTarget = targetTokenSet.has(tok) && i < targetTokens.length + 1;
      if (!isPartOfTarget && header.length > 0) {
        break;
      }
    }
    header.push(tok);
  }
  return header;
}

function extractYearsFromRelease(
  releaseTitle: string,
  targetTokens: string[]
): number[] {
  const tokens = normalizeTokens(releaseTitle);
  const years: number[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (/^(19\d\d|20\d\d)$/.test(tok)) {
      if (targetTokens.includes(tok) && i < targetTokens.length + 1) {
        continue;
      }
      years.push(Number(tok));
    }
  }
  return years;
}

function extractSeasonEpisodes(releaseTitle: string): {
  seasons: number[];
  episodes: number[];
} {
  const seasons = new Set<number>();
  const episodes = new Set<number>();

  const sxeRe = /\bS(\d{1,2})(?:E(\d{1,3})(?:-?E?(\d{1,3}))?)?\b/gi;
  for (const match of releaseTitle.matchAll(sxeRe)) {
    seasons.add(Number(match[1]));
    if (match[2]) {
      const start = Number(match[2]);
      const end = match[3] ? Number(match[3]) : start;
      for (let e = start; e <= Math.min(end, start + 50); e += 1) {
        episodes.add(e);
      }
    }
  }

  const seasonWordRe = /\bSeason[\s._-]*(\d{1,2})\b/gi;
  for (const match of releaseTitle.matchAll(seasonWordRe)) {
    seasons.add(Number(match[1]));
  }

  const altRe = /\b(\d{1,2})x(\d{1,3})\b/gi;
  for (const match of releaseTitle.matchAll(altRe)) {
    seasons.add(Number(match[1]));
    episodes.add(Number(match[2]));
  }

  return {
    seasons: [...seasons],
    episodes: [...episodes],
  };
}

function isArrIdentityRejection(reason: string): boolean {
  const lower = reason.toLowerCase();
  if (
    /unknown|unable to parse|mismatch|wrong|different|wasn't requested|not requested|unmonitored|not monitored|sample|blocklist|blacklist|not for this|already in|invalid/i.test(
      lower
    )
  ) {
    return true;
  }
  if (
    (/year|season|episode|title|movie|series/i.test(lower) &&
      !/size|mb|gb|seeder|seed|peer|quality|cutoff|custom format|minimum|maximum|prefer|protocol|upgrade/i.test(
        lower
      ))
  ) {
    return true;
  }
  return false;
}

export function checkIdentityMatch(
  candidate: ReleaseCandidate,
  target?: MediaTarget
): string | null {
  if (candidate.arrRejections && candidate.arrRejections.length > 0) {
    const idReject = candidate.arrRejections.find(isArrIdentityRejection);
    if (idReject) {
      return `Rejected (*arr): ${idReject}`;
    }
  }

  if (!target) return null;

  if (
    target.mediaType === 'movie' &&
    target.externalId &&
    typeof candidate.arrMovieId === 'number' &&
    candidate.arrMovieId > 0 &&
    candidate.arrMovieId !== target.externalId
  ) {
    return `Rejected: release mapped to wrong movie (#${candidate.arrMovieId})`;
  }

  if (
    (target.mediaType === 'episode' || target.mediaType === 'season') &&
    target.seriesId &&
    typeof candidate.arrSeriesId === 'number' &&
    candidate.arrSeriesId > 0 &&
    candidate.arrSeriesId !== target.seriesId
  ) {
    return `Rejected: release mapped to wrong series (#${candidate.arrSeriesId})`;
  }

  if (
    target.mediaType === 'episode' &&
    target.episodeNumber !== undefined &&
    !candidate.fullSeason &&
    candidate.episodeNumbers &&
    candidate.episodeNumbers.length > 0 &&
    !candidate.episodeNumbers.includes(target.episodeNumber)
  ) {
    return `Rejected: episode mismatch (got E${candidate.episodeNumbers.join(',')}, expected E${target.episodeNumber})`;
  }

  const explicitCountryMatch = target.title.match(/\((US|UK|AU|CA|NZ)\)\s*$/i);
  const expectedCountry = explicitCountryMatch
    ? explicitCountryMatch[1].toLowerCase()
    : null;
  const cleanedTargetTitle = target.title
    .replace(/\s*\((?:19\d\d|20\d\d|US|UK|AU|CA|NZ)\)\s*$/gi, '')
    .trim();

  const targetTokens = normalizeTokens(cleanedTargetTitle || target.title);
  if (targetTokens.length > 0) {
    const headerTokens = extractReleaseHeaderTokens(
      candidate.title,
      targetTokens
    );
    const canonHeader = headerTokens.map(canonicalToken);
    const canonTarget = targetTokens.map(canonicalToken);

    if (expectedCountry) {
      const releaseCountry = canonHeader.find((t) =>
        COUNTRY_OR_TAG_NOISE.has(t)
      );
      if (releaseCountry && releaseCountry !== expectedCountry) {
        return `Rejected: region mismatch (got ${releaseCountry.toUpperCase()}, expected ${expectedCountry.toUpperCase()})`;
      }
    }

    // Strip leading article if missing in release (e.g. "The Matrix" -> "Matrix")
    const matchTarget =
      canonTarget.length > 1 &&
      (canonTarget[0] === 'the' ||
        canonTarget[0] === 'a' ||
        canonTarget[0] === 'an') &&
      canonHeader[0] !== canonTarget[0]
        ? canonTarget.slice(1)
        : canonTarget;

    // Ordered token subsequence check
    let ti = 0;
    let extraTokens = 0;
    for (const hTok of canonHeader) {
      if (ti < matchTarget.length && hTok === matchTarget[ti]) {
        ti += 1;
      } else if (!COUNTRY_OR_TAG_NOISE.has(hTok)) {
        extraTokens += 1;
      }
    }

    if (ti < matchTarget.length) {
      return `Rejected: title mismatch (expected "${target.title}")`;
    }

    // Reject if header contains unrelated extra title words (e.g. "Dune Prophecy" vs "Dune", or "The Bear King" vs "The Bear")
    const maxExtra = matchTarget.length === 1 ? 0 : 1;
    if (extraTokens > maxExtra) {
      return `Rejected: title mismatch (extra title words for "${target.title}")`;
    }
  }

  if (target.mediaType === 'movie' && target.year) {
    const releaseYears = extractYearsFromRelease(
      candidate.title,
      targetTokens
    );
    if (
      releaseYears.length > 0 &&
      !releaseYears.some((y) => Math.abs(y - target.year!) <= 1)
    ) {
      return `Rejected: year mismatch (got ${releaseYears[0]}, expected ${target.year})`;
    }
  }

  if (target.mediaType === 'season' || target.mediaType === 'episode') {
    const parsed = extractSeasonEpisodes(candidate.title);
    const allSeasons = new Set<number>(parsed.seasons);
    if (candidate.seasonNumber !== undefined && candidate.seasonNumber > 0) {
      allSeasons.add(candidate.seasonNumber);
    }

    if (
      target.seasonNumber !== undefined &&
      allSeasons.size > 0 &&
      !allSeasons.has(target.seasonNumber)
    ) {
      return `Rejected: season mismatch (got S${[...allSeasons][0]}, expected S${target.seasonNumber})`;
    }

    if (
      target.mediaType === 'episode' &&
      target.episodeNumber !== undefined &&
      !candidate.fullSeason
    ) {
      const allEpisodes = new Set<number>(parsed.episodes);
      if (candidate.episodeNumbers) {
        for (const ep of candidate.episodeNumbers) allEpisodes.add(ep);
      }
      if (allEpisodes.size > 0 && !allEpisodes.has(target.episodeNumber)) {
        return `Rejected: episode mismatch (got E${[...allEpisodes][0]}, expected E${target.episodeNumber})`;
      }
    }
  }

  return null;
}

export function evaluateRelease(
  candidate: ReleaseCandidate,
  weights: UtilityWeights,
  options: EvaluateOptions = {}
): EvaluationResult {
  const hasEligibleHD = options.hasEligibleHD ?? true;
  const hours = Math.max(candidate.runtimeMin / 60, 0.25);
  const gbPerHr = candidate.sizeGb / hours;
  const codecFactor =
    candidate.codec === 'hevc' || candidate.codec === 'av1'
      ? weights.hevcEfficiencyMult
      : 1.0;
  const resBitrateNeed =
    candidate.resolution >= 2160
      ? 1.75
      : candidate.resolution <= 720
        ? 0.65
        : 1.0;
  const effectiveQualityGbHr = (gbPerHr * codecFactor) / resBitrateNeed;

  const emptyBreakdown: ScoreBreakdown = {
    swarmScore: 0,
    swarmSaturation: 0,
    effectiveSeeders: 0,
    trackerScore: 0,
    sizeScore: 0,
    footprintScore: 0,
    starvationPenalty: 0,
    resScore: 0,
    resPenalty: 0,
    gbPerHr,
    effectiveQualityGbHr,
    hours,
  };

  const identityReject = checkIdentityMatch(candidate, options.target);
  if (identityReject) {
    return {
      candidate,
      eligible: false,
      rejectReason: identityReject,
      totalScore: -Infinity,
      meetsGrabThreshold: false,
      breakdown: emptyBreakdown,
    };
  }

  if (candidate.protocol.toLowerCase() !== 'torrent') {
    return {
      candidate,
      eligible: false,
      rejectReason: 'Rejected: protocol is not torrent',
      totalScore: -Infinity,
      meetsGrabThreshold: false,
      breakdown: emptyBreakdown,
    };
  }

  if (candidate.seeders <= 0) {
    return {
      candidate,
      eligible: false,
      rejectReason: 'Rejected: zero seeders',
      totalScore: -Infinity,
      meetsGrabThreshold: false,
      breakdown: emptyBreakdown,
    };
  }

  if (!candidate.isPrivate && candidate.seeders < weights.minPublicSeeders) {
    return {
      candidate,
      eligible: false,
      rejectReason: `Rejected: public seeders (${candidate.seeders}) below floor (${weights.minPublicSeeders})`,
      totalScore: -Infinity,
      meetsGrabThreshold: false,
      breakdown: emptyBreakdown,
    };
  }

  let resPenalty = 0;
  if (candidate.resolution < 1080) {
    if (candidate.resolution < 720 && weights.rejectBelow1080p) {
      return {
        candidate,
        eligible: false,
        rejectReason: `Rejected: ${candidate.resolution}p is below 720p fallback floor`,
        totalScore: -Infinity,
        meetsGrabThreshold: false,
        breakdown: emptyBreakdown,
      };
    }
    if (
      weights.rejectBelow1080p &&
      (!weights.allow720pFallback || hasEligibleHD)
    ) {
      return {
        candidate,
        eligible: false,
        rejectReason: weights.allow720pFallback
          ? 'Rejected: 720p skipped because an eligible 1080p+ torrent exists'
          : `Rejected: ${candidate.resolution}p below 1080p threshold`,
        totalScore: -Infinity,
        meetsGrabThreshold: false,
        breakdown: emptyBreakdown,
      };
    }
    resPenalty = -45;
  }

  const effectiveSeeders =
    candidate.seeders * (candidate.isPrivate ? weights.privateMultiplier : 1);
  const swarmSaturation =
    effectiveSeeders / (effectiveSeeders + Math.max(weights.halfSatSeeders, 1));
  const swarmScore = weights.swarmWeight * swarmSaturation;

  const trackerScore =
    (candidate.isPrivate ? weights.privateTrustBonus : 0) +
    (candidate.isPrivate && candidate.freeleech ? weights.freeleechBonus : 0);

  let starvationPenalty = 0;
  if (effectiveQualityGbHr < weights.minQualityGbPerHr) {
    const deficit =
      (weights.minQualityGbPerHr - effectiveQualityGbHr) /
      Math.max(weights.minQualityGbPerHr, 0.01);
    starvationPenalty = -65 * Math.pow(deficit, 1.5);
  }

  let footprintScore = 0;
  if (gbPerHr <= weights.sweetSpotGbPerHr) {
    footprintScore = weights.sizeWeight;
  } else {
    const excess = gbPerHr - weights.sweetSpotGbPerHr;
    const retention =
      weights.bloatToleranceGbPerHr / (weights.bloatToleranceGbPerHr + excess);
    const excessDrag = (excess / Math.max(weights.bloatToleranceGbPerHr, 1)) * 8;
    footprintScore = weights.sizeWeight * retention - excessDrag;
  }

  const sizeScore = footprintScore + starvationPenalty;
  const resScore =
    (candidate.resolution >= 2160 ? weights.bonus2160p : 0) + resPenalty;
  const totalScore = swarmScore + trackerScore + sizeScore + resScore;

  return {
    candidate,
    eligible: true,
    rejectReason: null,
    totalScore,
    meetsGrabThreshold: totalScore >= weights.minGrabScore,
    breakdown: {
      swarmScore,
      swarmSaturation,
      effectiveSeeders,
      trackerScore,
      sizeScore,
      footprintScore,
      starvationPenalty,
      resScore,
      resPenalty,
      gbPerHr,
      effectiveQualityGbHr,
      hours,
    },
  };
}

export function evaluateBatch(
  candidates: ReleaseCandidate[],
  weights: UtilityWeights,
  target?: MediaTarget
): EvaluationResult[] {
  const hasEligibleHD = candidates.some((c) => {
    if (checkIdentityMatch(c, target) !== null) return false;
    if (c.resolution < 1080) return false;
    if (c.protocol.toLowerCase() !== 'torrent') return false;
    if (c.seeders <= 0) return false;
    if (!c.isPrivate && c.seeders < weights.minPublicSeeders) return false;
    return true;
  });

  const results = candidates.map((c) =>
    evaluateRelease(c, weights, { hasEligibleHD, target })
  );

  return results.sort((a, b) => {
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
    return b.totalScore - a.totalScore;
  });
}

export function parseCodecFromTitle(title: string): VideoCodec {
  const lower = title.toLowerCase();
  if (/\bav1\b/.test(lower)) return 'av1';
  if (/\b(x265|h\.?265|hevc)\b/.test(lower)) return 'hevc';
  return 'x264';
}

export function parseResolution(
  title: string,
  explicitResolution?: number
): ReleaseResolution {
  if (explicitResolution === 2160 || /\b(2160p|4k|uhd)\b/i.test(title)) {
    return 2160;
  }
  if (explicitResolution === 1080 || /\b1080[pi]\b/i.test(title)) {
    return 1080;
  }
  if (explicitResolution === 720 || /\b720p\b/i.test(title)) {
    return 720;
  }
  if (explicitResolution && explicitResolution < 720) {
    return 480;
  }
  if (/\b(480p|576p|dvdrip|sdtv)\b/i.test(title)) {
    return 480;
  }
  return 1080;
}

const KNOWN_PRIVATE_TRACKERS = [
  'beyondhd',
  'bhd',
  'passthepopcorn',
  'ptp',
  'broadcastthenet',
  'broadcasthenet',
  'btn',
  'torrentleech',
  'tl',
  'filelist',
  'blutopia',
  'blu',
  'aither',
  'cinemaz',
  'morethantv',
  'mtv',
  'iptorrents',
  'ipt',
  'hdbits',
  'uhdbits',
  'privatehd',
  'avistaz',
  'alpharatio',
  'nebulance',
  'anthelion',
  'gazellegames',
];

export function normalizeFlags(flags: unknown): string[] {
  if (Array.isArray(flags)) {
    return flags.map((f) => String(f).toLowerCase().trim()).filter(Boolean);
  }
  if (typeof flags === 'string') {
    return flags
      .split(/[\s,|]+/)
      .map((f) => f.toLowerCase().trim())
      .filter(Boolean);
  }
  return [];
}

export function isKnownPrivateTracker(name: string, flags?: unknown): boolean {
  const normalizedName = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  const flagList = normalizeFlags(flags);
  if (flagList.some((f) => f.includes('private') || f.includes('internal'))) {
    return true;
  }
  return KNOWN_PRIVATE_TRACKERS.some((tracker) =>
    normalizedName.includes(tracker)
  );
}

export function hasFreeleechFlag(flags?: unknown): boolean {
  const flagList = normalizeFlags(flags);
  return flagList.some(
    (f) => f === 'freeleech' || f === 'fl' || f.includes('freeleech')
  );
}

export function normalizeRuntimeMinutes(
  unitRuntimeMin: number,
  options?: { fullSeason?: boolean; episodeCount?: number }
): number {
  const safeUnit = unitRuntimeMin > 0 ? unitRuntimeMin : 45;
  if (
    options?.fullSeason ||
    (options?.episodeCount && options.episodeCount > 1)
  ) {
    const count = Math.max(options.episodeCount || 1, 1);
    return safeUnit * count;
  }
  return safeUnit;
}

export interface SandboxScenario {
  id: string;
  name: string;
  subtitle: string;
  mediaType: 'movie' | 'season_pack';
  runtimeMin: number;
  target: MediaTarget;
  candidates: ReleaseCandidate[];
}

export const SANDBOX_SCENARIOS: SandboxScenario[] = [
  {
    id: 'dune-part-two',
    name: 'Dune: Part Two (166m)',
    subtitle: 'Public high-CF bloat vs. fast private compact 4K & 1080p',
    mediaType: 'movie',
    runtimeMin: 166,
    target: {
      mediaType: 'movie',
      title: 'Dune: Part Two',
      year: 2024,
    },
    candidates: [
      {
        id: 'dune-1',
        title:
          'Dune.Part.Two.2024.2160p.UHD.BluRay.REMUX.DV.HDR10.TrueHD.Atmos-FraMeSToR',
        indexer: '1337x (Public)',
        protocol: 'torrent',
        sizeGb: 78.4,
        runtimeMin: 166,
        seeders: 14,
        isPrivate: false,
        freeleech: false,
        resolution: 2160,
        codec: 'hevc',
        customFormatScore: 1850,
      },
      {
        id: 'dune-2',
        title: 'Dune.Part.Two.2024.2160p.WEB-DL.DDP5.1.Atmos.DV.H.265-FLUX',
        indexer: 'BeyondHD',
        protocol: 'torrent',
        sizeGb: 16.2,
        runtimeMin: 166,
        seeders: 42,
        isPrivate: true,
        freeleech: true,
        resolution: 2160,
        codec: 'hevc',
        customFormatScore: 1420,
      },
      {
        id: 'dune-3',
        title: 'Dune.Part.Two.2024.1080p.BluRay.x265.10bit.DDP5.1-QxR',
        indexer: 'TorrentLeech',
        protocol: 'torrent',
        sizeGb: 9.6,
        runtimeMin: 166,
        seeders: 26,
        isPrivate: true,
        freeleech: false,
        resolution: 1080,
        codec: 'hevc',
        customFormatScore: 980,
      },
      {
        id: 'dune-4',
        title: 'Dune.Part.Two.2024.1080p.YTS.x264.AAC',
        indexer: 'YTS (Public)',
        protocol: 'torrent',
        sizeGb: 2.1,
        runtimeMin: 166,
        seeders: 210,
        isPrivate: false,
        freeleech: false,
        resolution: 1080,
        codec: 'x264',
        customFormatScore: -500,
      },
      {
        id: 'dune-5',
        title: 'Dune.Part.Two.2024.720p.WEB-DL.H.264-NTb',
        indexer: 'BeyondHD',
        protocol: 'torrent',
        sizeGb: 4.8,
        runtimeMin: 166,
        seeders: 18,
        isPrivate: true,
        freeleech: true,
        resolution: 720,
        codec: 'x264',
        customFormatScore: 200,
      },
    ],
  },
  {
    id: 'obscure-scarcity-remux',
    name: 'Obscure Scarcity Remux (104m)',
    subtitle:
      'When the only healthy private release is a 34 GB remux vs. starving public rip',
    mediaType: 'movie',
    runtimeMin: 104,
    target: {
      mediaType: 'movie',
      title: 'Le Samourai',
      year: 1967,
    },
    candidates: [
      {
        id: 'obscure-1',
        title:
          'Le.Samourai.1967.Criterion.1080p.BluRay.REMUX.AVC.FLAC-EPSiLON',
        indexer: 'PassThePopcorn',
        protocol: 'torrent',
        sizeGb: 34.0,
        runtimeMin: 104,
        seeders: 7,
        isPrivate: true,
        freeleech: true,
        resolution: 1080,
        codec: 'x264',
        customFormatScore: 1650,
      },
      {
        id: 'obscure-2',
        title: 'Le.Samourai.1967.1080p.BluRay.x264.AAC-RARBG',
        indexer: 'TorrentGalaxy (Public)',
        protocol: 'torrent',
        sizeGb: 1.6,
        runtimeMin: 104,
        seeders: 3,
        isPrivate: false,
        freeleech: false,
        resolution: 1080,
        codec: 'x264',
        customFormatScore: 120,
      },
      {
        id: 'obscure-3',
        title: 'Le.Samourai.1967.1080p.WEB-DL.x264-Public',
        indexer: '1337x (Public)',
        protocol: 'torrent',
        sizeGb: 1.9,
        runtimeMin: 104,
        seeders: 8,
        isPrivate: false,
        freeleech: false,
        resolution: 1080,
        codec: 'x264',
        customFormatScore: 250,
      },
    ],
  },
  {
    id: 'severance-season-pack',
    name: 'Severance S02 Pack (500m)',
    subtitle:
      'Season packs normalize across total episode runtime (10 x 50m = 500 min) on the exact same GB/hr curve',
    mediaType: 'season_pack',
    runtimeMin: 500,
    target: {
      mediaType: 'season',
      title: 'Severance',
      seasonNumber: 2,
    },
    candidates: [
      {
        id: 'sev-1',
        title: 'Severance.S02.2160p.ATVP.WEB-DL.DDP5.1.Atmos.DV.HEVC-FLUX',
        indexer: 'BroadcastTheNet',
        protocol: 'torrent',
        sizeGb: 41.5,
        runtimeMin: 500,
        seeders: 38,
        isPrivate: true,
        freeleech: true,
        resolution: 2160,
        codec: 'hevc',
        customFormatScore: 1700,
        fullSeason: true,
        episodeCount: 10,
      },
      {
        id: 'sev-2',
        title: 'Severance.S02.1080p.ATVP.WEB-DL.DDP5.1.H.264-NTb',
        indexer: 'BroadcastTheNet',
        protocol: 'torrent',
        sizeGb: 26.8,
        runtimeMin: 500,
        seeders: 52,
        isPrivate: true,
        freeleech: true,
        resolution: 1080,
        codec: 'x264',
        customFormatScore: 1320,
        fullSeason: true,
        episodeCount: 10,
      },
      {
        id: 'sev-3',
        title: 'Severance.S02.1080p.WEB.x265-MeGusta',
        indexer: 'TorrentGalaxy (Public)',
        protocol: 'torrent',
        sizeGb: 6.5,
        runtimeMin: 500,
        seeders: 145,
        isPrivate: false,
        freeleech: false,
        resolution: 1080,
        codec: 'hevc',
        customFormatScore: 400,
        fullSeason: true,
        episodeCount: 10,
      },
      {
        id: 'sev-4',
        title: 'Severance.S02.2160p.WEB.H.265-PublicNZB',
        indexer: 'NZBgeek',
        protocol: 'usenet',
        sizeGb: 39.0,
        runtimeMin: 500,
        seeders: 0,
        isPrivate: false,
        freeleech: false,
        resolution: 2160,
        codec: 'hevc',
        customFormatScore: 1750,
        fullSeason: true,
        episodeCount: 10,
      },
    ],
  },
];
