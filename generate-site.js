#!/usr/bin/env node

/**
 * Podcast Static Site Generator
 * Creates an HTML page to browse and play all downloaded podcasts
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const HOME = process.env.HOME;
const PODCASTS_DIR = path.join(HOME, 'Music/podcasts');
const OUTPUT_FILE = path.join(PODCASTS_DIR, 'index.html');
const METADATA_DIR = path.join(PODCASTS_DIR, '.metadata');

/**
 * Get most recent episode date for a podcast
 */
function getMostRecentEpisodeDate(podcastPath) {
  try {
    const entries = fs.readdirSync(podcastPath, { withFileTypes: true });
    const mp3Files = entries
      .filter(entry => entry.isFile() && entry.name.endsWith('.mp3'))
      .sort((a, b) => b.name.localeCompare(a.name)); // Newest first

    if (mp3Files.length > 0) {
      // Extract date from filename (format: YYYY-MM-DD_...)
      const match = mp3Files[0].name.match(/^(\d{4}-\d{2}-\d{2})/);
      if (match) {
        return new Date(match[1]);
      }
    }
  } catch (err) {
    // Ignore errors
  }

  return new Date(0); // Return epoch if no episodes found
}

/**
 * Get all podcast directories
 */
function getPodcasts() {
  const entries = fs.readdirSync(PODCASTS_DIR, { withFileTypes: true });

  return entries
    .filter(entry => entry.isDirectory() && !entry.name.startsWith('.'))
    .map(entry => ({
      name: entry.name,
      path: path.join(PODCASTS_DIR, entry.name),
      mostRecentDate: getMostRecentEpisodeDate(path.join(PODCASTS_DIR, entry.name))
    }))
    .sort((a, b) => b.mostRecentDate - a.mostRecentDate); // Newest first
}

/**
 * Get episodes for a podcast
 */
function getEpisodes(podcastPath) {
  const entries = fs.readdirSync(podcastPath, { withFileTypes: true });

  return entries
    .filter(entry => entry.isFile() && entry.name.endsWith('.mp3'))
    .map(entry => ({
      filename: entry.name,
      title: entry.name.replace(/^\d{4}-\d{2}-\d{2}_/, '').replace('.mp3', '').replace(/_/g, ' '),
      path: path.join(podcastPath, entry.name)
    }))
    .sort((a, b) => b.filename.localeCompare(a.filename)); // Newest first
}

/**
 * Get podcast cover image if it exists
 */
function getPodcastCover(podcastPath) {
  const entries = fs.readdirSync(podcastPath, { withFileTypes: true });
  const coverFile = entries.find(entry => entry.isFile() && (entry.name === 'cover.jpg' || entry.name === 'cover.png'));

  if (coverFile) {
    return path.relative(PODCASTS_DIR, path.join(podcastPath, coverFile.name));
  }
  return null;
}

/**
 * Get metadata for a podcast
 */
function getMetadata(podcastName) {
  try {
    const sanitized = podcastName.replace(/[^a-zA-Z0-9_-]/g, '_');
    const metaFile = path.join(METADATA_DIR, `${sanitized}.json`);

    if (fs.existsSync(metaFile)) {
      const data = JSON.parse(fs.readFileSync(metaFile, 'utf-8'));
      return data;
    }
  } catch (err) {
    // Ignore metadata errors
  }

  return null;
}

/**
 * Format duration for display
 */
function formatDuration(duration) {
  if (!duration) return 'Unknown';

  // Handle different formats: "2684", "00:44:57", "45:32"
  if (typeof duration === 'string') {
    if (duration.includes(':')) return duration;

    const seconds = parseInt(duration);
    if (isNaN(seconds)) return 'Unknown';

    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;

    if (hours > 0) {
      return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    return `${minutes}:${String(secs).padStart(2, '0')}`;
  }

  return 'Unknown';
}

/**
 * Parse VTT file and extract caption range
 */
function parseVTTRange(vttPath) {
  try {
    const content = fs.readFileSync(vttPath, 'utf-8');
    const lines = content.split('\n');

    const timestamps = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      const match = line.match(/(\d{2}):(\d{2}):(\d{2}),(\d{3})\s+-->\s+(\d{2}):(\d{2}):(\d{2}),(\d{3})/);
      if (match) {
        const startMs = (parseInt(match[1]) * 3600 + parseInt(match[2]) * 60 + parseInt(match[3])) * 1000 + parseInt(match[4]);
        const endMs = (parseInt(match[5]) * 3600 + parseInt(match[6]) * 60 + parseInt(match[7])) * 1000 + parseInt(match[8]);
        timestamps.push({ start: startMs, end: endMs });
      }
    }

    if (timestamps.length === 0) return null;

    return {
      start: Math.min(...timestamps.map(t => t.start)),
      end: Math.max(...timestamps.map(t => t.end))
    };
  } catch (err) {
    return null;
  }
}

