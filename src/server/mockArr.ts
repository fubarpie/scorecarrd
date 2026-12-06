import type { ArrType, MaskedArrInstance } from './db.ts';

export interface WantedMediaItem {
  id: string;
  instanceId: number;
  instanceName: string;
  instanceType: ArrType;
  mediaType: 'movie' | 'episode' | 'season';
  externalId: number;
  seriesId?: number;
  seasonNumber?: number;
  episodeNumber?: number;
  episodeCount?: number;
  matchTitle: string;
  title: string;
  subtitle: string;
  year: number;
  runtimeMin: number;
  monitored: boolean;
  hasFile: boolean;
  cutoffUnmet: boolean;
}

export interface RawArrIndexer {
  id: number;
  name: string;
  protocol: string;
  enableRss: boolean;
  enableAutomaticSearch: boolean;
  enableInteractiveSearch: boolean;
  tags?: unknown[];
}

export interface RawArrRelease {
  guid: string;
  indexerId: number;
  indexer: string;
  title: string;
  protocol: string;
  size: number;
  seeders: number;
  leechers: number;
  indexerFlags: string[];
  quality: {
    quality?: {
      id?: number;
      name?: string;
      resolution?: number;
    };
  };
  customFormatScore: number;
  fullSeason?: boolean;
  episodeNumbers?: number[];
  seasonNumber?: number;
  rejected?: boolean;
  rejections?: string[];
  movieId?: number | null;
  seriesId?: number | null;
  mappedTitle?: string | null;
}

const GB = 1024 * 1024 * 1024;

export const MOCK_INSTANCES: MaskedArrInstance[] = [
  {
    id: -1,
    type: 'radarr',
    name: 'Demo Radarr v3 (Movies)',
    baseUrl: 'http://radarr.local:7878',
    apiKey: '••••••••',
    hasApiKey: true,
    enabled: true,
    lastTestedAt: new Date().toISOString(),
    lastVersion: '5.14.0.9383 (Demo)',
    lastStatus: 'healthy',
    createdAt: new Date().toISOString(),
  },
  {
    id: -2,
    type: 'sonarr',
    name: 'Demo Sonarr v4 (Series)',
    baseUrl: 'http://sonarr.local:8989',
    apiKey: '••••••••',
    hasApiKey: true,
    enabled: true,
    lastTestedAt: new Date().toISOString(),
    lastVersion: '4.0.11.2680 (Demo)',
    lastStatus: 'healthy',
    createdAt: new Date().toISOString(),
  },
];

export const MOCK_INDEXERS: Record<number, RawArrIndexer[]> = {
  [-1]: [
    {
      id: 101,
      name: 'BeyondHD',
      protocol: 'torrent',
      enableRss: false,
      enableAutomaticSearch: false,
      enableInteractiveSearch: true,
    },
    {
      id: 102,
      name: 'PassThePopcorn',
      protocol: 'torrent',
      enableRss: false,
      enableAutomaticSearch: false,
      enableInteractiveSearch: true,
    },
    {
      id: 103,
      name: 'TorrentLeech',
      protocol: 'torrent',
      enableRss: false,
      enableAutomaticSearch: false,
      enableInteractiveSearch: true,
    },
    {
      id: 104,
      name: '1337x',
      protocol: 'torrent',
      enableRss: false,
      enableAutomaticSearch: false,
      enableInteractiveSearch: true,
    },
    {
      id: 105,
      name: 'NZBgeek',
      protocol: 'usenet',
      enableRss: true,
      enableAutomaticSearch: false,
      enableInteractiveSearch: true,
    },
  ],
  [-2]: [
    {
      id: 201,
      name: 'BroadcastTheNet',
      protocol: 'torrent',
      enableRss: false,
      enableAutomaticSearch: false,
      enableInteractiveSearch: true,
    },
    {
      id: 202,
      name: 'Blutopia',
      protocol: 'torrent',
      enableRss: false,
      enableAutomaticSearch: false,
      enableInteractiveSearch: true,
    },
    {
      id: 203,
      name: 'TorrentGalaxy',
      protocol: 'torrent',
      enableRss: false,
      enableAutomaticSearch: false,
      enableInteractiveSearch: true,
    },
  ],
};

