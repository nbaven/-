import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createTask, getTask } from './taskStore.js';
import { ensureDownloadDir, readMetadata, startDownload, validatePublicUrl } from './downloader.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const publicDir = path.join(rootDir, 'public');
const downloadDir = path.resolve(rootDir, process.env.DOWNLOAD_DIR || 'downloads');
const port = Number(process.env.PORT || 3000);

await ensureDownloadDir(downloadDir);

const server = http.createServer(async (request, response) => {
  try {
    if (request.method === 'GET' && request.url === '/api/health') {
      const ytdlp = process.env.YTDLP_BIN || 'yt-dlp';
      sendJson(response, 200, {
        ok: true,
        ytdlp,
        ytdlpAvailable: commandAvailable(ytdlp)
      });
      return;
    }

    if (request.method === 'POST' && request.url === '/api/metadata') {
      const body = await readJsonBody(request);
      const url = validatePublicUrl(body.url);
      const metadata = await readMetadata(url);
      sendJson(response, 200, metadata);
      return;
    }

    if (request.method === 'POST' && request.url === '/api/download') {
      const body = await readJsonBody(request);
      const url = validatePublicUrl(body.url);
      const kind = body.kind === 'thumbnail' ? 'thumbnail' : 'video';
      const task = createTask({ url, kind });
      startDownload(task, { downloadDir }).catch((error) => {
        console.error(error);
      });
      sendJson(response, 202, task);
      return;
    }

    const taskMatch = request.url.match(/^\/api\/tasks\/([0-9a-f-]+)$/);
    if (request.method === 'GET' && taskMatch) {
      const task = getTask(taskMatch[1]);
      if (!task) {
        sendJson(response, 404, { error: 'Task not found.' });
        return;
      }
      sendJson(response, 200, task);
      return;
    }

    if (request.method === 'GET' && request.url.startsWith('/files/')) {
      serveDownload(request, response);
      return;
    }

    if (request.method === 'GET') {
      serveStatic(request, response);
      return;
    }

    sendJson(response, 405, { error: 'Method not allowed.' });
  } catch (error) {
    sendJson(response, 400, { error: error.message || 'Request failed.' });
  }
});

server.listen(port, () => {
  console.log(`Downloader running at http://localhost:${port}`);
});

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8'
  });
  response.end(JSON.stringify(payload, null, 2));
}

function readJsonBody(request) {
  return new Promise((resolve, reject) => {
    let body = '';

    request.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1024 * 1024) {
        reject(new Error('Request body is too large.'));
      }
    });

    request.on('end', () => {
      if (!body) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error('Request body must be valid JSON.'));
      }
    });
  });
}

function serveStatic(request, response) {
  const url = new URL(request.url, `http://${request.headers.host}`);
  const requestedPath = url.pathname === '/' ? '/index.html' : url.pathname;
  const filePath = safeJoin(publicDir, requestedPath);

  if (!filePath) {
    response.writeHead(403);
    response.end('Forbidden');
    return;
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    response.writeHead(404);
    response.end('Not found');
    return;
  }

  response.writeHead(200, {
    'Content-Type': contentType(filePath)
  });
  fs.createReadStream(filePath).pipe(response);
}

function serveDownload(request, response) {
  const encodedName = request.url.replace('/files/', '').split('?')[0];
  const fileName = decodeURIComponent(encodedName);
  const filePath = safeJoin(downloadDir, `/${fileName}`);

  if (!filePath || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    response.writeHead(404);
    response.end('Not found');
    return;
  }

  response.writeHead(200, {
    'Content-Type': contentType(filePath),
    'Content-Disposition': `attachment; filename="${path.basename(filePath)}"`
  });
  fs.createReadStream(filePath).pipe(response);
}

function safeJoin(baseDir, requestedPath) {
  const filePath = path.normalize(path.join(baseDir, requestedPath));
  return filePath.startsWith(baseDir) ? filePath : null;
}

function contentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const types = {
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.mp4': 'video/mp4',
    '.m4a': 'audio/mp4',
    '.webm': 'video/webm'
  };
  return types[ext] || 'application/octet-stream';
}

function commandAvailable(command) {
  const result = spawnSync(command, ['--version'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore']
  });
  return result.status === 0;
}
