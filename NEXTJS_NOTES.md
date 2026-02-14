# Next.js Framework Review - Migration Strategy Notes

**Date:** February 11, 2026  
**Status:** Ready to start planning the conversion to a real app

---

## TL;DR - What Makes Next.js Special

Next.js is **React for full-stack apps**. It handles:
- **File-based routing** (folders = routes, no manual config)
- **Server & Client rendering** (choose per-component)
- **Built-in data fetching** (Server-side, secure secrets)
- **Automatic optimization** (images, fonts, code splitting)
- **Easy deployment** (Vercel, Node.js, Docker, static)

For our podcast app: We can build the whole thing in one codebase (frontend + backend API).

---

## Key Concepts for Our Podcast Migration

### 1. **File-Based Routing (Game Changer)**

No more manual route configs. Folder structure = URL structure:

```
app/
  layout.tsx          → Root layout (HTML, nav, providers)
  page.tsx            → / (home)
  podcast/
    [id]/
      page.tsx        → /podcast/123 (dynamic route)
    route.ts          → API endpoint: GET /api/podcast
  api/
    podcasts/
      route.ts        → GET /api/podcasts (list all)
      [id]/
        route.ts      → GET /api/podcasts/123
```

**For us:** Can move the Express server logic into `app/api/` route handlers. No separate server.js needed.

### 2. **Server Components (Default)**

By default, components run **on the server**. This is huge:
- ✅ Direct database access (no API call needed)
- ✅ Secrets stay secret (API keys never hit the browser)
- ✅ Smaller JS bundles (logic runs server-side)
- ✅ Better performance (HTML pre-rendered)

Only use `'use client'` for interactive parts (state, event handlers, hooks, browser APIs).

**Example for our app:**
```typescript
// app/podcast/[id]/page.tsx - Server Component by default
export default async function PodcastPage({ params }) {
  // Safe to access database directly here
  const episodes = await db.episodes.find({ podcastId: params.id });
  
  return (
    <PodcastView episodes={episodes}>
      <Player episodes={episodes} />  {/* Becomes Client Component */}
    </PodcastView>
  );
}
```

### 3. **Data Fetching (Clean & Flexible)**

**Server Components:** Fetch anything (database, external APIs, file system)
- No overhead, immediate access
- Perfect for our podcast metadata, episode lists

**Client Components:** Use `use()` hook or libraries (SWR, React Query)
- Good for interactive filters, real-time updates

**Request Deduplication:**
- If multiple components fetch the same URL with same options in one render pass, Next.js combines them into one request
- Happens automatically

### 4. **Caching & Revalidation (Smart Static Generation)**

Next.js can cache (save) computed pages:

**On-Demand Cache Tags:**
```typescript
// Tag your cached data
import { cacheTag } from 'next/cache';

export async function getPodcasts() {
  'use cache';
  cacheTag('podcasts');
  return await db.podcasts.find();
}

// Later, when podcasts change:
import { revalidateTag } from 'next/cache';
revalidateTag('podcasts');  // Regenerate cached pages
```

**For our app:** 
- Cache the podcast list & metadata (changes at 1 AM with refresh job)
- Cache individual episode pages
- On RSS update, invalidate cache so new episodes show immediately

### 5. **Route Handlers (Backend APIs in Next.js)**

Instead of Express:

```typescript
// app/api/podcasts/route.ts
export async function GET(request: Request) {
  const podcasts = await db.podcasts.find();
  return Response.json(podcasts);
}

export async function POST(request: Request) {
  const data = await request.json();
  const newPodcast = await db.podcasts.create(data);
  return Response.json(newPodcast, { status: 201 });
}
```

GET is cached by default (can be overridden). Other methods (POST, PUT, DELETE) run per-request.

**For us:**
- `/api/podcasts` → list all (from parse-rss-schemas.js logic)
- `/api/podcasts/[id]/episodes` → episodes for a podcast
- `/api/refresh` → trigger schema update (triggered by cron)

### 6. **TypeScript First**

Next.js has built-in TypeScript support:
- Just rename `.js` → `.tsx`
- Turbopack compiles instantly
- Type inference on params, searchParams, etc.
- Better DX out of the box

### 7. **Deployment is Easy**

Multiple options:
- **Vercel (easiest):** Optimized for Next.js, free tier, auto-deploys on git push
- **Self-hosted Node.js:** Standard Node server, same as Express
- **Docker:** Include your Dockerfile, deploy anywhere
- **Static export:** If no dynamic features, host on any static provider

**For us:** Vercel would be ideal (free tier covers podcast explorer), or self-host on current infra.

---

## Architecture Plan: From Prototype to Real App

### Current Stack
```
podcast explorer (Express) → /Music/podcasts/schemas/ (JSON)
                          ↓
                      localhost:3000
```

### Next.js Stack
```
app/
  api/
    podcasts/
      route.ts          ← GET /api/podcasts (replaces Express)
    refresh/
      route.ts          ← POST /api/refresh (triggered by cron)
  podcast/
    [id]/
      page.tsx          ← Server-rendered page (replaces player.html)
      player.tsx        ← Client Component (media player, interactivity)
  page.tsx              ← Explorer UI (on-demand loading tiles)

public/
  music/podcasts/       ← Symlink to ~/Music/podcasts/ (audio files, images)

scripts/
  download-podcasts.js  ← Keep as-is, move to `scripts/`
  parse-rss-schemas.js  ← Keep as-is, move to `scripts/`
```

### Key Changes
1. **No Express server.js** - Routes go in `app/api/`
2. **No player.html** - Build as React component(s)
3. **Keep JSON schemas** - Read from filesystem in API handlers
4. **Keep cron jobs** - Point them at new `/api/refresh` endpoint
5. **Static assets** - Audio files served from `public/` or symlink

