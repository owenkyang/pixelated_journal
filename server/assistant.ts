import type {
  AssistantSettings,
  BootstrapState,
  MoodType,
  TimeOfDay,
} from '../shared/types';

export function resolveTimeBucket(mode: TimeOfDay): Exclude<TimeOfDay, 'auto'> {
  if (mode !== 'auto') return mode;
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}

export function buildDailyGreeting(state: BootstrapState): string {
  const bucket = resolveTimeBucket(state.ambient.timeOfDay);
  const name = state.appearance.name || 'Friend';
  const persona = state.settings.personaName || 'Pip';

  switch (bucket) {
    case 'morning':
      return `Good morning, ${name}! ${persona} warmed up the sanctuary for a fresh start.`;
    case 'afternoon':
      return `Hey ${name}! Hope your afternoon is flowing smoothly — ${persona} is keeping watch.`;
    case 'evening':
      return `Good evening, ${name}! The desk lamp is cozy and ${persona} is ready to help wrap up.`;
    case 'night':
      return `Quiet night, ${name}. ${persona} kept the room soft and peaceful for late-night thoughts.`;
  }
}

export function buildDailyBriefing(
  state: BootstrapState,
  journalStreak: number,
): string {
  const pending = state.tasks.filter((t) => !t.completed);
  const completed = state.tasks.filter((t) => t.completed);
  const topTask = pending[0];
  const latestMood = state.checkIns[0] ?? null;
  const activeReading = state.capsule.find(
    (c) => c.status === 'active' && (c.category === 'reading' || c.category === 'listening'),
  );

  const parts: string[] = [];

  if (topTask) {
    const timeHint = topTask.timeBlock ? ` (${topTask.timeBlock})` : '';
    parts.push(
      `Next quest: "${topTask.title}"${timeHint} [${topTask.priority}]. You've cleared ${completed.length}/${state.tasks.length} quests.`,
    );
  } else if (state.tasks.length > 0) {
    parts.push(
      `All ${state.tasks.length} quests are complete! Take a victory lap or add a new intention.`,
    );
  } else {
    parts.push('Your quest log is wide open—add one small win to kick off momentum.');
  }

  if (latestMood) {
    const moodTip: Record<MoodType, string> = {
      energized: 'Energy is high—great window for your hardest creative block.',
      focused: 'Locked-in vibe! Protect a 25-minute Pomodoro sprint.',
      cozy: 'Cozy pace today—steady progress beats rushing.',
      happy: 'Bright spirits! Channel that spark into something fun.',
      reflective: 'Thoughtful mood—jot a few lines at the journal desk when ready.',
      tired: 'Low battery detected—pick one tiny step and give yourself extra breaks.',
    };
    parts.push(
      `Mood: ${latestMood.mood} (${latestMood.energy}/5). ${moodTip[latestMood.mood]}`,
    );
  }

  if (journalStreak > 0) {
    parts.push(`Journal streak: ${journalStreak} day${journalStreak === 1 ? '' : 's'} going strong.`);
  }

  if (activeReading) {
    parts.push(`On the shelf: "${activeReading.title}".`);
  }

  return parts.join(' ');
}

function generateLocalReply(
  message: string,
  state: BootstrapState,
  journalStreak: number,
): string {
  const lower = message.toLowerCase();
  const name = state.appearance.name || 'Friend';
  const persona = state.settings.personaName || 'Pip';
  const pending = state.tasks.filter((t) => !t.completed);
  const completed = state.tasks.filter((t) => t.completed);
  const topTask = pending[0];
  const latestMood = state.checkIns[0] ?? null;

  if (/(brief|summary|plan|today|schedule|overview)/.test(lower)) {
    return `${buildDailyGreeting(state)} ${buildDailyBriefing(state, journalStreak)}`;
  }

  if (/(next|priorit|focus|task|quest|todo|start|do now)/.test(lower)) {
    if (!topTask) {
      return `Every quest on your list is checked off, ${name}! Want to log a reflection in the Journal or relax with something from your Life Capsule shelf?`;
    }
    const timeNote = topTask.timeBlock ? ` scheduled around ${topTask.timeBlock}` : '';
    const secondNote = pending[1] ? ` After that, "${pending[1].title}" is waiting.` : '';
    return `Here is your clearest next step: tackle "${topTask.title}" (${topTask.priority} priority${timeNote}). Try a single 25-minute focus sprint—just starting breaks the friction.${secondNote}`;
  }

  if (/(pep|motivat|encourage|stuck|procrastin|help me|cheer)/.test(lower)) {
    const progressLine =
      completed.length > 0
        ? `You've already knocked out ${completed.length} quest${completed.length === 1 ? '' : 's'} today, so the gears are turning!`
        : 'Even the smallest first tile starts the adventure.';
    const target = topTask ? ` Shrink "${topTask.title}" down to a 5-minute opening move.` : '';
    return `${persona} believes in you, ${name}! ${progressLine}${target} No perfection needed—just gentle forward motion.`;
  }

  if (/(mood|feel|energy|tired|stress|anxious|check.?in)/.test(lower)) {
    if (!latestMood) {
      return `You haven't logged a mood check-in yet today. Visit the Cozy Bed station (or tap a mood on Desk OS) so I can tailor your pacing!`;
    }
    const energyAdvice =
      latestMood.energy <= 2
        ? 'Since energy is low, pick one gentle win, drink some water, and keep the room warm.'
        : 'Your energy looks solid—ride the wave for one focused block, then take a real breather.';
    return `Your latest check-in was "${latestMood.mood}" at ${latestMood.energy}/5 energy${latestMood.note ? ` ("${latestMood.note}")` : ''}. ${energyAdvice}`;
  }

  if (/(journal|write|reflect|prompt|diary|streak)/.test(lower)) {
    return `Your journal streak is at ${journalStreak} day${journalStreak === 1 ? '' : 's'}. Tonight's cozy prompt: "What is one small moment or detail from today that felt quietly meaningful?"`;
  }

  if (/(book|read|listen|music|watch|capsule|shelf|media)/.test(lower)) {
    const actives = state.capsule.filter((c) => c.status === 'active');
    if (actives.length === 0) {
      return `Your Life Capsule shelf has ${state.capsule.length} saved gems. Add whatever you're reading or listening to at the Bookshelf station!`;
    }
    const list = actives.map((c) => `${c.title} (${c.category})`).join(', ');
    return `Currently active in your Life Capsule: ${list}. Great companions for a break between quests.`;
  }

  if (/(weather|lamp|room|cozy|rain|night|ambient)/.test(lower)) {
    return `Right now the sanctuary is set to "${state.ambient.weather}" weather with the desk lamp ${state.ambient.lampOn ? 'glowing warm' : 'switched off'}. Head to the Window station anytime to change the vibe!`;
  }

  // Warm general companion reply grounded in live sanctuary state
  if (topTask) {
    return `${persona} heard you, ${name}! Keeping things steady in your sanctuary—you have ${pending.length} quest${pending.length === 1 ? '' : 's'} left, starting with "${topTask.title}". Ask me to "prioritize my day", "give a pep talk", or "summarize my mood" anytime.`;
  }
  return `${persona} is right here in the sanctuary with you, ${name}! All quests are done and the room feels peaceful. Let me know if you want a journal prompt, mood recap, or a fresh plan.`;
}

