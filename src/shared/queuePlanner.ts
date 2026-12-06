export interface QueuePlanItem {
  id: string;
  instanceId: number;
  mediaType: 'movie' | 'episode' | 'season';
  externalId: number;
  seriesId?: number;
  seasonNumber?: number;
}

export interface ActiveQueueEntry {
  instanceId: number;
  movieId?: number;
  episodeId?: number;
  seriesId?: number;
  seasonNumber?: number;
  fullSeason?: boolean;
  status?: string;
}

export interface GrabBudgetInput {
  dryRun: boolean;
  maxGrabsPerScan: number;
  maxActiveDownloads: number;
  activeDownloads: number;
}

export interface GrabBudgetResult {
  canGrabMore: boolean;
  maxNewGrabs: number;
  blockReason: string | null;
}

/**
 * Round-robin interleave items by instanceId so a large backlog on one instance
 * (e.g. Radarr) never starves another instance (e.g. Sonarr) when grab caps are active.
 */
export function interleaveByInstance<T extends { instanceId: number }>(
  items: T[]
): T[] {
  const buckets = new Map<number, T[]>();
  const order: number[] = [];

  for (const item of items) {
    let list = buckets.get(item.instanceId);
    if (!list) {
      list = [];
      buckets.set(item.instanceId, list);
      order.push(item.instanceId);
    }
    list.push(item);
  }

  const interleaved: T[] = [];
  let depth = 0;
  let pushed = true;

  while (pushed) {
    pushed = false;
    for (const instId of order) {
      const list = buckets.get(instId)!;
      if (depth < list.length) {
        interleaved.push(list[depth]);
        pushed = true;
      }
    }
    depth += 1;
  }

  return interleaved;
}

/**
 * Build lookup sets of movies, episodes, and full-season packs already active in *arr queues
 * so Scorecarrd skips redundant indexer queries and duplicate grabs.
 */
export function buildActiveQueueIndex(entries: ActiveQueueEntry[]): {
  movieKeys: Set<string>;
  episodeKeys: Set<string>;
  seasonKeys: Set<string>;
} {
  const movieKeys = new Set<string>();
  const episodeKeys = new Set<string>();
  const seasonKeys = new Set<string>();

  for (const entry of entries) {
    const status = (entry.status || '').toLowerCase();
    if (status === 'completed') continue;

    if (entry.movieId && entry.movieId > 0) {
      movieKeys.add(`${entry.instanceId}:movie:${entry.movieId}`);
    }
    if (entry.episodeId && entry.episodeId > 0) {
      episodeKeys.add(`${entry.instanceId}:episode:${entry.episodeId}`);
    }
    if (
      entry.fullSeason &&
      entry.seriesId &&
      entry.seriesId > 0 &&
      entry.seasonNumber !== undefined
    ) {
      seasonKeys.add(
        `${entry.instanceId}:season:${entry.seriesId}:${entry.seasonNumber}`
      );
    }
  }

  return { movieKeys, episodeKeys, seasonKeys };
}

export function isItemAlreadyInQueue(
  item: QueuePlanItem,
  queueIndex: ReturnType<typeof buildActiveQueueIndex>
): boolean {
  if (item.mediaType === 'movie') {
    return queueIndex.movieKeys.has(`${item.instanceId}:movie:${item.externalId}`);
  }
  if (item.mediaType === 'episode') {
    if (queueIndex.episodeKeys.has(`${item.instanceId}:episode:${item.externalId}`)) {
      return true;
    }
  }
  if (item.seriesId && item.seasonNumber !== undefined) {
    if (
      queueIndex.seasonKeys.has(
        `${item.instanceId}:season:${item.seriesId}:${item.seasonNumber}`
      )
    ) {
      return true;
    }
  }
  return false;
}

export function getSeasonDedupKey(item: {
  instanceId: number;
  seriesId?: number;
  seasonNumber?: number;
}): string | null {
  if (!item.seriesId || item.seasonNumber === undefined) return null;
  return `${item.instanceId}:season:${item.seriesId}:${item.seasonNumber}`;
}

export function computeGrabBudget(input: GrabBudgetInput): GrabBudgetResult {
  if (input.dryRun) {
    const perScanCap =
      input.maxGrabsPerScan > 0 ? input.maxGrabsPerScan : Number.POSITIVE_INFINITY;
    return {
      canGrabMore: true,
      maxNewGrabs: perScanCap,
      blockReason: null,
    };
  }

  const queueHeadroom =
    input.maxActiveDownloads > 0
      ? Math.max(0, input.maxActiveDownloads - input.activeDownloads)
      : Number.POSITIVE_INFINITY;

  if (queueHeadroom === 0) {
    return {
      canGrabMore: false,
      maxNewGrabs: 0,
      blockReason: `Seedbox queue cap reached (${input.activeDownloads}/${input.maxActiveDownloads} active downloads in *arr queue)`,
    };
  }

  const perScanCap =
    input.maxGrabsPerScan > 0 ? input.maxGrabsPerScan : Number.POSITIVE_INFINITY;

  const maxNewGrabs = Math.min(queueHeadroom, perScanCap);
  return {
    canGrabMore: maxNewGrabs > 0,
    maxNewGrabs,
    blockReason: null,
  };
}
