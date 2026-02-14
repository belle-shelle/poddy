# Next.js Implementation Plan — Podcast Ad-Skip Platform

**Status:** Ready for engineering phase  
**MVP Features:** Podcast explorer, captions, ad detection, skip buttons  
**Timeline:** Phase 1 (MVP) → Phase 2 (Auth/Analytics) → Phase 3 (Creator Dashboard)

---

## Architecture Overview

```
app/
  ├── layout.tsx                          # Root layout (nav, providers)
  ├── page.tsx                            # Podcast explorer grid
  ├── podcast/
  │   ├── [slug]/
  │   │   ├── page.tsx                    # Single podcast view
  │   │   └── player.tsx                  # Video player component (Client)
  ├── api/
  │   ├── podcasts/
  │   │   ├── route.ts                    # GET /api/podcasts (list all)
  │   │   └── [slug]/
  │   │       ├── route.ts                # GET /api/podcasts/[slug] (single)
  │   │       └── episodes/
  │   │           └── route.ts            # GET /api/podcasts/[slug]/episodes
  │   ├── refresh/
  │   │   └── route.ts                    # POST /api/refresh (trigger RSS sync)
  │   ├── search/
  │   │   └── route.ts                    # GET /api/search?q=... (search podcasts)
  │   └── analytics/
  │       └── route.ts                    # POST /api/analytics (track skips)
  └── lib/
      ├── podcasts.ts                     # Podcast data layer
      ├── episodes.ts                     # Episode data + gap detection
      ├── captions.ts                     # VTT parsing utilities
      ├── gaps.ts                         # Ad gap detection logic
      └── types.ts                        # TypeScript interfaces
```

---

## Database Schema (PostgreSQL or SQLite)

```sql
-- Podcasts table
CREATE TABLE podcasts (
  id SERIAL PRIMARY KEY,
  slug VARCHAR(255) UNIQUE NOT NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  cover_url VARCHAR(500),
  has_captions BOOLEAN DEFAULT FALSE,
  total_episodes INT DEFAULT 0,
  last_updated_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW()
);

-- Episodes table
CREATE TABLE episodes (
  id SERIAL PRIMARY KEY,
  podcast_id INT REFERENCES podcasts(id),
  slug VARCHAR(255) NOT NULL,
  title VARCHAR(255) NOT NULL,
  duration_seconds INT,
  publish_date TIMESTAMP,
  audio_url VARCHAR(500),
  caption_url VARCHAR(500) NULL,
  has_captions BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT NOW(),
  UNIQUE(podcast_id, slug)
);

-- Ad gaps table
CREATE TABLE ad_gaps (
  id SERIAL PRIMARY KEY,
  episode_id INT REFERENCES episodes(id),
  gap_start_seconds INT NOT NULL,
  gap_end_seconds INT NOT NULL,
  gap_duration_seconds INT,
  detected_at TIMESTAMP DEFAULT NOW()
);

-- Analytics table (skip tracking)
CREATE TABLE skip_events (
  id SERIAL PRIMARY KEY,
  episode_id INT REFERENCES episodes(id),
  user_id VARCHAR(255), -- Anonymous UUID
  skip_count INT DEFAULT 1,
  timestamp TIMESTAMP DEFAULT NOW()
);

-- Captions table (for caching)
CREATE TABLE captions (
  id SERIAL PRIMARY KEY,
  episode_id INT REFERENCES episodes(id) UNIQUE,
  vtt_content TEXT,
  cached_at TIMESTAMP DEFAULT NOW()
);
```

---

## UI Components

### Server Components

**`app/page.tsx`** — Podcast Explorer
- Fetches all podcasts (with `hasClosedCaptions` flag)
- Renders podcast grid
- **Props:** `searchParams` for filtering/sorting
- **Data:** Server-rendered, cached

**`app/podcast/[slug]/page.tsx`** — Single Podcast
- Fetches podcast metadata + all episodes
- Displays podcast header, description, episode list
- **Props:** `params.slug`
- **Data:** Cached with revalidation tags

**`app/podcast/[slug]/EpisodeCard.tsx`** (Server)
- Renders episode metadata
- **Props:** Episode object with gaps
- **Data:** Pre-computed gap data from API

### Client Components

**`app/podcast/[slug]/player.tsx`** — Video Player (Client)
- HTML5 `<video>` with controls
- Captions toggling
- **Props:** Episode object, ad gaps array
- **State:** currentTime, isPlaying, captionsOn
- **Interaction:** Play, pause, seek, skip buttons

**`app/components/SkipButton.tsx`** (Client)
- Red button: "Skip (X:XX)"
- **Props:** gap start/end times, video ref
- **Behavior:** Seek to gap end on click
- **Tracking:** Fire analytics event

