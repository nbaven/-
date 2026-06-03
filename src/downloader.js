import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { appendTaskLog, updateTask } from './taskStore.js';

const SUPPORTED_HOSTS = [
  'youtube.com',
  'youtu.be',
  'tiktok.com',
  'instagram.com',
  'x.com',
  'twitter.com',
  'facebook.com',
  'fb.watch',
  'vimeo.com',
  'reddit.com'
];

export function validatePublicUrl(value) {
  let parsed;

  try {
    parsed = new URL(value);
  } catch {
    throw new Error('Please enter a valid URL.');
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Only HTTP and HTTPS URLs are supported.');
  }

  const allowedHosts = process.env.ALLOWED_HOSTS
    ? process.env.ALLOWED_HOSTS.split(',').map((host) => host.trim()).filter(Boolean)
    : SUPPORTED_HOSTS;

  const host = parsed.hostname.replace(/^www\./, '');
  const isAllowed = allowedHosts.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));

  if (!isAllowed) {
    throw new Error(`This host is not in the allow list. Set ALLOWED_HOSTS to customize supported sites.`);
  }

  return parsed.toString();
}

export async function ensureDownloadDir(downloadDir) {
  await fs.mkdir(downloadDir, { recursive: true });
}

export function readMetadata(url, options = {}) {
  const ytdlp = options.ytdlp || process.env.YTDLP_BIN || 'yt-dlp';

  return new Promise((resolve, reject) => {
    const child = spawn(ytdlp, ['--dump-json', '--no-playlist', url], {
      stdio: ['ignore', 'pipe', 'pipe']
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('error', (error) => {
      reject(new Error(formatYtdlpError(error)));
    });

    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(stderr.trim() || `yt-dlp exited with code ${code}`));
        return;
      }

      try {
        const data = JSON.parse(stdout);
        resolve({
          title: data.title || null,
          uploader: data.uploader || data.channel || null,
          duration: data.duration || null,
          thumbnail: data.thumbnail || null,
          webpageUrl: data.webpage_url || url
        });
      } catch {
        reject(new Error('yt-dlp returned metadata that could not be parsed.'));
      }
    });
  });
}

export async function startDownload(task, options = {}) {
  const downloadDir = options.downloadDir;
  const ytdlp = options.ytdlp || process.env.YTDLP_BIN || 'yt-dlp';
  await ensureDownloadDir(downloadDir);

  const outputTemplate = path.join(downloadDir, `${task.id}.%(ext)s`);
  const args = buildYtdlpArgs(task, outputTemplate);

  updateTask(task.id, { status: 'running' });

  const child = spawn(ytdlp, args, {
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let processErrored = false;

  child.stdout.on('data', (chunk) => {
    handleYtdlpOutput(task.id, chunk.toString());
  });

  child.stderr.on('data', (chunk) => {
    handleYtdlpOutput(task.id, chunk.toString());
  });

  child.on('error', (error) => {
    processErrored = true;
    updateTask(task.id, {
      status: 'failed',
      error: formatYtdlpError(error)
    });
  });

  child.on('close', async (code) => {
    if (processErrored) {
      return;
    }

    if (code !== 0) {
      updateTask(task.id, {
        status: 'failed',
        error: `yt-dlp exited with code ${code}. Check task logs for details.`
      });
      return;
    }

    const fileName = await findDownloadedFile(downloadDir, task.id);

    if (!fileName) {
      updateTask(task.id, {
        status: 'failed',
        error: 'Download finished, but no output file was found.'
      });
      return;
    }

    updateTask(task.id, {
      status: 'complete',
      progress: 100,
      fileName,
      fileUrl: `/files/${encodeURIComponent(fileName)}`
    });
  });
}

function buildYtdlpArgs(task, outputTemplate) {
  const baseArgs = [
    '--no-playlist',
    '--restrict-filenames',
    '--newline',
    '-o',
    outputTemplate
  ];

  if (task.kind === 'thumbnail') {
    return [
      ...baseArgs,
      '--skip-download',
      '--write-thumbnail',
      '--convert-thumbnails',
      'jpg',
      task.url
    ];
  }

  return [
    ...baseArgs,
    '-f',
    'bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/best',
    '--merge-output-format',
    'mp4',
    task.url
  ];
}

function handleYtdlpOutput(taskId, output) {
  for (const line of output.split(/\r?\n/)) {
    appendTaskLog(taskId, line);

    const progressMatch = line.match(/\[download\]\s+(\d+(?:\.\d+)?)%/);
    if (progressMatch) {
      updateTask(taskId, {
        progress: Number(progressMatch[1])
      });
    }

    const destinationMatch = line.match(/\[download\] Destination: (.+)$/);
    if (destinationMatch) {
      updateTask(taskId, {
        fileName: path.basename(destinationMatch[1])
      });
    }
  }
}

async function findDownloadedFile(downloadDir, taskId) {
  const files = await fs.readdir(downloadDir);
  return files.find((file) => file.startsWith(`${taskId}.`)) || null;
}

function formatYtdlpError(error) {
  if (error.code === 'ENOENT') {
    return 'yt-dlp is not installed or not on PATH. Install it with: python3 -m pip install -U yt-dlp';
  }

  return `Could not run yt-dlp: ${error.message}`;
}
