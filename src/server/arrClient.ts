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

async function arrFetch<T>(
  baseUrl: string,
  apiKey: string,
  endpoint: string,
  init: RequestInit = {}
): Promise<T> {
  const parsed = validateArrUrl(baseUrl);
  const cleanBase = parsed.toString().replace(/\/+$/, '');
  const url = `${cleanBase}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;

  const res = await fetch(url, {
    ...init,
    headers: {
      'X-Api-Key': apiKey,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
    signal: AbortSignal.timeout(15000),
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
  }>(baseUrl, apiKey, '/api/v3/system/status');

  return {
    ok: true,
    version: String(data.version || 'unknown'),
    appName: String(data.appName || 'Arr'),
    osName: data.osName ? String(data.osName) : undefined,
  };
}

export async function fetchArrIndexers(
  instance: ArrInstanceRecord
): Promise<RawArrIndexer[]> {
  const raw = await arrFetch<Array<Record<string, unknown>>>(
    instance.baseUrl,
    instance.apiKey,
    '/api/v3/indexer'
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

export async function fetchArrWanted(
  instance: ArrInstanceRecord,
  includeCutoffUnmet: boolean
): Promise<WantedMediaItem[]> {
  const items: WantedMediaItem[] = [];
  const seenKeys = new Set<string>();

  const endpoints = ['/api/v3/wanted/missing?page=1&pageSize=25&monitored=true'];
  if (includeCutoffUnmet) {
    endpoints.push('/api/v3/wanted/cutoff?page=1&pageSize=25&monitored=true');
  }

  for (const ep of endpoints) {
    const isCutoff = ep.includes('/cutoff');
    const data = await arrFetch<{ records?: Array<Record<string, unknown>> }>(
      instance.baseUrl,
      instance.apiKey,
      ep
    );
    const records = Array.isArray(data.records) ? data.records : [];

    for (const rec of records) {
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
        const series = (rec.series as Record<string, unknown> | undefined) || {};
        const seriesId = Number(rec.seriesId || series.id || 0);
        const seasonNumber = Number(rec.seasonNumber || 1);
        const episodeNumber = Number(rec.episodeNumber || 1);
        const runtime = Number(series.runtime || rec.runtime || 45) || 45;
        const seriesTitle = String(series.title || `Series #${seriesId}`);

        const key = `ep-${episodeId}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);

        let monitoredEpisodeCount = 1;
        if (Array.isArray(series.seasons)) {
          const matchedSeason = (series.seasons as Array<Record<string, unknown>>).find(
            (s) => Number(s.seasonNumber) === seasonNumber
          );
          const stats = matchedSeason?.statistics as Record<string, unknown> | undefined;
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
          subtitle: `${series.year || 'Series'} · ${runtime} min/ep (${monitoredEpisodeCount} eps in S${seasonNumber}) · ${isCutoff ? 'Cutoff Unmet' : 'Missing'}`,
          year: Number(series.year || 0),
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
  item: { mediaType: 'movie' | 'episode' | 'season'; externalId: number; seriesId?: number; seasonNumber?: number }
): Promise<RawArrRelease[]> {
  let endpoint = '';
  if (instance.type === 'radarr') {
    endpoint = `/api/v3/release?movieId=${encodeURIComponent(String(item.externalId))}`;
  } else if (item.mediaType === 'season' && item.seriesId && item.seasonNumber !== undefined) {
    endpoint = `/api/v3/release?seriesId=${encodeURIComponent(String(item.seriesId))}&seasonNumber=${encodeURIComponent(String(item.seasonNumber))}`;
  } else {
    endpoint = `/api/v3/release?episodeId=${encodeURIComponent(String(item.externalId))}`;
  }

  const raw = await arrFetch<Array<Record<string, unknown>>>(
    instance.baseUrl,
    instance.apiKey,
    endpoint
  );

  return raw.map((r) => ({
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
      r.movieId === null || r.movieId === undefined
        ? r.movieId === null
          ? null
          : undefined
        : Number(r.movieId),
    seriesId:
      r.seriesId === null || r.seriesId === undefined
        ? r.seriesId === null
          ? null
          : undefined
        : Number(r.seriesId),
    mappedTitle:
      typeof r.movieTitle === 'string'
        ? r.movieTitle
        : typeof r.seriesTitle === 'string'
          ? r.seriesTitle
          : null,
  }));
}

export async function grabArrRelease(
  instance: ArrInstanceRecord,
  guid: string,
  indexerId: number
): Promise<unknown> {
  return arrFetch(instance.baseUrl, instance.apiKey, '/api/v3/release', {
    method: 'POST',
    body: JSON.stringify({ guid, indexerId }),
  });
}