**`app/components/PodcastGrid.tsx`** (Client)
- Renders podcast tiles with lazy loading
- Click to navigate to single podcast
- **Props:** podcasts array, loading state
- **Filtering:** Client-side sort/filter UI

**`app/components/SearchBar.tsx`** (Client)
- Debounced search input
- **Props:** onSearch callback
- **Behavior:** Updates URL searchParams, triggers server re-render

**`app/components/CaptionToggle.tsx`** (Client)
- CC button to toggle captions
- **Props:** video ref, isOn state
- **Interaction:** Toggles `<track>` visibility

---

## Backend APIs

### `/api/podcasts` (GET)
**Purpose:** List all podcasts  
**Query Params:**
- `hasClosedCaptions?` — Filter by caption availability
- `sort?` — "recent", "alphabetical", "popular"
- `limit?` — Default 50
- `offset?` — Pagination

**Response:**
```json
{
  "podcasts": [
    {
      "id": 1,
      "slug": "shell-game",
      "name": "Shell Game",
      "description": "...",
      "coverUrl": "/covers/shell-game.jpg",
      "hasClosedCaptions": true,
      "totalEpisodes": 15,
      "latestEpisodeDate": "2026-01-21"
    }
  ],
  "total": 152,
  "hasClosedCaptions": 14
}
```

### `/api/podcasts/[slug]` (GET)
**Purpose:** Get single podcast metadata  
**Response:**
```json
{
  "id": 1,
  "slug": "shell-game",
  "name": "Shell Game",
  "description": "...",
  "coverUrl": "/covers/shell-game.jpg",
  "hasClosedCaptions": true,
  "totalEpisodes": 15
}
```

### `/api/podcasts/[slug]/episodes` (GET)
**Purpose:** Get all episodes for a podcast  
**Query Params:**
- `limit?` — Default 20
- `offset?` — Pagination

**Response:**
```json
{
  "episodes": [
    {
      "id": 101,
      "slug": "episode-8-launch",
      "title": "Episode 8: Launch",
      "durationSeconds": 3513,
      "publishDate": "2026-01-21",
      "audioUrl": "/podcasts/Shell_Game/2026-01-21_Episode_8_Launch.mp3",
      "captionUrl": "/podcasts/Shell_Game/2026-01-21_Episode_8_Launch.vtt",
      "hasClosedCaptions": true,
      "adGaps": [
        {
          "startSeconds": 11,
          "endSeconds": 22,
          "durationSeconds": 11
        }
      ]
    }
  ],
  "total": 15
}
```

### `/api/search` (GET)
**Purpose:** Search podcasts + episodes  
**Query Params:**
- `q` — Search query
- `type?` — "podcasts", "episodes", "all"

**Response:**
```json
{
  "results": [
    {
      "type": "podcast",
      "id": 1,
      "name": "Shell Game",
      "slug": "shell-game"
    },
    {
      "type": "episode",
      "id": 101,
      "title": "Episode 8: Launch",
      "podcastSlug": "shell-game"
    }
  ]
}
```

### `/api/refresh` (POST)
**Purpose:** Trigger RSS sync + gap detection  
**Auth:** Secret token in env (for cron job)  
**Body:**
```json
{
  "secret": "REFRESH_SECRET"
}
```

**Response:**
```json
{
  "success": true,
  "podcastsUpdated": 152,
  "episodesAdded": 24,
  "gapsDetected": 18
}
```

### `/api/analytics` (POST)
**Purpose:** Track user skip events  
**Auth:** Optional (can be anonymous)  
**Body:**
```json
{
  "episodeId": 101,
  "userId": "uuid-v4",
  "skipsPerEpisode": 2,
  "totalWatchTime": 2400
}
```

**Response:**
```json
{
  "success": true,
  "recorded": true
}
```

---

## Data Layer (`lib/`)

### `lib/podcasts.ts`
```typescript
export async function getPodcasts(filters?: {
  hasClosedCaptions?: boolean;
  sort?: "recent" | "alphabetical";
  limit?: number;
  offset?: number;
}): Promise<Podcast[]>;

export async function getPodcast(slug: string): Promise<Podcast | null>;

export async function searchPodcasts(query: string): Promise<Podcast[]>;
```

### `lib/episodes.ts`
```typescript
export async function getEpisodes(
  podcastSlug: string,
  limit?: number,
  offset?: number
): Promise<Episode[]>;

export async function getEpisode(
  podcastSlug: string,
  episodeSlug: string
): Promise<Episode | null>;

export async function getEpisodeWithGaps(episodeId: number): Promise<EpisodeWithGaps>;
```

### `lib/gaps.ts`
```typescript
export async function detectAdGaps(
  episodeId: number,
  durationSeconds: number,
  vttContent: string
): Promise<AdGap[]>;

export async function saveAdGaps(
  episodeId: number,
  gaps: AdGap[]
): Promise<void>;
```

