const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const os = require('os');
const express = require('express');
const cors = require('cors');
const mime = require('mime-types');
const sqlite3 = require('sqlite3').verbose();

// Initialize SQLite database dafflix.db
const dbPath = path.join(__dirname, 'dafflix.db');
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Failed to open SQLite database dafflix.db:', err.message);
  } else {
    console.log('Connected to SQLite database dafflix.db successfully.');
    initDatabase();
  }
});

// Setup schemas
function initDatabase() {
  db.serialize(() => {
    db.run(`
      CREATE TABLE IF NOT EXISTS media_cache (
        id TEXT PRIMARY KEY,
        title TEXT,
        type TEXT,
        poster TEXT,
        backdrop TEXT,
        overview TEXT,
        rating REAL,
        genres TEXT,
        year TEXT,
        last_updated INTEGER
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS watch_progress (
        id TEXT PRIMARY KEY,
        title TEXT,
        time REAL,
        duration REAL,
        percentage REAL,
        timestamp INTEGER,
        is_series INTEGER,
        series_name TEXT,
        season_name TEXT,
        episode_number INTEGER
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS episode_cache (
        id TEXT PRIMARY KEY,
        show_id TEXT,
        season_number INTEGER,
        episode_number INTEGER,
        title TEXT,
        overview TEXT,
        still_path TEXT,
        rating REAL,
        air_date TEXT,
        last_updated INTEGER
      )
    `, () => {
      db.run("CREATE INDEX IF NOT EXISTS idx_episode_cache_show_id ON episode_cache(show_id)");
    });

    db.run(`
      CREATE TABLE IF NOT EXISTS conversion_jobs (
        id TEXT PRIMARY KEY,
        title TEXT,
        status TEXT,
        progress REAL,
        error_message TEXT,
        timestamp INTEGER,
        is_auto INTEGER DEFAULT 0
      )
    `, () => {
      db.run("ALTER TABLE conversion_jobs ADD COLUMN is_auto INTEGER DEFAULT 0", [], () => {});
      db.run("UPDATE conversion_jobs SET status = 'failed', error_message = 'Proses terhenti karena server restart.' WHERE status = 'converting'");
    });

    db.run(`
      CREATE TABLE IF NOT EXISTS ignored_media (
        id TEXT PRIMARY KEY,
        absolute_path TEXT,
        timestamp INTEGER
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT,
        type TEXT,
        notes TEXT,
        status TEXT DEFAULT 'pending',
        profile_name TEXT,
        timestamp INTEGER
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS profiles (
        id TEXT PRIMARY KEY,
        name TEXT,
        avatar_color TEXT,
        is_admin INTEGER DEFAULT 0,
        pin TEXT,
        kids_mode INTEGER DEFAULT 0
      )
    `, () => {
      // Migrate existing database columns if they don't exist
      db.run("ALTER TABLE profiles ADD COLUMN pin TEXT", [], () => {});
      db.run("ALTER TABLE profiles ADD COLUMN kids_mode INTEGER DEFAULT 0", [], () => {});

      db.get("SELECT COUNT(*) as count FROM profiles", [], (err, row) => {
        if (!err && row) {
          if (row.count === 0) {
            db.serialize(() => {
              db.run("INSERT INTO profiles (id, name, avatar_color, is_admin, pin, kids_mode) VALUES ('default', 'Utama', '#e50914', 1, NULL, 0)");
              db.run("INSERT INTO profiles (id, name, avatar_color, is_admin, pin, kids_mode) VALUES ('profile_ayah', 'Ayah', '#3b82f6', 0, NULL, 0)");
              db.run("INSERT INTO profiles (id, name, avatar_color, is_admin, pin, kids_mode) VALUES ('profile_ibu', 'Ibu', '#ec4899', 0, NULL, 0)");
              db.run("INSERT INTO profiles (id, name, avatar_color, is_admin, pin, kids_mode) VALUES ('profile_anak', 'Anak', '#10b981', 0, NULL, 1)");
            });
          } else if (row.count === 1) {
            db.serialize(() => {
              db.run("INSERT OR IGNORE INTO profiles (id, name, avatar_color, is_admin, pin, kids_mode) VALUES ('profile_ayah', 'Ayah', '#3b82f6', 0, NULL, 0)");
              db.run("INSERT OR IGNORE INTO profiles (id, name, avatar_color, is_admin, pin, kids_mode) VALUES ('profile_ibu', 'Ibu', '#ec4899', 0, NULL, 0)");
              db.run("INSERT OR IGNORE INTO profiles (id, name, avatar_color, is_admin, pin, kids_mode) VALUES ('profile_anak', 'Anak', '#10b981', 0, NULL, 1)");
            });
          }
        }
      });
    });

    db.run(`
      CREATE TABLE IF NOT EXISTS profile_watch_progress (
        profile_id TEXT,
        media_id TEXT,
        title TEXT,
        time REAL,
        duration REAL,
        percentage REAL,
        timestamp INTEGER,
        is_series INTEGER,
        series_name TEXT,
        season_name TEXT,
        episode_number INTEGER,
        PRIMARY KEY (profile_id, media_id)
      )
    `, () => {
      // Migrate old progress to default profile
      db.all("SELECT * FROM watch_progress", [], (err, rows) => {
        if (!err && rows && rows.length > 0) {
          rows.forEach(r => {
            db.run(`
              INSERT OR IGNORE INTO profile_watch_progress 
              (profile_id, media_id, title, time, duration, percentage, timestamp, is_series, series_name, season_name, episode_number)
              VALUES ('default', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [r.id, r.title, r.time, r.duration, r.percentage, r.timestamp, r.is_series, r.series_name, r.season_name, r.episode_number]);
          });
        }
      });
    });
  });
}

// Database query helpers wrapping sqlite3 async actions in Promises
function dbGet(query, params = []) {
  return new Promise((resolve, reject) => {
    db.get(query, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

function dbRun(query, params = []) {
  return new Promise((resolve, reject) => {
    db.run(query, params, function(err) {
      if (err) reject(err);
      else resolve(this);
    });
  });
}

function dbAll(query, params = []) {
  return new Promise((resolve, reject) => {
    db.all(query, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

// Load configurations
let config = {
  mediaPaths: ['./media'],
  port: 3000,
  tmdbApiKey: "",
  compressionLevel: "normal", // default compression level
  adminPassword: "admin",      // default admin password
  useHardwareAcceleration: false // Default to false (CPU software encoding) for absolute stability
};

const configPath = path.join(__dirname, 'config.json');
if (fs.existsSync(configPath)) {
  try {
    const rawConfig = fs.readFileSync(configPath, 'utf8');
    config = { ...config, ...JSON.parse(rawConfig) };
    
    // Auto-migrate admin password to SHA256 hash in config.json if stored in plain text
    if (config.adminPassword && config.adminPassword.length !== 64) {
      const crypto = require('crypto');
      config.adminPassword = crypto.createHash('sha256').update(config.adminPassword).digest('hex');
      try {
        fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf8');
        console.log('[Security] Admin password successfully hashed and secured in config.json');
      } catch (e) {
        console.error('[Security] Failed to write hashed password to config.json:', e.message);
      }
    }
  } catch (error) {
    console.error('Failed to parse config.json, using defaults.', error.message);
  }
}

// Backward compatibility: fallback config.mediaPath to mediaPaths array
if (config.mediaPath && (!config.mediaPaths || config.mediaPaths.length === 0)) {
  config.mediaPaths = [config.mediaPath];
}

// Ensure default compression level exists
if (!config.compressionLevel) {
  config.compressionLevel = "normal";
}

// Function to initialize and resolve all paths safely
function resolveMediaPaths() {
  config.mediaPaths = config.mediaPaths.map(p => {
    const resolved = path.resolve(p);
    if (!fs.existsSync(resolved)) {
      try {
        fs.mkdirSync(resolved, { recursive: true });
        fs.writeFileSync(
          path.join(resolved, 'PUT_YOUR_VIDEOS_HERE.txt'),
          'Put your movie and series folders inside this directory!\n\nSubdirectories containing episodes will automatically be categorized as TV Shows (Series), and single files or standard movie folders will be categorized as Movies.'
        );
        console.log(`Created media directory at: ${resolved}`);
      } catch (err) {
        console.error(`Could not create media path: ${resolved}`, err.message);
      }
    }
    return resolved;
  });
}
resolveMediaPaths();

// Initialize dedicated directories for converted media and centralized subtitles
let convertedDir;
let subtitlesDir;
let convertedMoviesDir;
let convertedSeriesDir;

function ensureFolderStructuresExist() {
  try {
    if (convertedDir && !fs.existsSync(convertedDir)) fs.mkdirSync(convertedDir, { recursive: true });
    if (subtitlesDir && !fs.existsSync(subtitlesDir)) fs.mkdirSync(subtitlesDir, { recursive: true });
    if (convertedMoviesDir && !fs.existsSync(convertedMoviesDir)) fs.mkdirSync(convertedMoviesDir, { recursive: true });
    if (convertedSeriesDir && !fs.existsSync(convertedSeriesDir)) fs.mkdirSync(convertedSeriesDir, { recursive: true });
  } catch (err) {
    console.error('Failed to initialize dedicated folder structures:', err.message);
  }
}

function updateFolderPaths() {
  const baseMediaDir = config.mediaPaths && config.mediaPaths.length > 0 ? config.mediaPaths[0] : './media';
  convertedDir = config.convertedPath 
    ? path.resolve(config.convertedPath) 
    : path.join(baseMediaDir, 'converted');
  subtitlesDir = path.join(baseMediaDir, 'subtitles');
  convertedMoviesDir = path.join(convertedDir, 'movies');
  convertedSeriesDir = path.join(convertedDir, 'series');
  ensureFolderStructuresExist();
}
updateFolderPaths();

// Global Library Cache variables to prevent heavy synchronous disk scanning on client request
let cachedLibrary = null;
let isScanningLibrary = false;
let libraryScanPromise = null;
const profileSessions = {}; // stores active PIN-verified session tokens for profiles


// Safe path resolver that handles Windows MAX_PATH limits (>260 chars) by prepending \\?\ 
function toSafeWindowsPath(p) {
  if (process.platform === 'win32') {
    const resolved = path.resolve(p);
    if (!resolved.startsWith('\\\\?\\')) {
      return '\\\\?\\' + resolved;
    }
    return resolved;
  }
  return p;
}

// Bypasses filesystem 255-character filename limits for extremely long media paths by using MD5 hashes
function getSubtitleFileName(fileId, ext) {
  let filename = fileId;
  if (fileId.length > 250) {
    const crypto = require('crypto');
    filename = crypto.createHash('md5').update(fileId).digest('hex') + '_hashed';
  }
  return `${filename}${ext}`;
}


// Helper to check if a file path is allowed to be accessed (security guard)
function isPathAllowed(filePath) {
  try {
    let resolvedPath = path.resolve(filePath);
    if (process.platform === 'win32' && resolvedPath.startsWith('\\\\?\\')) {
      resolvedPath = resolvedPath.substring(4);
    }
    if (process.platform === 'win32') {
      resolvedPath = resolvedPath.toLowerCase();
    }
    
    // Dynamically authorize custom converted media folder and subtitle folder
    const allowedDirectories = [...config.mediaPaths];
    if (convertedDir) allowedDirectories.push(convertedDir);
    if (subtitlesDir) allowedDirectories.push(subtitlesDir);
    
    return allowedDirectories.some(mediaPath => {
      let resolvedMedia = path.resolve(mediaPath);
      if (process.platform === 'win32' && resolvedMedia.startsWith('\\\\?\\')) {
        resolvedMedia = resolvedMedia.substring(4);
      }
      let mediaPrefix = resolvedMedia;
      if (!mediaPrefix.endsWith(path.sep)) {
        mediaPrefix += path.sep;
      }
      
      if (process.platform === 'win32') {
        resolvedMedia = resolvedMedia.toLowerCase();
        mediaPrefix = mediaPrefix.toLowerCase();
      }
      return resolvedPath === resolvedMedia || resolvedPath.startsWith(mediaPrefix);
    });
  } catch (e) {
    return false;
  }
}


// Helper to verify if the request comes from an authenticated admin
function isAdmin(req) {
  const token = req.headers['x-admin-token'] || '';
  if (!token) return false;
  const crypto = require('crypto');
  const hashedToken = crypto.createHash('sha256').update(token).digest('hex');
  return hashedToken === config.adminPassword;
}

const app = express();
app.use(cors());
app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ limit: '20mb', extended: true }));

// Admin Login endpoint
app.post('/api/admin/login', (req, res) => {
  const { password } = req.body;
  if (!password) {
    return res.status(400).json({ success: false, error: 'Password required' });
  }
  const crypto = require('crypto');
  const hashedInput = crypto.createHash('sha256').update(password).digest('hex');
  
  if (hashedInput === config.adminPassword) {
    res.json({ success: true, token: password });
  } else {
    res.status(401).json({ error: 'Password Admin salah!' });
  }
});

// GET all user media requests
app.get('/api/requests', async (req, res) => {
  try {
    const rows = await dbAll('SELECT * FROM requests ORDER BY timestamp DESC');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Gagal mengambil daftar permintaan: ' + err.message });
  }
});

// POST a new user media request
app.post('/api/requests', async (req, res) => {
  const { title, type, notes } = req.body;
  const profileName = req.headers['x-profile-name'] || 'Utama';

  if (!title || !type) {
    return res.status(400).json({ error: 'Judul dan tipe media diperlukan.' });
  }
  if (!['movie', 'series'].includes(type)) {
    return res.status(400).json({ error: 'Tipe media tidak valid.' });
  }

  try {
    await dbRun(
      'INSERT INTO requests (title, type, notes, status, profile_name, timestamp) VALUES (?, ?, ?, ?, ?, ?)',
      [title.trim(), type, notes ? notes.trim() : '', 'pending', profileName, Date.now()]
    );
    res.json({ success: true, message: 'Permintaan berhasil dikirim!' });
  } catch (err) {
    res.status(500).json({ error: 'Gagal mengirim permintaan: ' + err.message });
  }
});

// PUT /api/requests/:id (Admin Only - Update request status)
app.put('/api/requests/:id', async (req, res) => {
  if (!isAdmin(req)) {
    return res.status(403).json({ error: 'Akses ditolak. Silakan login sebagai Admin terlebih dahulu.' });
  }
  const { status } = req.body;
  const { id } = req.params;

  if (!status || !['pending', 'downloading', 'completed'].includes(status)) {
    return res.status(400).json({ error: 'Status tidak valid.' });
  }

  try {
    await dbRun('UPDATE requests SET status = ? WHERE id = ?', [status, id]);
    res.json({ success: true, message: 'Status permintaan berhasil diperbarui.' });
  } catch (err) {
    res.status(500).json({ error: 'Gagal memperbarui status: ' + err.message });
  }
});

// DELETE /api/requests/:id (Admin Only - Delete request)
app.delete('/api/requests/:id', async (req, res) => {
  if (!isAdmin(req)) {
    return res.status(403).json({ error: 'Akses ditolak. Silakan login sebagai Admin terlebih dahulu.' });
  }
  const { id } = req.params;

  try {
    await dbRun('DELETE FROM requests WHERE id = ?', [id]);
    res.json({ success: true, message: 'Permintaan berhasil dihapus.' });
  } catch (err) {
    res.status(500).json({ error: 'Gagal menghapus permintaan: ' + err.message });
  }
});

// Helper to get Windows disk space information cleanly using PowerShell
function getDiskSpace() {
  return new Promise((resolve) => {
    const { exec } = require('child_process');
    if (process.platform !== 'win32') {
      exec("df -k | awk '{print $1,$2,$4,$6}'", (err, stdout) => {
        if (err) return resolve([]);
        const lines = stdout.trim().split('\n').slice(1);
        const drives = lines.map(line => {
          const parts = line.trim().split(/\s+/);
          if (parts.length < 4) return null;
          const size = parseInt(parts[1], 10) * 1024;
          const free = parseInt(parts[2], 10) * 1024;
          return {
            drive: parts[3],
            free: free,
            size: size,
            used: size - free,
            name: parts[0]
          };
        }).filter(d => d && d.size > 0);
        resolve(drives);
      });
      return;
    }

    const cmd = `powershell -Command "Get-CimInstance -ClassName Win32_LogicalDisk | Select-Object DeviceID, FreeSpace, Size, VolumeName | ConvertTo-Json"`;
    exec(cmd, (err, stdout) => {
      if (err) {
        exec("wmic logicaldisk get deviceid, freespace, size, volumename", (err2, stdout2) => {
          if (err2) return resolve([]);
          const lines = stdout2.trim().split('\n').slice(1);
          const drives = lines.map(line => {
            const parts = line.trim().split(/\s+/);
            if (parts.length < 3) return null;
            const drive = parts[0];
            const free = parseInt(parts[1], 10);
            const size = parseInt(parts[2], 10);
            const name = parts.slice(3).join(' ') || 'Local Disk';
            if (isNaN(free) || isNaN(size) || size === 0) return null;
            return {
              drive,
              free,
              size,
              used: size - free,
              name
            };
          }).filter(Boolean);
          resolve(drives);
        });
        return;
      }

      try {
        let data = JSON.parse(stdout.trim());
        if (!Array.isArray(data)) {
          data = [data];
        }
        const drives = data.map(item => {
          const size = parseInt(item.Size, 10);
          const free = parseInt(item.FreeSpace, 10);
          if (isNaN(size) || isNaN(free) || size === 0) return null;
          return {
            drive: item.DeviceID,
            free: free,
            size: size,
            used: size - free,
            name: item.VolumeName || 'Local Disk'
          };
        }).filter(Boolean);
        resolve(drives);
      } catch (e) {
        resolve([]);
      }
    });
  });
}

// Helper to calculate folder size recursively
function getFolderSize(dirPath) {
  let totalSize = 0;
  try {
    if (!fs.existsSync(dirPath)) return 0;
    const stats = fs.statSync(dirPath);
    if (!stats.isDirectory()) return stats.size;

    const files = fs.readdirSync(dirPath);
    for (const file of files) {
      const filePath = path.join(dirPath, file);
      let stat;
      try {
        stat = fs.statSync(filePath);
      } catch (e) {
        continue;
      }
      if (stat.isDirectory()) {
        const lowerFile = file.toLowerCase();
        if (lowerFile === 'node_modules' || lowerFile.startsWith('.') || lowerFile.startsWith('$') || lowerFile === 'system volume information') {
          continue;
        }
        totalSize += getFolderSize(filePath);
      } else {
        totalSize += stat.size;
      }
    }
  } catch (e) {
    // Ignore error
  }
  return totalSize;
}

// Helper to match and group media directory size by drive letter
async function getMediaStorageUsage() {
  const drives = await getDiskSpace();
  
  // Retrieve active media directories and converted output folder
  const paths = [...config.mediaPaths];
  if (convertedDir && !paths.includes(convertedDir)) {
    paths.push(convertedDir);
  }
  
  const resolvedPaths = Array.from(new Set(paths.map(p => path.resolve(p))));
  
  // Calculate specific sizes
  const pathSizes = resolvedPaths.map(p => {
    return {
      path: p,
      size: getFolderSize(p)
    };
  });
  
  const result = [];
  drives.forEach(drv => {
    const driveLetter = drv.drive.toUpperCase();
    
    // Check which media directories belong to this drive
    const mediaOnDrive = pathSizes.filter(ps => {
      const resolvedUpper = ps.path.toUpperCase();
      return resolvedUpper.startsWith(driveLetter);
    });
    
    // Only return drives that are configured with media paths
    if (mediaOnDrive.length > 0) {
      const mediaSize = mediaOnDrive.reduce((sum, item) => sum + item.size, 0);
      result.push({
        drive: drv.drive,
        name: drv.name,
        free: drv.free,
        size: drv.size,
        used: drv.used,
        mediaUsed: mediaSize,
        folders: mediaOnDrive.map(m => ({ path: m.path, size: m.size }))
      });
    }
  });
  
  return result;
}

// GET /api/admin/storage (Admin Only - Get logical drives storage status for media paths)
app.get('/api/admin/storage', async (req, res) => {
  if (!isAdmin(req)) {
    return res.status(403).json({ error: 'Akses ditolak. Silakan login sebagai Admin terlebih dahulu.' });
  }
  try {
    const drivesUsage = await getMediaStorageUsage();
    res.json(drivesUsage);
  } catch (err) {
    res.status(500).json({ error: 'Gagal mendapatkan data penyimpanan media: ' + err.message });
  }
});

// Helper to check if a specific drive containing a file path is full (>= 95% usage)
async function isDriveFull(filePath) {
  try {
    const absolutePath = path.resolve(filePath);
    // On Windows, paths start with a drive letter, e.g. "D:\media" -> "D:"
    const driveLetter = absolutePath.substring(0, 2).toUpperCase();
    if (driveLetter.endsWith(':')) {
      const drives = await getDiskSpace();
      const driveInfo = drives.find(d => d.drive.toUpperCase() === driveLetter);
      if (driveInfo) {
        const usagePercent = (driveInfo.used / driveInfo.size) * 100;
        if (usagePercent >= 95) {
          return { isFull: true, percent: usagePercent, drive: driveLetter };
        }
      }
    }
  } catch (e) {
    console.error('Error checking disk space limit:', e.message);
  }
  return { isFull: false };
}

// Serve static frontend files from 'public' folder
app.use(express.static(path.join(__dirname, 'public')));

// Supported formats
const VIDEO_EXTENSIONS = ['.mp4', '.webm', '.mkv', '.avi', '.mov', '.ts', '.m4v'];
const SUBTITLE_EXTENSIONS = ['.srt', '.vtt'];

// Base64 helper for URL-safe stateless IDs
function encodeId(relativePath) {
  return Buffer.from(relativePath, 'utf8').toString('hex');
}

function decodeId(id) {
  try {
    return Buffer.from(id, 'hex').toString('utf8');
  } catch (e) {
    return null;
  }
}

// Clean names from files
function cleanName(fileName) {
  let name = path.parse(fileName).name;
  
  // Remove bracketed information (e.g. [DLNime.web.id], [720p], release groups in square brackets)
  name = name.replace(/\[[^\]]*\]/g, '');

  // Remove common Indonesian streaming site tags and phrases
  name = name
    .replace(/\b(nonton|lk21)\b/gi, '')
    .replace(/\bsub\s*[-]?\s*indo\b/gi, '')
    .replace(/\bstreaming\s+dan\s+download\s+film\s+full\s+movie\s+hd\b/gi, '');

  // Remove common quality flags, years, encodings, etc.
  name = name
    .replace(/\b(1080p|720p|480p|2160p|4k|bluray|x264|x265|hevc|h264|web-dl|webrip|brrip|dvdrip)\b/gi, '')
    .replace(/[._\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Extract year if present (e.g. "Inception 2010")
  let year = null;
  const yearMatch = name.match(/\b(19\d{2}|20\d{2})\b/);
  if (yearMatch) {
    year = yearMatch[1];
    name = name.replace(yearMatch[1], '').replace(/\s+/g, ' ').trim();
  }

  // Remove any remaining empty parentheses
  name = name.replace(/\(\s*\)/g, '').replace(/\s+/g, ' ').trim();

  // Capitalize first letter of each word
  name = name.replace(/\b\w/g, (char) => char.toUpperCase());

  return { name, year };
}

// Directories to ignore during scanning
const IGNORED_DIRECTORIES = [
  'system volume information',
  '$recycle.bin',
  'recovery',
  'config.msi',
  'msocache',
  'node_modules',
  'backup'
];

// Recursive directory scanning
function scanDirectory(dir, baseDir) {
  let results = [];
  let list;
  try {
    list = fs.readdirSync(dir);
  } catch (err) {
    console.error(`Error reading directory ${dir}:`, err.message);
    return [];
  }

  list.forEach((file) => {
    const fullPath = path.join(dir, file);
    let stat;
    try {
      stat = fs.statSync(fullPath);
    } catch (e) {
      return; // Skip if unable to access
    }

    if (stat && stat.isDirectory()) {
      const lowerFile = file.toLowerCase();
      // Skip system, hidden, recycle bin and development package folders
      if (IGNORED_DIRECTORIES.includes(lowerFile) || file.startsWith('.') || file.startsWith('$')) {
        return;
      }
      results = results.concat(scanDirectory(fullPath, baseDir));
    } else {
      const ext = path.extname(file).toLowerCase();
      if (VIDEO_EXTENSIONS.includes(ext)) {
        // Exclude in-progress converting files and backup files from being scanned in libraries
        if (!file.startsWith('[Converting]') && !file.startsWith('[Backup]')) {
          const relativePath = path.relative(baseDir, fullPath);
          results.push({
            absolutePath: fullPath,
            relativePath: relativePath,
            fileName: file,
            ext: ext,
            size: stat.size
          });
        }
      }
    }
  });

  return results;
}

// Function to scan all configured media paths
function scanAllMediaPaths() {
  let allFiles = [];
  
  const rawPaths = [...config.mediaPaths];
  if (convertedDir) {
    rawPaths.push(convertedDir);
  }
  
  // Resolve all paths and ensure they are absolute and unique
  const resolvedPaths = Array.from(new Set(rawPaths.map(p => path.resolve(p))));
  
  // Filter out paths that are subdirectories of another scanned directory
  const uniquePathsToScan = resolvedPaths.filter((pathA, idxA) => {
    return !resolvedPaths.some((pathB, idxB) => {
      if (idxA === idxB) return false;
      
      const relative = path.relative(pathB, pathA);
      if (relative === '') {
        return idxA > idxB; // Keep only the first occurrence
      }
      return !relative.startsWith('..') && !path.isAbsolute(relative);
    });
  });
  
  uniquePathsToScan.forEach(resolvedPath => {
    if (fs.existsSync(resolvedPath)) {
      const files = scanDirectory(resolvedPath, resolvedPath);
      allFiles = allFiles.concat(files);
    }
  });
  return allFiles;
}

// Check for subtitles in the same folder with the same base name
function findSubtitle(videoAbsolutePath) {
  try {
    const fileId = encodeId(videoAbsolutePath);
    
    // 1. Check in the centralized subtitles directory first
    // Try unhashed first to guarantee backward compatibility with existing subtitles
    const srtPathUnhashed = toSafeWindowsPath(path.join(subtitlesDir, `${fileId}.srt`));
    const vttPathUnhashed = toSafeWindowsPath(path.join(subtitlesDir, `${fileId}.vtt`));
    if (fs.existsSync(vttPathUnhashed)) return vttPathUnhashed;
    if (fs.existsSync(srtPathUnhashed)) return srtPathUnhashed;

    // Fallback to hashed name if not found unhashed and length exceeds 250 characters
    if (fileId.length > 250) {
      const srtPathHashed = toSafeWindowsPath(path.join(subtitlesDir, getSubtitleFileName(fileId, '.srt')));
      const vttPathHashed = toSafeWindowsPath(path.join(subtitlesDir, getSubtitleFileName(fileId, '.vtt')));
      if (fs.existsSync(vttPathHashed)) return vttPathHashed;
      if (fs.existsSync(srtPathHashed)) return srtPathHashed;
    }
  } catch (err) {
    // Ignore error
  }

  // 2. Fallback: Check in the same folder with the same base name as the video file
  const dir = path.dirname(videoAbsolutePath);
  const baseName = path.parse(videoAbsolutePath).name;
  
  try {
    const files = fs.readdirSync(dir);
    for (const file of files) {
      const ext = path.extname(file).toLowerCase();
      if (SUBTITLE_EXTENSIONS.includes(ext)) {
        const subBaseName = path.parse(file).name;
        // Check if subtitle name matches video name or is simple 'en', 'ind', etc.
        if (subBaseName === baseName || subBaseName.startsWith(baseName)) {
          return path.join(dir, file);
        }
      }
    }
  } catch (e) {
    // Ignore error
  }
  return null;
}

// Helper to select the best metadata match among search results based on digit and year matching
function findBestMatch(results, cleanTitle, cleanYear) {
  if (!results || results.length === 0) return null;
  
  // Extract digits from query
  const queryDigits = cleanTitle.match(/\b\d+\b/g) || [];
  const cleanTitleLower = cleanTitle.toLowerCase();
  
  let bestIndex = 0;
  let bestScore = -Infinity;
  
  results.forEach((item, idx) => {
    const itemTitle = (item.title || item.name || '').toLowerCase();
    const itemYear = (item.release_date || item.first_air_date || item.premiered || '').split('-')[0] || null;
    const itemDigits = itemTitle.match(/\b\d+\b/g) || [];
    
    let score = 0;
    
    // 1. Year Match Scoring
    if (cleanYear) {
      if (itemYear === cleanYear.toString()) {
        score += 15;
      } else {
        score -= 5;
      }
    }
    
    // 2. Digit Match / Mismatch Scoring
    if (queryDigits.length > 0 || itemDigits.length > 0) {
      const querySet = new Set(queryDigits);
      const itemSet = new Set(itemDigits);
      
      let hasMismatch = false;
      querySet.forEach(num => {
        if (!itemSet.has(num)) hasMismatch = true;
      });
      itemSet.forEach(num => {
        if (!querySet.has(num)) hasMismatch = true;
      });
      
      if (hasMismatch) {
        score -= 30; // Large penalty for different part/episode numbers
      } else {
        score += 25; // Large bonus for matching part/episode numbers
      }
    }
    
    // 3. String similarity bonus
    if (itemTitle.includes(cleanTitleLower) || cleanTitleLower.includes(itemTitle)) {
      score += 10;
    }
    
    // Default priority to earlier results from API (TMDb search relevance)
    score -= idx * 0.1;
    
    if (score > bestScore) {
      bestScore = score;
      bestIndex = idx;
    }
  });
  
  return results[bestIndex];
}

// Helper to sanitize query titles for TMDb/TVmaze metadata crawlers
function cleanQueryTitle(title) {
  if (!title) return '';
  return title
    .replace(/\b(?:Fierceness\s+That\s+Invites\s+Storm|A\s+Storm-invoking\s+Splendor|Storm-invoking\s+Splendor|A\s+Storm-invoking|Storm-invoking|Invoke\s+a\s+Storm)\b[!\s]*/gi, '')
    .replace(/\b(The Movie|Movie|Complete|Batch|Kusonime|Download|S\d+|E\d+|EPS\d+|Lk21|Nonton)\b/gi, '')
    .replace(/\bsub\s*[-]?\s*indo\b/gi, '')
    .replace(/\bstreaming\s+dan\s+download\s+film\s+full\s+movie\s+hd\b/gi, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Metadata Scraper Service (TVmaze for Free Series, TMDb if key is configured)
async function fetchTVmazeMetadata(title) {
  try {
    const cleanTitle = cleanQueryTitle(title);
    const url = `https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(cleanTitle)}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    return {
      title: data.name || title,
      poster: data.image ? data.image.medium : null,
      backdrop: data.image ? data.image.original : null,
      overview: data.summary ? data.summary.replace(/<[^>]*>/g, '') : null,
      rating: data.rating && data.rating.average ? data.rating.average.toFixed(1) : null,
      genres: data.genres ? data.genres.join(', ') : null,
      year: data.premiered ? data.premiered.split('-')[0] : null
    };
  } catch (e) {
    console.error(`TVmaze scraper error for "${title}":`, e.message);
    return null;
  }
}

async function fetchTVmazeMetadataAndEpisodes(title, showId) {
  try {
    const cleanTitle = cleanQueryTitle(title);
    const url = `https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(cleanTitle)}&embed=episodes`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    
    // Cache episodes in database
    if (data._embedded && data._embedded.episodes) {
      for (const ep of data._embedded.episodes) {
        const stillPath = ep.image ? ep.image.medium : null;
        const rating = ep.rating && ep.rating.average ? ep.rating.average : null;
        const airDate = ep.airdate || null;
        const overview = ep.summary ? ep.summary.replace(/<[^>]*>/g, '').trim() : '';
        const epTitle = ep.name || `Episode ${ep.number}`;
        const epKey = `${showId}-s${ep.season}e${ep.number}`;

        await dbRun(`
          INSERT OR REPLACE INTO episode_cache 
          (id, show_id, season_number, episode_number, title, overview, still_path, rating, air_date, last_updated)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [epKey, showId, ep.season, ep.number, epTitle, overview, stillPath, rating, airDate, Date.now()]);
      }
      console.log(`[Crawler] TVmaze cached ${data._embedded.episodes.length} episodes for show: ${title}`);
    }

    return {
      title: data.name || title,
      poster: data.image ? data.image.medium : null,
      backdrop: data.image ? data.image.original : null,
      overview: data.summary ? data.summary.replace(/<[^>]*>/g, '') : null,
      rating: data.rating && data.rating.average ? data.rating.average.toFixed(1) : null,
      genres: data.genres ? data.genres.join(', ') : null,
      year: data.premiered ? data.premiered.split('-')[0] : null
    };
  } catch (e) {
    console.error(`TVmaze scraper and episode error for "${title}":`, e.message);
    return null;
  }
}

async function fetchTMDbMetadata(title, type, apiKey, year = null) {
  if (!apiKey) return null;
  try {
    const cleanTitle = cleanQueryTitle(title);
    const searchType = type === 'series' ? 'tv' : 'movie';
    const searchUrl = `https://api.themoviedb.org/3/search/${searchType}?api_key=${apiKey}&query=${encodeURIComponent(cleanTitle)}`;
    const searchRes = await fetch(searchUrl);
    if (!searchRes.ok) return null;
    const searchData = await searchRes.json();
    if (!searchData.results || searchData.results.length === 0) return null;

    const result = findBestMatch(searchData.results, cleanTitle, year);
    if (!result) return null;
    const detailsUrl = `https://api.themoviedb.org/3/${searchType}/${result.id}?api_key=${apiKey}`;
    const detailsRes = await fetch(detailsUrl);
    if (!detailsRes.ok) return null;
    const details = await detailsRes.json();

    const poster = details.poster_path ? `https://image.tmdb.org/t/p/w500${details.poster_path}` : null;
    const backdrop = details.backdrop_path ? `https://image.tmdb.org/t/p/original${details.backdrop_path}` : null;
    const rating = details.vote_average ? details.vote_average.toFixed(1) : null;
    const genres = details.genres ? details.genres.map(g => g.name).join(', ') : null;
    const releaseYear = (details.release_date || details.first_air_date || '').split('-')[0] || null;
    const titleName = details.title || details.name || title;
    const overview = details.overview || null;

    return {
      title: titleName,
      poster,
      backdrop,
      overview,
      rating,
      genres,
      year: releaseYear
    };
  } catch (e) {
    console.error(`TMDb scraper error for "${title}":`, e.message);
    return null;
  }
}

async function fetchTMDbMetadataAndEpisodes(title, showId, apiKey, year = null) {
  if (!apiKey) return null;
  try {
    const cleanTitle = cleanQueryTitle(title);
    const searchUrl = `https://api.themoviedb.org/3/search/tv?api_key=${apiKey}&query=${encodeURIComponent(cleanTitle)}`;
    const searchRes = await fetch(searchUrl);
    if (!searchRes.ok) return null;
    const searchData = await searchRes.json();
    if (!searchData.results || searchData.results.length === 0) return null;

    const result = findBestMatch(searchData.results, cleanTitle, year);
    if (!result) return null;
    const detailsUrl = `https://api.themoviedb.org/3/tv/${result.id}?api_key=${apiKey}`;
    const detailsRes = await fetch(detailsUrl);
    if (!detailsRes.ok) return null;
    const details = await detailsRes.json();

    const poster = details.poster_path ? `https://image.tmdb.org/t/p/w500${details.poster_path}` : null;
    const backdrop = details.backdrop_path ? `https://image.tmdb.org/t/p/original${details.backdrop_path}` : null;
    const rating = details.vote_average ? details.vote_average.toFixed(1) : null;
    const genres = details.genres ? details.genres.map(g => g.name).join(', ') : null;
    const releaseYear = (details.first_air_date || '').split('-')[0] || null;
    const titleName = details.name || title;
    const overview = details.overview || null;

    // Fetch and cache episodes for each season in the background
    if (details.seasons && details.seasons.length > 0) {
      const seasonsToFetch = details.seasons.filter(s => s.season_number > 0);
      for (const s of seasonsToFetch) {
        try {
          const seasonUrl = `https://api.themoviedb.org/3/tv/${result.id}/season/${s.season_number}?api_key=${apiKey}`;
          const seasonRes = await fetch(seasonUrl);
          if (!seasonRes.ok) continue;
          const seasonData = await seasonRes.json();
          if (seasonData.episodes) {
            for (const ep of seasonData.episodes) {
              const stillPath = ep.still_path ? `https://image.tmdb.org/t/p/w500${ep.still_path}` : null;
              const epRating = ep.vote_average ? ep.vote_average : null;
              const airDate = ep.air_date || null;
              const epOverview = ep.overview || '';
              const epTitle = ep.name || `Episode ${ep.episode_number}`;
              const epKey = `${showId}-s${s.season_number}e${ep.episode_number}`;

              await dbRun(`
                INSERT OR REPLACE INTO episode_cache 
                (id, show_id, season_number, episode_number, title, overview, still_path, rating, air_date, last_updated)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
              `, [epKey, showId, s.season_number, ep.episode_number, epTitle, epOverview, stillPath, epRating, airDate, Date.now()]);
            }
          }
        } catch (err) {
          console.error(`Error fetching TMDb season ${s.season_number} for show ${title}:`, err.message);
        }
      }
      console.log(`[Crawler] TMDb cached episodes for show: ${titleName}`);
    }

    return {
      title: titleName,
      poster,
      backdrop,
      overview,
      rating,
      genres,
      year: releaseYear
    };
  } catch (e) {
    console.error(`TMDb TV scraper and episode error for "${title}":`, e.message);
    return null;
  }
}

// Asynchronous Library Cache Refresher
async function refreshLibraryCache(isStartup = false) {
  if (isScanningLibrary) {
    if (libraryScanPromise) return libraryScanPromise;
    return;
  }
  isScanningLibrary = true;
  libraryScanPromise = (async () => {
    try {
      console.log('[Cache] Starting library cache refresh (isStartup: ' + isStartup + ')...');
      const videoFiles = scanAllMediaPaths();
      
      const movies = [];
      const tvShowsMap = {};
      const songs = [];

      const GENERIC_MOVIE_WRAPPERS = ['movies', 'film', 'films', 'cinema', 'downloads', 'download', 'video', 'videos', 'boxoffice'];
      const GENERIC_SERIES_WRAPPERS = ['series', 'tv', 'tvshows', 'anime', 'shows'];
      const GENERIC_SONG_WRAPPERS = ['songs', 'song', 'music', 'musicvideo', 'musicvideos', 'video klip', 'videoklip', 'vids', 'mv', 'lagu', 'lagu-lagu', 'song vids', 'songvids', 'video lagu', 'videolagu'];

      const moviePromises = [];
      const showPromises = [];
      const songPromises = [];

      videoFiles.forEach(file => {
        const parts = file.relativePath.split(path.sep);
        const id = encodeId(file.absolutePath); // Unique ID based on absolute path

        const hasSubtitle = findSubtitle(file.absolutePath) !== null;
        const fileNameClean = cleanName(file.fileName);

        // Check if the file is a Song/Music Video
        let isSong = false;
        for (let i = 0; i < parts.length - 1; i++) {
          const segmentLower = parts[i].toLowerCase();
          if (GENERIC_SONG_WRAPPERS.includes(segmentLower)) {
            isSong = true;
            break;
          }
        }

        if (isSong) {
          songPromises.push((async () => {
            const ext = path.extname(file.fileName);
            const baseNameWithoutExt = file.fileName.slice(0, -ext.length);

            let artist = 'Unknown Artist';
            let title = baseNameWithoutExt;

            if (baseNameWithoutExt.includes(' - ')) {
              const songParts = baseNameWithoutExt.split(' - ');
              artist = songParts[0].trim();
              title = songParts.slice(1).join(' - ').trim();
            } else {
              const lowerName = baseNameWithoutExt.toLowerCase();
              const remixKeywords = ['remix', 'nonstop', 'mixtape', 'mashup', 'dj', 'koplo', 'jedag', 'dugem', 'clubbing'];
              if (remixKeywords.some(kw => lowerName.includes(kw))) {
                artist = 'Various Artists / Remix';
              }
            }

            // Look up SQLite Cache
            let cached = await dbGet('SELECT * FROM media_cache WHERE id = ?', [id]);
            if (!cached || cached.type !== 'song') {
              await dbRun(
                'INSERT OR REPLACE INTO media_cache (id, title, type, poster, backdrop, overview, rating, genres, year, last_updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [id, title, 'song', null, null, artist, null, 'Song', null, Date.now()]
              );
              cached = { id, title, type: 'song', poster: null, backdrop: null, overview: artist, rating: null, genres: 'Song', year: null };
            }

            songs.push({
              id: id,
              title: cached.title || title,
              artist: cached.overview || artist,
              type: 'song',
              fileName: file.fileName,
              size: (file.size / (1024 * 1024)).toFixed(1) + ' MB',
              hasSubtitle: hasSubtitle,
              ext: file.ext,
              poster: cached.poster,
              backdrop: cached.backdrop,
              overview: cached.overview || artist,
              genres: cached.genres || 'Song'
            });
          })());
          return; // Skip standard movie/series detection
        }

        // 1. Check if the file is part of a TV Series/Anime
        let isSeries = false;
        let seasonIndex = -1;

        // Precision Classification Guard for the dedicated 'converted' folder
        if (parts[0].toLowerCase() === 'converted' && parts.length >= 2) {
          isSeries = (parts[1].toLowerCase() === 'series');
        } else {
          // Pattern B: Path depth is 3 or more (e.g. series/anime/Devil May Cry/episode.mp4)
          // AND the root folder is NOT a generic movie wrapper
          if (parts.length >= 3) {
            const rootFolder = parts[0].toLowerCase();
            if (!GENERIC_MOVIE_WRAPPERS.includes(rootFolder)) {
              isSeries = true;
            }
          }

          // Pattern C: Filename contains typical episode markers (e.g. S01E02, E01, EP01, Episode 1)
          if (!isSeries) {
            const epMatch = file.fileName.match(/\b(?:e|ep|eps|episode)\s*(\d+)\b/i) || file.fileName.match(/s\d+e(\d+)/i);
            if (epMatch) {
              isSeries = true;
            }
          }
        }

        // Pattern A: Path contains an explicit Season folder
        for (let i = 0; i < parts.length - 1; i++) {
          const segment = parts[i];
          if (segment.match(/\b(?:season|s)\s*(\d+)\b/i) || segment.match(/^\d+$/)) {
            seasonIndex = i;
            isSeries = true;
            break;
          }
        }

        if (!isSeries) {
          // CLASSIFY AS MOVIE
          moviePromises.push((async () => {
            let movieTitle = fileNameClean.name;
            let movieYear = fileNameClean.year;

            if (parts.length >= 2) {
              const parentFolder = parts[parts.length - 2];
              const parentFolderLower = parentFolder.toLowerCase();
              
              if (!GENERIC_MOVIE_WRAPPERS.includes(parentFolderLower) && !GENERIC_SERIES_WRAPPERS.includes(parentFolderLower)) {
                const parentClean = cleanName(parentFolder);
                movieTitle = parentClean.name;
                movieYear = parentClean.year || movieYear;
              }
            }

            // Look up SQLite Cache
            let cached = await dbGet('SELECT * FROM media_cache WHERE id = ?', [id]);
            if (!cached) {
              // Crawl metadata: TMDb first (if key is set)
              let meta = await fetchTMDbMetadata(movieTitle, 'movie', config.tmdbApiKey, movieYear);
              // Fallback to TVmaze (keyless free API) if TMDb returns null
              if (!meta) {
                meta = await fetchTVmazeMetadata(movieTitle);
              }
              
              meta = meta || {
                title: movieTitle,
                poster: null,
                backdrop: null,
                overview: 'Tidak ada deskripsi tersedia untuk ' + movieTitle + '.',
                rating: null,
                genres: 'Film',
                year: movieYear
              };
              await dbRun(
                'INSERT OR REPLACE INTO media_cache (id, title, type, poster, backdrop, overview, rating, genres, year, last_updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [id, meta.title, 'movie', meta.poster, meta.backdrop, meta.overview, meta.rating, meta.genres, meta.year, Date.now()]
              );
              cached = { id, type: 'movie', ...meta };
            }

            movies.push({
              id: id,
              title: cached.title,
              year: cached.year || movieYear,
              type: 'movie',
              fileName: file.fileName,
              size: (file.size / (1024 * 1024 * 1024)).toFixed(2) + ' GB',
              hasSubtitle: hasSubtitle,
              ext: file.ext,
              poster: cached.poster,
              backdrop: cached.backdrop,
              overview: cached.overview,
              rating: cached.rating,
              genres: cached.genres
            });
          })());
        } else {
          // CLASSIFY AS TV SERIES / ANIME
          let showName = parts[0];
          let seasonName = 'Season 1';
          let episodeFileName = file.fileName;

          if (seasonIndex !== -1) {
            const seasonDirName = parts[seasonIndex];
            let seasonNum = 1;
            const seasonMatch = seasonDirName.match(/\b(?:season|s)\s*(\d+)\b/i);
            if (seasonMatch) {
              seasonNum = parseInt(seasonMatch[1], 10);
            } else {
              const numMatch = seasonDirName.match(/^\d+$/);
              if (numMatch) seasonNum = parseInt(numMatch[0], 10);
            }
            seasonName = 'Season ' + seasonNum;

            if (seasonIndex > 0) {
              let parentIndex = seasonIndex - 1;
              showName = parts[parentIndex];
              while (parentIndex > 0 && GENERIC_SERIES_WRAPPERS.includes(showName.toLowerCase())) {
                parentIndex--;
                showName = parts[parentIndex];
              }
            }
            episodeFileName = parts.slice(seasonIndex + 1).join(' - ');
          } else {
            if (parts.length >= 2) {
              let parentIndex = parts.length - 2;
              showName = parts[parentIndex];
              while (parentIndex > 0 && GENERIC_SERIES_WRAPPERS.includes(showName.toLowerCase())) {
                parentIndex--;
                showName = parts[parentIndex];
              }
            } else {
              showName = fileNameClean.name;
            }
            seasonName = 'Season 1';
            episodeFileName = parts[parts.length - 1];
          }

          // Check if this file is a Special / Extra / Featurette to separate it from main seasons
          const EXTRA_KEYWORDS = ['featurette', 'featurettes', 'extra', 'extras', 'special', 'specials', 'deleted scene', 'deleted scenes', 'deleted', 'behind the scenes', 'behind the scene', 'making of', 'bonus', 'trailer', 'trailers'];
          let isSpecial = false;
          for (const part of parts) {
            const lowerPart = part.toLowerCase();
            if (EXTRA_KEYWORDS.some(kw => lowerPart === kw || lowerPart.includes(kw))) {
              isSpecial = true;
              break;
            }
          }

          if (isSpecial) {
            seasonName = 'Specials (Ekstra)';
          }

          const showClean = cleanName(showName);
          const showKey = showClean.name.toLowerCase();
          const showId = encodeId(showClean.name);

          if (!tvShowsMap[showKey]) {
            tvShowsMap[showKey] = {
              id: showId,
              title: showClean.name,
              year: showClean.year,
              type: 'series',
              seasons: {},
              poster: null,
              backdrop: null,
              overview: '',
              rating: null,
              genres: 'Series'
            };

            showPromises.push((async () => {
              let cached = await dbGet('SELECT * FROM media_cache WHERE id = ?', [showId]);
              let episodesCached = await dbGet('SELECT COUNT(*) as count FROM episode_cache WHERE show_id = ?', [showId]);
              
              if (!cached || !episodesCached || episodesCached.count === 0) {
                let meta = await fetchTMDbMetadataAndEpisodes(showClean.name, showId, config.tmdbApiKey, showClean.year);
                if (!meta) {
                  meta = await fetchTVmazeMetadataAndEpisodes(showClean.name, showId);
                }
                if (meta) {
                  if (!cached) {
                    await dbRun(
                      'INSERT OR REPLACE INTO media_cache (id, title, type, poster, backdrop, overview, rating, genres, year, last_updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                      [showId, meta.title, 'series', meta.poster, meta.backdrop, meta.overview, meta.rating, meta.genres, meta.year, Date.now()]
                    );
                  }
                  cached = { id: showId, type: 'series', ...meta };
                }
              }

              cached = cached || {
                title: showClean.name,
                poster: null,
                backdrop: null,
                overview: 'Tidak ada ringkasan informasi tersedia untuk serial ' + showClean.name + '.',
                rating: null,
                genres: 'Series',
                year: showClean.year
              };

              tvShowsMap[showKey].title = cached.title;
              tvShowsMap[showKey].poster = cached.poster;
              tvShowsMap[showKey].backdrop = cached.backdrop;
              tvShowsMap[showKey].overview = cached.overview;
              tvShowsMap[showKey].rating = cached.rating;
              tvShowsMap[showKey].genres = cached.genres;
              tvShowsMap[showKey].year = cached.year || showClean.year;
            })());
          }

          if (!tvShowsMap[showKey].seasons[seasonName]) {
            tvShowsMap[showKey].seasons[seasonName] = [];
          }

          const epClean = cleanName(episodeFileName);
          let epTitle = epClean.name;
          let episodeNum = tvShowsMap[showKey].seasons[seasonName].length + 1;
          const epMatch = episodeFileName.match(/\b(?:e|ep|eps|episode)\s*(\d+)\b/i) || episodeFileName.match(/s\d+e(\d+)/i);
          if (epMatch) {
            episodeNum = parseInt(epMatch[1], 10);
          }

          tvShowsMap[showKey].seasons[seasonName].push({
            id: id,
            title: epTitle,
            episodeNumber: episodeNum,
            fileName: file.fileName,
            size: (file.size / (1024 * 1024)).toFixed(1) + ' MB',
            hasSubtitle: hasSubtitle,
            ext: file.ext
          });
        }
      });

      // Wait for all DB lookups and API metadata fetches to complete
      await Promise.all([...moviePromises, ...showPromises, ...songPromises]);

      // Fetch all episode metadata details at once for O(1) in-memory lookup
      const cachedEpisodesMap = {};
      try {
        const cachedEpisodesList = await dbAll('SELECT * FROM episode_cache');
        cachedEpisodesList.forEach(row => {
          cachedEpisodesMap[row.id] = row;
        });
      } catch (err) {
        console.error('Failed to query episode_cache:', err.message);
      }

      // Group and de-duplicate movies
      const movieGroups = {};
      movies.forEach(movie => {
        const key = movie.title.toLowerCase().trim() + '_' + movie.year;
        if (!movieGroups[key]) {
          movieGroups[key] = [];
        }
        movieGroups[key].push(movie);
      });

      const deduplicatedMovies = [];
      Object.keys(movieGroups).forEach(key => {
        const group = movieGroups[key];
        if (group.length === 1) {
          deduplicatedMovies.push(group[0]);
        } else {
          group.sort((a, b) => {
            const aIsMp4 = a.ext.toLowerCase() === '.mp4' ? 1 : 0;
            const bIsMp4 = b.ext.toLowerCase() === '.mp4' ? 1 : 0;
            if (aIsMp4 !== bIsMp4) return bIsMp4 - aIsMp4;

            const aIsConverted = a.id && decodeId(a.id) && decodeId(a.id).toLowerCase().includes('converted') ? 1 : 0;
            const bIsConverted = b.id && decodeId(b.id) && decodeId(b.id).toLowerCase().includes('converted') ? 1 : 0;
            if (aIsConverted !== bIsConverted) return bIsConverted - aIsConverted;

            const aSize = parseFloat(a.size) || 0;
            const bSize = parseFloat(b.size) || 0;
            return bSize - aSize;
          });
          deduplicatedMovies.push(group[0]);
        }
      });

      // De-duplicate episodes
      Object.keys(tvShowsMap).forEach(showKey => {
        const show = tvShowsMap[showKey];
        Object.keys(show.seasons).forEach(seasonName => {
          const episodes = show.seasons[seasonName];
          const epGroups = {};
          
          episodes.forEach(ep => {
            const epNum = ep.episodeNumber;
            if (!epGroups[epNum]) {
              epGroups[epNum] = [];
            }
            epGroups[epNum].push(ep);
          });
          
          const deduplicatedEpisodes = [];
          Object.keys(epGroups).forEach(epNum => {
            const group = epGroups[epNum];
            if (group.length === 1) {
              deduplicatedEpisodes.push(group[0]);
            } else {
              group.sort((a, b) => {
                const aIsMp4 = a.ext.toLowerCase() === '.mp4' ? 1 : 0;
                const bIsMp4 = b.ext.toLowerCase() === '.mp4' ? 1 : 0;
                if (aIsMp4 !== bIsMp4) return bIsMp4 - aIsMp4;

                const aIsConverted = a.id && decodeId(a.id) && decodeId(a.id).toLowerCase().includes('converted') ? 1 : 0;
                const bIsConverted = b.id && decodeId(b.id) && decodeId(b.id).toLowerCase().includes('converted') ? 1 : 0;
                if (aIsConverted !== bIsConverted) return bIsConverted - aIsConverted;

                const aSize = parseFloat(a.size) || 0;
                const bSize = parseFloat(b.size) || 0;
                return bSize - aSize;
              });
              deduplicatedEpisodes.push(group[0]);
            }
          });
          
          deduplicatedEpisodes.sort((a, b) => a.episodeNumber - b.episodeNumber);
          show.seasons[seasonName] = deduplicatedEpisodes;
        });
      });

      // Convert TV Shows Map to sorted array
      const series = Object.values(tvShowsMap).map((show) => {
        const seasonsList = Object.keys(show.seasons).map((seasonName) => {
          const seasonNumMatch = seasonName.match(/\d+/);
          const sNum = seasonNumMatch ? parseInt(seasonNumMatch[0], 10) : 1;

          const episodes = show.seasons[seasonName].map(ep => {
            const epKey = show.id + '-s' + sNum + 'e' + ep.episodeNumber;
            const epCache = cachedEpisodesMap[epKey];
            return {
              ...ep,
              title: epCache && epCache.title ? epCache.title : ep.title,
              overview: epCache && epCache.overview ? epCache.overview : '',
              stillPath: epCache && epCache.still_path ? epCache.still_path : null,
              rating: epCache && epCache.rating ? epCache.rating : null,
              airDate: epCache && epCache.air_date ? epCache.air_date : null
            };
          }).sort((a, b) => a.episodeNumber - b.episodeNumber);

          return {
            seasonName,
            episodes
          };
        }).filter(s => s.episodes.length > 0)
        .sort((a, b) => {
          const aNum = parseInt(a.seasonName.replace(/^\D+/g, ''), 10) || 0;
          const bNum = parseInt(b.seasonName.replace(/^\D+/g, ''), 10) || 0;
          return aNum - bNum;
        });

        return {
          ...show,
          seasons: seasonsList
        };
      }).filter(show => show.seasons.length > 0);

      // Group and de-duplicate songs
      const songGroups = {};
      songs.forEach(song => {
        const key = song.title.toLowerCase().trim() + '_' + song.artist.toLowerCase().trim();
        if (!songGroups[key]) {
          songGroups[key] = [];
        }
        songGroups[key].push(song);
      });

      const deduplicatedSongs = [];
      Object.keys(songGroups).forEach(key => {
        const group = songGroups[key];
        if (group.length === 1) {
          deduplicatedSongs.push(group[0]);
        } else {
          group.sort((a, b) => {
            const aIsMp4 = a.ext.toLowerCase() === '.mp4' ? 1 : 0;
            const bIsMp4 = b.ext.toLowerCase() === '.mp4' ? 1 : 0;
            if (aIsMp4 !== bIsMp4) return bIsMp4 - aIsMp4;

            const aIsConverted = a.id && decodeId(a.id) && decodeId(a.id).toLowerCase().includes('converted') ? 1 : 0;
            const bIsConverted = b.id && decodeId(b.id) && decodeId(b.id).toLowerCase().includes('converted') ? 1 : 0;
            if (aIsConverted !== bIsConverted) return bIsConverted - aIsConverted;

            const aSize = parseFloat(a.size) || 0;
            const bSize = parseFloat(b.size) || 0;
            return bSize - aSize;
          });
          deduplicatedSongs.push(group[0]);
        }
      });

      // Save in-memory
      cachedLibrary = {
        movies: deduplicatedMovies,
        series: series,
        songs: deduplicatedSongs
      };

      console.log('[Cache] Library cache refreshed successfully: ' + deduplicatedMovies.length + ' movies, ' + series.length + ' series, ' + deduplicatedSongs.length + ' songs.');

      // Trigger background idle queue and database cleanups asynchronously
      autoQueueIncompatibleVideos().catch(err => console.error('Auto-queue scan error:', err.message));
      cleanupStaleDatabaseEntries(videoFiles).catch(err => console.error('Cleanup db error:', err.message));

    } catch (err) {
      console.error('[Cache] Error building library cache:', err.message);
    } finally {
      isScanningLibrary = false;
      libraryScanPromise = null;
    }
  })();
  return libraryScanPromise;
}

// Main Library Scan and Categorization API (Instant Cache Return)
app.get('/api/media', async (req, res) => {
  const isRequestAdmin = isAdmin(req);

  // If cache is not yet warmed up, block once to build it
  if (!cachedLibrary) {
    await refreshLibraryCache();
  }

  // Fetch ignored files/folders from SQLite dynamically
  let ignoredIds = new Set();
  try {
    const ignoredList = await dbAll('SELECT id FROM ignored_media');
    ignoredIds = new Set(ignoredList.map(row => row.id));
  } catch (err) {
    console.error('Failed to load ignored media database:', err.message);
  }

  let finalMovies = [];
  let finalSeries = [];
  let finalSongs = [];

  // Filter movies
  cachedLibrary.movies.forEach(movie => {
    if (ignoredIds.has(movie.id)) return;
    if (!isRequestAdmin && movie.ext.toLowerCase() !== '.mp4') return;
    finalMovies.push(movie);
  });

  // Filter series and episodes
  cachedLibrary.series.forEach(show => {
    if (ignoredIds.has(show.id)) return;
    
    // Filter seasons and episodes
    const seasonsList = show.seasons.map(season => {
      const episodes = season.episodes.filter(ep => {
        if (ignoredIds.has(ep.id)) return false;
        if (!isRequestAdmin && ep.ext.toLowerCase() !== '.mp4') return false;
        return true;
      });
      return {
        seasonName: season.seasonName,
        episodes
      };
    }).filter(s => s.episodes.length > 0);

    if (seasonsList.length > 0) {
      finalSeries.push({
        ...show,
        seasons: seasonsList
      });
    }
  });

  // Filter songs
  cachedLibrary.songs.forEach(song => {
    if (ignoredIds.has(song.id)) return;
    if (!isRequestAdmin && song.ext.toLowerCase() !== '.mp4') return;
    finalSongs.push(song);
  });

  // Kids Mode Session & PIN Failsafe Verification
  const profileId = req.headers['x-profile-id'] || 'default';
  const profileToken = req.headers['x-profile-token'] || '';

  let isKidsMode = false;
  try {
    const profile = await dbGet("SELECT kids_mode, pin FROM profiles WHERE id = ?", [profileId]);
    if (profile) {
      if (profile.kids_mode === 1) {
        isKidsMode = true;
      } else if (profile.pin) {
        const expectedToken = profileSessions[profileId];
        if (!profileToken || profileToken !== expectedToken) {
          console.warn('[Security] PIN bypass attempt detected! Profile ' + profileId + ' accessed with invalid token. Forcing Kids Mode.');
          isKidsMode = true; // FORCE DOWNGRADE TO KIDS SAFE ENVIRONMENT
        }
      }
    } else {
      isKidsMode = true;
    }
  } catch (err) {
    console.error('Failed to read kids mode for profile:', err.message);
    isKidsMode = true;
  }

  if (isKidsMode) {
    const MATURE_GENRES = ['horror', 'thriller', 'mystery', 'crime', 'dewasa', '18+', 'r-rated', 'slasher', 'erotic', 'sexy', 'sexual', 'gore', 'psycho'];
    const MATURE_KEYWORDS = [
      'horror', 'thriller', 'erotic', 'sexy', 'vulgar', 'sadistic', 'gore', 'mutilation', 'torture',
      'serial killer', 'psychopath', 'murder', 'rape', 'sexual', 'demon', 'satan', 'annabelle', 
      'conjuring', 'insidious', 'devil', 'slasher', 'zombie', 'bloody', '18+', 'r-rated',
      'pembunuhan', 'pemerkosaan', 'seksual', 'psikopat', 'mutilasi', 'pembunuh berantai',
      'seram', 'hantu', 'teror', 'mengerikan', 'sadis', 'dewasa', 'erotis', 'ranjang',
      'kejam', 'penyiksaan', 'narkoba', 'vulgar', 'darah'
    ];

    const isKidsSafe = (item) => {
      const genresLower = (item.genres || '').toLowerCase();
      if (MATURE_GENRES.some(g => genresLower.includes(g))) return false;

      const titleLower = (item.title || '').toLowerCase();
      const fileNameLower = (item.fileName || item.absolutePath || '').toLowerCase();
      if (MATURE_KEYWORDS.some(kw => titleLower.includes(kw) || fileNameLower.includes(kw))) return false;

      const overviewLower = (item.overview || '').toLowerCase();
      if (MATURE_KEYWORDS.some(kw => overviewLower.includes(kw))) return false;

      return true;
    };

    finalMovies = finalMovies.filter(isKidsSafe);
    finalSeries = finalSeries.filter(isKidsSafe);
  }

  res.json({
    movies: finalMovies.sort((a, b) => a.title.localeCompare(b.title)),
    series: finalSeries.sort((a, b) => a.title.localeCompare(b.title)),
    songs: finalSongs.sort((a, b) => a.title.localeCompare(b.title))
  });
});

// Force Media Scanning & Metadata Crawling (Admin Only - Async Refresh)
app.post('/api/media/scan', async (req, res) => {
  if (!isAdmin(req)) {
    return res.status(403).json({ error: 'Akses ditolak. Silakan login sebagai Admin terlebih dahulu.' });
  }

  try {
    // Return early to prevent loading freezes while triggering scan in the background
    refreshLibraryCache().catch(err => console.error('[Cache] Background scan failed:', err.message));

    res.json({
      success: true,
      message: 'Pemindaian pustaka media Dafflix telah dimulai secara latar belakang asinkronus.'
    });
  } catch (err) {
    console.error('Scan API error:', err.message);
    res.status(500).json({ error: 'Gagal melakukan pemindaian media: ' + err.message });
  }
});
// Helper to escape regex special characters
function escapeRegExp(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Helper to extract episode title after episode number pattern
function extractEpisodeTitle(fileName, epMatchStr) {
  if (!epMatchStr) return '';
  const parts = fileName.split(new RegExp(escapeRegExp(epMatchStr), 'i'));
  if (parts.length >= 2) {
    const titlePart = parts.slice(1).join('');
    const cleaned = cleanName(titlePart).name;
    return cleaned;
  }
  return '';
}

// Helper to determine if two episode files are actual duplicates of the same content
function areEpisodesDuplicate(fileA, fileB, epMatchA, epMatchB) {
  if (epMatchA[1] !== epMatchB[1]) return false;

  const titleA = extractEpisodeTitle(fileA.fileName, epMatchA[0]);
  const titleB = extractEpisodeTitle(fileB.fileName, epMatchB[0]);

  if (titleA && titleB) {
    const clean = (str) => str.toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim();
    const a = clean(titleA);
    const b = clean(titleB);

    if (a === b) return true;

    // Reject as duplicates if there is a distinct part/pt/volume numbering (e.g. Part 1 vs Part 2)
    const getParts = (str) => {
      const match = str.match(/\b(?:part|pt)?\s*(\d+|ix|iv|v|viii|vii|vi|iii|ii|i)\b/i) || str.match(/\b([a-c])\b$/i);
      return match ? match[1].toLowerCase() : '';
    };
    const partA = getParts(a);
    const partB = getParts(b);
    if (partA !== partB) return false;

    const wordsA = a.split(' ').filter(w => w.length > 2);
    const wordsB = b.split(' ').filter(w => w.length > 2);
    if (wordsA.length === 0 || wordsB.length === 0) return false;

    const intersection = wordsA.filter(w => wordsB.includes(w));
    const similarityA = intersection.length / wordsA.length;
    const similarityB = intersection.length / wordsB.length;

    return similarityA >= 0.7 && similarityB >= 0.7;
  }

  const cleanNameA = cleanName(fileA.fileName).name.toLowerCase();
  const cleanNameB = cleanName(fileB.fileName).name.toLowerCase();
  return cleanNameA === cleanNameB;
}

// GET /api/admin/duplicates (Admin Only - Detect duplicate media files)
app.get('/api/admin/duplicates', async (req, res) => {
  if (!isAdmin(req)) {
    return res.status(403).json({ error: 'Akses ditolak. Silakan login sebagai Admin terlebih dahulu.' });
  }

  try {
    const videoFiles = scanAllMediaPaths();
    
    // Categorize and group files
    const GENERIC_MOVIE_WRAPPERS = ['movies', 'film', 'films', 'cinema', 'downloads', 'download', 'video', 'videos', 'boxoffice'];
    const GENERIC_SERIES_WRAPPERS = ['series', 'tv', 'tvshows', 'anime', 'shows'];
    const GENERIC_FILE_NAMES = ['movie', 'film', 'video', 'main', 'index', 'play', 'download', 'converted', 'compressed', 'video_compressed', 'output', 'preview', 'full', 'fullmovie', 'dvd', 'bluray', 'webdl', 'hdrip', 'mp4', 'mkv', 'avi'];

    const movieGroups = {};
    const episodeGroups = {};

    videoFiles.forEach(file => {
      const parts = file.relativePath.split(path.sep);
      const id = encodeId(file.absolutePath);
      const fileNameClean = cleanName(file.fileName);

      let isSeries = false;
      let seasonIndex = -1;

      // Classification matching logic
      if (parts[0].toLowerCase() === 'converted' && parts.length >= 2) {
        isSeries = (parts[1].toLowerCase() === 'series');
      } else {
        if (parts.length >= 3) {
          const rootFolder = parts[0].toLowerCase();
          if (!GENERIC_MOVIE_WRAPPERS.includes(rootFolder)) {
            isSeries = true;
          }
        }
        if (!isSeries) {
          const epMatch = file.fileName.match(/\b(?:e|ep|eps|episode)\s*(\d+)\b/i) || file.fileName.match(/s\d+e(\d+)/i);
          if (epMatch) {
            isSeries = true;
          }
        }
      }

      for (let i = 0; i < parts.length - 1; i++) {
        const segment = parts[i];
        if (segment.match(/\b(?:season|s)\s*(\d+)\b/i) || segment.match(/^\d+$/)) {
          seasonIndex = i;
          isSeries = true;
          break;
        }
      }

      const hasSubtitle = findSubtitle(file.absolutePath) !== null;
      const formattedSize = file.size > 1024 * 1024 * 1024 
        ? (file.size / (1024 * 1024 * 1024)).toFixed(2) + ' GB' 
        : (file.size / (1024 * 1024)).toFixed(1) + ' MB';

      const fileData = {
        id: id,
        absolutePath: file.absolutePath,
        relativePath: file.relativePath,
        fileName: file.fileName,
        ext: file.ext,
        size: file.size,
        formattedSize: formattedSize,
        isMp4: file.ext.toLowerCase() === '.mp4',
        isConverted: file.absolutePath.toLowerCase().includes('converted') || file.relativePath.toLowerCase().startsWith('converted'),
        hasSubtitle: hasSubtitle
      };

      if (!isSeries) {
        // Group as Movie
        let movieTitle = fileNameClean.name;
        let movieYear = fileNameClean.year;

        // Cek apakah nama file video tersebut tergolong generic (kurang deskriptif)
        const isGenericFileName = !movieTitle || 
          movieTitle.length < 3 || 
          GENERIC_FILE_NAMES.includes(movieTitle.toLowerCase());

        // Nama folder induk hanya digunakan jika nama filenya generic (misal "movie.mp4" di dalam folder film spesifik)
        if (isGenericFileName && parts.length >= 2) {
          const parentFolder = parts[parts.length - 2];
          const parentFolderLower = parentFolder.toLowerCase();
          if (!GENERIC_MOVIE_WRAPPERS.includes(parentFolderLower) && !GENERIC_SERIES_WRAPPERS.includes(parentFolderLower)) {
            const parentClean = cleanName(parentFolder);
            if (parentClean.name && parentClean.name.length >= 3) {
              movieTitle = parentClean.name;
              movieYear = parentClean.year || movieYear;
            }
          }
        }

        const movieKey = `${movieTitle.toLowerCase().trim()}_${movieYear || ''}`;
        if (!movieGroups[movieKey]) {
          movieGroups[movieKey] = {
            title: movieTitle,
            year: movieYear,
            type: 'movie',
            files: []
          };
        }
        movieGroups[movieKey].files.push(fileData);
      } else {
        // Group as TV Series Episode
        let showName = parts[0];
        let seasonName = 'Season 1';
        let episodeFileName = file.fileName;

        if (seasonIndex !== -1) {
          const seasonDirName = parts[seasonIndex];
          let seasonNum = 1;
          const seasonMatch = seasonDirName.match(/\b(?:season|s)\s*(\d+)\b/i);
          if (seasonMatch) {
            seasonNum = parseInt(seasonMatch[1], 10);
          } else {
            const numMatch = seasonDirName.match(/^(\d+)$/);
            if (numMatch) seasonNum = parseInt(numMatch[1], 10);
          }
          seasonName = `Season ${seasonNum}`;

          if (seasonIndex > 0) {
            let parentIndex = seasonIndex - 1;
            showName = parts[parentIndex];
            while (parentIndex > 0 && GENERIC_SERIES_WRAPPERS.includes(showName.toLowerCase())) {
              parentIndex--;
              showName = parts[parentIndex];
            }
          }
          episodeFileName = parts.slice(seasonIndex + 1).join(' - ');
        } else {
          if (parts.length >= 2) {
            let parentIndex = parts.length - 2;
            showName = parts[parentIndex];
            while (parentIndex > 0 && GENERIC_SERIES_WRAPPERS.includes(showName.toLowerCase())) {
              parentIndex--;
              showName = parts[parentIndex];
            }
          } else {
            showName = fileNameClean.name;
          }
          seasonName = 'Season 1';
          episodeFileName = parts[parts.length - 1];
        }

        const EXTRA_KEYWORDS = ['featurette', 'featurettes', 'extra', 'extras', 'special', 'specials', 'deleted scene', 'deleted scenes', 'deleted', 'behind the scenes', 'behind the scene', 'making of', 'bonus', 'trailer', 'trailers'];
        let isSpecial = false;
        for (const part of parts) {
          const lowerPart = part.toLowerCase();
          if (EXTRA_KEYWORDS.some(kw => lowerPart === kw || lowerPart.includes(kw))) {
            isSpecial = true;
            break;
          }
        }
        if (isSpecial) {
          seasonName = 'Specials (Ekstra)';
        }

        const showClean = cleanName(showName);
        const epClean = cleanName(episodeFileName);
        
        let episodeKey;
        const epMatch = episodeFileName.match(/\b(?:e|ep|eps|episode)\s*(\d+)\b/i) || episodeFileName.match(/s\d+e(\d+)/i);
        
        if (epMatch) {
          const episodeNum = parseInt(epMatch[1], 10);
          episodeKey = `${showClean.name.toLowerCase()}_${seasonName.toLowerCase()}_ep${episodeNum}`;
          if (!episodeGroups[episodeKey]) {
            episodeGroups[episodeKey] = {
              title: `${showClean.name} - ${seasonName} - Episode ${episodeNum}`,
              showTitle: showClean.name,
              season: seasonName,
              episode: episodeNum,
              type: 'series',
              files: []
            };
          }
          episodeGroups[episodeKey].files.push(fileData);
        } else {
          // Jika nomor episode tidak terdeteksi, gunakan nama file yang di-clean agar tidak bertabrakan dengan episode 1 atau yang lainnya
          const cleanEpName = epClean.name || path.parse(file.fileName).name;
          episodeKey = `${showClean.name.toLowerCase()}_${seasonName.toLowerCase()}_noep_${cleanEpName.toLowerCase().trim().replace(/[^a-z0-9]/g, '_')}`;
          if (!episodeGroups[episodeKey]) {
            episodeGroups[episodeKey] = {
              title: `${showClean.name} - ${seasonName} - ${cleanEpName}`,
              showTitle: showClean.name,
              season: seasonName,
              episode: cleanEpName,
              type: 'series',
              files: []
            };
          }
          episodeGroups[episodeKey].files.push(fileData);
        }
      }
    });

    const duplicates = [];

    Object.values(movieGroups).forEach(group => {
      if (group.files.length > 1) {
        // Prioritize: 1. mp4, 2. converted, 3. larger size
        group.files.sort((a, b) => {
          const aIsMp4 = a.isMp4 ? 1 : 0;
          const bIsMp4 = b.isMp4 ? 1 : 0;
          if (aIsMp4 !== bIsMp4) return bIsMp4 - aIsMp4;

          const aIsConverted = a.isConverted ? 1 : 0;
          const bIsConverted = b.isConverted ? 1 : 0;
          if (aIsConverted !== bIsConverted) return bIsConverted - aIsConverted;

          return b.size - a.size;
        });

        group.files.forEach((file, idx) => {
          file.recommendKeep = (idx === 0);
        });

        duplicates.push(group);
      }
    });

    Object.values(episodeGroups).forEach(group => {
      if (group.files.length > 1) {
        // Bagi files di dalam grup episode ini ke dalam sub-grup duplikat yang riil berdasarkan kemiripan judul
        const subGroups = [];

        group.files.forEach(file => {
          let added = false;
          for (const subGroup of subGroups) {
            const representative = subGroup[0];
            
            const epMatchRep = representative.fileName.match(/\b(?:e|ep|eps|episode)\s*(\d+)\b/i) || representative.fileName.match(/s\d+e(\d+)/i);
            const epMatchFile = file.fileName.match(/\b(?:e|ep|eps|episode)\s*(\d+)\b/i) || file.fileName.match(/s\d+e(\d+)/i);

            if (epMatchRep && epMatchFile) {
              if (areEpisodesDuplicate(representative, file, epMatchRep, epMatchFile)) {
                subGroup.push(file);
                added = true;
                break;
              }
            } else {
              const cleanRep = cleanName(representative.fileName).name.toLowerCase();
              const cleanFile = cleanName(file.fileName).name.toLowerCase();
              if (cleanRep === cleanFile) {
                subGroup.push(file);
                added = true;
                break;
              }
            }
          }

          if (!added) {
            subGroups.push([file]);
          }
        });

        // Hanya sub-grup yang memiliki jumlah file > 1 yang dianggap sebagai duplikat riil
        subGroups.forEach(subFiles => {
          if (subFiles.length > 1) {
            // Urutkan subFiles agar merekomendasikan file terbaik
            subFiles.sort((a, b) => {
              const aIsMp4 = a.isMp4 ? 1 : 0;
              const bIsMp4 = b.isMp4 ? 1 : 0;
              if (aIsMp4 !== bIsMp4) return bIsMp4 - aIsMp4;

              const aIsConverted = a.isConverted ? 1 : 0;
              const bIsConverted = b.isConverted ? 1 : 0;
              if (aIsConverted !== bIsConverted) return bIsConverted - aIsConverted;

              return b.size - a.size;
            });

            subFiles.forEach((file, idx) => {
              file.recommendKeep = (idx === 0);
            });

            const repFile = subFiles[0];
            const epMatchRep = repFile.fileName.match(/\b(?:e|ep|eps|episode)\s*(\d+)\b/i) || repFile.fileName.match(/s\d+e(\d+)/i);
            const cleanTitle = epMatchRep ? extractEpisodeTitle(repFile.fileName, epMatchRep[0]) : '';
            const displayTitle = cleanTitle 
              ? `${group.showTitle} - ${group.season} - Episode ${group.episode} (${cleanTitle})`
              : group.title;

            duplicates.push({
              title: displayTitle,
              showTitle: group.showTitle,
              season: group.season,
              episode: group.episode,
              type: 'series',
              files: subFiles
            });
          }
        });
      }
    });

    res.json(duplicates);
  } catch (err) {
    console.error('Error detecting duplicates:', err.message);
    res.status(500).json({ error: 'Gagal mendeteksi file ganda: ' + err.message });
  }
});

// DELETE /api/admin/delete-file/:id (Admin Only - Physically delete specific duplicate file)
app.delete('/api/admin/delete-file/:id', async (req, res) => {
  if (!isAdmin(req)) {
    return res.status(403).json({ error: 'Akses ditolak. Silakan login sebagai Admin terlebih dahulu.' });
  }

  const { id } = req.params;
  const filePath = decodeId(id);

  if (!filePath) {
    return res.status(400).json({ error: 'ID file tidak valid.' });
  }

  if (!isPathAllowed(filePath)) {
    return res.status(403).json({ error: 'Akses ditolak. File berada di luar direktori media yang dizinkan.' });
  }

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'File tidak ditemukan di disk.' });
  }

  try {
    // Delete file physically
    fs.unlinkSync(filePath);

    // Delete corresponding DB entries to avoid mismatch
    await dbRun('DELETE FROM media_cache WHERE id = ?', [id]);
    await dbRun('DELETE FROM episode_cache WHERE id = ?', [id]);

    res.json({ success: true, message: 'File ganda berhasil dihapus dari disk.' });
  } catch (err) {
    console.error('Error deleting duplicate file:', err.message);
    res.status(500).json({ error: 'Gagal menghapus file dari disk: ' + err.message });
  }
});

// Function to scan all backup files in configured media folders
function scanAllBackupFiles() {
  const resolvedPaths = Array.from(new Set(config.mediaPaths.map(p => path.resolve(p))));
  if (convertedDir) {
    resolvedPaths.push(path.resolve(convertedDir));
  }
  
  const uniquePaths = resolvedPaths.filter((pathA, idxA) => {
    return !resolvedPaths.some((pathB, idxB) => {
      if (idxA === idxB) return false;
      const relative = path.relative(pathB, pathA);
      if (relative === '') return idxA > idxB;
      return !relative.startsWith('..') && !path.isAbsolute(relative);
    });
  });

  const backups = [];

  function findBackupsInDir(dir) {
    try {
      const list = fs.readdirSync(dir);
      list.forEach(file => {
        const fullPath = path.join(dir, file);
        let stat;
        try {
          stat = fs.statSync(fullPath);
        } catch (e) {
          return;
        }

        if (stat.isDirectory()) {
          if (file.toLowerCase() === 'backup') {
            scanBackupFolderDirectly(fullPath);
          } else {
            const dirLower = file.toLowerCase();
            const shouldIgnore = [
              'system volume information',
              '$recycle.bin',
              'recovery',
              'config.msi',
              'msocache',
              'node_modules'
            ].includes(dirLower);

            if (!shouldIgnore) {
              findBackupsInDir(fullPath);
            }
          }
        } else {
          if (file.startsWith('[Backup]')) {
            backups.push({
              absolutePath: fullPath,
              fileName: file,
              size: stat.size,
              formattedSize: formatBytes(stat.size)
            });
          }
        }
      });
    } catch (err) {
      // Ignore
    }
  }

  function scanBackupFolderDirectly(backupDirPath) {
    try {
      const list = fs.readdirSync(backupDirPath);
      list.forEach(file => {
        const fullPath = path.join(backupDirPath, file);
        let stat;
        try {
          stat = fs.statSync(fullPath);
        } catch (e) {
          return;
        }

        if (stat.isFile()) {
          backups.push({
            absolutePath: fullPath,
            fileName: file,
            size: stat.size,
            formattedSize: formatBytes(stat.size)
          });
        }
      });
    } catch (err) {
      // Ignore
    }
  }

  function formatBytes(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const dm = 2;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
  }

  uniquePaths.forEach(p => {
    if (fs.existsSync(p)) {
      findBackupsInDir(p);
    }
  });

  return backups;
}

// GET /api/admin/backups (Admin Only - Detect all backup files and their total size)
app.get('/api/admin/backups', async (req, res) => {
  if (!isAdmin(req)) {
    return res.status(403).json({ error: 'Akses ditolak. Silakan login sebagai Admin terlebih dahulu.' });
  }
  try {
    const backups = scanAllBackupFiles();
    const totalSize = backups.reduce((sum, f) => sum + f.size, 0);
    
    const formatSize = (bytes) => {
      if (bytes > 1024 * 1024 * 1024) return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
      return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    };

    res.json({
      count: backups.length,
      totalSize: totalSize,
      formattedTotalSize: formatSize(totalSize),
      files: backups
    });
  } catch (err) {
    console.error('Error scanning backups:', err.message);
    res.status(500).json({ error: 'Gagal mendeteksi berkas backup: ' + err.message });
  }
});

// DELETE /api/admin/backups/clean (Admin Only - Physically delete all backups)
app.delete('/api/admin/backups/clean', async (req, res) => {
  if (!isAdmin(req)) {
    return res.status(403).json({ error: 'Akses ditolak. Silakan login sebagai Admin terlebih dahulu.' });
  }
  try {
    const backups = scanAllBackupFiles();
    let deletedCount = 0;
    let freedBytes = 0;
    const deletedFolders = new Set();

    backups.forEach(file => {
      if (fs.existsSync(file.absolutePath) && isPathAllowed(file.absolutePath)) {
        try {
          fs.unlinkSync(file.absolutePath);
          deletedCount++;
          freedBytes += file.size;

          const parentDir = path.dirname(file.absolutePath);
          if (path.basename(parentDir).toLowerCase() === 'backup') {
            deletedFolders.add(parentDir);
          }
        } catch (e) {
          console.error('Error deleting backup file:', file.absolutePath, e.message);
        }
      }
    });

    deletedFolders.forEach(folder => {
      try {
        if (fs.existsSync(folder) && fs.readdirSync(folder).length === 0) {
          fs.rmdirSync(folder);
        }
      } catch (e) {
        console.error('Error cleaning empty backup folder:', folder, e.message);
      }
    });

    const formatSize = (bytes) => {
      if (bytes > 1024 * 1024 * 1024) return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
      return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    };

    res.json({
      success: true,
      deletedCount: deletedCount,
      freedSize: formatSize(freedBytes),
      message: `Berhasil menghapus ${deletedCount} berkas backup (${formatSize(freedBytes)}) secara massal.`
    });
  } catch (err) {
    console.error('Error cleaning backups:', err.message);
    res.status(500).json({ error: 'Gagal membersihkan berkas backup: ' + err.message });
  }
});

// Update Media Title or Cover (Manual Update)
app.put('/api/media/:id', async (req, res) => {
  if (!isAdmin(req)) {
    return res.status(403).json({ error: 'Akses ditolak. Silakan login sebagai Admin terlebih dahulu.' });
  }
  const id = req.params.id;
  const { title, poster, episodeIds } = req.body;
  
  try {
    const cached = await dbGet('SELECT * FROM media_cache WHERE id = ?', [id]);
    
    // 1. Handle Poster-only Update
    const isOnlyPosterUpdate = poster !== undefined && (title === undefined || (cached && cached.title === title.trim()));
    if (isOnlyPosterUpdate) {
      if (cached) {
        await dbRun('UPDATE media_cache SET poster = ?, last_updated = ? WHERE id = ?', [poster.trim() || null, Date.now(), id]);
        return res.json({ success: true, message: 'Cover poster berhasil diperbarui.' });
      } else {
        return res.status(404).json({ error: 'Media tidak ditemukan di cache database.' });
      }
    }

    // 2. Handle Title Rename (and optionally poster update as well)
    if (!title || !title.trim()) {
      return res.status(400).json({ error: 'Judul tidak boleh kosong.' });
    }
    
    const sanitizedTitle = title.replace(/[\\/:*?"<>|]/g, '').trim();
    if (!sanitizedTitle) {
      return res.status(400).json({ error: 'Judul mengandung karakter ilegal.' });
    }

    const isSeries = cached ? cached.type === 'series' : false;

    if (isSeries) {
      // ----------------------------------------------------
      // TV SERIES RENAMING
      // ----------------------------------------------------
      if (episodeIds && episodeIds.length > 0) {
        const firstEpPath = decodeId(episodeIds[0]);
        if (firstEpPath) {
          let seriesFolder = path.dirname(firstEpPath);
          const parentName = path.basename(seriesFolder).toLowerCase();
          if (parentName.match(/\b(?:season|s)\s*(\d+)\b/i) || parentName.match(/^\d+$/)) {
            seriesFolder = path.dirname(seriesFolder);
          }

          if (isPathAllowed(seriesFolder)) {
            const newSeriesFolder = path.join(path.dirname(seriesFolder), sanitizedTitle);
            
            // Rename directory on disk
            if (fs.existsSync(seriesFolder) && seriesFolder !== newSeriesFolder) {
              fs.renameSync(seriesFolder, newSeriesFolder);
              console.log(`[Rename] Renamed series folder on disk from ${seriesFolder} to ${newSeriesFolder}`);
            }

            // Update database for all episode paths
            for (const epId of episodeIds) {
              const oldEpPath = decodeId(epId);
              if (oldEpPath) {
                const relPath = path.relative(seriesFolder, oldEpPath);
                const newEpPath = path.join(newSeriesFolder, relPath);
                const newEpId = encodeId(newEpPath);

                await dbRun('UPDATE watch_progress SET id = ? WHERE id = ?', [newEpId, epId]);
                await dbRun('UPDATE conversion_jobs SET id = ? WHERE id = ?', [newEpId, epId]);
              }
            }

            // Update series show id and details
            const newShowCleanName = cleanName(sanitizedTitle).name;
            const newShowId = encodeId(newShowCleanName);

            if (cached) {
              const newPoster = poster !== undefined ? poster.trim() : cached.poster;
              await dbRun('UPDATE media_cache SET id = ?, title = ?, poster = ? WHERE id = ?', [newShowId, sanitizedTitle, newPoster, id]);
            } else {
              const newPoster = poster !== undefined ? poster.trim() : null;
              await dbRun('INSERT OR REPLACE INTO media_cache (id, title, type, poster, last_updated) VALUES (?, ?, ?, ?, ?)', [newShowId, sanitizedTitle, 'series', newPoster, Date.now()]);
            }

            // Update episode_cache show_id and compound keys
            await dbRun('UPDATE episode_cache SET show_id = ?, id = ? || SUBSTR(id, ? + 1) WHERE show_id = ?', [newShowId, newShowId, id.length, id]);
            
            return res.json({ success: true, message: 'Series dan foldernya berhasil diperbarui.' });
          } else {
            return res.status(403).json({ error: 'Akses folder ditolak.' });
          }
        }
      }
      return res.status(400).json({ error: 'Episode IDs diperlukan untuk memperbarui series.' });
    } else {
      // ----------------------------------------------------
      // MOVIE RENAMING
      // ----------------------------------------------------
      const moviePath = decodeId(id);
      if (moviePath && isPathAllowed(moviePath)) {
        const ext = path.extname(moviePath);
        const newPath = path.join(path.dirname(moviePath), sanitizedTitle + ext);
        const newId = encodeId(newPath);

        // Rename video file on disk
        if (fs.existsSync(moviePath) && moviePath !== newPath) {
          fs.renameSync(moviePath, newPath);
          console.log(`[Rename] Renamed movie file on disk from ${moviePath} to ${newPath}`);

          // Rename subtitle file if exists
          const subtitlePath = findSubtitle(moviePath);
          if (subtitlePath && fs.existsSync(subtitlePath)) {
            const subExt = path.extname(subtitlePath);
            const newSubtitlePath = path.join(path.dirname(moviePath), sanitizedTitle + subExt);
            fs.renameSync(subtitlePath, newSubtitlePath);
            console.log(`[Rename] Renamed subtitle on disk to ${newSubtitlePath}`);
          }
        }

        // Update database records
        const mediaType = (cached && cached.type) ? cached.type : 'movie';
        if (cached) {
          const newPoster = poster !== undefined ? poster.trim() : cached.poster;
          await dbRun('UPDATE media_cache SET id = ?, title = ?, poster = ? WHERE id = ?', [newId, sanitizedTitle, newPoster, id]);
        } else {
          const newPoster = poster !== undefined ? poster.trim() : null;
          await dbRun('INSERT OR REPLACE INTO media_cache (id, title, type, poster, last_updated) VALUES (?, ?, ?, ?, ?)', [newId, sanitizedTitle, mediaType, newPoster, Date.now()]);
        }

        await dbRun('UPDATE watch_progress SET id = ?, title = ? WHERE id = ?', [newId, sanitizedTitle, id]);
        await dbRun('UPDATE conversion_jobs SET id = ?, title = ? WHERE id = ?', [newId, sanitizedTitle, id]);

        // Cascading rename for central subtitle if exists
        try {
          const oldSubPathSrt = toSafeWindowsPath(path.join(subtitlesDir, getSubtitleFileName(id, '.srt')));
          const oldSubPathVtt = toSafeWindowsPath(path.join(subtitlesDir, getSubtitleFileName(id, '.vtt')));
          const newSubPathSrt = toSafeWindowsPath(path.join(subtitlesDir, getSubtitleFileName(newId, '.srt')));
          const newSubPathVtt = toSafeWindowsPath(path.join(subtitlesDir, getSubtitleFileName(newId, '.vtt')));

          if (fs.existsSync(oldSubPathSrt)) fs.renameSync(oldSubPathSrt, newSubPathSrt);
          if (fs.existsSync(oldSubPathVtt)) fs.renameSync(oldSubPathVtt, newSubPathVtt);
        } catch (err) {
          console.error('[Rename] Error cascading subtitle rename:', err.message);
        }

        return res.json({ success: true, message: `${mediaType === 'song' ? 'Lagu' : 'Film'} dan nama berkasnya berhasil diperbarui.` });
      } else {
        return res.status(403).json({ error: 'Akses file ditolak.' });
      }
    }
  } catch (err) {
    console.error('Failed to rename or update media:', err.message);
    res.status(500).json({ error: 'Gagal merubah media: ' + err.message });
  }
});

// Delete Media (Hide from lists OR physically delete from disk)
app.delete('/api/media/:id', async (req, res) => {
  if (!isAdmin(req)) {
    return res.status(403).json({ error: 'Akses ditolak. Silakan login sebagai Admin terlebih dahulu.' });
  }
  const id = req.params.id;
  const { deletePhysical, episodeIds } = req.body;

  try {
    let cached = await dbGet('SELECT * FROM media_cache WHERE id = ?', [id]);
    const isSeries = cached ? cached.type === 'series' : false;

    if (deletePhysical) {
      if (isSeries) {
        // Physical deletion for series
        if (episodeIds && episodeIds.length > 0) {
          const firstEpPath = decodeId(episodeIds[0]);
          if (firstEpPath) {
            let seriesFolder = path.dirname(firstEpPath);
            const parentName = path.basename(seriesFolder).toLowerCase();
            if (parentName.match(/\b(?:season|s)\s*(\d+)\b/i) || parentName.match(/^\d+$/)) {
              seriesFolder = path.dirname(seriesFolder);
            }

            if (isPathAllowed(seriesFolder)) {
              fs.rmSync(seriesFolder, { recursive: true, force: true });
              console.log(`[Delete] Physically deleted series folder: ${seriesFolder}`);
              
              await dbRun('DELETE FROM media_cache WHERE id = ?', [id]);
              await dbRun('DELETE FROM watch_progress WHERE id = ?', [id]);
              for (const epId of episodeIds) {
                await dbRun('DELETE FROM watch_progress WHERE id = ?', [epId]);
                await dbRun('DELETE FROM episode_cache WHERE id = ?', [epId]);
                // Delete central subtitle if exists
                try {
                  const subPathSrt = toSafeWindowsPath(path.join(subtitlesDir, getSubtitleFileName(epId, '.srt')));
                  const subPathVtt = toSafeWindowsPath(path.join(subtitlesDir, getSubtitleFileName(epId, '.vtt')));
                  if (fs.existsSync(subPathSrt)) fs.unlinkSync(subPathSrt);
                  if (fs.existsSync(subPathVtt)) fs.unlinkSync(subPathVtt);
                } catch(e) {}
              }
              return res.json({ success: true, message: 'Series berhasil dihapus permanen dari disk.' });
            } else {
              return res.status(403).json({ error: 'Akses folder ditolak.' });
            }
          }
        }
        return res.status(400).json({ error: 'Episode IDs diperlukan untuk menghapus folder series.' });
      } else {
        // Physical deletion for movie
        const moviePath = decodeId(id);
        if (moviePath && isPathAllowed(moviePath)) {
          if (fs.existsSync(moviePath)) {
            fs.unlinkSync(moviePath);
            console.log(`[Delete] Physically deleted movie file: ${moviePath}`);
            
            const subtitlePath = findSubtitle(moviePath);
            if (subtitlePath && fs.existsSync(subtitlePath)) {
              fs.unlinkSync(subtitlePath);
              console.log(`[Delete] Physically deleted subtitle file: ${subtitlePath}`);
            }
          }
          // Delete central subtitle if exists
          try {
            const subPathSrt = toSafeWindowsPath(path.join(subtitlesDir, getSubtitleFileName(id, '.srt')));
            const subPathVtt = toSafeWindowsPath(path.join(subtitlesDir, getSubtitleFileName(id, '.vtt')));
            if (fs.existsSync(subPathSrt)) fs.unlinkSync(subPathSrt);
            if (fs.existsSync(subPathVtt)) fs.unlinkSync(subPathVtt);
          } catch(e) {}
          await dbRun('DELETE FROM media_cache WHERE id = ?', [id]);
          await dbRun('DELETE FROM watch_progress WHERE id = ?', [id]);
          return res.json({ success: true, message: 'Film berhasil dihapus permanen dari disk.' });
        } else {
          return res.status(403).json({ error: 'Akses file ditolak.' });
        }
      }
    } else {
      // Ignore / Hide only
      const mediaPath = isSeries ? 'series:' + id : (decodeId(id) || 'unknown');
      await dbRun('INSERT OR REPLACE INTO ignored_media (id, absolute_path, timestamp) VALUES (?, ?, ?)', [id, mediaPath, Date.now()]);
      console.log(`[Ignore] Hid media with ID: ${id}`);
      
      await dbRun('DELETE FROM watch_progress WHERE id = ?', [id]);
      if (isSeries && episodeIds) {
        for (const epId of episodeIds) {
          await dbRun('DELETE FROM watch_progress WHERE id = ?', [epId]);
        }
      }
      
      return res.json({ success: true, message: 'Media berhasil disembunyikan dari library.' });
    }
  } catch (err) {
    console.error('Failed to delete media:', err.message);
    res.status(500).json({ error: 'Gagal menghapus media.' });
  }
});

// Configuration Management REST APIs
app.get('/api/config', (req, res) => {
  res.json({
    mediaPaths: config.mediaPaths,
    port: config.port,
    tmdbApiKey: config.tmdbApiKey,
    subsourceApiKey: config.subsourceApiKey || "",
    compressionLevel: config.compressionLevel || "normal",
    useHardwareAcceleration: config.useHardwareAcceleration === true,
    convertedPath: config.convertedPath || ''
  });
});

app.post('/api/config', async (req, res) => {
  if (!isAdmin(req)) {
    return res.status(403).send('Akses ditolak. Silakan login sebagai Admin terlebih dahulu.');
  }
  const { tmdbApiKey, subsourceApiKey, compressionLevel, useHardwareAcceleration, convertedPath } = req.body;
  
  if (tmdbApiKey !== undefined) config.tmdbApiKey = tmdbApiKey.trim();
  if (subsourceApiKey !== undefined) config.subsourceApiKey = subsourceApiKey.trim();
  if (compressionLevel !== undefined) {
    if (['normal', 'high', 'max', 'extreme'].includes(compressionLevel)) {
      config.compressionLevel = compressionLevel;
    } else {
      return res.status(400).send('Tingkat kompresi tidak valid');
    }
  }
  if (useHardwareAcceleration !== undefined) {
    config.useHardwareAcceleration = useHardwareAcceleration === true;
    detectedEncoder = null; // Reset cached encoder to force re-probing or CPU switch!
  }
  
  if (convertedPath !== undefined) {
    const trimmedPath = convertedPath.trim();
    if (trimmedPath === '') {
      config.convertedPath = '';
      updateFolderPaths();
    } else {
      const resolved = path.resolve(trimmedPath);
      try {
        if (!fs.existsSync(resolved)) {
          fs.mkdirSync(resolved, { recursive: true });
        }
        config.convertedPath = resolved;
        updateFolderPaths();
      } catch (err) {
        return res.status(400).send('Folder penyimpanan konversi tidak valid atau tidak dapat diakses: ' + err.message);
      }
    }
  }
  
  try {
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf8');
    res.json({ success: true, config });
  } catch (err) {
    console.error('Failed to save config.json:', err.message);
    res.status(500).send('Gagal menyimpan file konfigurasi.');
  }
});

app.post('/api/config/paths', async (req, res) => {
  if (!isAdmin(req)) {
    return res.status(403).send('Akses ditolak. Silakan login sebagai Admin terlebih dahulu.');
  }
  const { path: newPath } = req.body;
  if (!newPath) {
    return res.status(400).send('Path is required');
  }

  const resolved = path.resolve(newPath.trim());
  if (!fs.existsSync(resolved)) {
    return res.status(400).send('Folder tidak ditemukan di komputer.');
  }

  // Check if already exists in mediaPaths
  if (config.mediaPaths.includes(resolved)) {
    return res.status(400).send('Folder sudah terdaftar.');
  }

  config.mediaPaths.push(resolved);
  
  // Write to config.json
  try {
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf8');
    resolveMediaPaths();
    setupWatchers();
    // Scan library in the background to register files
    autoQueueIncompatibleVideos().catch(err => console.error('Post-config scan error:', err.message));
    res.json({ success: true, mediaPaths: config.mediaPaths });
  } catch (err) {
    console.error('Failed to save config.json:', err.message);
    res.status(500).send('Gagal menyimpan file konfigurasi.');
  }
});

app.delete('/api/config/paths', async (req, res) => {
  if (!isAdmin(req)) {
    return res.status(403).send('Akses ditolak. Silakan login sebagai Admin terlebih dahulu.');
  }
  const { path: targetPath } = req.body;
  if (!targetPath) {
    return res.status(400).send('Path is required');
  }

  const resolved = path.resolve(targetPath.trim());
  const index = config.mediaPaths.indexOf(resolved);
  if (index === -1) {
    return res.status(404).send('Folder tidak terdaftar.');
  }

  // Prevent emptying completely so we always have at least one fallback path
  if (config.mediaPaths.length <= 1) {
    return res.status(400).send('Minimal harus ada satu folder media terdaftar.');
  }

  config.mediaPaths.splice(index, 1);

  // Write to config.json
  try {
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf8');
    setupWatchers();
    res.json({ success: true, mediaPaths: config.mediaPaths });
  } catch (err) {
    console.error('Failed to save config.json:', err.message);
    res.status(500).send('Gagal menyimpan file konfigurasi.');
  }
});

// Watch Progress Database APIs (Sync Playback Timelines Cross-Device)
app.post('/api/progress', async (req, res) => {
  const profileId = req.headers['x-profile-id'] || 'default';
  const { id, title, time, duration, percentage, isSeries, seriesName, seasonName, episodeNumber } = req.body;
  if (!id) return res.status(400).send('Missing video ID');

  try {
    if (percentage > 97) {
      // Finished video, remove from progress shelves
      await dbRun('DELETE FROM profile_watch_progress WHERE profile_id = ? AND media_id = ?', [profileId, id]);
    } else if (percentage > 1) {
      await dbRun(`
        INSERT OR REPLACE INTO profile_watch_progress 
        (profile_id, media_id, title, time, duration, percentage, timestamp, is_series, series_name, season_name, episode_number)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        profileId,
        id,
        title,
        time,
        duration,
        percentage,
        Date.now(),
        isSeries ? 1 : 0,
        seriesName || null,
        seasonName || null,
        episodeNumber || null
      ]);
    }
    res.sendStatus(200);
  } catch (err) {
    console.error('Error saving progress:', err.message);
    res.status(500).send('Database error');
  }
});

app.get('/api/progress', async (req, res) => {
  const profileId = req.headers['x-profile-id'] || 'default';
  try {
    const rows = await dbAll('SELECT * FROM profile_watch_progress WHERE profile_id = ? ORDER BY timestamp DESC', [profileId]);
    const history = rows.map(r => ({
      id: r.media_id,
      title: r.title,
      time: r.time,
      duration: r.duration,
      percentage: r.percentage,
      timestamp: r.timestamp,
      isSeries: r.is_series === 1,
      seriesName: r.series_name,
      seasonName: r.season_name,
      episodeNumber: r.episode_number
    }));
    res.json(history);
  } catch (err) {
    console.error('Error fetching progress:', err.message);
    res.status(500).send('Database error');
  }
});

// Profile Management Endpoints
app.get('/api/profiles', async (req, res) => {
  try {
    const rows = await dbAll('SELECT * FROM profiles ORDER BY is_admin DESC, name ASC');
    res.json(rows);
  } catch (err) {
    console.error('Error loading profiles:', err.message);
    res.status(500).json({ error: 'Gagal memuat daftar profil.' });
  }
});

app.post('/api/profiles', async (req, res) => {
  if (!isAdmin(req)) {
    return res.status(403).json({ error: 'Akses ditolak. Silakan login sebagai Admin terlebih dahulu.' });
  }
  const { name, avatarColor } = req.body;
  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'Nama profile tidak boleh kosong.' });
  }

  const id = 'profile_' + Date.now();
  const color = avatarColor || '#' + Math.floor(Math.random()*16777215).toString(16);

  try {
    await dbRun("INSERT INTO profiles (id, name, avatar_color) VALUES (?, ?, ?)", [id, name.trim(), color]);
    res.json({ success: true, profile: { id, name: name.trim(), avatar_color: color } });
  } catch (err) {
    res.status(500).json({ error: 'Gagal membuat profile: ' + err.message });
  }
});

app.delete('/api/profiles/:id', async (req, res) => {
  if (!isAdmin(req)) {
    return res.status(403).json({ error: 'Akses ditolak. Silakan login sebagai Admin terlebih dahulu.' });
  }
  const id = req.params.id;
  if (id === 'default') {
    return res.status(400).json({ error: 'Profile utama tidak dapat dihapus.' });
  }

  try {
    await dbRun("DELETE FROM profiles WHERE id = ?", [id]);
    await dbRun("DELETE FROM profile_watch_progress WHERE profile_id = ?", [id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Gagal menghapus profile: ' + err.message });
  }
});

app.post('/api/profiles/:id/update-settings', async (req, res) => {
  const id = req.params.id;
  const { name, avatarColor, pin, kidsMode } = req.body;
  
  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'Nama profile tidak boleh kosong.' });
  }
  
  try {
    const pinValue = pin && pin.trim() ? pin.trim() : null;
    const kidsModeInt = kidsMode ? 1 : 0;
    
    await dbRun(
      "UPDATE profiles SET name = ?, avatar_color = ?, pin = ?, kids_mode = ? WHERE id = ?",
      [name.trim(), avatarColor, pinValue, kidsModeInt, id]
    );
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Gagal memperbarui profil: ' + err.message });
  }
});

app.post('/api/profiles/:id/verify-pin', async (req, res) => {
  const id = req.params.id;
  const { pin } = req.body;
  try {
    const profile = await dbGet("SELECT pin FROM profiles WHERE id = ?", [id]);
    if (!profile) {
      return res.status(404).json({ error: 'Profil tidak ditemukan.' });
    }
    const token = require('crypto').randomBytes(16).toString('hex');
    if (!profile.pin) {
      profileSessions[id] = token;
      return res.json({ success: true, token });
    }
    if (profile.pin === pin) {
      profileSessions[id] = token;
      res.json({ success: true, token });
    } else {
      res.status(401).json({ success: false, error: 'PIN yang dimasukkan salah.' });
    }
  } catch (err) {
    res.status(500).json({ error: 'Gagal memverifikasi PIN: ' + err.message });
  }
});

// Expose secure local file explorer trigger (Admin Only)
app.post('/api/server/open-folder', async (req, res) => {
  if (!isAdmin(req)) {
    return res.status(403).json({ error: 'Akses ditolak. Silakan login sebagai Admin terlebih dahulu.' });
  }
  const { folderPath, mediaId, depth } = req.body;
  
  let targetPath = '';
  if (mediaId) {
    const decoded = decodeId(mediaId);
    if (!decoded) {
      return res.status(400).json({ error: 'ID media tidak valid.' });
    }
    let dir = path.dirname(decoded);
    if (depth === 2) {
      dir = path.dirname(dir); // Go up to series folder
    }
    targetPath = dir;
  } else if (folderPath) {
    targetPath = folderPath.trim();
  }

  if (!targetPath) {
    return res.status(400).json({ error: 'Path folder atau ID media diperlukan.' });
  }

  try {
    const resolved = path.resolve(targetPath);
    if (!fs.existsSync(resolved)) {
      return res.status(400).json({ error: 'Folder tidak ditemukan atau belum dibuat di disk.' });
    }

    if (!isPathAllowed(resolved)) {
      return res.status(403).json({ error: 'Akses ke folder ini ditolak demi keamanan.' });
    }

    let command = '';
    switch (process.platform) {
      case 'win32':
        command = `explorer.exe "${resolved}"`;
        break;
      case 'darwin':
        command = `open "${resolved}"`;
        break;
      default:
        command = `xdg-open "${resolved}"`;
        break;
    }

    const { exec } = require('child_process');
    exec(command, (err) => {
      // explorer.exe on Windows often exits with a non-zero code even on success, so we ignore errors on win32
      if (err && process.platform !== 'win32') {
        console.error(`Failed to open folder: ${resolved}`, err.message);
        return res.status(500).json({ error: 'Gagal membuka folder di file explorer: ' + err.message });
      }
      console.log(`[Explorer] Opened folder in native file manager: ${resolved}`);
      res.json({ success: true });
    });
  } catch (err) {
    console.error('Error opening folder:', err.message);
    res.status(500).json({ error: 'Terjadi kesalahan sistem saat mencoba membuka folder.' });
  }
});

// ==========================================================================
// BACKGROUND SEQUENTIAL AUTOMATIC TRANSCODING SYSTEM (FFMPEG AUTO QUEUE)
// ==========================================================================
const localFfmpegPath = path.join(__dirname, 'ffmpeg.exe');
const ffmpegPath = fs.existsSync(localFfmpegPath)
  ? localFfmpegPath
  : require('@ffmpeg-installer/ffmpeg').path;

const ffmpeg = require('fluent-ffmpeg');
ffmpeg.setFfmpegPath(ffmpegPath);

if (fs.existsSync(localFfmpegPath)) {
  console.log(`\n[FFmpeg] 🌟 Mendeteksi FFmpeg Modern Lokal di: ${localFfmpegPath}`);
}

// Active in-memory transcoding commands map
const activeConversions = {};

let detectedEncoder = null;
let isProbing = false;

// Dynamic hardware encoder detection helper
async function detectBestEncoder() {
  if (!config.useHardwareAcceleration) {
    console.log(`[FFmpeg] Akselerasi hardware (VGA) dinonaktifkan di konfigurasi. Menggunakan CPU: 'libx264'`);
    detectedEncoder = 'libx264';
    return 'libx264';
  }

  if (detectedEncoder) return detectedEncoder;
  if (isProbing) {
    while (isProbing) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    if (detectedEncoder) return detectedEncoder;
  }

  isProbing = true;
  console.log('[FFmpeg] Probing system hardware encoders for VGA acceleration...');
  
  const encodersToTry = ['h264_nvenc', 'h264_qsv', 'h264_amf'];
  const { exec } = require('child_process');
  
  for (const enc of encodersToTry) {
    try {
      await new Promise((resolve, reject) => {
        // Test encoder with a tiny 0.5s dummy source to check driver and hardware capability
        const cmd = `"${ffmpegPath}" -f lavfi -i color=c=blue:s=320x240 -t 0.5 -c:v ${enc} -f null -`;
        exec(cmd, (err) => {
          if (err) reject(err);
          else resolve();
        });
      });
      console.log(`[FFmpeg] 🚀 VGA Acceleration SUCCESS! Using hardware encoder: '${enc}'`);
      detectedEncoder = enc;
      isProbing = false;
      return enc;
    } catch (e) {
      // Failed to load, check next
    }
  }

  console.log(`[FFmpeg] ℹ️ VGA Acceleration unavailable or unsupported. Gracefully falling back to CPU encoder: 'libx264'`);
  detectedEncoder = 'libx264';
  isProbing = false;
  return 'libx264';
}

// Helper to get video duration cleanly using FFmpeg without ffprobe dependency
function getVideoDuration(inputPath) {
  return new Promise((resolve) => {
    const { execFile } = require('child_process');
    execFile(ffmpegPath, ['-i', inputPath, '-hide_banner'], (error, stdout, stderr) => {
      const output = stderr || stdout || '';
      const match = output.match(/Duration:\s*(\d{2}):(\d{2}):(\d{2})([.,](\d+))?/i);
      if (match) {
        const hrs = parseInt(match[1], 10);
        const mins = parseInt(match[2], 10);
        const secs = parseInt(match[3], 10);
        const fraction = match[5] ? parseFloat('0.' + match[5]) : 0;
        const totalSeconds = hrs * 3600 + mins * 60 + secs + fraction;
        resolve(totalSeconds);
      } else {
        resolve(0);
      }
    });
  });
}

// Helper to run a specific transcode job by ID
async function runTranscodeJob(fileId) {
  const inputPath = decodeId(fileId);
  if (!inputPath || !isPathAllowed(inputPath)) {
    await dbRun('UPDATE conversion_jobs SET status = ?, error_message = ? WHERE id = ?', ['failed', 'Akses ditolak atau ID tidak valid', fileId]);
    processNextConversionJob();
    return;
  }

  if (!fs.existsSync(inputPath)) {
    await dbRun('UPDATE conversion_jobs SET status = ?, error_message = ? WHERE id = ?', ['failed', 'Source video file not found', fileId]);
    processNextConversionJob();
    return;
  }

  const driveCheck = await isDriveFull(inputPath);
  if (driveCheck.isFull) {
    const errorMsg = `Dibatalkan: Kapasitas hard disk drive ${driveCheck.drive} telah mencapai batas kritis ${driveCheck.percent.toFixed(1)}% (Maksimal 95% untuk konversi).`;
    console.log(`[FFmpeg] ⚠️ ${errorMsg}`);
    await dbRun('UPDATE conversion_jobs SET status = ?, error_message = ? WHERE id = ?', ['failed', errorMsg, fileId]);
    processNextConversionJob();
    return;
  }

  const ext = path.extname(inputPath);
  const dirName = path.dirname(inputPath);
  const baseName = path.parse(inputPath).name;

  // Classify if this is a series episode or a movie to map the correct output folder
  let isSeries = false;
  let targetOutDir = '';
  
  // Find which mediaRoot inputPath belongs to
  let mediaRoot = config.mediaPaths[0];
  for (const p of config.mediaPaths) {
    const resolvedMedia = path.resolve(p);
    if (path.resolve(inputPath).startsWith(resolvedMedia)) {
      mediaRoot = resolvedMedia;
      break;
    }
  }
  
  const relPath = path.relative(mediaRoot, inputPath);
  const pathParts = relPath.split(path.sep);

  // Precision Classification Guard for the dedicated 'converted' folder
  if (pathParts[0].toLowerCase() === 'converted' && pathParts.length >= 2) {
    isSeries = (pathParts[1].toLowerCase() === 'series');
  } else {
    // 1. Season check
    for (let i = 0; i < pathParts.length - 1; i++) {
      const segment = pathParts[i];
      if (segment.match(/\b(?:season|s)\s*(\d+)\b/i) || segment.match(/^\d+$/)) {
        isSeries = true;
        break;
      }
    }
    // 2. Depth check
    if (!isSeries && pathParts.length >= 3) {
      const rootFolder = pathParts[0].toLowerCase();
      const GENERIC_MOVIE_WRAPPERS = ['movies', 'film', 'films', 'cinema', 'downloads', 'download', 'video', 'videos', 'boxoffice'];
      if (!GENERIC_MOVIE_WRAPPERS.includes(rootFolder)) {
        isSeries = true;
      }
    }
    // 3. Episode name check
    if (!isSeries) {
      const epMatch = baseName.match(/\b(?:e|ep|episode)\s*(\d+)\b/i) || baseName.match(/s\d+e(\d+)/i);
      if (epMatch) {
        isSeries = true;
      }
    }
  }

  if (isSeries) {
    // TV Series Episode: save to converted/series/ShowName/SeasonName/EpisodeName.mp4
    let showName = pathParts[0];
    let seasonName = 'Season 1';
    let seasonIndex = -1;
    for (let i = 0; i < pathParts.length - 1; i++) {
      const segment = pathParts[i];
      if (segment.match(/\b(?:season|s)\s*(\d+)\b/i) || segment.match(/^\d+$/)) {
        seasonIndex = i;
        break;
      }
    }
    if (seasonIndex !== -1 && seasonIndex > 0) {
      showName = pathParts[seasonIndex - 1];
      seasonName = pathParts[seasonIndex];
    } else if (pathParts.length >= 2) {
      showName = pathParts[pathParts.length - 2];
    }
    targetOutDir = path.join(convertedSeriesDir, showName, seasonName);
  } else {
    // Movie: save to converted/movies/MovieName/MovieName.mp4
    targetOutDir = path.join(convertedMoviesDir, baseName);
  }

  // Ensure target folder exists
  if (!fs.existsSync(targetOutDir)) {
    fs.mkdirSync(targetOutDir, { recursive: true });
  }

  const tempOutputPath = path.join(targetOutDir, `[Converting] ${baseName}.mp4`);
  const finalOutputPath = path.join(targetOutDir, `${baseName}.mp4`);

  console.log(`\n[FFmpeg] Starting background transcode for: ${baseName}`);
  await dbRun('UPDATE conversion_jobs SET status = ?, progress = ?, error_message = ?, timestamp = ? WHERE id = ?', ['converting', 0, null, Date.now(), fileId]);

  const encoder = await detectBestEncoder();
  
  // Calculate dynamic quality parameter based on compression level setting
  const compLevel = config.compressionLevel || "normal";
  let qValue = 24; // default normal
  let maxBitrate = null;
  
  if (compLevel === "high") {
    qValue = 28;
    maxBitrate = '1400k';
  } else if (compLevel === "max") {
    qValue = 32;
    maxBitrate = '800k';
  } else if (compLevel === "extreme") {
    qValue = 36;
    maxBitrate = '450k';
  } else {
    qValue = 24;
    maxBitrate = '2500k';
  }

  console.log(`[FFmpeg] Transcoding using encoder: ${encoder} (Tingkat Kompresi: ${compLevel.toUpperCase()} -> Kualitas QValue: ${qValue}, MaxBitrate: ${maxBitrate})`);

  let duration = 0;
  try {
    duration = await getVideoDuration(inputPath);
    console.log(`[FFmpeg] Probed video duration successfully: ${duration} seconds`);
  } catch (err) {
    console.error('[FFmpeg] Failed to probe video duration:', err.message);
  }

  const command = ffmpeg(inputPath)
    .output(tempOutputPath)
    .videoCodec(encoder)
    .audioCodec('aac');

  const outputOpts = [
    '-pix_fmt yuv420p',
    '-sn',                 // Strip subtitles from video container to prevent packet corruption
    '-dn',                 // Strip data/attachments (e.g. cover art images) to prevent format mismatches
    '-map_metadata -1',    // Strip metadata blocks to avoid player compatibility indexing errors
    '-ac 2',               // Force downmixing multi-channel surround sound (5.1/7.1) to stereo (2.0)
    '-b:a 128k',           // Use standard compatible audio bitrate
    '-vf', "scale='min(1280,iw)':'min(720,ih)':force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2"
  ];

  if (encoder === 'libx264') {
    outputOpts.push('-preset superfast');
    outputOpts.push(`-crf ${qValue}`);
    outputOpts.push('-tune film');
    if (maxBitrate) {
      const numRate = parseInt(maxBitrate, 10);
      outputOpts.push(`-maxrate ${maxBitrate}`);
      outputOpts.push(`-bufsize ${numRate * 2}k`);
    }
  } else if (encoder === 'h264_nvenc') {
    outputOpts.push('-preset fast');
    outputOpts.push(`-cq ${qValue}`);
    if (maxBitrate) {
      const numRate = parseInt(maxBitrate, 10);
      outputOpts.push(`-maxrate:v ${maxBitrate}`);
      outputOpts.push(`-bufsize:v ${numRate * 2}k`);
    }
  } else if (encoder === 'h264_qsv') {
    outputOpts.push('-preset veryfast');
    outputOpts.push(`-global_quality ${qValue}`);
    if (maxBitrate) {
      const numRate = parseInt(maxBitrate, 10);
      outputOpts.push(`-maxrate ${maxBitrate}`);
      outputOpts.push(`-bufsize ${numRate * 2}k`);
    }
  } else if (encoder === 'h264_amf') {
    outputOpts.push('-quality speed');
  }

  command.outputOptions(outputOpts)
    .on('codecData', (data) => {
      if (data && data.duration && duration === 0) {
        // data.duration is a string like "01:23:45.67"
        const parts = data.duration.split(':');
        if (parts.length === 3) {
          duration = parseFloat(parts[0]) * 3600 + parseFloat(parts[1]) * 60 + parseFloat(parts[2]);
          console.log(`[FFmpeg] Fallback: Terdeteksi durasi video asli dari codecData: ${duration} detik (${data.duration})`);
        }
      }
    })
    .on('progress', async (progress) => {
      let pct = 0;
      if (typeof progress.percent === 'number' && progress.percent >= 0 && !isNaN(progress.percent)) {
        pct = parseFloat(progress.percent.toFixed(1));
      } else if (duration > 0 && progress.timemark) {
        // Parse timemark "hh:mm:ss.xs" into seconds
        const parts = progress.timemark.split(':');
        if (parts.length === 3) {
          const secs = parseFloat(parts[0]) * 3600 + parseFloat(parts[1]) * 60 + parseFloat(parts[2]);
          pct = parseFloat(((secs / duration) * 100).toFixed(1));
        }
      }
      pct = Math.min(99.9, Math.max(0, pct));
      if (!isNaN(pct)) {
        await dbRun('UPDATE conversion_jobs SET progress = ? WHERE id = ?', [pct, fileId]);
      }
    })
    .on('end', async () => {
      console.log(`[FFmpeg] Successfully completed transcoding: ${baseName}`);
      delete activeConversions[fileId];

      try {
        const jobInfo = await dbGet("SELECT is_auto FROM conversion_jobs WHERE id = ?", [fileId]);
        const isAuto = jobInfo && jobInfo.is_auto === 1;

        const originalSize = fs.statSync(inputPath).size;
        const tempSize = fs.statSync(tempOutputPath).size;

        // Size Guard: If compressed file is larger and format is already compatible (.mp4), discard it
        if (tempSize >= originalSize) {
          console.log(`[FFmpeg] ⚠️ Hasil kompresi (${(tempSize/1024/1024).toFixed(1)} MB) lebih besar dari file asli (${(originalSize/1024/1024).toFixed(1)} MB).`);
          
          const isCompatible = ext.toLowerCase() === '.mp4';
          if (isCompatible) {
            if (fs.existsSync(tempOutputPath)) {
              fs.unlinkSync(tempOutputPath);
            }
            console.log(`[FFmpeg] ℹ️ Mempertahankan file asli untuk menjaga kualitas terbaik dan menghemat ruang.`);
            await dbRun(
              'UPDATE conversion_jobs SET status = ?, progress = ?, timestamp = ?, error_message = ? WHERE id = ?',
              ['completed', 100, Date.now(), 'Dipertahankan berkas asli (lebih optimal)', fileId]
            );
            // Process next item in the queue!
            processNextConversionJob();
            return;
          } else {
            console.log(`[FFmpeg] ℹ️ Tetap menyimpan hasil konversi karena format asal (${ext}) tidak didukung oleh browser.`);
          }
        }

        // 1. Rename the original input file (e.g. Inception.mkv or Inception.mp4) to a safe backup file inside a dedicated backup folder
        if (fs.existsSync(inputPath)) {
          const backupDir = path.join(dirName, 'backup');
          if (!fs.existsSync(backupDir)) {
            fs.mkdirSync(backupDir, { recursive: true });
          }
          const backupFileName = `[Backup] ${baseName}${ext}`;
          const backupPath = path.join(backupDir, backupFileName);
          
          let finalBackupPath = backupPath;
          // If a backup with the same name already exists, append timestamp to prevent overwriting
          if (fs.existsSync(backupPath)) {
            finalBackupPath = path.join(backupDir, `[Backup] ${baseName}-${Date.now()}${ext}`);
          }
          
          fs.renameSync(inputPath, finalBackupPath);
          console.log(`[FFmpeg] Original file successfully backed up inside 'backup' folder as: ${path.basename(finalBackupPath)}`);
          
          if (isAuto) {
            fs.unlinkSync(finalBackupPath);
            console.log(`[FFmpeg] [Auto Compression] Automatically deleted original backup file to free disk space: ${finalBackupPath}`);
          }
        }

        // 2. Rename the temp output file ([Converting] Inception.mp4) to the final path (Inception.mp4)
        fs.renameSync(tempOutputPath, finalOutputPath);
        console.log(`[FFmpeg] Compressed file successfully named as: ${path.basename(finalOutputPath)}`);

        const newFileId = encodeId(finalOutputPath); // unique hex ID of the new converted mp4 file

        // Seamlessly migrate watch progress and metadata from old fileId to newFileId
        try {
          await dbRun('UPDATE watch_progress SET id = ? WHERE id = ?', [newFileId, fileId]);
          await dbRun(`
            INSERT OR REPLACE INTO media_cache (id, title, type, poster, backdrop, overview, rating, genres, year, last_updated)
            SELECT ?, title, type, poster, backdrop, overview, rating, genres, year, last_updated 
            FROM media_cache WHERE id = ?
          `, [newFileId, fileId]);
          console.log(`[FFmpeg] Seamlessly migrated watch progress and metadata to new ID: ${newFileId}`);
        } catch (migErr) {
          console.error('[FFmpeg] Database migration error during transcode swap:', migErr.message);
        }

        // Copy subtitle to centralized subtitles directory if exists next to original
        try {
          const originalSubPath = findSubtitle(inputPath);
          if (originalSubPath && fs.existsSync(originalSubPath)) {
            const subExt = path.extname(originalSubPath).toLowerCase();
            const destSubPath = toSafeWindowsPath(path.join(subtitlesDir, getSubtitleFileName(newFileId, subExt)));
            fs.copyFileSync(originalSubPath, destSubPath);
            console.log(`[FFmpeg] Successfully copied subtitle next to converted video: ${destSubPath}`);
          }
        } catch (subErr) {
          console.error('[FFmpeg] Failed to migrate subtitle for converted media:', subErr.message);
        }

        await dbRun(
          'UPDATE conversion_jobs SET status = ?, progress = ?, timestamp = ? WHERE id = ?',
          ['completed', 100, Date.now(), fileId]
        );
      } catch (err) {
        console.error('[FFmpeg] Error finalizing file swaps:', err.message);
        await dbRun(
          'UPDATE conversion_jobs SET status = ?, error_message = ? WHERE id = ?',
          ['failed', `File swap error: ${err.message}`, fileId]
        );
      }
      // Process next item in the queue!
      processNextConversionJob();
    })
    .on('error', async (err) => {
      console.error(`[FFmpeg] Job encountered failure for: ${baseName}`, err.message);
      delete activeConversions[fileId];

      if (fs.existsSync(tempOutputPath)) {
        try { fs.unlinkSync(tempOutputPath); } catch(e) {}
      }

      await dbRun(
        'UPDATE conversion_jobs SET status = ?, error_message = ? WHERE id = ?',
        ['failed', err.message, fileId]
      );
      // Process next item in the queue!
      processNextConversionJob();
    });

  activeConversions[fileId] = command;
  command.run();
}


// Queue Runner: Check if there is an active job, if not run the next pending job
async function processNextConversionJob() {
  try {
    // 1. Check if there is already an active converting job
    const active = await dbGet("SELECT * FROM conversion_jobs WHERE status = 'converting'");
    if (active) {
      // An active conversion is already running, wait for it to complete
      return;
    }

    // 2. Fetch the oldest pending job
    const nextJob = await dbGet("SELECT * FROM conversion_jobs WHERE status = 'pending' ORDER BY timestamp ASC");
    if (nextJob) {
      runTranscodeJob(nextJob.id);
    }
  } catch (err) {
    console.error('Error running conversion queue:', err.message);
  }
}

// Auto-Queue logic: Scan files and auto-queue any non-MP4 formats that are not yet registered
async function autoQueueIncompatibleVideos() {
  try {
    const videoFiles = scanAllMediaPaths();
    for (const file of videoFiles) {
      const ext = file.ext.toLowerCase();
      if (ext !== '.mp4') {
        const fileId = encodeId(file.absolutePath);
        const job = await dbGet('SELECT * FROM conversion_jobs WHERE id = ?', [fileId]);
        if (!job) {
          const displayTitle = cleanName(file.fileName).name;
          console.log(`[Queue] Auto-queueing incompatible video: ${file.fileName}`);
          await dbRun(
            'INSERT OR IGNORE INTO conversion_jobs (id, title, status, progress, error_message, timestamp) VALUES (?, ?, ?, ?, ?, ?)',
            [fileId, displayTitle, 'pending', 0, null, Date.now()]
          );
        }
      }
    }
    // Fire the queue runner in case it is idle
    processNextConversionJob();
  } catch (err) {
    console.error('Error auto-queueing videos:', err.message);
  }
}

// Background idle auto-compression scheduler running if disk space is > 90%
async function runBackgroundAutoCompression() {
  console.log('[Background Compression] Memeriksa kapasitas penyimpanan...');
  try {
    const drives = await getDiskSpace();
    let needsCompression = false;
    let drivesAbove90 = [];
    
    // Resolve all media path drive letters
    const mediaDrives = new Set();
    config.mediaPaths.forEach(p => {
      const resolved = path.resolve(p);
      const driveLetter = resolved.substring(0, 2).toUpperCase();
      if (driveLetter.endsWith(':')) {
        mediaDrives.add(driveLetter);
      }
    });

    for (const driveInfo of drives) {
      if (mediaDrives.has(driveInfo.drive.toUpperCase())) {
        const usagePercent = (driveInfo.used / driveInfo.size) * 100;
        console.log(`[Background Compression] Drive ${driveInfo.drive} terdeteksi: ${usagePercent.toFixed(1)}% terpakai.`);
        if (usagePercent > 90) {
          needsCompression = true;
          drivesAbove90.push(driveInfo.drive);
        }
      }
    }

    if (!needsCompression) {
      console.log('[Background Compression] Kapasitas penyimpanan aman. Tidak perlu kompresi otomatis.');
      return;
    }

    console.log(`[Background Compression] Peringatan! Drive ${drivesAbove90.join(', ')} melebihi 90%. Mencari berkas terbesar untuk dikompresi...`);

    // 1. Scan files
    const videoFiles = scanAllMediaPaths();
    if (videoFiles.length === 0) {
      console.log('[Background Compression] Tidak ada berkas video ditemukan.');
      return;
    }

    // 2. Sort by size descending
    videoFiles.sort((a, b) => b.size - a.size);

    // 3. Get already processed jobs
    const jobs = await dbAll("SELECT id FROM conversion_jobs WHERE status IN ('converting', 'pending', 'completed')");
    const processedIds = new Set(jobs.map(j => j.id));

    // 4. Find the largest eligible file
    let targetFile = null;
    for (const file of videoFiles) {
      const fileId = encodeId(file.absolutePath);
      const fileDrive = path.resolve(file.absolutePath).substring(0, 2).toUpperCase();
      if (drivesAbove90.includes(fileDrive) && !processedIds.has(fileId)) {
        targetFile = file;
        break;
      }
    }

    if (!targetFile) {
      console.log('[Background Compression] Tidak ada berkas video baru yang memenuhi syarat untuk dikompresi.');
      return;
    }

    const fileId = encodeId(targetFile.absolutePath);
    const displayTitle = cleanName(targetFile.fileName).name;

    console.log(`[Background Compression] Memulai kompresi otomatis latar belakang untuk: ${targetFile.fileName} (${(targetFile.size / 1024 / 1024).toFixed(1)} MB)`);
    
    // Insert into conversion jobs queue as auto-compression
    await dbRun(
      'INSERT OR REPLACE INTO conversion_jobs (id, title, status, progress, error_message, timestamp, is_auto) VALUES (?, ?, ?, ?, ?, ?, 1)',
      [fileId, displayTitle, 'pending', 0, null, Date.now()]
    );

    // Process next conversion job
    processNextConversionJob();
  } catch (err) {
    console.error('[Background Compression] Error saat menjalankan scheduler kompresi:', err.message);
  }
}

// Function to clean up stale cached database entries (non-existing files or folders)
async function cleanupStaleDatabaseEntries(videoFiles) {
  try {
    const existingFilePaths = new Set(videoFiles.map(f => path.resolve(f.absolutePath)));
    
    // 1. Clean up stale Movie caches and watch progress
    const cachedMovies = await dbAll("SELECT id FROM media_cache WHERE type = 'movie'");
    for (const movie of cachedMovies) {
      const decodedPath = decodeId(movie.id);
      if (decodedPath) {
        const resolved = path.resolve(decodedPath);
        if (!existingFilePaths.has(resolved)) {
          console.log(`[Cleanup] Removing stale movie from database: ${decodedPath}`);
          await dbRun("DELETE FROM media_cache WHERE id = ?", [movie.id]);
          await dbRun("DELETE FROM watch_progress WHERE id = ?", [movie.id]);
          await dbRun("DELETE FROM conversion_jobs WHERE id = ?", [movie.id]);
        }
      }
    }

    // 2. Clean up stale Watch Progress for any video files
    const progressList = await dbAll("SELECT id FROM watch_progress");
    for (const progress of progressList) {
      const decodedPath = decodeId(progress.id);
      if (decodedPath && isPathAllowed(decodedPath)) {
        const resolved = path.resolve(decodedPath);
        if (!existingFilePaths.has(resolved)) {
          console.log(`[Cleanup] Removing stale watch progress from database: ${decodedPath}`);
          await dbRun("DELETE FROM watch_progress WHERE id = ?", [progress.id]);
        }
      }
    }

    // 3. Clean up stale Series caches and episodes
    const cachedSeries = await dbAll("SELECT id, title FROM media_cache WHERE type = 'series'");
    if (cachedSeries.length > 0) {
      const scannedShowIds = new Set();
      videoFiles.forEach(file => {
        const parts = file.relativePath.split(path.sep);
        let showName = parts[0];
        const GENERIC_SERIES_WRAPPERS = ['series', 'tv', 'tvshows', 'anime', 'shows'];
        let isSeries = false;
        let seasonIndex = -1;
        for (let i = 0; i < parts.length - 1; i++) {
          const segment = parts[i];
          if (segment.match(/\b(?:season|s)\s*(\d+)\b/i) || segment.match(/^\d+$/)) {
            seasonIndex = i;
            isSeries = true;
            break;
          }
        }
        if (seasonIndex !== -1 && seasonIndex > 0) {
          let parentIndex = seasonIndex - 1;
          showName = parts[parentIndex];
          while (parentIndex > 0 && GENERIC_SERIES_WRAPPERS.includes(showName.toLowerCase())) {
            parentIndex--;
            showName = parts[parentIndex];
          }
        } else if (parts.length >= 2) {
          let parentIndex = parts.length - 2;
          showName = parts[parentIndex];
          while (parentIndex > 0 && GENERIC_SERIES_WRAPPERS.includes(showName.toLowerCase())) {
            parentIndex--;
            showName = parts[parentIndex];
          }
        }
        const showClean = cleanName(showName);
        const showId = encodeId(showClean.name);
        scannedShowIds.add(showId);
      });

      for (const show of cachedSeries) {
        if (!scannedShowIds.has(show.id)) {
          console.log(`[Cleanup] Removing stale series from database: ${show.title}`);
          await dbRun("DELETE FROM media_cache WHERE id = ?", [show.id]);
          await dbRun("DELETE FROM episode_cache WHERE show_id = ?", [show.id]);
        }
      }
    }

    // 4. Clean up stale Song caches
    const cachedSongs = await dbAll("SELECT id FROM media_cache WHERE type = 'song'");
    for (const song of cachedSongs) {
      const decodedPath = decodeId(song.id);
      if (decodedPath) {
        const resolved = path.resolve(decodedPath);
        if (!existingFilePaths.has(resolved)) {
          console.log(`[Cleanup] Removing stale song from database: ${decodedPath}`);
          await dbRun("DELETE FROM media_cache WHERE id = ?", [song.id]);
          await dbRun("DELETE FROM watch_progress WHERE id = ?", [song.id]);
          await dbRun("DELETE FROM conversion_jobs WHERE id = ?", [song.id]);
        }
      }
    }
  } catch (err) {
    console.error('[Cleanup] Error during database cleanup:', err.message);
  }
}

// POST API to manually queue a conversion (retained for explicit button clicks in UI)
app.post('/api/convert/:id', async (req, res) => {
  if (!isAdmin(req)) {
    return res.status(403).send('Akses ditolak. Silakan login sebagai Admin terlebih dahulu.');
  }
  const fileId = req.params.id;
  const inputPath = decodeId(fileId);
  if (!inputPath || !isPathAllowed(inputPath)) {
    return res.status(403).send('Forbidden or Invalid file ID');
  }

  if (!fs.existsSync(inputPath)) {
    return res.status(404).send('Source video file not found');
  }

  const driveCheck = await isDriveFull(inputPath);
  if (driveCheck.isFull) {
    return res.status(400).send(`Gagal: Kapasitas hard disk drive ${driveCheck.drive} telah mencapai ${driveCheck.percent.toFixed(1)}% (batas maksimal konversi adalah 95%). Silakan bersihkan ruang penyimpanan terlebih dahulu.`);
  }

  const job = await dbGet('SELECT * FROM conversion_jobs WHERE id = ?', [fileId]);
  if (job && (job.status === 'converting' || job.status === 'pending')) {
    return res.status(400).send('Video sedang dalam proses konversi.');
  }

  const baseName = path.parse(inputPath).name;
  const displayTitle = cleanName(baseName).name;

  await dbRun(
    'INSERT OR REPLACE INTO conversion_jobs (id, title, status, progress, error_message, timestamp) VALUES (?, ?, ?, ?, ?, ?)',
    [fileId, displayTitle, 'pending', 0, null, Date.now()]
  );

  res.sendStatus(202);

  // Trigger the queue runner
  processNextConversionJob();
});

// POST API to delete backup files after successful conversion/compression
app.post('/api/convert/delete-backup/:id', async (req, res) => {
  if (!isAdmin(req)) {
    return res.status(403).send('Akses ditolak. Silakan login sebagai Admin terlebih dahulu.');
  }
  const fileId = req.params.id;
  const videoAbsolutePath = decodeId(fileId);
  if (!videoAbsolutePath || !isPathAllowed(videoAbsolutePath)) {
    return res.status(403).send('Forbidden or Invalid file ID');
  }

  const dirName = path.dirname(videoAbsolutePath);
  const baseName = path.parse(videoAbsolutePath).name;

  try {
    let deletedCount = 0;
    const backupDir = path.join(dirName, 'backup');
    
    // 1. Scan the new 'backup' subdirectory if it exists
    if (fs.existsSync(backupDir) && fs.statSync(backupDir).isDirectory()) {
      const backupFiles = fs.readdirSync(backupDir);
      for (const file of backupFiles) {
        if (file.startsWith('[Backup] ') && file.includes(baseName)) {
          const fullBackupPath = path.join(backupDir, file);
          if (fs.existsSync(fullBackupPath)) {
            fs.unlinkSync(fullBackupPath);
            deletedCount++;
          }
        }
      }
      
      // Clean up the backup directory if it becomes empty
      try {
        if (fs.readdirSync(backupDir).length === 0) {
          fs.rmdirSync(backupDir);
        }
      } catch (rmErr) {
        console.error('Failed to clean up empty backup directory:', rmErr.message);
      }
    }
    
    // 2. Fallback: Scan parent folder for older/top-level backups (backward compatibility)
    const files = fs.readdirSync(dirName);
    for (const file of files) {
      if (file.startsWith('[Backup] ') && file.includes(baseName)) {
        const fullBackupPath = path.join(dirName, file);
        if (fs.existsSync(fullBackupPath)) {
          fs.unlinkSync(fullBackupPath);
          deletedCount++;
        }
      }
    }

    if (deletedCount > 0) {
      console.log(`[Server] Deleted ${deletedCount} backup files for: ${baseName}`);
      return res.send({ success: true, message: `${deletedCount} berkas backup berhasil dihapus.` });
    } else {
      return res.status(404).send('Berkas backup tidak ditemukan.');
    }
  } catch (err) {
    console.error('Error deleting backup:', err.message);
    return res.status(500).send(`Gagal menghapus berkas backup: ${err.message}`);
  }
});
// GET API to check if backup file exists for a given media ID
app.get('/api/convert/check-backup/:id', async (req, res) => {
  if (!isAdmin(req)) {
    return res.status(403).send('Akses ditolak. Silakan login sebagai Admin terlebih dahulu.');
  }
  const fileId = req.params.id;
  const videoAbsolutePath = decodeId(fileId);
  if (!videoAbsolutePath || !isPathAllowed(videoAbsolutePath)) {
    return res.status(403).send('Forbidden or Invalid file ID');
  }

  const dirName = path.dirname(videoAbsolutePath);
  const baseName = path.parse(videoAbsolutePath).name;

  try {
    let exists = false;
    const backupDir = path.join(dirName, 'backup');
    
    // 1. Check in 'backup' subdirectory
    if (fs.existsSync(backupDir) && fs.statSync(backupDir).isDirectory()) {
      const backupFiles = fs.readdirSync(backupDir);
      for (const file of backupFiles) {
        if (file.startsWith('[Backup] ') && file.includes(baseName)) {
          exists = true;
          break;
        }
      }
    }
    
    // 2. Check in parent folder
    if (!exists && fs.existsSync(dirName)) {
      const files = fs.readdirSync(dirName);
      for (const file of files) {
        if (file.startsWith('[Backup] ') && file.includes(baseName)) {
          exists = true;
          break;
        }
      }
    }

    res.json({ exists });
  } catch (err) {
    console.error('Error checking backup:', err.message);
    res.status(500).send(`Gagal memeriksa berkas backup: ${err.message}`);
  }
});

// GET status list endpoint
app.get('/api/convert/status', async (req, res) => {
  try {
    const rows = await dbAll('SELECT * FROM conversion_jobs ORDER BY timestamp DESC LIMIT 15');
    res.json(rows);
  } catch (err) {
    console.error('Error fetching conversion status:', err.message);
    res.status(500).send('Database error');
  }
});

// POST endpoint to cancel an active transcoding process
app.post('/api/convert/cancel/:id', async (req, res) => {
  if (!isAdmin(req)) {
    return res.status(403).send('Akses ditolak. Silakan login sebagai Admin terlebih dahulu.');
  }
  const fileId = req.params.id;
  const command = activeConversions[fileId];

  if (command) {
    console.log(`[FFmpeg] Cancelling transcoding job for ID: ${fileId}`);
    command.kill(); // Triggers the command's on('error') handler
    await dbRun(
      'UPDATE conversion_jobs SET status = ?, error_message = ? WHERE id = ?',
      ['failed', 'Dibatalkan oleh pengguna.', fileId]
    );
    res.sendStatus(200);
  } else {
    res.status(404).send('Job tidak aktif.');
  }
});


// SRT-to-WebVTT subtitle converter helper
function srtToVtt(srtContent) {
  let cleanContent = srtContent.trim();
  
  // Convert standard SRT timestamps to VTT (replace decimal comma with dot)
  let vtt = cleanContent
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
  
  // Add WEBVTT header if not present
  if (!vtt.startsWith('WEBVTT')) {
    vtt = 'WEBVTT\n\n' + vtt;
  }
  
  // Replace timecode commas with dots
  // SRT: 00:01:20,123 --> 00:01:23,456
  // VTT: 00:01:20.123 --> 00:01:23.456
  vtt = vtt.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');

  return vtt;
}



// Native HTTPS JSON Request Helper (Handles 301/302 Redirects & User-Agent injection)
function httpsGetJson(url, headers = {}) {
  const mergedHeaders = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    ...headers
  };
  
  return new Promise((resolve, reject) => {
    function fetchUrl(targetUrl) {
      https.get(targetUrl, { headers: mergedHeaders }, (res) => {
        if (res.statusCode === 301 || res.statusCode === 302) {
          fetchUrl(res.headers.location);
          return;
        }
        
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          try {
            if (res.statusCode >= 200 && res.statusCode < 300) {
              resolve(JSON.parse(data));
            } else {
              reject(new Error(`HTTP ${res.statusCode}: ${data}`));
            }
          } catch (e) {
            reject(e);
          }
        });
      }).on('error', (err) => {
        reject(err);
      });
    }
    fetchUrl(url);
  });
}

// Native HTTPS File Downloader Helper (Handles 301/302 Redirects & User-Agent injection)
function httpsDownloadFile(url, destPath, headers = {}) {
  const mergedHeaders = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    ...headers
  };
  return new Promise((resolve, reject) => {
    function download(targetUrl) {
      https.get(targetUrl, { headers: mergedHeaders }, (res) => {
        if (res.statusCode === 301 || res.statusCode === 302) {
          download(res.headers.location);
          return;
        }
        if (res.statusCode >= 200 && res.statusCode < 300) {
          const fileStream = fs.createWriteStream(destPath);
          res.pipe(fileStream);
          fileStream.on('finish', () => {
            fileStream.close();
            resolve();
          });
          fileStream.on('error', (err) => {
            fs.unlink(destPath, () => {});
            reject(err);
          });
        } else {
          reject(new Error(`HTTP ${res.statusCode}`));
        }
      }).on('error', (err) => {
        reject(err);
      });
    }
    download(url);
  });
}

// API to search subtitles online on SubSource
app.get('/api/subtitle/search-online', async (req, res) => {
  const query = req.query.q;
  const apiKey = config.subsourceApiKey;

  if (!query || !query.trim()) {
    return res.status(400).json({ error: 'Query pencarian tidak boleh kosong.' });
  }

  if (!apiKey || !apiKey.trim()) {
    return res.status(400).json({ error: 'API Key SubSource belum diatur. Silakan atur di Pengaturan.' });
  }

  try {
    const headers = { 'X-API-Key': apiKey };
    
    // Step 1: Search movie/series using text searchType parameter
    const searchUrl = `https://api.subsource.net/api/v1/movies/search?q=${encodeURIComponent(query.trim())}&searchType=text`;
    const moviesRes = await httpsGetJson(searchUrl, headers);
    
    // SubSource API search returns { success: true, data: [...] }
    const moviesData = moviesRes && moviesRes.success ? moviesRes.data : [];
    
    if (!moviesData || moviesData.length === 0) {
      return res.json([]);
    }
    
    const bestMovie = moviesData[0];
    const movieId = bestMovie.movieId;
    
    // Step 2: Retrieve subtitles list for the best movie match
    const subsUrl = `https://api.subsource.net/api/v1/subtitles?movieId=${movieId}`;
    const subsRes = await httpsGetJson(subsUrl, headers);
    
    // SubSource subtitles returns { success: true, data: [...] }
    const subsData = subsRes && subsRes.success ? subsRes.data : [];
    
    const mapped = (subsData || []).map(sub => ({
      id: sub.subtitleId,
      title: (sub.releaseInfo && sub.releaseInfo.length > 0 ? sub.releaseInfo[0] : '') || sub.commentary || bestMovie.title,
      lang: sub.language || 'english',
      ext: 'srt' // SubSource files are wrapped inside ZIP but typically SRT format
    }));
    
    res.json(mapped);
  } catch (err) {
    console.error('SubSource search error:', err.message);
    res.status(500).json({ error: 'Gagal mencari subtitle di SubSource: ' + err.message });
  }
});

// API to download and install subtitle online from SubSource
app.post('/api/subtitle/download-online', async (req, res) => {
  const { subId, mediaId, ext } = req.body;
  const apiKey = config.subsourceApiKey;

  if (!subId || !mediaId) {
    return res.status(400).json({ error: 'ID subtitle dan ID media diperlukan.' });
  }

  if (!apiKey || !apiKey.trim()) {
    return res.status(400).json({ error: 'API Key SubSource belum diatur.' });
  }

  const decodedMedia = decodeId(mediaId);
  if (!decodedMedia || !isPathAllowed(decodedMedia)) {
    return res.status(403).json({ error: 'File media tidak valid.' });
  }

  const tempZipName = `temp_${Date.now()}_${subId}.zip`;
  const tempZipPath = path.join(subtitlesDir, tempZipName);
  const tempExtractDir = path.join(subtitlesDir, `temp_extract_${Date.now()}_${subId}`);

  try {
    const headers = { 'X-API-Key': apiKey };
    const downloadUrl = `https://api.subsource.net/api/v1/subtitles/${subId}/download`;
    
    // Download the ZIP archive from SubSource
    await httpsDownloadFile(downloadUrl, tempZipPath, headers);
    
    // Ensure the temp extraction folder exists
    if (!fs.existsSync(tempExtractDir)) {
      fs.mkdirSync(tempExtractDir, { recursive: true });
    }

    // Call native command to extract ZIP
    const { execSync } = require('child_process');
    if (process.platform === 'win32') {
      // PowerShell command for Windows. Ensure safe path wrapping.
      const powershellCmd = `powershell -NoProfile -Command "Expand-Archive -Path '${tempZipPath}' -DestinationPath '${tempExtractDir}' -Force"`;
      execSync(powershellCmd, { stdio: 'ignore' });
    } else {
      // Fallback for Unix/Linux/macOS using standard unzip
      execSync(`unzip -o "${tempZipPath}" -d "${tempExtractDir}"`, { stdio: 'ignore' });
    }

    // Recursive search to locate the first .srt or .vtt file in the extracted files
    function findSubtitleFile(dir) {
      const files = fs.readdirSync(dir);
      for (const file of files) {
        const fullPath = path.join(dir, file);
        const stat = fs.statSync(fullPath);
        if (stat.isDirectory()) {
          const found = findSubtitleFile(fullPath);
          if (found) return found;
        } else {
          const fileExt = path.extname(file).toLowerCase();
          if (fileExt === '.srt' || fileExt === '.vtt') {
            return { fullPath, ext: fileExt.substring(1) };
          }
        }
      }
      return null;
    }

    const foundSub = findSubtitleFile(tempExtractDir);
    if (!foundSub) {
      throw new Error('Tidak ada file subtitle .srt atau .vtt di dalam berkas ZIP.');
    }

    // Map extracted subtitle with its original extension into central storage
    const targetSubPath = toSafeWindowsPath(path.join(subtitlesDir, getSubtitleFileName(mediaId, `.${foundSub.ext}`)));
    
    // Clean up alternative extensions in centralized subtitlesDir to prevent clashing lookup priorities
    const alternativeExt = foundSub.ext === 'srt' ? 'vtt' : 'srt';
    const altSubPath = toSafeWindowsPath(path.join(subtitlesDir, getSubtitleFileName(mediaId, `.${alternativeExt}`)));
    if (fs.existsSync(altSubPath)) {
      try { fs.unlinkSync(altSubPath); } catch (e) {}
    }
    
    fs.copyFileSync(foundSub.fullPath, targetSubPath);

    console.log(`[Subtitle] Extracted and installed online subtitle to central storage: ${targetSubPath}`);
    res.json({ success: true, message: 'Subtitle berhasil diunduh, diekstrak, dan dipasang!' });
  } catch (err) {
    console.error('SubSource download error:', err.message);
    res.status(500).json({ error: 'Gagal mengunduh subtitle: ' + err.message });
  } finally {
    // Delete temp ZIP and temp extraction folder to keep disk clean
    try {
      if (fs.existsSync(tempZipPath)) {
        fs.unlinkSync(tempZipPath);
      }
      if (fs.existsSync(tempExtractDir)) {
        // Modern Node.js rmSync, fallbacks to rmdirSync recursive if needed
        if (typeof fs.rmSync === 'function') {
          fs.rmSync(tempExtractDir, { recursive: true, force: true });
        } else {
          fs.rmdirSync(tempExtractDir, { recursive: true });
        }
      }
    } catch (cleanupErr) {
      console.error('[Subtitle Cleanup Warning] Gagal membersihkan file sementara:', cleanupErr.message);
    }
  }
});

// POST API to upload subtitle for a specific media ID (Centralized storage)
app.post('/api/subtitle/upload/:id', async (req, res) => {
  if (!isAdmin(req)) {
    return res.status(403).send('Akses ditolak. Silakan login sebagai Admin terlebih dahulu.');
  }
  const fileId = req.params.id;
  const videoPath = decodeId(fileId);
  if (!videoPath || !isPathAllowed(videoPath)) {
    return res.status(403).send('Akses folder ditolak.');
  }

  const { filename, content } = req.body;
  if (!filename || !content) {
    return res.status(400).send('Filename dan content diperlukan.');
  }

  const ext = path.extname(filename).toLowerCase();
  if (!['.srt', '.vtt'].includes(ext)) {
    return res.status(400).send('Hanya file .srt atau .vtt yang diperbolehkan.');
  }

  try {
    const subPath = toSafeWindowsPath(path.join(subtitlesDir, getSubtitleFileName(fileId, ext)));
    
    // Clean up alternative extension
    const altExt = ext === '.srt' ? '.vtt' : '.srt';
    const altSubPath = toSafeWindowsPath(path.join(subtitlesDir, getSubtitleFileName(fileId, altExt)));
    if (fs.existsSync(altSubPath)) {
      try { fs.unlinkSync(altSubPath); } catch (e) {}
    }

    fs.writeFileSync(subPath, content, 'utf8');
    console.log(`[Subtitle] Saved uploaded subtitle to central storage: ${subPath}`);
    res.json({ success: true, message: 'Subtitle berhasil diupload.' });
  } catch (err) {
    console.error('Failed to upload subtitle:', err.message);
    res.status(500).send('Gagal mengupload subtitle: ' + err.message);
  }
});

// DELETE API to delete subtitle files for a specific media ID
app.delete('/api/subtitle/:id', async (req, res) => {
  if (!isAdmin(req)) {
    return res.status(403).json({ error: 'Akses ditolak. Silakan login sebagai Admin terlebih dahulu.' });
  }
  const fileId = req.params.id;
  try {
    let deleted = false;
    const srtPath = toSafeWindowsPath(path.join(subtitlesDir, getSubtitleFileName(fileId, '.srt')));
    const vttPath = toSafeWindowsPath(path.join(subtitlesDir, getSubtitleFileName(fileId, '.vtt')));
    
    if (fs.existsSync(srtPath)) {
      fs.unlinkSync(srtPath);
      deleted = true;
    }
    if (fs.existsSync(vttPath)) {
      fs.unlinkSync(vttPath);
      deleted = true;
    }
    
    if (deleted) {
      console.log(`[Subtitle] Deleted centralized subtitles for ID: ${fileId}`);
      res.json({ success: true, message: 'Subtitle berhasil dihapus.' });
    } else {
      res.status(404).json({ error: 'Berkas subtitle tidak ditemukan.' });
    }
  } catch (err) {
    console.error('Failed to delete subtitle:', err.message);
    res.status(500).json({ error: 'Gagal menghapus subtitle: ' + err.message });
  }
});

// Subtitle fetch and dynamic conversion API
app.get('/api/subtitle/:id', (req, res) => {
  const videoAbsolutePath = decodeId(req.params.id);
  if (!videoAbsolutePath || !isPathAllowed(videoAbsolutePath)) {
    return res.status(403).send('Forbidden or Invalid file ID');
  }

  const subtitlePath = findSubtitle(videoAbsolutePath);

  if (!subtitlePath || !fs.existsSync(subtitlePath)) {
    return res.status(404).send('Subtitle file not found');
  }

  const ext = path.extname(subtitlePath).toLowerCase();
  
  if (ext === '.vtt') {
    res.setHeader('Content-Type', 'text/vtt');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Access-Control-Allow-Origin', '*');
    return fs.createReadStream(subtitlePath).pipe(res);
  } else if (ext === '.srt') {
    try {
      const buffer = fs.readFileSync(subtitlePath);
      let srtData;

      // Auto-detect UTF-16 vs UTF-8 encoding (very common in Indonesian SRT downloads)
      if (buffer[0] === 0xFF && buffer[1] === 0xFE) {
        srtData = buffer.toString('utf16le');
      } else if (buffer[0] === 0xFE && buffer[1] === 0xFF) {
        srtData = buffer.swap16().toString('utf16le');
      } else {
        srtData = buffer.toString('utf8');
      }

      // Robust UTF-8 BOM stripping using regex and trim
      srtData = srtData.replace(/^\ufeff/, '').trim();

      const vttData = srtToVtt(srtData);
      
      // Prevent stale caching
      res.setHeader('Content-Type', 'text/vtt');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.setHeader('Access-Control-Allow-Origin', '*'); // Enable cross-origin for external players (TV/HP)
      return res.send(vttData);
    } catch (err) {
      console.error('Failed to convert subtitle:', err.message);
      return res.status(500).send('Error parsing subtitle file');
    }
  }

  res.status(400).send('Unsupported subtitle format');
});


// Seekable Video Streaming API with HTTP Range Support
app.get('/api/stream/:id', (req, res) => {
  const absolutePath = decodeId(req.params.id);
  if (!absolutePath || !isPathAllowed(absolutePath)) {
    return res.status(403).send('Forbidden or Invalid file ID');
  }

  if (!fs.existsSync(absolutePath)) {
    return res.status(404).send('Video file not found');
  }

  let stat;
  try {
    stat = fs.statSync(absolutePath);
  } catch (e) {
    return res.status(500).send('Error checking video file');
  }

  const fileSize = stat.size;
  const range = req.headers.range;
  const contentType = mime.lookup(absolutePath) || 'video/mp4';

  if (range) {
    // Range Format: "bytes=1000000-2000000" or "bytes=1000000-"
    const parts = range.replace(/bytes=/, "").split("-");
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;

    // Safety checks
    if (start >= fileSize || end >= fileSize) {
      res.writeHead(416, {
        'Content-Range': `bytes */${fileSize}`
      });
      return res.end();
    }

    const chunksize = (end - start) + 1;
    const file = fs.createReadStream(absolutePath, { start, end });
    const head = {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunksize,
      'Content-Type': contentType,
    };

    res.writeHead(206, head);
    file.pipe(res);
  } else {
    // If range is not supported/provided, serve the full file
    const head = {
      'Content-Length': fileSize,
      'Content-Type': contentType,
    };
    res.writeHead(200, head);
    fs.createReadStream(absolutePath).pipe(res);
  }
});

app.get('/api/stream/transcode/:id', async (req, res) => {
  const id = req.params.id;
  const decodedPath = decodeId(id);
  
  if (!decodedPath || !isPathAllowed(decodedPath)) {
    return res.status(403).send('Forbidden or Invalid file ID');
  }

  if (!fs.existsSync(decodedPath)) {
    return res.status(404).send('Video not found.');
  }

  // Setup streaming response
  res.writeHead(200, {
    'Content-Type': 'video/mp4',
    'Transfer-Encoding': 'chunked',
    'Connection': 'keep-alive'
  });

  const encoder = await detectBestEncoder();
  const outputOpts = [
    '-codec:v ' + encoder,
    '-codec:a aac',
    '-b:a 128k',
    '-f mp4',
    '-movflags frag_keyframe+empty_moov'
  ];

  if (encoder === 'libx264') {
    outputOpts.push('-preset superfast', '-tune zerolatency', '-crf 23');
  } else if (encoder === 'h264_nvenc') {
    outputOpts.push('-preset fast', '-tune zerolatency', '-cq 23');
  } else if (encoder === 'h264_qsv') {
    outputOpts.push('-preset veryfast', '-global_quality 23');
  }

  // Start FFmpeg transcoding to standard output pipe
  const command = ffmpeg(decodedPath)
    .outputOptions(outputOpts)
    .on('error', (err) => {
      console.error('Transcode streaming error:', err.message);
      if (!res.writableEnded) res.end();
    })
    .on('end', () => {
      console.log('Transcode stream ended successfully.');
    });

  // Pipe ffmpeg output directly to Express response stream
  command.pipe(res, { end: true });

  // Handle client disconnect to abort transcoding process and save server resources
  req.on('close', () => {
    try {
      command.kill('SIGKILL');
    } catch (e) {
      // Ignore
    }
  });
});

// Retrieve local Wi-Fi / LAN IP addresses
function getLocalIpAddresses() {
  const interfaces = os.networkInterfaces();
  const addresses = [];

  for (const interfaceName in interfaces) {
    for (const iface of interfaces[interfaceName]) {
      // Filter for IPv4 and non-loopback addresses (external IP)
      if (iface.family === 'IPv4' && !iface.internal) {
        addresses.push(iface.address);
      }
    }
  }

  return addresses;
}

// Active folder watchers pool
let activeWatchers = [];
let watchTimeout = null;

function setupWatchers() {
  // Close any existing watchers
  activeWatchers.forEach(w => {
    try { w.close(); } catch (e) {}
  });
  activeWatchers = [];

  config.mediaPaths.forEach(mediaPath => {
    const resolvedPath = path.resolve(mediaPath);
    if (fs.existsSync(resolvedPath)) {
      try {
        const watcher = fs.watch(resolvedPath, { recursive: true }, (eventType, filename) => {
          if (filename) {
            if (filename.startsWith('.') || filename.includes('[Converting]')) return;

            clearTimeout(watchTimeout);
            watchTimeout = setTimeout(() => {
              console.log(`[Watcher] Perubahan terdeteksi di ${resolvedPath} (${eventType}): ${filename}. Melakukan scan otomatis...`);
              autoQueueIncompatibleVideos().catch(err => console.error('Watcher auto-queue scan error:', err.message));
            }, 5000);
          }
        });
        activeWatchers.push(watcher);
        console.log(`  [Watcher] Aktif memantau folder: ${resolvedPath}`);
      } catch (err) {
        console.error(`  [Watcher] Gagal memantau folder ${resolvedPath}:`, err.message);
      }
    }
  });
}

// Graceful Server Shutdown API
app.post('/api/server/shutdown', (req, res) => {
  if (!isAdmin(req)) {
    return res.status(403).json({ error: 'Akses ditolak. Silakan login sebagai Admin terlebih dahulu.' });
  }
  res.send({ success: true, message: 'Server is shutting down gracefully...' });
  console.log('\n======================================================');
  console.log('      ⚠️ SHUTDOWN SIGNAL RECEIVED VIA WEB UI ⚠️');
  console.log('      Shutting down and cleaning Port 5000...  ');
  console.log('======================================================\n');
  
  // Exit the process after 1 second to allow the response to reach the client
  setTimeout(() => {
    process.exit(0);
  }, 1000);
});

// Start the server
const port = config.port || 5000;
app.listen(port, '0.0.0.0', () => {
  const localIps = getLocalIpAddresses();
  
  console.log('\n======================================================');
  console.log('      🎥 LOCAL NETFLIX SERVER IS RUNNING 🎥');
  console.log('======================================================');
  console.log(`  Local Access:   http://localhost:${port}`);
  
  if (localIps.length > 0) {
    console.log('\n  Wifi/LAN Access (Open this on other devices):');
    localIps.forEach(ip => {
      console.log(`  👉 http://${ip}:${port}`);
    });
  } else {
    console.log('\n  [Warning] No active Wi-Fi or LAN connection detected.');
    console.log('  Connect your computer to Wi-Fi so others can access it!');
  }
  
  console.log('======================================================');
  console.log(`  Scanning media paths: ${config.mediaPaths.join(', ')}`);
  console.log('  To change this, use Settings in the Web Browser UI.');
  console.log('======================================================\n');

  // Run an initial library cache refresh and auto-queue scan on server startup after a 1-second delay
  setTimeout(async () => {
    console.log('[Cache] Running initial library cache refresh on startup...');
    await refreshLibraryCache(true);
    console.log('[Queue] Running startup auto-queue scan...');
    autoQueueIncompatibleVideos().catch(err => console.error('Startup auto-queue scan error:', err.message));
  }, 1000);

  // Global process exit handlers to clean up active FFmpeg zombie processes
  function killActiveFFmpegProcesses() {
    console.log('[System] Shutting down. Cleaning up active FFmpeg processes...');
    Object.keys(activeConversions).forEach(fileId => {
      const command = activeConversions[fileId];
      if (command) {
        try {
          command.kill('SIGKILL');
          console.log('[System] Killed active FFmpeg process for media ID: ' + fileId);
        } catch (e) {
          console.error('[System] Failed to kill FFmpeg process for ' + fileId + ':', e.message);
        }
      }
    });
  }
  process.on('SIGINT', () => {
    killActiveFFmpegProcesses();
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    killActiveFFmpegProcesses();
    process.exit(0);
  });

  // Set up background auto-compression scheduler running every 1 hour (and initially after 10 seconds)
  setInterval(runBackgroundAutoCompression, 60 * 60 * 1000);
  setTimeout(() => {
    runBackgroundAutoCompression().catch(err => console.error('Initial auto-compression check error:', err.message));
  }, 10000);

  // Initialize watchers for all media paths
  setupWatchers();
});