export const MOCK_WANTED_ITEMS: WantedMediaItem[] = [
  {
    id: 'mock-radarr-1001',
    instanceId: -1,
    instanceName: 'Demo Radarr v3 (Movies)',
    instanceType: 'radarr',
    mediaType: 'movie',
    externalId: 1001,
    matchTitle: 'Dune: Part Two',
    title: 'Dune: Part Two',
    subtitle: '2024 · 166 min · Missing',
    year: 2024,
    runtimeMin: 166,
    monitored: true,
    hasFile: false,
    cutoffUnmet: false,
  },
  {
    id: 'mock-radarr-1002',
    instanceId: -1,
    instanceName: 'Demo Radarr v3 (Movies)',
    instanceType: 'radarr',
    mediaType: 'movie',
    externalId: 1002,
    matchTitle: 'Blade Runner 2049',
    title: 'Blade Runner 2049',
    subtitle: '2017 · 164 min · Cutoff Unmet',
    year: 2017,
    runtimeMin: 164,
    monitored: true,
    hasFile: true,
    cutoffUnmet: true,
  },
  {
    id: 'mock-radarr-1003',
    instanceId: -1,
    instanceName: 'Demo Radarr v3 (Movies)',
    instanceType: 'radarr',
    mediaType: 'movie',
    externalId: 1003,
    matchTitle: 'Le Samourai',
    title: 'Le Samourai',
    subtitle: '1967 · 104 min · Missing',
    year: 1967,
    runtimeMin: 104,
    monitored: true,
    hasFile: false,
    cutoffUnmet: false,
  },
  {
    id: 'mock-sonarr-2001',
    instanceId: -2,
    instanceName: 'Demo Sonarr v4 (Series)',
    instanceType: 'sonarr',
    mediaType: 'season',
    externalId: 2001,
    seriesId: 2001,
    seasonNumber: 2,
    episodeCount: 10,
    matchTitle: 'Severance',
    title: 'Severance — Season 2',
    subtitle: '2025 · 10 eps x 50 min (500m pack) · Missing',
    year: 2025,
    runtimeMin: 50,
    monitored: true,
    hasFile: false,
    cutoffUnmet: false,
  },
  {
    id: 'mock-sonarr-2002',
    instanceId: -2,
    instanceName: 'Demo Sonarr v4 (Series)',
    instanceType: 'sonarr',
    mediaType: 'episode',
    externalId: 2002,
    seriesId: 2002,
    seasonNumber: 1,
    episodeNumber: 10,
    episodeCount: 1,
    matchTitle: 'Andor',
    title: 'Andor — S01E10 One Way Out',
    subtitle: '2022 · 48 min · Missing',
    year: 2022,
    runtimeMin: 48,
    monitored: true,
    hasFile: false,
    cutoffUnmet: false,
  },
];