### `lib/captions.ts`
```typescript
export function parseVTT(vttContent: string): {
  start: number; // milliseconds
  end: number;   // milliseconds
} | null;

export async function fetchAndParseCaption(
  captionUrl: string
): Promise<VTTRange | null>;
```

### `lib/types.ts`
```typescript
export interface Podcast {
  id: number;
  slug: string;
  name: string;
  description: string;
  coverUrl: string;
  hasClosedCaptions: boolean;
  totalEpisodes: number;
  lastUpdatedAt: Date;
}

export interface Episode {
  id: number;
  podcastId: number;
  slug: string;
  title: string;
  durationSeconds: number;
  publishDate: Date;
  audioUrl: string;
  captionUrl?: string;
  hasClosedCaptions: boolean;
}

export interface EpisodeWithGaps extends Episode {
  adGaps: AdGap[];
}

export interface AdGap {
  startSeconds: number;
  endSeconds: number;
  durationSeconds: number;
}
```

---

## Caching Strategy

**Server Components:**
- `getPodcasts()` → Cache revalidated daily OR on `/api/refresh`
- `getPodcast(slug)` → Cache revalidated daily
- `getEpisodes(slug)` → Cache revalidated when new episodes added

**Data Tags:**
```typescript
cacheTag('podcasts');
cacheTag(`podcast:${slug}`);
cacheTag(`podcast:${slug}:episodes`);
cacheTag(`episode:${episodeId}:gaps`);
```

**Revalidation:**
```typescript
// On refresh endpoint
revalidateTag('podcasts');
revalidateTag(`podcast:${slug}`);
```

---

## Authentication (Phase 2)

**Routes requiring auth:**
- `POST /api/analytics` (optional, for tracking)
- Creator dashboard (future)

**Strategy:**
- NextAuth.js + OAuth (Google, Apple)
- Anonymous tracking via UUID in localStorage
- Optional login for creator analytics

---

## Performance Optimizations

1. **Image Optimization:** Use `next/image` for podcast covers
2. **Streaming:** Stream episode list on podcast page
3. **Code Splitting:** Dynamic imports for player on demand
4. **ISR (Incremental Static Regeneration):** Revalidate podcasts every 24h
5. **Database Indexing:** Index on `podcast.slug`, `episode.podcast_id`, `episode.has_captions`

---

## Environment Variables

```env
# Database
DATABASE_URL=postgresql://user:pass@localhost/podcasts

# Authentication
NEXTAUTH_SECRET=...
NEXTAUTH_URL=https://podcasts.app

# Cron/Refresh
REFRESH_SECRET=super-secret-token

# Analytics (optional)
POSTHOG_KEY=...

# File Storage
PODCAST_AUDIO_DIR=/Music/podcasts
PODCAST_CAPTION_DIR=/Music/podcasts
```

---

## Migration Path from PoC

**Step 1: Data Layer Setup**
- Create database with schema above
- Migrate podcast metadata from `.metadata/` JSON files
- Compute and store ad gaps in `ad_gaps` table

**Step 2: API Routes**
- Build `/api/podcasts/*` routes backed by database
- Wire up search and analytics endpoints
- Implement revalidation on `/api/refresh`

**Step 3: UI Components**
- Build Server Components (Explorer, Single Podcast)
- Build Client Components (Player, Skip Buttons)
- Replace static HTML with dynamic Next.js pages

**Step 4: Caching & Performance**
- Test ISR strategies
- Optimize images and fonts
- Monitor Core Web Vitals

**Step 5: Analytics**
- Add skip tracking to API
- Display stats on creator dashboard (future)

---

## Deployment

**Vercel (Recommended):**
- Built-in Next.js support
- Automatic caching optimizations
- Analytics included

**Self-Hosted:**
- Node.js server running `next start`
- PostgreSQL for persistence
- Nginx for reverse proxy

---

## Success Metrics (MVP)

- [ ] All 152 podcasts queryable via API
- [ ] 14 podcasts with accurate ad gap detection
- [ ] <500ms page load time
- [ ] Skip button click tracking working
- [ ] Mobile-responsive UI
- [ ] Accessible player (captions, keyboard nav)

---

## Timeline Estimate

| Phase | Duration | Deliverables |
|-------|----------|--------------|
| **DB Setup** | 1 week | Schema, migration, indexing |
| **API Routes** | 2 weeks | All endpoints, error handling |
| **UI Components** | 2 weeks | Explorer, player, skip buttons |
| **Testing & Optimization** | 1 week | Performance, accessibility, analytics |
| **Deployment** | 1 week | Vercel setup, CI/CD, monitoring |
| **Total** | ~7-8 weeks | MVP ready for investors |

