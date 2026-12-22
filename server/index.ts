import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import multer from 'multer';
import type {
  AmbientState,
  DeskSummary,
  MoodType,
  RoomLayout,
} from '../shared/types';
import {
  buildDailyBriefing,
  buildDailyGreeting,
  chatWithAssistant,
} from './assistant';
import {
  computeJournalStreak,
  createCapsuleItem,
  createJournalEntry,
  createMoodCheckIn,
  createMoodPin,
  createTask,
  deleteCapsuleItem,
  deleteJournalEntry,
  deleteMoodPin,
  deleteTask,
  getAmbient,
  getAppearance,
  getBootstrapState,
  getLastHardwareEvent,
  getPomodoro,
  getPublicSettings,
  getRawSettings,
  getRoom,
  listCapsuleItems,
  listJournalEntries,
  listMoodCheckIns,
  listMoodPins,
  listTasks,
  saveAmbient,
  saveAppearance,
  saveLastHardwareEvent,
  savePomodoro,
  saveRoom,
  saveSettings,
  updateCapsuleItem,
  updateJournalEntry,
  updateTask,
} from './db';
import { attachWsServer, broadcastWs, getWsClientCount } from './ws';

const PORT = Number(process.env.PORT || 3001);
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const DIST_DIR = path.resolve(process.cwd(), 'dist');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));
app.use('/uploads', express.static(UPLOADS_DIR));

