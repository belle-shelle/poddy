#!/usr/bin/env node

/**
 * RSS Schema Parser
 * Parses entire RSS feeds for each podcast and saves as JSON schemas
 * Usage: node parse-rss-schemas.js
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
const SCHEMAS_DIR = path.join(HOME, 'Music/podcasts/schemas');
const OPML_FILE = path.join(__dirname, 'postcasts.opml');
const MAX_REDIRECT = 10;

// Ensure schemas directory exists
if (!fs.existsSync(SCHEMAS_DIR)) {
  fs.mkdirSync(SCHEMAS_DIR, { recursive: true });
}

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
 * Fetch and parse RSS feed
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
 * Process single podcast feed and save schema
 */
async function processPodcast(feed) {
  try {
    console.log(`[*] ${feed.name}`);
    
    // Fetch RSS
    const rssData = await fetchRSSFeed(feed.url);
    
    // Create sanitized filename
    const sanitized = feed.name.replace(/[^a-zA-Z0-9_-]/g, '_');
    const schemaPath = path.join(SCHEMAS_DIR, `${sanitized}.json`);
    
    // Save entire RSS as JSON
    fs.writeFileSync(schemaPath, JSON.stringify(rssData, null, 2));
    
    // Get episode count
    const channel = rssData.rss?.channel?.[0];
    const itemCount = channel?.item?.length || 0;
    
    console.log(`  ✓ Saved: ${sanitized}.json (${itemCount} episodes)`);
    
  } catch (err) {
    console.error(`  ✗ Error: ${err.message}`);
  }
}

/**
 * Main function
 */
async function main() {
  try {
    console.log('=== RSS Schema Parser ===');
    console.log(`OPML File: ${OPML_FILE}`);
    console.log(`Schemas Dir: ${SCHEMAS_DIR}\n`);
    
    // Verify OPML file exists
    if (!fs.existsSync(OPML_FILE)) {
      console.error(`❌ Error: postcasts.opml not found`);
      console.error(`Expected at: ${OPML_FILE}\n`);
      process.exit(1);
    }
    
    // Parse OPML
    const feeds = await parseOPML(OPML_FILE);
    console.log(`Found ${feeds.length} podcasts\n`);
    
    // Process each feed sequentially
    for (const feed of feeds) {
      await processPodcast(feed);
    }
    
    console.log('\n=== Complete ===');
    console.log(`Schemas saved to: ${SCHEMAS_DIR}`);
    
  } catch (err) {
    console.error('Fatal error:', err);
    process.exit(1);
  }
}

main();
