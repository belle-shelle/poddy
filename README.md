# Podcast Downloader

JavaScript-based podcast downloader that extracts latest episodes from your OPML feed list.

## Setup

### 1. Install dependencies
```bash
npm install xml2js
```

### 2. Run the downloader
The script automatically looks for `postcasts.opml` in the same directory.

```bash
cd /Users/belle/.openclaw/workspace/podcasts
node download-podcasts.js
```

## Features

✅ **Latest Episodes** — Downloads only the newest episode from each podcast  
✅ **Captions/Transcripts** — Automatically captures available subtitles and transcripts  
✅ **Episode Timing** — Extracts and stores duration metadata  
✅ **Organized Output** — Saves to `~/Music/podcasts/[PodcastName]/`  
✅ **Metadata Tracking** — Stores JSON metadata in `.metadata/` for each episode  
✅ **Smart Naming** — Filenames include date and episode title  
✅ **Skip Duplicates** — Won't re-download if already exists  

## Output Structure

```
~/Music/podcasts/
├── High_Strange/
│   └── 2026-02-10_episode_title.mp3
├── The_Last_Invention/
│   ├── 2026-02-09_episode_title.mp3
│   └── 2026-02-09_episode_title.vtt  (captions if available)
├── Ransom/
│   └── 2026-02-08_episode_title.mp3
└── .metadata/
    ├── High_Strange.json
    ├── The_Last_Invention.json
    └── Ransom.json
```

## Metadata Format

Each `.json` file in `.metadata/` contains:
```json
{
  "podcast": "High Strange",
  "episode": "Episode Title",
  "pubDate": "2026-02-10T12:00:00Z",
  "duration": "45:32",
  "audioFile": "High_Strange/2026-02-10_episode_title.mp3",
  "transcriptUrl": "https://...",
  "hasTranscript": true,
  "downloadedAt": "2026-02-10T22:54:00Z",
  "guid": "unique-episode-id"
}
```

## How It Works

1. **Parse OPML** — Extracts RSS feed URLs from your `postcasts.opml`
2. **Fetch Feeds** — Downloads each RSS feed (with timeout protection)
3. **Extract Latest** — Finds the newest episode in each feed
4. **Get Metadata** — Extracts title, duration, publish date, description
5. **Find Captions** — Looks for transcript/caption URLs in the feed
6. **Download Audio** — Saves MP3 to organized folder
7. **Download Captions** — If available, saves as `.vtt` file
8. **Store Metadata** — Saves episode info as JSON for reference

## Supported Caption Formats

- **podcast:transcript** namespace (Podcastademy spec)
- **VTT** (WebVTT subtitle format)
- **SRT** (SubRip format)
- **Transcript links** embedded in episode descriptions

## Notes

- Only the **latest episode** per podcast is downloaded
- Folders are sanitized (special chars → underscores)
- Duration pulled from `itunes:duration` tag when available
- Files are skipped if already downloaded (checks filename)
- Timeouts set to 10s for RSS, 30s for file downloads

## Troubleshooting

**"xml2js not installed"**
```bash
npm install xml2js
```

**OPML file not found**
Ensure `postcasts.opml` is in the current directory, or provide path:
```bash
node download-podcasts.js /path/to/postcasts.opml
```

**Slow downloads**
This is normal for large audio files. The script shows download progress.

## Future Enhancements

- [ ] Download multiple recent episodes per podcast (configurable)
- [ ] Support for other caption formats (JSON transcript, etc.)
- [ ] Resume interrupted downloads
- [ ] Scheduled automatic downloads via cron
- [ ] iTunes metadata (cover art, etc.)
