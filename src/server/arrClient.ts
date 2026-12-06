import type { ActiveQueueEntry } from '../shared/queuePlanner.ts';
import type { ArrInstanceRecord } from './db.ts';
import type { RawArrIndexer, RawArrRelease, WantedMediaItem } from './mockArr.ts';

export function validateArrUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid base URL format');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Base URL must use http:// or https://');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === '169.254.169.254' ||
    host === 'metadata.google.internal' ||
    host.endsWith('.internal.cloudapp.net')
  ) {
    throw new Error('Blocked metadata endpoint URL');
  }
  return parsed;
}

interface ArrFetchOptions {
  init?: RequestInit;
  signal?: AbortSignal;
  timeoutMs?: number;
}

async function arrFetch<T>(
  baseUrl: string,
  apiKey: string,
  endpoint: string,
  options: ArrFetchOptions = {}
): Promise<T> {
  const parsed = validateArrUrl(baseUrl);
  const cleanBase = parsed.toString().replace(/\/+$/, '');
  const url = `${cleanBase}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;
  const timeoutSignal = AbortSignal.timeout(options.timeoutMs ?? 20000);
  const combinedSignal = options.signal
    ? AbortSignal.any([options.signal, timeoutSignal])
    : timeoutSignal;

  const res = await fetch(url, {
    ...(options.init || {}),
    headers: {
      'X-Api-Key': apiKey,
      'Content-Type': 'application/json',
      ...(options.init?.headers || {}),
    },
    signal: combinedSignal,
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`*arr API ${res.status} ${res.statusText}: ${body.slice(0, 180)}`);
  }

  return (await res.json()) as T;
}

export async function testArrConnection(
  baseUrl: string,
  apiKey: string
): Promise<{ ok: boolean; version: string; appName: string; osName?: string }> {
  const data = await arrFetch<{
    version?: string;
    appName?: string;
    osName?: string;
  }>(baseUrl, apiKey, '/api/v3/system/status', { timeoutMs: 12000 });

  return {
    ok: true,
    version: String(data.version || 'unknown'),
    appName: String(data.appName || 'Arr'),
    osName: data.osName ? String(data.osName) : undefined,
  };
}

export async function fetchArrIndexers(
  instance: ArrInstanceRecord,
  signal?: AbortSignal
): Promise<RawArrIndexer[]> {
  const raw = await arrFetch<Array<Record<string, unknown>>>(
    instance.baseUrl,
    instance.apiKey,
    '/api/v3/indexer',
    { signal, timeoutMs: 15000 }
  );
  return raw.map((item) => ({
    id: Number(item.id),
    name: String(item.name || `Indexer ${item.id}`),
    protocol: String(item.protocol || 'torrent').toLowerCase(),
    enableRss: Boolean(item.enableRss),
    enableAutomaticSearch: Boolean(item.enableAutomaticSearch),
    enableInteractiveSearch: item.enableInteractiveSearch !== false,
    tags: Array.isArray(item.tags) ? item.tags : [],
  }));
}

export async function fetchArrQueue(
  instance: ArrInstanceRecord,
  signal?: AbortSignal
): Promise<{ entries: ActiveQueueEntry[]; activeDownloadCount: number }> {
  const endpoint =
    instance.type === 'sonarr'
      ? '/api/v3/queue?page=1&pageSize=200&includeEpisode=true'
      : '/api/v3/queue?page=1&pageSize=200';
  const data = await arrFetch<{ records?: Array<Record<string, unknown>> }>(
    instance.baseUrl,
    instance.apiKey,
    endpoint,
    { signal, timeoutMs: 15000 }
  );
  const records = Array.isArray(data.records) ? data.records : [];
  const entries: ActiveQueueEntry[] = [];
  const uniqueDownloads = new Set<string>();

  for (const rec of records) {
    const status = String(rec.status || '').toLowerCase();
    const trackedState = String(rec.trackedDownloadState || '').toLowerCase();
    const isFinished = status === 'completed' || trackedState === 'imported';
    const downloadKey = String(rec.downloadId || rec.id || '');

    if (!isFinished && downloadKey) {
      uniqueDownloads.add(downloadKey);
    }

    const ep = rec.episode as Record<string, unknown> | undefined;
    const title = String(rec.title || '');
    const seasonNumber =
      rec.seasonNumber !== undefined
        ? Number(rec.seasonNumber)
        : ep?.seasonNumber !== undefined
          ? Number(ep.seasonNumber)
          : undefined;
    const isFullSeason =
      Boolean(rec.seasonSearch) ||
      (/\bS\d{1,2}\b/i.test(title) && !/\bS\d{1,2}E\d{1,3}\b/i.test(title));

    entries.push({
      instanceId: instance.id,
      movieId: rec.movieId ? Number(rec.movieId) : undefined,
      episodeId: rec.episodeId ? Number(rec.episodeId) : undefined,
      seriesId: rec.seriesId ? Number(rec.seriesId) : undefined,
      seasonNumber,
      fullSeason: isFullSeason,
      status: isFinished ? 'completed' : status || 'downloading',
    });
  }

  return {
    entries,
    activeDownloadCount: uniqueDownloads.size,
  };
}

export async function fetchArrWanted(
  instance: ArrInstanceRecord,
  includeCutoffUnmet: boolean,
  signal?: AbortSignal
): Promise<WantedMediaItem[]> {
  const items: WantedMediaItem[] = [];
  const seenKeys = new Set<string>();
  const seriesCache = new Map<number, Record<string, unknown>>();

  const baseQuery =
    instance.type === 'sonarr'
      ? 'page=1&pageSize=50&monitored=true&includeSeries=true&sortKey=airDateUtc&sortDirection=descending'
      : 'page=1&pageSize=50&monitored=true';

  const endpoints = [`/api/v3/wanted/missing?${baseQuery}`];
  if (includeCutoffUnmet) {
    endpoints.push(`/api/v3/wanted/cutoff?${baseQuery}`);
  }

  for (const ep of endpoints) {
    if (signal?.aborted) break;
    const isCutoff = ep.includes('/cutoff');
    const data = await arrFetch<{ records?: Array<Record<string, unknown>> }>(
      instance.baseUrl,
      instance.apiKey,
      ep,
      { signal, timeoutMs: 25000 }
    );
    const records = Array.isArray(data.records) ? data.records : [];

    for (const rec of records) {
      if (signal?.aborted) break;
      if (instance.type === 'radarr') {
        const movieId = Number(rec.id);
        const key = `movie-${movieId}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);

        const runtime = Number(rec.runtime || 120) || 120;
        const year = Number(rec.year || 0);
        const movieTitle = String(rec.title || `Movie #${movieId}`);
        items.push({
          id: `${instance.id}-movie-${movieId}`,
          instanceId: instance.id,
          instanceName: instance.name,
          instanceType: 'radarr',
          mediaType: 'movie',
          externalId: movieId,
          matchTitle: movieTitle,
          title: movieTitle,
          subtitle: `${year || 'Movie'} · ${runtime} min · ${isCutoff ? 'Cutoff Unmet' : 'Missing'}`,
          year,
          runtimeMin: runtime,
          monitored: Boolean(rec.monitored ?? true),
          hasFile: Boolean(rec.hasFile),
          cutoffUnmet: isCutoff,
        });
      } else {
        const episodeId = Number(rec.id);
        const seriesId = Number(
          rec.seriesId ||
            ((rec.series as Record<string, unknown> | undefined)?.id ?? 0)
        );
        let series =
          (rec.series as Record<string, unknown> | undefined) || undefined;

        if ((!series || !series.title) && seriesId > 0) {
          if (seriesCache.has(seriesId)) {
            series = seriesCache.get(seriesId);
          } else {
            try {
              const fetchedSeries = await arrFetch<Record<string, unknown>>(
                instance.baseUrl,
                instance.apiKey,
                `/api/v3/series/${seriesId}`,
                { signal, timeoutMs: 12000 }
              );
              seriesCache.set(seriesId, fetchedSeries);
              series = fetchedSeries;
            } catch {
              // ignore if aborted or single lookup fails
            }
          }
        }

        const safeSeries = series || {};
        const seasonNumber = Number(rec.seasonNumber ?? 1);
        const episodeNumber = Number(rec.episodeNumber ?? 1);
        const runtime = Number(safeSeries.runtime || rec.runtime || 45) || 45;
        const seriesTitle = String(
          safeSeries.title || rec.seriesTitle || `Series #${seriesId}`
        );

        const key = `ep-${episodeId}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);

        let monitoredEpisodeCount = 1;
        if (Array.isArray(safeSeries.seasons)) {
          const matchedSeason = (
            safeSeries.seasons as Array<Record<string, unknown>>
          ).find((s) => Number(s.seasonNumber) === seasonNumber);
          const stats = matchedSeason?.statistics as
            | Record<string, unknown>
            | undefined;
          if (stats && Number(stats.episodeCount) > 0) {
            monitoredEpisodeCount = Number(stats.episodeCount);
          }
        }

        const epLabel = `S${String(seasonNumber).padStart(2, '0')}E${String(episodeNumber).padStart(2, '0')}`;
        items.push({
          id: `${instance.id}-ep-${episodeId}`,
          instanceId: instance.id,
          instanceName: instance.name,
          instanceType: 'sonarr',
          mediaType: 'episode',
          externalId: episodeId,
          seriesId,
          seasonNumber,
          episodeNumber,
          episodeCount: monitoredEpisodeCount,
          matchTitle: seriesTitle,
          title: `${seriesTitle} — ${epLabel} ${String(rec.title || '')}`.trim(),
          subtitle: `${safeSeries.year || 'Series'} · ${runtime} min/ep (${monitoredEpisodeCount} eps in S${seasonNumber}) · ${isCutoff ? 'Cutoff Unmet' : 'Missing'}`,
          year: Number(safeSeries.year || 0),
          runtimeMin: runtime,
          monitored: Boolean(rec.monitored ?? true),
          hasFile: Boolean(rec.hasFile),
          cutoffUnmet: isCutoff,
        });
      }
    }
  }

  return items;
}

export async function fetchArrReleases(
  instance: ArrInstanceRecord,
  item: {
    mediaType: 'movie' | 'episode' | 'season';
    externalId: number;
    seriesId?: number;
    seasonNumber?: number;
  },
  signal?: AbortSignal
): Promise<RawArrRelease[]> {
  let endpoint = '';
  if (instance.type === 'radarr') {
    endpoint = `/api/v3/release?movieId=${encodeURIComponent(String(item.externalId))}`;
  } else if (
    item.mediaType === 'season' &&
    item.seriesId &&
    item.seasonNumber !== undefined
  ) {
    endpoint = `/api/v3/release?seriesId=${encodeURIComponent(String(item.seriesId))}&seasonNumber=${encodeURIComponent(String(item.seasonNumber))}`;
  } else {
    endpoint = `/api/v3/release?episodeId=${encodeURIComponent(String(item.externalId))}`;
  }

  const raw = await arrFetch<Array<Record<string, unknown>>>(
    instance.baseUrl,
    instance.apiKey,
    endpoint,
    { signal, timeoutMs: 65000 }
  );

  return raw.map((r) => {
    const rawMovieId = r.movieId ?? r.mappedMovieId;
    const rawSeriesId = r.seriesId ?? r.mappedSeriesId;
    return {
      guid: String(r.guid || ''),
      indexerId: Number(r.indexerId || 0),
      indexer: String(r.indexer || 'Unknown'),
      title: String(r.title || 'Unknown Release'),
      protocol: String(r.protocol || 'torrent').toLowerCase(),
      size: Number(r.size || 0),
      seeders: Number(r.seeders || 0),
      leechers: Number(r.leechers || 0),
      indexerFlags: Array.isArray(r.indexerFlags)
        ? r.indexerFlags.map(String)
        : typeof r.indexerFlags === 'string'
          ? r.indexerFlags.split(/[,\s]+/).filter(Boolean)
          : [],
      quality: (r.quality as RawArrRelease['quality']) || {},
      customFormatScore: Number(r.customFormatScore || 0),
      fullSeason: Boolean(r.fullSeason),
      episodeNumbers: Array.isArray(r.episodeNumbers)
        ? r.episodeNumbers.map(Number)
        : undefined,
      seasonNumber:
        r.seasonNumber !== undefined ? Number(r.seasonNumber) : undefined,
      rejected: Boolean(r.rejected),
      rejections: Array.isArray(r.rejections)
        ? r.rejections.map(String)
        : [],
      movieId:
        rawMovieId === null || rawMovieId === undefined
          ? undefined
          : Number(rawMovieId),
      seriesId:
        rawSeriesId === null || rawSeriesId === undefined
          ? undefined
          : Number(rawSeriesId),
      mappedTitle:
        typeof r.movieTitle === 'string'
          ? r.movieTitle
          : typeof r.seriesTitle === 'string'
            ? r.seriesTitle
            : null,
    };
  });
}

export async function grabArrRelease(
  instance: ArrInstanceRecord,
  guid: string,
  indexerId: number,
  signal?: AbortSignal
): Promise<unknown> {
  return arrFetch(instance.baseUrl, instance.apiKey, '/api/v3/release', {
    signal,
    timeoutMs: 30000,
    init: {
      method: 'POST',
      body: JSON.stringify({ guid, indexerId }),
    },
  });
}
