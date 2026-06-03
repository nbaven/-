import crypto from 'node:crypto';

const tasks = new Map();

export function createTask(input) {
  const now = new Date().toISOString();
  const task = {
    id: crypto.randomUUID(),
    url: input.url,
    kind: input.kind,
    status: 'queued',
    progress: null,
    title: null,
    fileName: null,
    fileUrl: null,
    error: null,
    logs: [],
    createdAt: now,
    updatedAt: now
  };

  tasks.set(task.id, task);
  return task;
}

export function getTask(id) {
  return tasks.get(id) || null;
}

export function updateTask(id, patch) {
  const task = getTask(id);
  if (!task) {
    return null;
  }

  const updated = {
    ...task,
    ...patch,
    updatedAt: new Date().toISOString()
  };

  tasks.set(id, updated);
  return updated;
}

export function appendTaskLog(id, line) {
  const task = getTask(id);
  if (!task || !line.trim()) {
    return task;
  }

  const logs = [...task.logs, line.trim()].slice(-40);
  return updateTask(id, { logs });
}
