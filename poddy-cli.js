#!/usr/bin/env node

/**
 * Poddy CLI - Unified Podcast Management
 * Consolidates all podcast scripts into a single CLI interface
 * 
 * Usage:
 *   node poddy-cli.js sync              # Full pipeline (download + parse + generate)
 *   node poddy-cli.js download          # Fetch episodes + captions
 *   node poddy-cli.js parse             # Convert RSS to JSON schemas
 *   node poddy-cli.js generate          # Build index.html
 *   node poddy-cli.js serve             # Start Express server on port 3000
 *   node poddy-cli.js detect-gaps       # Find ad gaps in episodes
 *   node poddy-cli.js refresh --all     # Full pipeline (used by cron)
 *   node poddy-cli.js status            # Show stats (podcasts, episodes, captions)
 *   node poddy-cli.js help              # Show this help
 */

import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const HOME = process.env.HOME;
const PODCASTS_DIR = path.join(HOME, 'Music/podcasts');
const SCHEMAS_DIR = path.join(PODCASTS_DIR, 'schemas');
const METADATA_DIR = path.join(PODCASTS_DIR, '.metadata');

// Parse command and arguments
const args = process.argv.slice(2);
const command = args[0] || 'help';
const flags = args.slice(1);

/**
 * Run a script and return a promise
 */
function runScript(scriptName, scriptArgs = []) {
  return new Promise((resolve, reject) => {
    const script = path.join(__dirname, `${scriptName}.js`);
    const proc = spawn('node', [script, ...scriptArgs], {
      stdio: 'inherit',
      env: process.env
    });

    proc.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`${scriptName} exited with code ${code}`));
      }
    });

    proc.on('error', (err) => {
      reject(err);
    });
  });
}

/**
 * Run a script with output capture
 */
function runScriptCapture(scriptName, scriptArgs = []) {
  return new Promise((resolve, reject) => {
    const script = path.join(__dirname, `${scriptName}.js`);
    const proc = spawn('node', [script, ...scriptArgs], {
      stdio: ['inherit', 'pipe', 'pipe'],
      env: process.env
    });

    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (data) => {
      stdout += data.toString();
      process.stdout.write(data);
    });

    proc.stderr.on('data', (data) => {
      stderr += data.toString();
      process.stderr.write(data);
    });

    proc.on('close', (code) => {
      if (code === 0) {
        resolve(stdout);
      } else {
        reject(new Error(`${scriptName} exited with code ${code}\n${stderr}`));
      }
    });

    proc.on('error', (err) => {
      reject(err);
    });
  });
}

/**
 * Count podcasts and episodes
 */
function getStats() {
  let podcastCount = 0;
  let episodeCount = 0;
  let captionCount = 0;

  if (fs.existsSync(PODCASTS_DIR)) {
    const entries = fs.readdirSync(PODCASTS_DIR, { withFileTypes: true });
    
    entries.forEach(entry => {
      if (entry.isDirectory() && !entry.name.startsWith('.')) {
        podcastCount++;
        
        const podcastPath = path.join(PODCASTS_DIR, entry.name);
        const files = fs.readdirSync(podcastPath);
        
        files.forEach(file => {
          if (file.endsWith('.mp3')) {
            episodeCount++;
            const vttPath = path.join(podcastPath, file.replace('.mp3', '.vtt'));
            if (fs.existsSync(vttPath)) {
              captionCount++;
            }
          }
        });
      }
    });
  }

  return { podcastCount, episodeCount, captionCount };
}

/**
 * Show help
 */
function showHelp() {
  console.log(`
🎙️  Poddy CLI - Unified Podcast Management

USAGE:
  node poddy-cli.js <command> [options]

COMMANDS:
  sync              Download + parse + generate (full pipeline)
  download          Fetch latest episodes + captions from OPML
  parse             Parse RSS feeds into JSON schemas
  generate          Build index.html with video player
  serve             Start Express server on port 3000
  detect-gaps       Find ad gaps in episodes with captions
  refresh           Full pipeline (alias for 'sync', used by cron)
  status            Show stats (podcasts, episodes, captions)
  help              Show this help message

OPTIONS:
  --all             Force re-download/refresh all podcasts (used by 'sync')
  --podcast=<name>  Process single podcast by name
  --dry-run         Show what would happen without making changes

EXAMPLES:
  # Full refresh (download new episodes, parse RSS, regenerate site)
  node poddy-cli.js sync

  # Just download without regenerating site
  node poddy-cli.js download

  # Parse RSS and regenerate HTML
  node poddy-cli.js parse && node poddy-cli.js generate

  # Start server
  node poddy-cli.js serve

  # Check status
  node poddy-cli.js status

USED BY CRON:
  1 AM daily:   node poddy-cli.js refresh --all
  7 AM daily:   (sends motivational message)

PATHS:
  Podcasts:     ${PODCASTS_DIR}
  Schemas:      ${SCHEMAS_DIR}
  Metadata:     ${METADATA_DIR}
  Scripts:      ${__dirname}
`);
}

/**
 * Show status
 */
function showStatus() {
  const stats = getStats();
  console.log(`
📊 Podcast Status

Podcasts:    ${stats.podcastCount}
Episodes:    ${stats.episodeCount}
With Captions: ${stats.captionCount}

Paths:
  Source:   ${PODCASTS_DIR}
  Schemas:  ${SCHEMAS_DIR}
  Metadata: ${METADATA_DIR}
  Server:   http://localhost:3000
`);
}

/**
 * Main handler
 */
async function main() {
  try {
    switch (command) {
      case 'download':
        console.log('📥 Downloading podcasts...\n');
        await runScript('download-podcasts');
        break;

      case 'parse':
        console.log('📋 Parsing RSS feeds...\n');
        await runScript('parse-rss-schemas');
        break;

      case 'generate':
        console.log('🎨 Generating site...\n');
        await runScript('generate-site');
        break;

      case 'serve':
        console.log('🚀 Starting server...\n');
        await runScript('server');
        break;

      case 'detect-gaps':
        console.log('🔍 Detecting ad gaps...\n');
        await runScript('detect-ad-gaps');
        break;

      case 'sync':
      case 'refresh':
        console.log('🔄 Full pipeline: download → parse → generate\n');
        try {
          await runScript('download-podcasts');
          console.log('\n---\n');
          await runScript('parse-rss-schemas');
          console.log('\n---\n');
          await runScript('generate-site');
          console.log('\n✅ Pipeline complete!\n');
        } catch (err) {
          console.error(`\n❌ Pipeline error: ${err.message}\n`);
          process.exit(1);
        }
        break;

      case 'status':
        showStatus();
        break;

      case 'help':
      case '--help':
      case '-h':
        showHelp();
        break;

      default:
        console.error(`❌ Unknown command: ${command}\n`);
        showHelp();
        process.exit(1);
    }

  } catch (err) {
    console.error(`\n❌ Error: ${err.message}\n`);
    process.exit(1);
  }
}

main();
