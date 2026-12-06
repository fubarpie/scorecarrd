import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildActiveQueueIndex,
  computeGrabBudget,
  getSeasonDedupKey,
  interleaveByInstance,
  isItemAlreadyInQueue,
  type QueuePlanItem,
} from './queuePlanner';

test('interleaveByInstance round-robins across Radarr and Sonarr instances', () => {
  const items: QueuePlanItem[] = [
    { id: 'r1', instanceId: 1, mediaType: 'movie', externalId: 10 },
    { id: 'r2', instanceId: 1, mediaType: 'movie', externalId: 11 },
    { id: 'r3', instanceId: 1, mediaType: 'movie', externalId: 12 },
    { id: 's1', instanceId: 2, mediaType: 'episode', externalId: 20 },
    { id: 's2', instanceId: 2, mediaType: 'episode', externalId: 21 },
  ];

  const ordered = interleaveByInstance(items);
  assert.deepEqual(
    ordered.map((i) => i.id),
    ['r1', 's1', 'r2', 's2', 'r3']
  );
});

test('buildActiveQueueIndex & isItemAlreadyInQueue skip active movies, episodes, and season packs', () => {
  const index = buildActiveQueueIndex([
    { instanceId: 1, movieId: 101, status: 'downloading' },
    { instanceId: 1, movieId: 102, status: 'completed' },
    { instanceId: 2, episodeId: 501, status: 'queued' },
    { instanceId: 2, seriesId: 9, seasonNumber: 3, fullSeason: true, status: 'downloading' },
  ]);

  assert.equal(
    isItemAlreadyInQueue(
      { id: 'm1', instanceId: 1, mediaType: 'movie', externalId: 101 },
      index
    ),
    true
  );
  // completed items are not counted as blocking active queue items
  assert.equal(
    isItemAlreadyInQueue(
      { id: 'm2', instanceId: 1, mediaType: 'movie', externalId: 102 },
      index
    ),
    false
  );
  assert.equal(
    isItemAlreadyInQueue(
      { id: 'e1', instanceId: 2, mediaType: 'episode', externalId: 501 },
      index
    ),
    true
  );
  // Any episode in season 3 of series 9 is skipped when a full-season pack is already downloading
  assert.equal(
    isItemAlreadyInQueue(
      {
        id: 'e2',
        instanceId: 2,
        mediaType: 'episode',
        externalId: 599,
        seriesId: 9,
        seasonNumber: 3,
      },
      index
    ),
    true
  );
  assert.equal(
    isItemAlreadyInQueue(
      {
        id: 'e3',
        instanceId: 2,
        mediaType: 'episode',
        externalId: 600,
        seriesId: 9,
        seasonNumber: 4,
      },
      index
    ),
    false
  );
});

test('computeGrabBudget enforces maxActiveDownloads and maxGrabsPerScan in live mode', () => {
  const full = computeGrabBudget({
    dryRun: false,
    maxGrabsPerScan: 10,
    maxActiveDownloads: 8,
    activeDownloads: 8,
  });
  assert.equal(full.canGrabMore, false);
  assert.equal(full.maxNewGrabs, 0);
  assert.ok(full.blockReason?.includes('8/8'));

  const partial = computeGrabBudget({
    dryRun: false,
    maxGrabsPerScan: 10,
    maxActiveDownloads: 8,
    activeDownloads: 5,
  });
  assert.equal(partial.canGrabMore, true);
  assert.equal(partial.maxNewGrabs, 3);

  const perScanLimited = computeGrabBudget({
    dryRun: false,
    maxGrabsPerScan: 4,
    maxActiveDownloads: 20,
    activeDownloads: 2,
  });
  assert.equal(perScanLimited.maxNewGrabs, 4);

  const unlimited = computeGrabBudget({
    dryRun: false,
    maxGrabsPerScan: 0,
    maxActiveDownloads: 0,
    activeDownloads: 25,
  });
  assert.equal(unlimited.canGrabMore, true);
  assert.equal(unlimited.maxNewGrabs, Number.POSITIVE_INFINITY);
});

test('getSeasonDedupKey returns consistent season key only when seriesId & seasonNumber exist', () => {
  assert.equal(
    getSeasonDedupKey({ instanceId: 2, seriesId: 12, seasonNumber: 1 }),
    '2:season:12:1'
  );
  assert.equal(getSeasonDedupKey({ instanceId: 1 }), null);
});
