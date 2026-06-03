const form = document.querySelector('#download-form');
const statusLabel = document.querySelector('#status-label');
const progressLabel = document.querySelector('#progress-label');
const progressBar = document.querySelector('#progress-bar');
const fileLink = document.querySelector('#file-link');
const logs = document.querySelector('#logs');

let pollTimer = null;

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearInterval(pollTimer);
  setStatus('Starting...', 0, []);
  fileLink.hidden = true;

  const formData = new FormData(form);
  const payload = {
    url: formData.get('url'),
    kind: formData.get('kind')
  };

  try {
    const response = await fetch('/api/download', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    const task = await response.json();

    if (!response.ok) {
      throw new Error(task.error || 'Download could not be started.');
    }

    pollTask(task.id);
    pollTimer = setInterval(() => pollTask(task.id), 1000);
  } catch (error) {
    setStatus(error.message, 0, []);
  }
});

async function pollTask(id) {
  const response = await fetch(`/api/tasks/${id}`);
  const task = await response.json();

  if (!response.ok) {
    setStatus(task.error || 'Task lookup failed.', 0, []);
    clearInterval(pollTimer);
    return;
  }

  setStatus(task.status, task.progress || 0, task.logs || []);

  if (task.status === 'complete') {
    clearInterval(pollTimer);
    fileLink.href = task.fileUrl;
    fileLink.hidden = false;
    setStatus('Complete', 100, task.logs || []);
  }

  if (task.status === 'failed') {
    clearInterval(pollTimer);
    setStatus(task.error || 'Download failed.', task.progress || 0, task.logs || []);
  }
}

function setStatus(label, progress, lines) {
  statusLabel.textContent = label;
  progressLabel.textContent = `${Math.round(progress)}%`;
  progressBar.style.width = `${Math.max(0, Math.min(100, progress))}%`;
  logs.textContent = lines.slice(-12).join('\n');
}
