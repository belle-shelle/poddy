#!/usr/bin/env node

/**
 * Podcast Explorer Server
 * Serves the explorer.html and schemas as HTTP resources to avoid CORS issues
 * Usage: node server.js
 */

import express from 'express';
import fs from 'fs';
import path from 'path';

const app = express();
const PORT = process.env.PORT || 3000;

app.set('etag', 'strong');

const HOME = process.env.HOME;
const PODCASTS_DIR = path.join(HOME, 'Music/podcasts');
const SCHEMAS_DIR = path.join(PODCASTS_DIR, 'schemas');

// Set header to force download
// function setHeaders(res, path) {
//   res.setHeader('Content-Disposition', contentDisposition(path))
// }

const staticFile = express.static(
  PODCASTS_DIR,
  {
    index: false,
    // setHeaders
  }
)

app.use(staticFile)

// Serve explorer.html as root
app.get('/', (req, res) => {
  res.sendFile(path.join(PODCASTS_DIR, 'explorer.html'));
});

// Serve player.html
app.get('/player', (req, res) => {
  const playerPath = path.join(PODCASTS_DIR, 'schemas', 'player.html');
  res.sendFile(playerPath);
});

// API endpoint to serve schemas
app.get('/api/schemas/:filename', (req, res) => {
  try {
    const filename = req.params.filename;
    
    // Prevent directory traversal
    if (filename.includes('..') || filename.includes('/')) {
      return res.status(400).json({ error: 'Invalid filename' });
    }
    
    const filepath = path.join(SCHEMAS_DIR, filename);
    
    if (!fs.existsSync(filepath)) {
      return res.status(404).json({ error: 'Schema not found' });
    }
    
    const content = fs.readFileSync(filepath, 'utf-8');
    const data = JSON.parse(content);
    
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'max-age=3600');
    res.json(data);
  } catch (err) {
    console.error('Error serving schema:', err);
    res.status(500).json({ error: 'Failed to load schema' });
  }
});

// Legacy: Serve schemas as static files (for backwards compat)
app.use('/schemas', express.static(SCHEMAS_DIR, {
  setHeaders: (res, path) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'max-age=3600');
  }
}));

// Serve podcast files (audio, covers, etc.)
app.use('/podcasts', express.static(PODCASTS_DIR, {
  setHeaders: (res, path) => {
    if (path.endsWith('.mp3')) {
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'max-age=86400');
    } else if (path.endsWith('.jpg') || path.endsWith('.jpeg')) {
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'max-age=86400');
    } else if (path.endsWith('.png')) {
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'max-age=86400');
    }
  }
}));

// Start server
app.listen(PORT, () => {
  console.log('🎙️ Podcast Explorer Server');
  console.log('');
  console.log('Server running at: http://localhost:' + PORT);
  console.log('');
  console.log('Resources:');
  console.log('  Explorer:  http://localhost:' + PORT);
  console.log('  Schemas:   http://localhost:' + PORT + '/schemas/');
  console.log('  Podcasts:  http://localhost:' + PORT + '/podcasts/');
  console.log('');
  console.log('Press Ctrl+C to stop');
});