### Benefits
- Single codebase (no separate backend/frontend)
- Better type safety (TypeScript everywhere)
- Smaller deployment (no server.js, middleware, etc.)
- Streaming support (lazy-load episodes as tiles click)
- Easy to add features (comments, user accounts, etc. later)

---

## Migration Path (Step-by-Step)

### Phase 1: Setup & Scaffolding
1. Create new Next.js app: `npx create-next-app@latest`
2. Configure TypeScript, Tailwind, ESLint
3. Set up path aliases (`@/components`, `@/lib`, etc.)
4. Create `scripts/` folder, copy `download-podcasts.js` and `parse-rss-schemas.js`

### Phase 2: API Layer
1. Build `/api/podcasts` route handler (reads JSON schemas)
2. Build `/api/podcasts/[id]/episodes` route handler
3. Build `/api/refresh` endpoint (called by cron)
4. Test endpoints via `curl` or Postman

### Phase 3: UI Layer
1. Build `app/page.tsx` - explorer with on-demand tile loading
2. Build `app/podcast/[id]/page.tsx` - individual podcast view
3. Build `<Player>` Client Component (reuse audio player logic)
4. Add loading states, error handling, Suspense boundaries

### Phase 4: Optimization & Polish
1. Add image optimization (Next.js `<Image>` component)
2. Set up caching tags, revalidation
3. Add metadata (titles, descriptions, OG images)
4. Test performance, Core Web Vitals

### Phase 5: Deploy
1. Push to GitHub
2. Deploy to Vercel (or self-host on Node)
3. Configure environment variables
4. Test cron jobs in production

---

## Important Details for Our Specific Use Case

### Reading JSON Files in Route Handlers

```typescript
// app/api/podcasts/route.ts
import fs from 'fs/promises';
import path from 'path';

export async function GET() {
  const schemasDir = path.join(process.env.HOME, 'Music/podcasts/schemas');
  const files = await fs.readdir(schemasDir);
  
  const podcasts = await Promise.all(
    files
      .filter(f => f.endsWith('.json'))
      .map(async (f) => {
        const content = await fs.readFile(
          path.join(schemasDir, f),
          'utf-8'
        );
        return JSON.parse(content);
      })
  );
  
  return Response.json(podcasts);
}
```

### Symlink for Audio/Images

In deployment:
```bash
ln -s ~/Music/podcasts ~/nextjs-app/public/podcasts
```

Then serve from `/podcasts/podcast-name/episodes/episode.mp3` in the browser.

### Refresh Endpoint (Triggered by Cron)

```typescript
// app/api/refresh/route.ts
import { spawn } from 'child_process';
import { revalidateTag } from 'next/cache';

export async function POST(request: Request) {
  const { secret } = await request.json();
  
  // Verify secret to prevent unauthorized refreshes
  if (secret !== process.env.REFRESH_SECRET) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }
  
  // Run the schema parser script
  const child = spawn('node', [
    './scripts/parse-rss-schemas.js'
  ]);
  
  // Wait for completion
  await new Promise((resolve, reject) => {
    child.on('close', (code) => {
      if (code === 0) resolve(null);
      else reject(new Error(`Script failed with code ${code}`));
    });
  });
  
  // Invalidate all podcast caches
  revalidateTag('podcasts');
  
  return Response.json({ success: true });
}
```

### Cron Job (Updated)

Instead of spawning an `agentTurn` cron with the sub-agent, we just POST to the endpoint:

```bash
# Cron payload:
POST http://localhost:3000/api/refresh
{
  "secret": "YOUR_REFRESH_SECRET"
}
```

---

## Quick Reference: Server vs Client Components

| Feature | Server | Client |
|---------|--------|--------|
| Fetch data | ✅ Direct DB access | ❌ Must use API/library |
| Use secrets | ✅ Safe on server | ❌ Never in browser |
| Use hooks | ❌ | ✅ useState, useEffect, etc. |
| Browser APIs | ❌ | ✅ localStorage, window, etc. |
| Bundle size | ✅ Small (logic stays server) | ❌ Code ships to browser |
| When to use | Data fetching, layouts, pages | Interactivity, state, events |

---

## Tools & Packages to Consider

**Built-in (no install needed):**
- `next/image` - Image optimization
- `next/link` - Navigation
- `next/font` - Font optimization
- `next/cache` - Caching & revalidation

**Might want to add:**
- `tailwindcss` - Already set up by create-next-app
- `typescript` - Already set up
- `zod` - Type-safe form validation
- `swr` or `react-query` - For client-side data (not needed yet)

---

## Potential Gotchas & Best Practices

1. **Secrets in environment variables** - Use `.env.local`, never commit to git
2. **Avoid `'use client'` at the root** - It disables Server Component benefits
3. **Use Suspense for loading states** - Better UX than spinners
4. **Prerender static pages at build time** - Set `export const dynamic = 'force-static'`
5. **Cache strategically** - Don't cache everything; use tags for smart invalidation
6. **Test API routes** - They behave differently in dev vs production

---

## Next Steps

**Ready when you are:**
1. Do we want to use Vercel or self-host?
2. Should we keep the current JSON schema format or redesign?
3. Do we want user accounts / saved podcasts later? (Affects DB setup)
4. Should media files stay in `~/Music/podcasts/` or move to deployment server?

I'm ready to start scaffolding whenever. We can build this incrementally—get the API routes working first, then UI, then optimize. No pressure to do it all at once.

What do you want to tackle first? 🚀