const ALLOWED_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/gif',
  'image/webp',
  'image/avif',
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.png';
    const safeExt = /^\.[a-z0-9]{1,6}$/.test(ext) ? ext : '.png';
    cb(null, `pin-${Date.now()}-${crypto.randomUUID().slice(0, 6)}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_IMAGE_MIME.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only image uploads (png, jpg, gif, webp, avif) are allowed'));
    }
  },
});

function buildDeskSummary(): DeskSummary {
  const state = getBootstrapState();
  const journalStreak = computeJournalStreak();
  const latestCheckIn = state.checkIns[0] ?? null;
  const completedToday = state.tasks.filter((t) => t.completed).length;
  const totalToday = state.tasks.length;
  const characterMood: MoodType = latestCheckIn?.mood ?? 'cozy';

  return {
    greeting: buildDailyGreeting(state),
    briefing: buildDailyBriefing(state, journalStreak),
    characterMood,
    tasks: state.tasks,
    completedToday,
    totalToday,
    journalStreak,
    latestCheckIn,
    ambient: state.ambient,
    pomodoro: getPomodoro(),
    appearance: state.appearance,
    lastHardwareEvent: getLastHardwareEvent(),
  };
}

// --- Health & Bootstrap ---

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    wsClients: getWsClientCount(),
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/state', (_req, res) => {
  res.json(getBootstrapState());
});

// --- Character ---

app.get('/api/character', (_req, res) => {
  res.json(getAppearance());
});

const VALID_HAIR_STYLES = new Set(['spiky', 'bob', 'long', 'cap', 'curtains']);

app.put('/api/character', (req, res) => {
  if (!req.body || typeof req.body !== 'object') {
    res.status(400).json({ error: 'Invalid character payload' });
    return;
  }
  if (
    req.body.hairStyle !== undefined &&
    !VALID_HAIR_STYLES.has(String(req.body.hairStyle))
  ) {
    res.status(400).json({ error: 'Invalid hairStyle value' });
    return;
  }
  const updated = saveAppearance(req.body);
  broadcastWs({ type: 'state_updated', scope: 'character', payload: updated });
  res.json(updated);
});

// --- Room Layout ---

app.get('/api/room', (_req, res) => {
  res.json(getRoom());
});

app.put('/api/room', (req, res) => {
  const body = req.body as Partial<RoomLayout> | undefined;
  if (!body || !Array.isArray(body.items)) {
    res.status(400).json({ error: 'Invalid room layout payload' });
    return;
  }
  const current = getRoom();
  const next: RoomLayout = {
    width: Number(body.width) || current.width,
    height: Number(body.height) || current.height,
    floorTheme: body.floorTheme ?? current.floorTheme,
    wallTheme: body.wallTheme ?? current.wallTheme,
    items: body.items,
  };
  const updated = saveRoom(next);
  broadcastWs({ type: 'state_updated', scope: 'room', payload: updated });
  res.json(updated);
});

// --- Ambient ---

app.get('/api/ambient', (_req, res) => {
  res.json(getAmbient());
});

app.put('/api/ambient', (req, res) => {
  const body = req.body as Partial<AmbientState> | undefined;
  if (!body || typeof body !== 'object') {
    res.status(400).json({ error: 'Invalid ambient payload' });
    return;
  }
  const updated = saveAmbient(body);
  broadcastWs({ type: 'state_updated', scope: 'ambient', payload: updated });
  res.json(updated);
});

// --- Tasks ---

app.get('/api/tasks', (_req, res) => {
  res.json(listTasks());
});

app.post('/api/tasks', (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  if (!title) {
    res.status(400).json({ error: 'Task title is required' });
    return;
  }
  const created = createTask({
    title,
    priority: req.body.priority,
    timeBlock: req.body.timeBlock,
    dueDate: req.body.dueDate,
    completed: req.body.completed,
  });
  broadcastWs({ type: 'state_updated', scope: 'tasks', payload: created });
  res.status(201).json(created);
});

app.patch('/api/tasks/:id', (req, res) => {
  const updated = updateTask(req.params.id, req.body ?? {});
  if (!updated) {
    res.status(404).json({ error: 'Task not found' });
    return;
  }
  broadcastWs({ type: 'state_updated', scope: 'tasks', payload: updated });
  res.json(updated);
});

app.delete('/api/tasks/:id', (req, res) => {
  const deleted = deleteTask(req.params.id);
  if (!deleted) {
    res.status(404).json({ error: 'Task not found' });
    return;
  }
  broadcastWs({ type: 'state_updated', scope: 'tasks', payload: { deletedId: req.params.id } });
  res.json({ ok: true, id: req.params.id });
});

// --- Journal ---

app.get('/api/journal', (_req, res) => {
  res.json(listJournalEntries());
});

app.post('/api/journal', (req, res) => {
  if (!req.body || typeof req.body !== 'object') {
    res.status(400).json({ error: 'Invalid journal payload' });
    return;
  }
  const created = createJournalEntry({
    date: req.body.date,
    title: req.body.title || 'Untitled Reflection',
    content: req.body.content ?? '',
    mood: req.body.mood || 'cozy',
    energy: req.body.energy ?? 3,
    tags: Array.isArray(req.body.tags) ? req.body.tags : [],
  });
  broadcastWs({ type: 'state_updated', scope: 'journal', payload: created });
  res.status(201).json(created);
});

app.put('/api/journal/:id', (req, res) => {
  const updated = updateJournalEntry(req.params.id, req.body ?? {});
  if (!updated) {
    res.status(404).json({ error: 'Journal entry not found' });
    return;
  }
  broadcastWs({ type: 'state_updated', scope: 'journal', payload: updated });
  res.json(updated);
});

app.delete('/api/journal/:id', (req, res) => {
  const deleted = deleteJournalEntry(req.params.id);
  if (!deleted) {
    res.status(404).json({ error: 'Journal entry not found' });
    return;
  }
  broadcastWs({ type: 'state_updated', scope: 'journal', payload: { deletedId: req.params.id } });
  res.json({ ok: true, id: req.params.id });
});

// --- Mood Board ---

app.get('/api/moodboard', (_req, res) => {
  res.json(listMoodPins());
});

app.post('/api/moodboard', (req, res) => {
  if (!req.body || typeof req.body !== 'object') {
    res.status(400).json({ error: 'Invalid mood pin payload' });
    return;
  }
  const created = createMoodPin({
    kind: req.body.kind || 'quote',
    title: req.body.title || 'Untitled Pin',
    content: req.body.content ?? '',
    color: req.body.color,
    tags: Array.isArray(req.body.tags) ? req.body.tags : [],
  });
  broadcastWs({ type: 'state_updated', scope: 'moodboard', payload: created });
  res.status(201).json(created);
});

app.post(
  '/api/moodboard/upload',
  upload.fields([
    { name: 'file', maxCount: 1 },
    { name: 'image', maxCount: 1 },
  ]),
  (req, res) => {
    const files = req.files as Record<string, Express.Multer.File[]> | undefined;
    const uploaded = files?.file?.[0] ?? files?.image?.[0];
    if (!uploaded) {
      res.status(400).json({ error: 'No image file provided' });
      return;
    }
    res.status(201).json({
      url: `/uploads/${uploaded.filename}`,
      filename: uploaded.filename,
    });
  },
);

app.delete('/api/moodboard/:id', (req, res) => {
  const deleted = deleteMoodPin(req.params.id);
  if (!deleted) {
    res.status(404).json({ error: 'Mood pin not found' });
    return;
  }
  broadcastWs({
    type: 'state_updated',
    scope: 'moodboard',
    payload: { deletedId: req.params.id },
  });
  res.json({ ok: true, id: req.params.id });
});

// --- Mood Check-ins ---

app.get('/api/mood', (_req, res) => {
  res.json(listMoodCheckIns());
});

app.post('/api/mood', (req, res) => {
  if (!req.body?.mood) {
    res.status(400).json({ error: 'Mood is required' });
    return;
  }
  const created = createMoodCheckIn({
    mood: req.body.mood,
    energy: req.body.energy ?? 3,
    note: req.body.note ?? '',
  });
  broadcastWs({ type: 'state_updated', scope: 'mood', payload: created });
  res.status(201).json(created);
});

// --- Life Capsule ---

app.get('/api/capsule', (_req, res) => {
  res.json(listCapsuleItems());
});

app.post('/api/capsule', (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  if (!title) {
    res.status(400).json({ error: 'Capsule item title is required' });
    return;
  }
  const created = createCapsuleItem({
    category: req.body.category || 'reading',
    title,
    creator: req.body.creator,
    status: req.body.status || 'active',
    rating: req.body.rating,
    notes: req.body.notes ?? '',
  });
  broadcastWs({ type: 'state_updated', scope: 'capsule', payload: created });
  res.status(201).json(created);
});

app.patch('/api/capsule/:id', (req, res) => {
  const updated = updateCapsuleItem(req.params.id, req.body ?? {});
  if (!updated) {
    res.status(404).json({ error: 'Capsule item not found' });
    return;
  }
  broadcastWs({ type: 'state_updated', scope: 'capsule', payload: updated });
  res.json(updated);
});

app.delete('/api/capsule/:id', (req, res) => {
  const deleted = deleteCapsuleItem(req.params.id);
  if (!deleted) {
    res.status(404).json({ error: 'Capsule item not found' });
    return;
  }
  broadcastWs({
    type: 'state_updated',
    scope: 'capsule',
    payload: { deletedId: req.params.id },
  });
  res.json({ ok: true, id: req.params.id });
});

// --- Assistant Settings & Chat ---

app.get('/api/settings', (_req, res) => {
  res.json(getPublicSettings());
});

app.put('/api/settings', (req, res) => {
  if (!req.body || typeof req.body !== 'object') {
    res.status(400).json({ error: 'Invalid settings payload' });
    return;
  }
  const updated = saveSettings(req.body);
  res.json(updated);
});

app.post('/api/assistant/chat', async (req, res) => {
  const message =
    typeof req.body?.message === 'string'
      ? req.body.message
      : typeof req.body?.prompt === 'string'
        ? req.body.prompt
        : '';
  const state = getBootstrapState();
  const rawSettings = getRawSettings();
  const streak = computeJournalStreak();
  const result = await chatWithAssistant(message, state, rawSettings, streak);
  res.json(result);
});

// --- Desk OS Summary & Pomodoro ---

app.get('/api/desk/summary', (_req, res) => {
  res.json(buildDeskSummary());
});

app.post('/api/pomodoro', (req, res) => {
  const current = getPomodoro();
  const action = req.body?.action as string | undefined;
  let next = { ...current };

  if (action === 'toggle') {
    next = {
      ...current,
      active: !current.active,
      remainingSeconds:
        current.remainingSeconds > 0
          ? current.remainingSeconds
          : current.mode === 'focus'
            ? 25 * 60
            : 5 * 60,
    };
  } else if (action === 'reset') {
    next = {
      active: false,
      mode: current.mode,
      remainingSeconds: current.mode === 'focus' ? 25 * 60 : 5 * 60,
    };
  } else if (action === 'switch_mode') {
    const mode = current.mode === 'focus' ? 'break' : 'focus';
    next = {
      active: false,
      mode,
      remainingSeconds: mode === 'focus' ? 25 * 60 : 5 * 60,
    };
  } else {
    next = {
      active: req.body?.active !== undefined ? Boolean(req.body.active) : current.active,
      mode: req.body?.mode === 'break' || req.body?.mode === 'focus' ? req.body.mode : current.mode,
      remainingSeconds:
        typeof req.body?.remainingSeconds === 'number'
          ? Math.max(0, Math.floor(req.body.remainingSeconds))
          : current.remainingSeconds,
    };
  }

  const saved = savePomodoro(next);
  broadcastWs({ type: 'state_updated', scope: 'hardware', payload: { pomodoro: saved } });
  res.json({ pomodoro: saved, summary: buildDeskSummary() });
});

// --- Physical Hardware / GPIO / ESP32 Event Endpoint ---

const MOOD_CYCLE: MoodType[] = [
  'cozy',
  'focused',
  'energized',
  'happy',
  'reflective',
  'tired',
];

app.post('/api/hardware/event', (req, res) => {
  const action = typeof req.body?.action === 'string' ? req.body.action.trim() : '';
  const validActions = new Set([
    'complete_top_task',
    'next_task',
    'toggle_pomodoro',
    'cycle_mood',
    'toggle_lamp',
    'ping',
  ]);

  if (!validActions.has(action)) {
    res.status(400).json({
      error: `Unsupported hardware action "${action}". Expected one of: ${Array.from(validActions).join(', ')}`,
    });
    return;
  }

  let detail = '';

  if (action === 'complete_top_task') {
    const topPending = listTasks().find((t) => !t.completed);
    if (topPending) {
      updateTask(topPending.id, { completed: true });
      detail = `Completed quest: "${topPending.title}"`;
      broadcastWs({
        type: 'state_updated',
        scope: 'tasks',
        payload: { completedTaskId: topPending.id },
      });
    } else {
      detail = 'All quests already complete!';
    }
  } else if (action === 'next_task') {
    const topPending = listTasks().find((t) => !t.completed);
    detail = topPending
      ? `Next quest: "${topPending.title}"`
      : 'No remaining quests today!';
  } else if (action === 'toggle_pomodoro') {
    const current = getPomodoro();
    const next = savePomodoro({
      ...current,
      active: !current.active,
      remainingSeconds:
        current.remainingSeconds > 0
          ? current.remainingSeconds
          : current.mode === 'focus'
            ? 25 * 60
            : 5 * 60,
    });
    detail = next.active
      ? `Pomodoro ${next.mode} timer started`
      : `Pomodoro ${next.mode} timer paused`;
  } else if (action === 'cycle_mood') {
    const latest = listMoodCheckIns()[0];
    const currentIdx = latest ? MOOD_CYCLE.indexOf(latest.mood) : -1;
    const nextMood = MOOD_CYCLE[(currentIdx + 1) % MOOD_CYCLE.length];
    const entry = createMoodCheckIn({
      mood: nextMood,
      energy: latest?.energy ?? 4,
      note: 'Updated via hardware button',
    });
    detail = `Mood switched to ${nextMood}`;
    broadcastWs({ type: 'state_updated', scope: 'mood', payload: entry });
  } else if (action === 'toggle_lamp') {
    const current = getAmbient();
    const updated = saveAmbient({ lampOn: !current.lampOn });
    detail = updated.lampOn ? 'Desk lamp switched ON' : 'Desk lamp switched OFF';
    broadcastWs({ type: 'state_updated', scope: 'ambient', payload: updated });
  } else if (action === 'ping') {
    detail = 'Hardware link heartbeat OK';
  }

  const eventRecord = saveLastHardwareEvent(action);
  broadcastWs({
    type: 'state_updated',
    scope: 'hardware',
    payload: { ...eventRecord, detail },
  });

  res.json({
    ok: true,
    action: eventRecord.action,
    timestamp: eventRecord.timestamp,
    detail,
    summary: buildDeskSummary(),
  });
});

// Error handler (including multer upload errors)
app.use(
  (
    err: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    res.status(400).json({ error: err.message || 'Request error' });
  },
);

// Production / built frontend static serving with SPA fallback for / and /desk
if (fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
      next();
      return;
    }
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

const server = http.createServer(app);
attachWsServer(server);

server.listen(PORT, () => {
  console.log(
    `[sanctuary-server] Listening on http://localhost:${PORT} (WS: ws://localhost:${PORT}/ws)`,
  );
});
