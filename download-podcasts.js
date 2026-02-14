#!/usr/bin/env node

/**
 * Podcast Downloader - JavaScript (ESM)
 * Downloads latest episodes with captions and metadata
 * Usage: node download-podcasts.js [opml_file]
 */

import fs from 'fs';
import path from 'path';
import { parseStringPromise } from 'xml2js';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import axios from 'axios';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const HOME = process.env.HOME;
const OUTPUT_DIR = path.join(HOME, 'Music/podcasts');
const METADATA_DIR = path.join(OUTPUT_DIR, '.metadata');
const MAX_REDIRECT = 10;

// OPML file is in the same directory as this script
const OPML_FILE = path.join(__dirname, 'postcasts.opml');

// Ensure directories exist
[OUTPUT_DIR, METADATA_DIR].forEach(dir => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

/**
 * Parse OPML file and extract feeds
 */
async function parseOPML(filePath) {
  const xml = fs.readFileSync(filePath, 'utf-8');
  const result = await parseStringPromise(xml);
  
  const feeds = [];
  const outlines = result.opml.body[0].outline[0].outline;
  
  outlines.forEach(outline => {
    if (outline.$ && outline.$.xmlUrl) {
      feeds.push({
        name: outline.$.text,
        url: outline.$.xmlUrl,
        type: outline.$.type
      });
    }
  });
  
  return feeds;
}

/**
 * Fetch and parse RSS feed (axios handles redirects automatically)
 */
async function fetchRSSFeed(feedUrl) {
  try {
    const response = await axios.get(feedUrl, {
      timeout: 10000,
      maxRedirects: MAX_REDIRECT
    });
    
    const result = await parseStringPromise(response.data);
    return result;
  } catch (err) {
    throw new Error(`Failed to fetch RSS: ${err.message}`);
  }
}

/**
 * Extract latest episode from RSS
 */
function getLatestEpisode(rssData) {
  try {
    const items = rssData.rss.channel[0].item;
    if (!items || items.length === 0) return null;
    
    const latest = items[0];
    
    // Find audio enclosure
    const enclosure = latest.enclosure ? latest.enclosure[0] : null;
    if (!enclosure || !enclosure.$ || !enclosure.$.url) return null;
    
    // Extract metadata
    const episode = {
      title: latest.title ? latest.title[0] : 'Unknown Episode',
      description: latest.description ? latest.description[0] : '',
      pubDate: latest.pubDate ? latest.pubDate[0] : new Date().toISOString(),
      duration: latest['itunes:duration'] ? latest['itunes:duration'][0] : null,
      audioUrl: enclosure.$.url,
      audioType: enclosure.$.type || 'audio/mpeg',
      guid: latest.guid ? latest.guid[0] : enclosure.$.url,
      link: latest.link ? latest.link[0] : '',
      transcriptUrl: null,
      imageUrl: null
    };
    
    // Check for podcast:transcript namespace (primary method)
    if (latest['podcast:transcript']) {
      const transcriptElement = Array.isArray(latest['podcast:transcript']) 
        ? latest['podcast:transcript'][0] 
        : latest['podcast:transcript'];
      
      if (transcriptElement && transcriptElement.$) {
        episode.transcriptUrl = transcriptElement.$.url;
        episode.transcriptType = transcriptElement.$.type || 'text/vtt';
      }
    }
    
    // Fallback: Look for transcript in content:encoded or description
    if (!episode.transcriptUrl && latest['content:encoded']) {
      const content = latest['content:encoded'][0];
      const transcriptMatch = content.match(/transcript|captions?|subtitles?|srt|vtt/i);
      if (transcriptMatch) {
        episode.hasTranscript = true;
      }
    }
    
    return episode;
  } catch (err) {
    console.error('Error parsing RSS:', err.message);
    return null;
  }
}

/**
 * Extract podcast cover image from RSS channel
 */
function getPodcastImage(rssData) {
  try {
    const channel = rssData.rss.channel[0];
    
    // Check iTunes image (most common)
    if (channel['itunes:image'] && channel['itunes:image'][0] && channel['itunes:image'][0].$) {
      return channel['itunes:image'][0].$.href;
    }
    
    // Check standard image tag
    if (channel.image && channel.image[0] && channel.image[0].url) {
      return channel.image[0].url[0];
    }
    
    // Check for image in description (fallback)
    if (channel['itunes:image'] && channel['itunes:image'][0]) {
      const imageUrl = channel['itunes:image'][0];
      if (imageUrl.$ && imageUrl.$.href) {
        return imageUrl.$.href;
      }
    }
    
    return null;
  } catch (err) {
    return null;
  }
}

/**
 * Download file with progress (axios handles redirects automatically)
 */
async function downloadFile(url, filePath) {
  try {
    const response = await axios.get(url, {
      timeout: 30000,
      maxRedirects: MAX_REDIRECT,
      responseType: 'stream'
    });
    
    const totalSize = parseInt(response.headers['content-length'], 10);
    let downloadedSize = 0;
    
    response.data.on('data', (chunk) => {
      downloadedSize += chunk.length;
      const percent = totalSize ? ((downloadedSize / totalSize) * 100).toFixed(1) : '?';
      process.stdout.write(`\r  ⬇ ${percent}%`);
    });
    
    const fileStream = fs.createWriteStream(filePath);
    
    return new Promise((resolve, reject) => {
      response.data.pipe(fileStream);
      
      fileStream.on('finish', () => {
        console.log('\r  ✓ Downloaded       ');
        resolve();
      });
      
      fileStream.on('error', reject);
      response.data.on('error', reject);
    });
  } catch (err) {
    throw new Error(`Download failed: ${err.message}`);
  }
}

/**
 * Save episode metadata
 */
function saveMetadata(podcastName, episode) {
  const sanitized = podcastName.replace(/[^a-zA-Z0-9_-]/g, '_');
  const metaFile = path.join(METADATA_DIR, `${sanitized}.json`);
  
  const metadata = {
    podcast: podcastName,
    episode: episode.title,
    pubDate: episode.pubDate,
    duration: episode.duration,
    audioFile: path.join(sanitized, `${getEpisodeFilename(episode)}`),
    transcriptUrl: episode.transcriptUrl,
    hasTranscript: episode.hasTranscript,
    downloadedAt: new Date().toISOString(),
    guid: episode.guid
  };
  
  fs.writeFileSync(metaFile, JSON.stringify(metadata, null, 2));
}

/**
 * Generate safe filename from episode info
 */
function getEpisodeFilename(episode) {
  const date = new Date(episode.pubDate).toISOString().split('T')[0];
  const title = episode.title
    .replace(/[^a-zA-Z0-9\s-]/g, '')
    .trim()
    .slice(0, 50)
    .replace(/\s+/g, '_');
  
  return `${date}_${title}.mp3`;
}

/**
 * Process single podcast feed
 */
async function processPodcast(feed) {
  try {
    // Create podcast directory path
    const sanitized = feed.name.replace(/[^a-zA-Z0-9_-]/g, '_');
    const podcastDir = path.join(OUTPUT_DIR, sanitized);
    
    // Check if podcast already has valid audio files
    if (fs.existsSync(podcastDir)) {
      const files = fs.readdirSync(podcastDir);
      const hasAudio = files.some(f => f.endsWith('.mp3'));
      
      if (hasAudio) {
        // Verify file size is valid
        const audioFile = files.find(f => f.endsWith('.mp3'));
        const stats = fs.statSync(path.join(podcastDir, audioFile));
        
        if (stats.size >= 1024) {
          console.log(`\n[✓] ${feed.name} (already downloaded)`);
          return;
        }
      }
    }
    
    console.log(`\n[*] ${feed.name}`);
    
    // Fetch RSS
    const rssData = await fetchRSSFeed(feed.url);
    const episode = getLatestEpisode(rssData);
    const podcastImage = getPodcastImage(rssData);
    
    if (!episode) {
      console.log('  ✗ No episodes found');
      return;
    }
    
    console.log(`  Episode: ${episode.title}`);
    console.log(`  Duration: ${episode.duration || 'Unknown'}`);
    if (podcastImage) {
      console.log(`  Cover: Available`);
    }
    
    // Create podcast directory
    fs.mkdirSync(podcastDir, { recursive: true });
    
    // Download audio
    const filename = getEpisodeFilename(episode);
    const audioPath = path.join(podcastDir, filename);
    
    if (fs.existsSync(audioPath)) {
      // Check file size (must be at least 1KB = 1024 bytes)
      const stats = fs.statSync(audioPath);
      if (stats.size >= 1024) {
        console.log(`  ✓ Already downloaded: ${filename}`);
      } else {
        console.log(`  ⚠ File too small (${stats.size} bytes), re-downloading...`);
        fs.unlinkSync(audioPath);
        console.log(`  Audio: ${filename}`);
        await downloadFile(episode.audioUrl, audioPath);
      }
    } else {
      console.log(`  Audio: ${filename}`);
      await downloadFile(episode.audioUrl, audioPath);
    }
    
    // Validate downloaded file
    const finalStats = fs.statSync(audioPath);
    if (finalStats.size < 1024) {
      console.log(`  ✗ Download failed: file too small (${finalStats.size} bytes)`);
      fs.unlinkSync(audioPath);
      return;
    }
    
    // Download transcript if available
    if (episode.transcriptUrl) {
      try {
        // Determine file extension from transcript type
        let ext = '.vtt';
        if (episode.transcriptType === 'text/srt' || episode.transcriptType === 'application/x-subrip') {
          ext = '.srt';
        } else if (episode.transcriptType === 'application/json') {
          ext = '.json';
        } else if (episode.transcriptType === 'text/plain') {
          ext = '.txt';
        } else if (episode.transcriptUrl.includes('.srt')) {
          ext = '.srt';
        } else if (episode.transcriptUrl.includes('.json')) {
          ext = '.json';
        } else if (episode.transcriptUrl.includes('.txt')) {
          ext = '.txt';
        }
        
        const transcriptPath = path.join(podcastDir, filename.replace('.mp3', ext));
        console.log(`  Transcript: ${episode.transcriptType || 'text/vtt'}`);
        await downloadFile(episode.transcriptUrl, transcriptPath);
        
        // Validate transcript file (must be at least 100 bytes)
        if (fs.existsSync(transcriptPath)) {
          const transcriptStats = fs.statSync(transcriptPath);
          if (transcriptStats.size < 100) {
            console.log(`  ⚠ Transcript file too small (${transcriptStats.size} bytes), removing...`);
            fs.unlinkSync(transcriptPath);
          }
        }
      } catch (err) {
        console.log(`  ⚠ Failed to download transcript: ${err.message}`);
      }
    }
    
    // Download podcast cover if available
    if (podcastImage) {
      try {
        // Determine image extension from URL
        const imageExt = podcastImage.includes('.jpg') || podcastImage.includes('.jpeg') ? '.jpg' : '.png';
        const coverPath = path.join(podcastDir, `cover${imageExt}`);
        
        // Skip if already exists
        if (!fs.existsSync(coverPath)) {
          await downloadFile(podcastImage, coverPath);
          
          // Validate image file (must be at least 500 bytes)
          if (fs.existsSync(coverPath)) {
            const imageStats = fs.statSync(coverPath);
            if (imageStats.size < 500) {
              console.log(`  ⚠ Cover image too small, removing...`);
              fs.unlinkSync(coverPath);
            }
          }
        }
      } catch (err) {
        // Silently skip if cover download fails
      }
    }
    
    // Save metadata
    saveMetadata(feed.name, episode);
    
  } catch (err) {
    console.error(`  ✗ Error: ${err.message}`);
  }
}

/**
 * Clean up corrupted files (< 1KB audio files)
 */
function cleanupCorruptedFiles() {
  if (!fs.existsSync(OUTPUT_DIR)) return;
  
  const podcasts = fs.readdirSync(OUTPUT_DIR, { withFileTypes: true });
  let cleaned = 0;
  
  podcasts.forEach(podcast => {
    if (!podcast.isDirectory() || podcast.name.startsWith('.')) return;
    
    const podcastPath = path.join(OUTPUT_DIR, podcast.name);
    const files = fs.readdirSync(podcastPath, { withFileTypes: true });
    
    files.forEach(file => {
      if (file.isFile() && file.name.endsWith('.mp3')) {
        const filePath = path.join(podcastPath, file.name);
        const stats = fs.statSync(filePath);
        
        if (stats.size < 1024) {
          console.log(`  Removing corrupted: ${podcast.name}/${file.name} (${stats.size} bytes)`);
          fs.unlinkSync(filePath);
          cleaned++;
        }
      }
    });
  });
  
  if (cleaned > 0) {
    console.log(`Cleaned up ${cleaned} corrupted files\n`);
  }
}

/**
 * Main function
 */
async function main() {
  try {
    console.log('=== Podcast Downloader ===');
    console.log(`OPML File: ${OPML_FILE}`);
    console.log(`Output Dir: ${OUTPUT_DIR}\n`);
    
    // Verify OPML file exists FIRST (before any cleanup)
    if (!fs.existsSync(OPML_FILE)) {
      console.error(`❌ Error: postcasts.opml not found`);
      console.error(`Expected at: ${OPML_FILE}\n`);
      process.exit(1);
    }
    
    // Verify OPML is readable
    try {
      const xml = fs.readFileSync(OPML_FILE, 'utf-8');
      await parseStringPromise(xml);
    } catch (err) {
      console.error(`❌ Error: Could not parse postcasts.opml`);
      console.error(`Reason: ${err.message}\n`);
      process.exit(1);
    }
    
    // NOW it's safe to clean up corrupted files
    console.log('Checking for corrupted files...');
    cleanupCorruptedFiles();
    
    // Parse OPML
    const feeds = await parseOPML(OPML_FILE);
    console.log(`Found ${feeds.length} podcasts\n`);
    
    // Process each feed sequentially
    for (const feed of feeds) {
      await processPodcast(feed);
    }
    
    console.log('\n=== Complete ===');
    console.log(`Podcasts saved to: ${OUTPUT_DIR}`);
    console.log(`Metadata: ${METADATA_DIR}`);
    
  } catch (err) {
    console.error('Fatal error:', err);
    process.exit(1);
  }
}

main();
