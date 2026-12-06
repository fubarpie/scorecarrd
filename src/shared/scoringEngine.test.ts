import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_WEIGHTS,
  SANDBOX_SCENARIOS,
  evaluateBatch,
  evaluateRelease,
  hasFreeleechFlag,
  isKnownPrivateTracker,
  normalizeRuntimeMinutes,
  parseCodecFromTitle,
  parseResolution,
  type ReleaseCandidate,
} from './scoringEngine';

const baseCandidate: ReleaseCandidate = {
  id: 'test-1',
  title: 'Example.Movie.2024.1080p.BluRay.x265-GROUP',
  indexer: 'BeyondHD',
  protocol: 'torrent',
  sizeGb: 7.2,
  runtimeMin: 120,
  seeders: 25,
  isPrivate: true,
  freeleech: true,
  resolution: 1080,
  codec: 'hevc',
};

test('eligibility gates reject non-torrent, zero seeders, and low public seeders', () => {
  const usenet = evaluateRelease(
    { ...baseCandidate, protocol: 'usenet' },
    DEFAULT_WEIGHTS
  );
  assert.equal(usenet.eligible, false);

  const dead = evaluateRelease(
    { ...baseCandidate, seeders: 0 },
    DEFAULT_WEIGHTS
  );
  assert.equal(dead.eligible, false);

  const lowPublic = evaluateRelease(
    { ...baseCandidate, isPrivate: false, seeders: 4 },
    DEFAULT_WEIGHTS
  );
  assert.equal(lowPublic.eligible, false);

  const okPublic = evaluateRelease(
    { ...baseCandidate, isPrivate: false, seeders: 5 },
    DEFAULT_WEIGHTS
  );
  assert.equal(okPublic.eligible, true);
});

test('720p fallback applies -45 penalty only when no eligible >= 1080p exists', () => {
  const weightsWithFallback = {
    ...DEFAULT_WEIGHTS,
    rejectBelow1080p: true,
    allow720pFallback: true,
  };

  const candidates: ReleaseCandidate[] = [
    { ...baseCandidate, id: 'hd', resolution: 1080, seeders: 10 },
    { ...baseCandidate, id: 'sd', resolution: 720, seeders: 40 },
  ];

  const batchWithHD = evaluateBatch(candidates, weightsWithFallback);
  const sdWithHD = batchWithHD.find((r) => r.candidate.id === 'sd');
  assert.equal(sdWithHD?.eligible, false);

  const only720p = evaluateBatch(
    [{ ...baseCandidate, id: 'sd', resolution: 720, seeders: 40 }],
    weightsWithFallback
  );
  assert.equal(only720p[0].eligible, true);
  assert.equal(only720p[0].breakdown.resPenalty, -45);
});

test('Michaelis-Menten swarm saturation and private multiplier math match spec', () => {
  const res = evaluateRelease(
    {
      ...baseCandidate,
      seeders: 3,
      isPrivate: true,
      freeleech: false,
      sizeGb: 7.2,
      runtimeMin: 120,
      codec: 'x264',
    },
    DEFAULT_WEIGHTS
  );

  // effectiveSeeders = 3 * 12 = 36; 36 / (36 + 18) = 2/3; swarmScore = 40 * 2/3 = 26.6667
  assert.equal(res.breakdown.effectiveSeeders, 36);
  assert.ok(Math.abs(res.breakdown.swarmSaturation - 2 / 3) < 1e-9);
  assert.ok(Math.abs(res.breakdown.swarmScore - (40 * 2) / 3) < 1e-9);
  assert.equal(res.breakdown.trackerScore, DEFAULT_WEIGHTS.privateTrustBonus);
});

test('freeleech bonus only applies when tracker is private', () => {
  const pubFL = evaluateRelease(
    { ...baseCandidate, isPrivate: false, freeleech: true, seeders: 20 },
    DEFAULT_WEIGHTS
  );
  assert.equal(pubFL.breakdown.trackerScore, 0);

  const privFL = evaluateRelease(
    { ...baseCandidate, isPrivate: true, freeleech: true },
    DEFAULT_WEIGHTS
  );
  assert.equal(
    privFL.breakdown.trackerScore,
    DEFAULT_WEIGHTS.privateTrustBonus + DEFAULT_WEIGHTS.freeleechBonus
  );
});

