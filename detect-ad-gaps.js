#!/usr/bin/env node

/**
 * Ad Gap Detector
 * Compares VTT caption duration to audio duration to identify uncaptioned segments (ads)
 * Usage: node detect-ad-gaps.js <podcast-dir>
 */

import fs from 'fs';
import path from 'path';

const HOME = process.env.HOME;
const PODCASTS_DIR = path.join(HOME, 'Music/podcasts');

/**
 * Parse VTT file and extract timestamps
 */
function parseVTT(vttPath) {
  try {
    const content = fs.readFileSync(vttPath, 'utf-8');
    const lines = content.split('\n');
    
    const timestamps = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      // Match lines like "00:00:11,640 --> 00:00:12,440"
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
    console.error(`Error parsing VTT ${vttPath}:`, err.message);
    return null;
  }
}

/**
 * Get audio duration from metadata JSON file
 */
function getAudioDuration(podcastName, episodeName) {
  try {
    const sanitized = podcastName.replace(/[^a-zA-Z0-9_-]/g, '_');
    const metaFile = path.join(PODCASTS_DIR, '.metadata', `${sanitized}.json`);
    
    if (!fs.existsSync(metaFile)) {
      return null;
    }
    
    const data = JSON.parse(fs.readFileSync(metaFile, 'utf-8'));
    const seconds = parseInt(data.duration);
    return seconds * 1000; // Convert to milliseconds
  } catch (err) {
    return null;
  }
}

/**
 * Format milliseconds to HH:MM:SS
 */
function msToTime(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Detect ad gaps in a podcast
 */
function detectAdGaps(podcastPath, podcastName) {
  const entries = fs.readdirSync(podcastPath, { withFileTypes: true });
  
  const episodes = entries
    .filter(entry => entry.isFile() && entry.name.endsWith('.mp3'))
    .sort((a, b) => b.name.localeCompare(a.name)); // Newest first
  
  const results = [];
  
  for (const episode of episodes) {
    const mp3Path = path.join(podcastPath, episode.name);
    const vttPath = mp3Path.replace(/\.mp3$/, '.vtt');
    
    // Only process if VTT exists
    if (!fs.existsSync(vttPath)) {
      continue;
    }
    
    const audioMs = getAudioDuration(podcastName, episode.name);
    const vttRange = parseVTT(vttPath);
    
    if (!audioMs || !vttRange) {
      continue;
    }
    
    // Calculate gaps
    const gapsBefore = vttRange.start > 0 ? [{
      start: 0,
      end: vttRange.start,
      type: 'intro/silence'
    }] : [];
    
    const gapsAfter = vttRange.end < audioMs ? [{
      start: vttRange.end,
      end: audioMs,
      type: 'outro/silence'
    }] : [];
    
    const gaps = [...gapsBefore, ...gapsAfter];
    
    if (gaps.length > 0) {
      results.push({
        episode: episode.name,
        title: episode.name.replace(/^\d{4}-\d{2}-\d{2}_/, '').replace('.mp3', '').replace(/_/g, ' '),
        audioDuration: msToTime(audioMs),
        captionDuration: msToTime(vttRange.end - vttRange.start),
        gaps: gaps.map(g => ({
          start: msToTime(g.start),
          end: msToTime(g.end),
          duration: msToTime(g.end - g.start),
          type: g.type
        }))
      });
    }
  }
  
  return results;
}

/**
 * Main
 */
function main() {
  // Find all podcasts with captions
  const entries = fs.readdirSync(PODCASTS_DIR, { withFileTypes: true });
  const podcasts = entries.filter(entry => entry.isDirectory() && !entry.name.startsWith('.'));
  
  let totalPodcasts = 0;
  let podcastsWithCaptions = 0;
  let totalGaps = 0;
  
  console.log('🎙️ Ad Gap Detection Report\n');
  
  for (const podcast of podcasts) {
    const podcastPath = path.join(PODCASTS_DIR, podcast.name);
    const gaps = detectAdGaps(podcastPath, podcast.name);
    
    if (gaps.length > 0) {
      podcastsWithCaptions++;
      console.log(`\n📻 ${podcast.name.replace(/_/g, ' ')}`);
      console.log(`   Episodes with gaps: ${gaps.length}`);
      
      for (const ep of gaps) {
        console.log(`\n   ${ep.title}`);
        console.log(`   Audio: ${ep.audioDuration} | Captions: ${ep.captionDuration}`);
        ep.gaps.forEach(gap => {
          console.log(`   • ${gap.start} - ${gap.end} (${gap.duration}) [${gap.type}]`);
        });
        totalGaps += ep.gaps.length;
      }
    }
    
    totalPodcasts++;
  }
  
  console.log(`\n\n📊 Summary`);
  console.log(`Total podcasts: ${totalPodcasts}`);
  console.log(`Podcasts with captions: ${podcastsWithCaptions}`);
  console.log(`Total gap segments detected: ${totalGaps}`);
}

main();
