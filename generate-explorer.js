#!/usr/bin/env node

/**
 * Podcast Explorer Generator
 * Creates an interactive HTML page to browse podcasts and their episodes
 * Loads episode data on-demand when podcasts are clicked
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const HOME = process.env.HOME;
const PODCASTS_DIR = path.join(HOME, 'Music/podcasts');
const SCHEMAS_DIR = path.join(PODCASTS_DIR, 'schemas');
const OUTPUT_FILE = path.join(PODCASTS_DIR, 'explorer.html');

/**
 * Get all available podcast schema files with cover images
 */
function getPodcastSchemas() {
  if (!fs.existsSync(SCHEMAS_DIR)) {
    return [];
  }
  
  const files = fs.readdirSync(SCHEMAS_DIR);
  return files
    .filter(f => f.endsWith('.json'))
    .map(f => {
      const sanitized = f.replace('.json', '');
      const podcastDir = path.join(PODCASTS_DIR, sanitized);
      
      // Check for cover image
      let coverImage = null;
      if (fs.existsSync(podcastDir)) {
        const dirFiles = fs.readdirSync(podcastDir);
        const cover = dirFiles.find(file => file === 'cover.jpg' || file === 'cover.png');
        if (cover) {
          // Return server path
          coverImage = '/podcasts/' + sanitized + '/' + cover;
        }
      }
      
      return {
        filename: f,
        name: f.replace('.json', '').replace(/_/g, ' '),
        path: path.join(SCHEMAS_DIR, f),
        sanitized: sanitized,
        coverImage: coverImage
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Generate HTML explorer page
 */
function generateHTML(podcasts) {
  // Create list of podcasts with cover images
  const podcastsList = podcasts.map(p => ({
    name: p.name,
    sanitized: p.sanitized,
    coverImage: p.coverImage,
    filename: p.filename
  }));
  
  const podcastsJSON = JSON.stringify(podcastsList, null, 2);
  
  // Build HTML with proper string concatenation
  let html = '<!DOCTYPE html>\n';
  html += '<html lang="en">\n';
  html += '<head>\n';
  html += '  <meta charset="UTF-8">\n';
  html += '  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n';
  html += '  <title>Podcast Explorer</title>\n';
  html += '  <style>\n';
  html += '    * {\n';
  html += '      margin: 0;\n';
  html += '      padding: 0;\n';
  html += '      box-sizing: border-box;\n';
  html += '    }\n';
  html += '    \n';
  html += '    body {\n';
  html += "      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif;\n";
  html += '      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);\n';
  html += '      color: #333;\n';
  html += '      padding: 20px;\n';
  html += '      min-height: 100vh;\n';
  html += '    }\n';
  html += '    \n';
  html += '    .container {\n';
  html += '      max-width: 1000px;\n';
  html += '      margin: 0 auto;\n';
  html += '    }\n';
  html += '    \n';
  html += '    h1 {\n';
  html += '      text-align: center;\n';
  html += '      color: white;\n';
  html += '      margin-bottom: 10px;\n';
  html += '      font-size: 2.5em;\n';
  html += '    }\n';
  html += '    \n';
  html += '    .stats {\n';
  html += '      text-align: center;\n';
  html += '      color: rgba(255, 255, 255, 0.9);\n';
  html += '      margin-bottom: 30px;\n';
  html += '      font-size: 1.1em;\n';
  html += '    }\n';
  html += '    \n';
  html += '    .podcasts-list {\n';
  html += '      display: grid;\n';
  html += '      grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));\n';
  html += '      gap: 12px;\n';
  html += '      margin-top: 20px;\n';
  html += '    }\n';
  html += '    \n';
  html += '    .podcast-tile {\n';
  html += '      background: white;\n';
  html += '      border-radius: 12px;\n';
  html += '      overflow: hidden;\n';
  html += '      cursor: pointer;\n';
  html += '      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);\n';
  html += '      transition: all 0.2s;\n';
  html += '      user-select: none;\n';
  html += '      display: flex;\n';
  html += '      flex-direction: column;\n';
  html += '    }\n';
  html += '    \n';
  html += '    .podcast-cover {\n';
  html += '      width: 100%;\n';
  html += '      aspect-ratio: 1;\n';
  html += '      object-fit: cover;\n';
  html += '      background: #f0f0f0;\n';
  html += '    }\n';
  html += '    \n';
  html += '    .podcast-info {\n';
  html += '      padding: 16px 20px;\n';
  html += '      flex: 1;\n';
  html += '      display: flex;\n';
  html += '      flex-direction: column;\n';
  html += '    }\n';
  html += '    \n';
  html += '    .podcast-tile:hover {\n';
  html += '      transform: translateY(-4px);\n';
  html += '      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2);\n';
  html += '    }\n';
  html += '    \n';
  html += '    .podcast-tile.loading {\n';
  html += '      opacity: 0.7;\n';
  html += '      cursor: wait;\n';
  html += '    }\n';
  html += '    \n';
  html += '    .podcast-name {\n';
  html += '      font-size: 1em;\n';
  html += '      font-weight: 600;\n';
  html += '      color: #667eea;\n';
  html += '      word-break: break-word;\n';
  html += '      line-height: 1.3;\n';
  html += '    }\n';
  html += '    \n';
  html += '    .podcast-detail {\n';
  html += '      display: none;\n';
  html += '      margin-top: 16px;\n';
  html += '      border-top: 1px solid #e0e0e0;\n';
  html += '      padding-top: 16px;\n';
  html += '    }\n';
  html += '    \n';
  html += '    .podcast-tile.expanded .podcast-detail {\n';
  html += '      display: block;\n';
  html += '    }\n';
  html += '    \n';
  html += '    .episodes-list {\n';
  html += '      max-height: 400px;\n';
  html += '      overflow-y: auto;\n';
  html += '      display: flex;\n';
  html += '      flex-direction: column;\n';
  html += '      gap: 8px;\n';
  html += '    }\n';
  html += '    \n';
  html += '    .episode {\n';
  html += '      background: #f8f9fa;\n';
  html += '      padding: 8px 12px;\n';
  html += '      border-radius: 6px;\n';
  html += '      border-left: 3px solid #667eea;\n';
  html += '    }\n';
  html += '    \n';
  html += '    .episode-title {\n';
  html += '      font-size: 0.9em;\n';
  html += '      font-weight: 500;\n';
  html += '      color: #333;\n';
  html += '      margin-bottom: 4px;\n';
  html += '      word-break: break-word;\n';
  html += '    }\n';
  html += '    \n';
  html += '    .episode-meta {\n';
  html += '      font-size: 0.8em;\n';
  html += '      color: #999;\n';
  html += '      display: flex;\n';
  html += '      gap: 8px;\n';
  html += '      flex-wrap: wrap;\n';
  html += '    }\n';
  html += '    \n';
  html += '    .loading-spinner {\n';
  html += '      display: inline-block;\n';
  html += '      width: 16px;\n';
  html += '      height: 16px;\n';
  html += '      border: 2px solid #667eea;\n';
  html += '      border-top-color: transparent;\n';
  html += '      border-radius: 50%;\n';
  html += '      animation: spin 0.8s linear infinite;\n';
  html += '    }\n';
  html += '    \n';
  html += '    @keyframes spin {\n';
  html += '      to { transform: rotate(360deg); }\n';
  html += '    }\n';
  html += '    \n';
  html += '    footer {\n';
  html += '      text-align: center;\n';
  html += '      margin-top: 40px;\n';
  html += '      color: rgba(255, 255, 255, 0.8);\n';
  html += '      font-size: 0.9em;\n';
  html += '    }\n';
  html += '    \n';
  html += '    @media (max-width: 768px) {\n';
  html += '      h1 {\n';
  html += '        font-size: 1.8em;\n';
  html += '      }\n';
  html += '      \n';
  html += '      .podcasts-list {\n';
  html += '        grid-template-columns: 1fr;\n';
  html += '      }\n';
  html += '    }\n';
  html += '  </style>\n';
  html += '</head>\n';
  html += '<body>\n';
  html += '  <div class="container">\n';
  html += '    <h1>🎙️ Podcast Explorer</h1>\n';
  html += '    <div class="stats" id="stats"></div>\n';
  html += '    <div class="podcasts-list" id="podcastsList"></div>\n';
  html += '    <footer>\n';
  html += '      <p>Generated on <span id="timestamp"></span></p>\n';
  html += '    </footer>\n';
  html += '  </div>\n';
  html += '  \n';
  html += '  <script>\n';
  html += '    const podcastsList = ' + podcastsJSON + ';\n';
  html += '    \n';
  html += '    function formatDate(dateString) {\n';
  html += "      if (!dateString) return 'Unknown date';\n";
  html += '      const date = new Date(dateString);\n';
  html += "      return date.toLocaleDateString('en-US', { \n";
  html += "        year: 'numeric', \n";
  html += "        month: 'short', \n";
  html += "        day: 'numeric' \n";
  html += '      });\n';
  html += '    }\n';
  html += '    \n';
  html += '    function openEpisodePlayer(podcastName, episodeTitle, episodeDate, audioUrl, coverUrl) {\n';
  html += '      const params = new URLSearchParams({\n';
  html += '        podcastName: podcastName,\n';
  html += '        episodeTitle: episodeTitle,\n';
  html += '        episodeDate: episodeDate,\n';
  html += '        audio: audioUrl || "",\n';
  html += '        cover: coverUrl || ""\n';
  html += '      }).toString();\n';
  html += '      window.open("/player?" + params, "player", "width=600,height=800");\n';
  html += '    }\n';
  html += '    \n';
  html += '    async function loadPodcastEpisodes(filename, tile, podcast) {\n';
  html += '      try {\n';
  html += "        tile.classList.add('loading');\n";
  html += '        \n';
  html += '        const response = await fetch("/api/schemas/" + filename);\n';
  html += '        if (!response.ok) {\n';
  html += "          throw new Error('Failed to fetch episodes');\n";
  html += '        }\n';
  html += '        \n';
  html += '        const data = await response.json();\n';
  html += '        const items = data.rss?.channel?.[0]?.item || [];\n';
  html += '        \n';
  html += '        let episodesHTML = \'\';\n';
  html += '        items.slice(0, 10).forEach(item => {\n';
  html += "          const title = item.title?.[0] || 'Unknown Episode';\n";
  html += "          const pubDate = item.pubDate?.[0] || '';\n";
  html += "          const duration = item['itunes:duration']?.[0] || '';\n";
  html += "          const enclosure = item.enclosure?.[0]?.$?.url || '';\n";
  html += '          \n';
  html += "          episodesHTML += '<div class=\"episode\" style=\"cursor: pointer;\">';\n";
  html += "          episodesHTML += '<div class=\"episode-title\">' + title + '</div>';\n";
  html += "          episodesHTML += '<div class=\"episode-meta\">';\n";
  html += "          episodesHTML += '<span>📅 ' + formatDate(pubDate) + '</span>';\n";
  html += '          if (duration) {\n';
  html += "            episodesHTML += '<span>⏱️ ' + duration + '</span>';\n";
  html += '          }\n';
  html += "          episodesHTML += '</div>';\n";
  html += "          episodesHTML += '</div>';\n";
  html += '        });\n';
  html += '        \n';
  html += "        const detail = tile.querySelector('.podcast-detail');\n";
  html += "        detail.innerHTML = '<div class=\"episodes-list\">' + episodesHTML + '</div>';\n";
  html += "        \n";
  html += "        detail.querySelectorAll('.episode').forEach((episodeEl, idx) => {\n";
  html += "          episodeEl.addEventListener('click', () => {\n";
  html += "            const title = episodeEl.querySelector('.episode-title').textContent;\n";
  html += "            const audioUrl = items[idx].enclosure?.[0]?.$?.url;\n";
  html += "            const pubDate = items[idx].pubDate?.[0] || '';\n";
  html += "            openEpisodePlayer(podcast.name, title, pubDate, audioUrl, podcast.coverImage);\n";
  html += "          });\n";
  html += "        });\n";
  html += "        \n";
  html += "        tile.classList.remove('loading');\n";
  html += "        tile.classList.add('expanded');\n";
  html += '        \n';
  html += '      } catch (err) {\n';
  html += "        console.error('Error loading episodes:', err);\n";
  html += "        tile.classList.remove('loading');\n";
  html += "        const detail = tile.querySelector('.podcast-detail');\n";
  html += "        detail.innerHTML = '<p style=\"color: red;\">Failed to load episodes</p>';\n";
  html += '      }\n';
  html += '    }\n';
  html += '    \n';
  html += '    function createPodcastTile(podcast, index) {\n';
  html += "      const tile = document.createElement('div');\n";
  html += "      tile.className = 'podcast-tile';\n";
  html += "      tile.id = 'podcast-' + index;\n";
  html += '      \n';
  html += '      let coverHTML = \'\';\n';
  html += '      if (podcast.coverImage) {\n';
  html += "        coverHTML = '<img class=\"podcast-cover\" src=\"' + podcast.coverImage + '\" alt=\"' + podcast.name + '\">';\n";
  html += '      }\n';
  html += '      \n';
  html += "      tile.innerHTML = \n";
  html += '        coverHTML +\n';
  html += "        '<div class=\"podcast-info\">' +\n";
  html += "        '<div class=\"podcast-name\">' + podcast.name + '</div>' +\n";
  html += "        '<div class=\"podcast-detail\"></div>' +\n";
  html += "        '</div>';\n";
  html += '      \n';
  html += "      const header = tile.querySelector('.podcast-info');\n";
  html += "      header.addEventListener('click', (e) => {\n";
  html += "        if (e.target.closest('.episode')) {\n";
  html += "          return;\n";
  html += '        }\n';
  html += "        if (tile.classList.contains('expanded')) {\n";
  html += "          tile.classList.remove('expanded');\n";
  html += "        } else {\n";
  html += "          loadPodcastEpisodes(podcast.filename, tile, podcast);\n";
  html += '        }\n';
  html += '      });\n';
  html += '      \n';
  html += '      return tile;\n';
  html += '    }\n';
  html += '    \n';
  html += '    function render() {\n';
  html += "      document.getElementById('stats').textContent = \n";
  html += "        podcastsList.length + ' Podcasts • Click to view episodes';\n";
  html += '      \n';
  html += "      const list = document.getElementById('podcastsList');\n";
  html += '      podcastsList.forEach((podcast, index) => {\n';
  html += '        list.appendChild(createPodcastTile(podcast, index));\n';
  html += '      });\n';
  html += '      \n';
  html += "      document.getElementById('timestamp').textContent = \n";
  html += "        new Date().toLocaleString('en-US', { \n";
  html += "          year: 'numeric', \n";
  html += "          month: 'short', \n";
  html += "          day: 'numeric',\n";
  html += "          hour: '2-digit',\n";
  html += "          minute: '2-digit'\n";
  html += '        });\n';
  html += '    }\n';
  html += '    \n';
  html += '    render();\n';
  html += '  </script>\n';
  html += '</body>\n';
  html += '</html>';
  
  return html;
}

/**
 * Main
 */
async function main() {
  try {
    console.log('🎙️ Podcast Explorer Generator');
    console.log('Source: ' + SCHEMAS_DIR + '\n');
    
    if (!fs.existsSync(SCHEMAS_DIR)) {
      console.error('Error: Schemas directory not found at ' + SCHEMAS_DIR);
      process.exit(1);
    }
    
    const podcasts = getPodcastSchemas();
    
    if (podcasts.length === 0) {
      console.error('Error: No podcast schemas found. Run parse-rss-schemas.js first.');
      process.exit(1);
    }
    
    console.log('Found ' + podcasts.length + ' podcasts');
    
    // Generate HTML
    const html = generateHTML(podcasts);
    
    // Write to file
    fs.writeFileSync(OUTPUT_FILE, html);
    
    console.log('✓ Explorer generated: ' + OUTPUT_FILE);
    console.log('\nOpen in browser: file://' + OUTPUT_FILE);
    
  } catch (err) {
    console.error('Fatal error:', err);
    process.exit(1);
  }
}

main();