test('Goldilocks bitrate curve rewards sweet spot, penalizes starvation, and applies soft bloat decay', () => {
  // Exact sweet spot (7.2 GB for 2h = 3.6 GB/hr)
  const sweet = evaluateRelease(
    { ...baseCandidate, sizeGb: 7.2, runtimeMin: 120, codec: 'hevc' },
    DEFAULT_WEIGHTS
  );
  assert.equal(sweet.breakdown.starvationPenalty, 0);
  assert.equal(sweet.breakdown.footprintScore, DEFAULT_WEIGHTS.sizeWeight);

  // Starving 2160p x264 at 1.2 GB/hr -> effectiveQualityGbHr = (1.2 * 1.0) / 1.75 = 0.6857 < 1.35
  const starving = evaluateRelease(
    {
      ...baseCandidate,
      sizeGb: 2.4,
      runtimeMin: 120,
      resolution: 2160,
      codec: 'x264',
    },
    DEFAULT_WEIGHTS
  );
  assert.ok(starving.breakdown.starvationPenalty < -20);

  // Bloated 78.4 GB over 166m still remains eligible (no hard upper cutoff)
  const bloated = evaluateRelease(
    {
      ...baseCandidate,
      sizeGb: 78.4,
      runtimeMin: 166,
      resolution: 2160,
      codec: 'hevc',
    },
    DEFAULT_WEIGHTS
  );
  assert.equal(bloated.eligible, true);
  assert.ok(bloated.breakdown.sizeScore < sweet.breakdown.sizeScore);
});

test('Sandbox scenarios rank compact private releases over bloated public remuxes', () => {
  const dune = SANDBOX_SCENARIOS.find((s) => s.id === 'dune-part-two')!;
  const duneRanked = evaluateBatch(dune.candidates, DEFAULT_WEIGHTS);
  assert.equal(duneRanked[0].candidate.id, 'dune-2'); // BeyondHD compact 4K WEB-DL FL
  assert.equal(
    duneRanked.find((r) => r.candidate.id === 'dune-5')?.eligible,
    false
  ); // 720p rejected when 1080p+ exists

  const obscure = SANDBOX_SCENARIOS.find(
    (s) => s.id === 'obscure-scarcity-remux'
  )!;
  const obscureRanked = evaluateBatch(obscure.candidates, DEFAULT_WEIGHTS);
  assert.equal(obscureRanked[0].candidate.id, 'obscure-1'); // Scarcity remux wins over starving/low-seed public

  const severance = SANDBOX_SCENARIOS.find(
    (s) => s.id === 'severance-season-pack'
  )!;
  const sevRanked = evaluateBatch(severance.candidates, DEFAULT_WEIGHTS);
  assert.equal(sevRanked[0].candidate.id, 'sev-1');
  assert.equal(
    sevRanked.find((r) => r.candidate.id === 'sev-4')?.eligible,
    false
  ); // Usenet skipped
});

test('title parsers and season runtime normalization work as specified', () => {
  assert.equal(parseCodecFromTitle('Movie.2024.2160p.WEB.x265-GRP'), 'hevc');
  assert.equal(parseCodecFromTitle('Movie.2024.1080p.AV1-GRP'), 'av1');
  assert.equal(parseCodecFromTitle('Movie.2024.1080p.BluRay.x264-GRP'), 'x264');
  assert.equal(parseResolution('Show.S01.2160p.WEB-DL'), 2160);
  assert.equal(parseResolution('Show.S01.720p.HDTV'), 720);
  assert.equal(isKnownPrivateTracker('BeyondHD', []), true);
  assert.equal(isKnownPrivateTracker('BroadcastTheNet', []), true);
  assert.equal(isKnownPrivateTracker('PublicTracker', ['Private']), true);
  assert.equal(isKnownPrivateTracker('1337x', []), false);
  assert.equal(hasFreeleechFlag(['Freeleech', 'Internal']), true);
  assert.equal(
    normalizeRuntimeMinutes(50, { fullSeason: true, episodeCount: 10 }),
    500
  );
  assert.equal(normalizeRuntimeMinutes(45, { fullSeason: false }), 45);
});