/**
 * Detect ad gaps by comparing caption duration to audio duration
 * Only detect intro gaps (before captions start) since we don't have reliable
 * per-episode audio duration data
 */
function detectGaps(podcastName, audioDurationSeconds, vttRange) {
  if (!vttRange) return [];
  
  const gaps = [];
  
  // Gap before captions start (intro/silence)
  // This is reliable since VTT start time is always present
  if (vttRange.start > 0) {
    gaps.push({
      start: 0,
      end: vttRange.start,
      duration: vttRange.start / 1000
    });
  }
  
  // Only include outro gap if audio duration is significantly longer
  // and metadata is available (latest episode)
  if (audioDurationSeconds && audioDurationSeconds > 0) {
    const audioMs = audioDurationSeconds * 1000;
    // Only flag outro gap if there's more than 5 seconds unaccounted for
    if (vttRange.end < audioMs && (audioMs - vttRange.end) > 5000) {
      gaps.push({
        start: vttRange.end,
        end: audioMs,
        duration: (audioMs - vttRange.end) / 1000
      });
    }
  }
  
  return gaps;
}

/**
 * Format seconds to HH:MM:SS
 */
function secondsToTime(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${minutes}:${String(secs).padStart(2, '0')}`;
}

/**
 * Generate HTML
 */
function generateHTML(podcasts) {
  let podcastsHTML = '';

  podcasts.forEach((podcast, idx) => {
    const episodes = getEpisodes(podcast.path);
    const metadata = getMetadata(podcast.name);
    const coverImage = getPodcastCover(podcast.path);
    const displayName = podcast.name.replace(/_/g, ' ');
    const duration = metadata ? formatDuration(metadata.duration) : 'Unknown';

    podcastsHTML += `
    <div class="podcast" id="podcast-${idx}">
      <h2>${displayName}</h2>
      ${metadata ? `<p class="duration">Latest: ${duration}</p>` : ''}
      <div class="episodes">
`;

    episodes.forEach(episode => {
      const relativePath = path.relative(PODCASTS_DIR, episode.path);

      // Check for .vtt caption file
      const vttPath = episode.path.replace(/\.mp3$/, '.vtt');
      const hasCaption = fs.existsSync(vttPath);
      const vttRelativePath = hasCaption ? path.relative(PODCASTS_DIR, vttPath) : null;

      // Detect ad gaps if captions exist
      let adGaps = [];
      let gapsJson = '[]';
      if (hasCaption) {
        const vttRange = parseVTTRange(vttPath);
        if (vttRange) {
          // Calculate episode duration from VTT file
          const vttDurationMs = vttRange.end;
          const vttDurationSeconds = Math.floor(vttDurationMs / 1000);

          // Get the audio duration from metadata if available
          let audioDurationSeconds = vttDurationSeconds; // fallback to VTT duration
          if (metadata && metadata.duration) {
            // Parse the duration field (it's in seconds as a string)
            const metaDuration = parseInt(metadata.duration);
            if (metaDuration > 0) {
              audioDurationSeconds = metaDuration;
            }
          }

          adGaps = detectGaps(podcast.name, audioDurationSeconds, vttRange);
          gapsJson = JSON.stringify(adGaps.map(gap => ({
            start: secondsToTime(gap.start / 1000),
            startSeconds: Math.floor(gap.start / 1000),
            duration: secondsToTime(gap.duration)
          })));
        }
      }

      // Use cover image as poster for video player
      const posterSrc = coverImage ? coverImage : '';

      // Build skip buttons (show all detected gaps)
      let skipButtonsHTML = '';
      if (adGaps.length > 0) {
        skipButtonsHTML = '<div class="ad-skips">';
        adGaps.forEach((gap, idx) => {
          const label = secondsToTime(gap.duration);
          skipButtonsHTML += `<button class="skip-btn" data-skip="${Math.floor(gap.end / 1000)}">Skip (${label})</button>`;
        });
        skipButtonsHTML += '</div>';
      }

      podcastsHTML += `
        <div class="episode">
          <div class="episode-title">${episode.title}</div>
          ${skipButtonsHTML}
          <video controls ${posterSrc ? `poster="${posterSrc}"` : ''} style="width: 100%; height: 300px; background: #000; object-fit: cover;" data-ad-gaps='${gapsJson}'>
            <source src="${relativePath}" type="audio/mpeg">
            ${hasCaption ? `<track src="${vttRelativePath}" kind="captions" srclang="en" default>` : ''}
            Your browser does not support the video element.
          </video>
        </div>
`;
    });

    podcastsHTML += `
      </div>
    </div>
`;
  });

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>My Podcasts</title>
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }

    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif;
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      color: #333;
      padding: 20px;
      min-height: 100vh;
    }

    .container {
      max-width: 1200px;
      margin: 0 auto;
    }

    h1 {
      text-align: center;
      color: white;
      margin-bottom: 10px;
      font-size: 2.5em;
    }

    .stats {
      text-align: center;
      color: rgba(255, 255, 255, 0.9);
      margin-bottom: 30px;
      font-size: 1.1em;
    }

    .podcasts {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(350px, 1fr));
      gap: 20px;
      margin-top: 20px;
    }

    .podcast {
      background: white;
      border-radius: 12px;
      padding: 20px;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.2);
      transition: transform 0.2s, box-shadow 0.2s;
    }

    .podcast:hover {
      transform: translateY(-5px);
      box-shadow: 0 15px 40px rgba(0, 0, 0, 0.3);
    }

    .cover {
      margin-bottom: 12px;
      border-radius: 8px;
      overflow: hidden;
      background: #f0f0f0;
      aspect-ratio: 1;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .cover img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .podcast h2 {
      font-size: 1.3em;
      color: #667eea;
      margin-bottom: 8px;
      word-break: break-word;
    }

    .duration {
      font-size: 0.9em;
      color: #999;
      margin-bottom: 12px;
    }

    .episodes {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .episode {
      background: #f8f9fa;
      padding: 12px;
      border-radius: 8px;
      border-left: 4px solid #667eea;
    }

    .episode-title {
      font-size: 0.9em;
      color: #666;
      margin-bottom: 8px;
      font-weight: 500;
      word-break: break-word;
    }

    .ad-skips {
      margin-bottom: 8px;
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }

    .skip-btn {
      padding: 4px 10px;
      font-size: 0.75em;
      background: #ff6b6b;
      color: white;
      border: none;
      border-radius: 4px;
      cursor: pointer;
      font-weight: 600;
      transition: background 0.2s;
    }

    .skip-btn:hover {
      background: #ee5a52;
    }

    .skip-btn:active {
      transform: scale(0.95);
    }

    audio {
      width: 100%;
      height: 32px;
      outline: none;
    }

    audio::-webkit-media-controls-container {
      background-color: #f0f0f0;
      border-radius: 4px;
    }

    /* Video player styling */
    video {
      width: 100%;
      max-height: 400px;
      background: #000;
      display: block;
    }

    /* Caption/Subtitle Styling - Multiple selectors for browser compatibility */
    ::cue {
      background: rgba(0, 0, 0, 0.9) !important;
      color: #ffffff !important;
      font-family: Arial, Helvetica, sans-serif !important;
      font-size: 1.2em !important;
      line-height: 1.5 !important;
      padding: 8px 12px !important;
      text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.8) !important;
    }

    ::cue(v) {
      background: rgba(0, 0, 0, 0.9) !important;
      color: #ffffff !important;
    }

    footer {
      text-align: center;
      margin-top: 40px;
      color: rgba(255, 255, 255, 0.8);
      font-size: 0.9em;
    }

    @media (max-width: 768px) {
      h1 {
        font-size: 1.8em;
      }

      .podcasts {
        grid-template-columns: 1fr;
      }
    }
  </style>
</head>
<body>
  <div class="container">
    <h1>🎙️ My Podcasts</h1>
    <div class="stats">${podcasts.length} Podcasts • ${podcasts.reduce((sum, p) => sum + getEpisodes(p.path).length, 0)} Episodes</div>

    <div class="podcasts">
${podcastsHTML}
    </div>

    <footer>
      <p>Generated on ${new Date().toLocaleString()}</p>
    </footer>
  </div>

  <script>
    // Handle skip button clicks
    document.querySelectorAll('.skip-btn').forEach(btn => {
      btn.addEventListener('click', function(e) {
        e.stopPropagation();
        const skipSeconds = parseInt(this.dataset.skip);
        const video = this.closest('.episode').querySelector('video');
        if (video) {
          video.currentTime = skipSeconds;
          video.play();
        }
      });
    });
  </script>
</body>
</html>`;

  return html;
}

/**
 * Main
 */
async function main() {
  try {
    console.log('🎙️ Podcast Site Generator');
    console.log(`Source: ${PODCASTS_DIR}\n`);

    if (!fs.existsSync(PODCASTS_DIR)) {
      console.error(`Error: Podcasts directory not found at ${PODCASTS_DIR}`);
      process.exit(1);
    }

    const podcasts = getPodcasts();

    if (podcasts.length === 0) {
      console.error('Error: No podcast directories found');
      process.exit(1);
    }

    console.log(`Found ${podcasts.length} podcasts`);

    const totalEpisodes = podcasts.reduce((sum, p) => sum + getEpisodes(p.path).length, 0);
    console.log(`Total episodes: ${totalEpisodes}\n`);

    // Generate HTML
    const html = generateHTML(podcasts);

    // Write to file
    fs.writeFileSync(OUTPUT_FILE, html);

    console.log(`✓ Site generated: ${OUTPUT_FILE}`);
    console.log(`\nOpen in browser: file://${OUTPUT_FILE}`);

  } catch (err) {
    console.error('Fatal error:', err);
    process.exit(1);
  }
}

main();