export function getMockReleasesForItem(
  instanceId: number,
  externalId: number
): RawArrRelease[] {
  if (instanceId === -1 && externalId === 1001) {
    return [
      {
        guid: 'mock-dune-remux-public',
        indexerId: 104,
        indexer: '1337x',
        title: 'Dune.Part.Two.2024.2160p.UHD.BluRay.REMUX.DV.HDR10.TrueHD.Atmos-FraMeSToR',
        protocol: 'torrent',
        size: Math.round(78.4 * GB),
        seeders: 14,
        leechers: 29,
        indexerFlags: [],
        quality: { quality: { id: 31, name: 'Remux-2160p', resolution: 2160 } },
        customFormatScore: 1850,
      },
      {
        guid: 'mock-dune-bhd-web',
        indexerId: 101,
        indexer: 'BeyondHD',
        title: 'Dune.Part.Two.2024.2160p.MA.WEB-DL.DDP5.1.Atmos.DV.H.265-FLUX',
        protocol: 'torrent',
        size: Math.round(16.2 * GB),
        seeders: 42,
        leechers: 3,
        indexerFlags: ['Freeleech', 'Internal'],
        quality: { quality: { id: 18, name: 'WEBDL-2160p', resolution: 2160 } },
        customFormatScore: 1420,
      },
      {
        guid: 'mock-dune-tl-1080',
        indexerId: 103,
        indexer: 'TorrentLeech',
        title: 'Dune.Part.Two.2024.1080p.BluRay.x265.10bit.DDP5.1-QxR',
        protocol: 'torrent',
        size: Math.round(9.6 * GB),
        seeders: 26,
        leechers: 2,
        indexerFlags: [],
        quality: { quality: { id: 7, name: 'Bluray-1080p', resolution: 1080 } },
        customFormatScore: 980,
      },
      {
        guid: 'mock-dune-yts',
        indexerId: 104,
        indexer: '1337x',
        title: 'Dune.Part.Two.2024.1080p.WEBRip.x264.AAC-YTS',
        protocol: 'torrent',
        size: Math.round(2.1 * GB),
        seeders: 210,
        leechers: 45,
        indexerFlags: [],
        quality: { quality: { id: 5, name: 'WEBRip-1080p', resolution: 1080 } },
        customFormatScore: -500,
      },
      {
        guid: 'mock-dune-nzb',
        indexerId: 105,
        indexer: 'NZBgeek',
        title: 'Dune.Part.Two.2024.2160p.UHD.BluRay.REMUX-FraMeSToR',
        protocol: 'usenet',
        size: Math.round(76.0 * GB),
        seeders: 0,
        leechers: 0,
        indexerFlags: [],
        quality: { quality: { id: 31, name: 'Remux-2160p', resolution: 2160 } },
        customFormatScore: 1900,
      },
      {
        guid: 'mock-dune-wrong-movie',
        indexerId: 101,
        indexer: 'BeyondHD',
        title: 'Dune.2021.2160p.UHD.BluRay.x265.HDR.TrueHD.Atmos-TERMiNAL',
        protocol: 'torrent',
        size: Math.round(15.4 * GB),
        seeders: 58,
        leechers: 2,
        indexerFlags: ['Freeleech'],
        quality: { quality: { id: 19, name: 'Bluray-2160p', resolution: 2160 } },
        customFormatScore: 1600,
        movieId: 9999,
      },
    ];
  }

  if (instanceId === -1 && externalId === 1002) {
    return [
      {
        guid: 'mock-br2049-remux',
        indexerId: 101,
        indexer: 'BeyondHD',
        title: 'Blade.Runner.2049.2017.2160p.UHD.BluRay.REMUX.HEVC.TrueHD.Atmos-FraMeSToR',
        protocol: 'torrent',
        size: Math.round(64.5 * GB),
        seeders: 24,
        leechers: 2,
        indexerFlags: ['Freeleech'],
        quality: { quality: { id: 31, name: 'Remux-2160p', resolution: 2160 } },
        customFormatScore: 2100,
      },
      {
        guid: 'mock-br2049-encode',
        indexerId: 101,
        indexer: 'BeyondHD',
        title: 'Blade.Runner.2049.2017.2160p.UHD.BluRay.x265.10bit.HDR.TrueHD.Atmos-DON',
        protocol: 'torrent',
        size: Math.round(14.8 * GB),
        seeders: 31,
        leechers: 1,
        indexerFlags: ['Freeleech', 'Internal'],
        quality: { quality: { id: 19, name: 'Bluray-2160p', resolution: 2160 } },
        customFormatScore: 1650,
      },
      {
        guid: 'mock-br2049-1080',
        indexerId: 102,
        indexer: 'PassThePopcorn',
        title: 'Blade.Runner.2049.2017.1080p.BluRay.x264.DTS-HD.MA-DON',
        protocol: 'torrent',
        size: Math.round(11.4 * GB),
        seeders: 48,
        leechers: 0,
        indexerFlags: ['Freeleech'],
        quality: { quality: { id: 7, name: 'Bluray-1080p', resolution: 1080 } },
        customFormatScore: 1200,
      },
    ];
  }

  if (instanceId === -1 && externalId === 1003) {
    return [
      {
        guid: 'mock-samourai-ptp-remux',
        indexerId: 102,
        indexer: 'PassThePopcorn',
        title: 'Le.Samourai.1967.Criterion.1080p.BluRay.REMUX.AVC.FLAC-EPSiLON',
        protocol: 'torrent',
        size: Math.round(34.0 * GB),
        seeders: 7,
        leechers: 1,
        indexerFlags: ['Freeleech'],
        quality: { quality: { id: 30, name: 'Remux-1080p', resolution: 1080 } },
        customFormatScore: 1650,
      },
      {
        guid: 'mock-samourai-public-starve',
        indexerId: 104,
        indexer: '1337x',
        title: 'Le.Samourai.1967.1080p.BluRay.x264.AAC-RARBG',
        protocol: 'torrent',
        size: Math.round(1.6 * GB),
        seeders: 3,
        leechers: 2,
        indexerFlags: [],
        quality: { quality: { id: 7, name: 'Bluray-1080p', resolution: 1080 } },
        customFormatScore: 120,
      },
    ];
  }

  if (instanceId === -2 && externalId === 2001) {
    return [
      {
        guid: 'mock-sev-s02-4k-btn',
        indexerId: 201,
        indexer: 'BroadcastTheNet',
        title: 'Severance.S02.2160p.ATVP.WEB-DL.DDP5.1.Atmos.DV.HEVC-FLUX',
        protocol: 'torrent',
        size: Math.round(41.5 * GB),
        seeders: 38,
        leechers: 4,
        indexerFlags: ['Freeleech'],
        quality: { quality: { id: 18, name: 'WEBDL-2160p', resolution: 2160 } },
        customFormatScore: 1700,
        fullSeason: true,
        episodeNumbers: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
        seasonNumber: 2,
      },
      {
        guid: 'mock-sev-s02-1080-btn',
        indexerId: 201,
        indexer: 'BroadcastTheNet',
        title: 'Severance.S02.1080p.ATVP.WEB-DL.DDP5.1.H.264-NTb',
        protocol: 'torrent',
        size: Math.round(26.8 * GB),
        seeders: 52,
        leechers: 2,
        indexerFlags: ['Freeleech'],
        quality: { quality: { id: 3, name: 'WEBDL-1080p', resolution: 1080 } },
        customFormatScore: 1320,
        fullSeason: true,
        episodeNumbers: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
        seasonNumber: 2,
      },
      {
        guid: 'mock-sev-s02-public-megusta',
        indexerId: 203,
        indexer: 'TorrentGalaxy',
        title: 'Severance.S02.1080p.WEB.x265-MeGusta',
        protocol: 'torrent',
        size: Math.round(6.5 * GB),
        seeders: 145,
        leechers: 30,
        indexerFlags: [],
        quality: { quality: { id: 3, name: 'WEBDL-1080p', resolution: 1080 } },
        customFormatScore: 400,
        fullSeason: true,
        episodeNumbers: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
        seasonNumber: 2,
      },
    ];
  }

  return [
    {
      guid: 'mock-andor-e10-blu',
      indexerId: 202,
      indexer: 'Blutopia',
      title: 'Andor.S01E10.One.Way.Out.2160p.DSNP.WEB-DL.DDP5.1.Atmos.H.265-FLUX',
      protocol: 'torrent',
      size: Math.round(3.8 * GB),
      seeders: 29,
      leechers: 1,
      indexerFlags: ['Freeleech', 'Internal'],
      quality: { quality: { id: 18, name: 'WEBDL-2160p', resolution: 2160 } },
      customFormatScore: 1550,
      fullSeason: false,
      episodeNumbers: [10],
      seasonNumber: 1,
    },
    {
      guid: 'mock-andor-e10-tgx',
      indexerId: 203,
      indexer: 'TorrentGalaxy',
      title: 'Andor.S01E10.1080p.WEB.H264-CAKES',
      protocol: 'torrent',
      size: Math.round(2.4 * GB),
      seeders: 84,
      leechers: 12,
      indexerFlags: [],
      quality: { quality: { id: 3, name: 'WEBDL-1080p', resolution: 1080 } },
      customFormatScore: 300,
      fullSeason: false,
      episodeNumbers: [10],
      seasonNumber: 1,
    },
    {
      guid: 'mock-andor-wrong-ep',
      indexerId: 202,
      indexer: 'Blutopia',
      title: 'Andor.S01E08.Narkina.5.2160p.DSNP.WEB-DL.DDP5.1.H.265-FLUX',
      protocol: 'torrent',
      size: Math.round(3.5 * GB),
      seeders: 44,
      leechers: 1,
      indexerFlags: ['Freeleech'],
      quality: { quality: { id: 18, name: 'WEBDL-2160p', resolution: 2160 } },
      customFormatScore: 1550,
      fullSeason: false,
      episodeNumbers: [8],
      seasonNumber: 1,
      seriesId: 2002,
    },
  ];
}