test('identity matching rejects wrong movies, wrong years, wrong series, and wrong seasons/episodes', () => {
  const duneTarget = {
    mediaType: 'movie' as const,
    title: 'Dune: Part Two',
    year: 2024,
    externalId: 101,
  };

  // Correct match
  assert.equal(
    evaluateBatch(
      [
        {
          ...baseCandidate,
          id: 'ok',
          title: 'Dune.Part.Two.2024.2160p.WEB-DL.x265-FLUX',
          arrMovieId: 101,
        },
        {
          ...baseCandidate,
          id: 'wrong-movie',
          title: 'Dune.2021.2160p.WEB-DL.x265-FLUX',
          arrMovieId: 101,
        },
        {
          ...baseCandidate,
          id: 'spinoff',
          title: 'Dune.Prophecy.2024.1080p.WEB-DL.x265-FLUX',
          arrMovieId: 101,
        },
        {
          ...baseCandidate,
          id: 'wrong-id',
          title: 'Dune.Part.Two.2024.1080p.WEB-DL.x265-FLUX',
          arrMovieId: 999,
        },
        {
          ...baseCandidate,
          id: 'arr-rejected',
          title: 'Dune.Part.Two.2024.1080p.WEB-DL.x265-FLUX',
          arrRejections: ['Unknown Movie'],
        },
      ],
      DEFAULT_WEIGHTS,
      duneTarget
    ).filter((r) => r.eligible).length,
    1
  );

  // Series / Season / Episode mismatch
  const andorTarget = {
    mediaType: 'episode' as const,
    title: 'Andor',
    seriesId: 55,
    seasonNumber: 1,
    episodeNumber: 10,
  };

  const epResults = evaluateBatch(
    [
      {
        ...baseCandidate,
        id: 'ep-ok',
        title: 'Andor.S01E10.One.Way.Out.1080p.DSNP.WEB-DL.x265-FLUX',
        arrSeriesId: 55,
      },
      {
        ...baseCandidate,
        id: 'ep-wrong-ep',
        title: 'Andor.S01E03.1080p.DSNP.WEB-DL.x265-FLUX',
        arrSeriesId: 55,
      },
      {
        ...baseCandidate,
        id: 'ep-wrong-season',
        title: 'Andor.S02E10.1080p.DSNP.WEB-DL.x265-FLUX',
        arrSeriesId: 55,
      },
      {
        ...baseCandidate,
        id: 'ep-wrong-show',
        title: 'The.Mandalorian.S01E10.1080p.DSNP.WEB-DL.x265-FLUX',
        arrSeriesId: 55,
      },
    ],
    DEFAULT_WEIGHTS,
    andorTarget
  );
  assert.equal(epResults.filter((r) => r.eligible).length, 1);
  assert.equal(epResults[0].candidate.id, 'ep-ok');

  // Blade Runner 2049 (number in title) vs 1982 original
  const brTarget = {
    mediaType: 'movie' as const,
    title: 'Blade Runner 2049',
    year: 2017,
  };
  const brOk = evaluateRelease(
    {
      ...baseCandidate,
      title: 'Blade.Runner.2049.2017.2160p.BluRay.x265-DON',
    },
    DEFAULT_WEIGHTS,
    { target: brTarget }
  );
  assert.equal(brOk.eligible, true);

  const brWrong = evaluateRelease(
    {
      ...baseCandidate,
      title: 'Blade.Runner.1982.Final.Cut.2160p.BluRay.x265-DON',
    },
    DEFAULT_WEIGHTS,
    { target: brTarget }
  );
  assert.equal(brWrong.eligible, false);

  // Sonarr release omitting seriesId (undefined) still passes identity check when title/season/episode match
  const sonarrNoSeriesId = evaluateRelease(
    {
      ...baseCandidate,
      title: 'Andor.S01E10.One.Way.Out.1080p.DSNP.WEB-DL.x265-FLUX',
      sizeGb: 2.2,
      runtimeMin: 48,
      arrSeriesId: undefined,
      seasonNumber: 1,
      episodeNumbers: [10],
    },
    DEFAULT_WEIGHTS,
    { target: andorTarget }
  );
  assert.equal(sonarrNoSeriesId.eligible, true);
  assert.equal(sonarrNoSeriesId.meetsGrabThreshold, true);

  // Sonarr series titles with parenthetical year or region tag (e.g. "Archer (2009)", "The Office (US)")
  const archerOk = evaluateRelease(
    {
      ...baseCandidate,
      title: 'Archer.S14E01.1080p.WEB.H264-GRP',
      sizeGb: 1.4,
      runtimeMin: 24,
      seasonNumber: 14,
      episodeNumbers: [1],
    },
    DEFAULT_WEIGHTS,
    {
      target: {
        mediaType: 'episode',
        title: 'Archer (2009)',
        seasonNumber: 14,
        episodeNumber: 1,
      },
    }
  );
  assert.equal(archerOk.eligible, true);

  const officeUsOk = evaluateRelease(
    {
      ...baseCandidate,
      title: 'The.Office.US.S02E01.1080p.WEB-DL.x265-GRP',
      sizeGb: 1.2,
      runtimeMin: 22,
      seasonNumber: 2,
      episodeNumbers: [1],
    },
    DEFAULT_WEIGHTS,
    {
      target: {
        mediaType: 'episode',
        title: 'The Office (US)',
        seasonNumber: 2,
        episodeNumber: 1,
      },
    }
  );
  assert.equal(officeUsOk.eligible, true);

  const officeUkWrong = evaluateRelease(
    {
      ...baseCandidate,
      title: 'The.Office.UK.S02E01.1080p.WEB-DL.x265-GRP',
      sizeGb: 1.2,
      runtimeMin: 29,
      seasonNumber: 2,
      episodeNumbers: [1],
    },
    DEFAULT_WEIGHTS,
    {
      target: {
        mediaType: 'episode',
        title: 'The Office (US)',
        seasonNumber: 2,
        episodeNumber: 1,
      },
    }
  );
  assert.equal(officeUkWrong.eligible, false);
});
