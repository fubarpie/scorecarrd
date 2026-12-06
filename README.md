# Scorecarrd

**Scorecarrd** is a self-hosted Radarr (v3) and Sonarr (v4) companion web application and background release-selection daemon. It replaces rigid waterfall tie-breakers and hard MB/min cutoffs with a continuous multi-variable **v2 Utility Engine** persisted in SQLite.

## Why Scorecarrd?

Radarr and Sonarr evaluate candidates using a strict waterfall (`Quality -> Custom Format Score -> Protocol -> Indexer Priority -> Seeds -> Size`). That often causes slow public torrents with minor Custom Format matches to beat fast private-tracker freeleech releases, or forces hard rejections on compact encodes and scarce remuxes.

Scorecarrd evaluates every candidate continuously across four axes:

1. **Bounded Swarm Velocity (Michaelis-Menten Asymptote)**: Rewards healthy seeders with diminishing returns above $K_{50}$, multiplying private seedbox peers by `privateMultiplier`.
2. **Tracker Trust & Ratio Economy**: Flat `privateTrustBonus` plus `freeleechBonus` when private + freeleech.
3. **Codec-Aware Goldilocks Bitrate & Soft Bloat Decay**: Normalizes size by runtime (`GB/hr`, including full-season pack episode runtime multipliers), awards HEVC/AV1 density credit (`hevcEfficiencyMult`), penalizes bit-starved encodes (`-65 * deficit^1.5`), and applies smooth rational decay above `sweetSpotGbPerHr` with zero upper hard cutoffs.
4. **Resolution Uplift & Emergency Fallback**: Modest `bonus2160p` uplift so compact 4K beats 1080p while bloated 4K yields, plus optional `-45` penalty 720p emergency fallback when zero eligible `>= 1080p` torrents exist.

## Quick Start

### Option A: Pull from GitHub Container Registry (GHCR)

Pushing this repository to GitHub triggers `.github/workflows/docker-publish.yml`, publishing multi-arch (`linux/amd64`, `linux/arm64`) images to `ghcr.io/<owner>/<repo>:latest`.

```bash
GITHUB_REPO=your-username/scorecarrd docker compose pull
GITHUB_REPO=your-username/scorecarrd docker compose up -d
```

Or run directly with `docker run`:

```bash
docker run -d \
  --name scorecarrd \
  --restart unless-stopped \
  -p 7890:7890 \
  -v ./config:/config \
  -e TZ=America/Los_Angeles \
  ghcr.io/your-username/scorecarrd:latest
```

### Option B: Build Locally from Source

```bash
docker compose up -d --build
```

Open `http://localhost:7890`. Persistent SQLite state is stored at `/config/scorecarrd.db` (mapped to `./config` on the host).

## Local Development

```bash
npm install
npm run dev
```

Run scoring engine unit tests:

```bash
npx --yes tsx --test src/shared/scoringEngine.test.ts
```

## Recommended Radarr / Sonarr Setup

1. Keep Scorecarrd in **Dry-Run Mode** (enabled by default) while tuning sliders in **Utility Tuner & Sandbox Arena**.
2. Add your Radarr and Sonarr instances in **Connections & Indexers**, test connections, and click **Sync Indexers from *arr** to classify Private vs. Public trackers.
3. Before switching Scorecarrd to **Live Grab**, disable **Automatic Search** and **RSS Sync** on your indexers inside Radarr and Sonarr (keep **Interactive Search** enabled) so Scorecarrd handles release selection cleanly.
4. Optionally point Radarr, Sonarr, Overseerr, or Jellyseerr webhooks to `POST http://scorecarrd:7890/api/webhook/trigger` for immediate evaluation when new media is requested.