function buildSystemPrompt(
  state: BootstrapState,
  journalStreak: number,
): string {
  const persona = state.settings.personaName || 'Pip';
  const pending = state.tasks
    .filter((t) => !t.completed)
    .map((t) => `- [${t.priority}] ${t.title}${t.timeBlock ? ` (${t.timeBlock})` : ''}`)
    .join('\n');
  const completedCount = state.tasks.filter((t) => t.completed).length;
  const latestMood = state.checkIns[0];
  const activeCapsule = state.capsule
    .filter((c) => c.status === 'active')
    .map((c) => `${c.category}: ${c.title}`)
    .join('; ');

  return [
    `You are ${persona}, a warm, concise Pokémon-inspired cozy companion living inside ${state.appearance.name}'s Pixel Room Sanctuary & Desk OS.`,
    `Keep replies friendly, grounded, practical, and concise (2–4 sentences, ideal for a GBA dialogue box).`,
    `Current sanctuary context:`,
    `- Completed tasks today: ${completedCount}/${state.tasks.length}`,
    `- Pending tasks:\n${pending || '(none)'}`,
    `- Latest mood: ${latestMood ? `${latestMood.mood} (energy ${latestMood.energy}/5) - "${latestMood.note}"` : 'none logged'}`,
    `- Journal streak: ${journalStreak} days`,
    `- Active life capsule: ${activeCapsule || 'none'}`,
    `- Ambient: weather=${state.ambient.weather}, timeOfDay=${state.ambient.timeOfDay}, lampOn=${state.ambient.lampOn}`,
  ].join('\n');
}

export async function chatWithAssistant(
  message: string,
  state: BootstrapState,
  rawSettings: AssistantSettings,
  journalStreak: number,
): Promise<{ reply: string; providerUsed: string }> {
  const cleanMsg = message.trim();
  if (!cleanMsg) {
    return {
      reply: buildDailyBriefing(state, journalStreak),
      providerUsed: 'local',
    };
  }

  const provider = rawSettings.provider || 'local';
  const systemPrompt = buildSystemPrompt(state, journalStreak);

  try {
    if (provider === 'gemini' && rawSettings.apiKey) {
      const model = rawSettings.model?.trim() || 'gemini-2.0-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(rawSettings.apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(15_000),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: cleanMsg }] }],
          generationConfig: { maxOutputTokens: 250, temperature: 0.7 },
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (text) return { reply: text, providerUsed: `gemini:${model}` };
      }
    } else if (provider === 'openai' && rawSettings.apiKey) {
      const model = rawSettings.model?.trim() || 'gpt-4o-mini';
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${rawSettings.apiKey}`,
        },
        signal: AbortSignal.timeout(15_000),
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: cleanMsg },
          ],
          max_tokens: 250,
          temperature: 0.7,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const text = data.choices?.[0]?.message?.content?.trim();
        if (text) return { reply: text, providerUsed: `openai:${model}` };
      }
    } else if (provider === 'ollama') {
      const base = (rawSettings.ollamaUrl?.trim() || 'http://localhost:11434').replace(/\/$/, '');
      const model = rawSettings.model?.trim() || 'llama3.2';
      const res = await fetch(`${base}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(15_000),
        body: JSON.stringify({
          model,
          stream: false,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: cleanMsg },
          ],
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { message?: { content?: string } };
        const text = data.message?.content?.trim();
        if (text) return { reply: text, providerUsed: `ollama:${model}` };
      }
    }
  } catch {
    // Gracefully fall back to local offline companion engine
    return {
      reply: generateLocalReply(cleanMsg, state, journalStreak),
      providerUsed: 'local (fallback)',
    };
  }

  return {
    reply: generateLocalReply(cleanMsg, state, journalStreak),
    providerUsed: provider === 'local' ? 'local' : 'local (fallback)',
  };
}
