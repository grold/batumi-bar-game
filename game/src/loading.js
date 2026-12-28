// Pure loading progress aggregator (no DOM or Three.js dependencies so Node verify tests it directly).

export const DEFAULT_LOAD_WEIGHTS = {
  layout: 0.04,
  bar_interior: 0.36,
  player: 0.09,
  npc_bartender: 0.19,
  npc_regular: 0.07,
  npc_buddy: 0.08,
  npc_jukebox: 0.08,
  npc_bouncer: 0.06,
  npc_johnson: 0.06,
  beer_flight: 0.02,
  beer_default: 0.005,
  setup: 0.04,
};

function clamp01(v) {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function createLoadingTracker(initialTasks = []) {
  const tasks = new Map();
  let maxFraction = 0;
  let activeLabel = 'Opening the doors…';
  let error = null;

  function addTask({ id, label, weight = 1 }) {
    if (!id || tasks.has(id)) return;
    const w = Number.isFinite(weight) && weight > 0 ? weight : 1;
    tasks.set(id, {
      id,
      label: label || id,
      weight: w,
      fraction: 0,
      done: false,
      loadedBytes: 0,
      totalBytes: 0,
    });
  }

  for (const task of initialTasks) addTask(task);

  function computeFraction() {
    if (tasks.size === 0) return 0;
    let totalWeight = 0;
    let weightedDone = 0;
    let allDone = true;
    for (const t of tasks.values()) {
      totalWeight += t.weight;
      weightedDone += t.weight * (t.done ? 1 : t.fraction);
      if (!t.done) allDone = false;
    }
    if (allDone) return 1;
    if (totalWeight <= 0) return 0;
    return clamp01(weightedDone / totalWeight);
  }

  function updateHighWater() {
    const next = computeFraction();
    if (next > maxFraction) maxFraction = next;
  }

  return {
    addTask,
    setProgress(id, loaded, total, lengthComputable = true, label) {
      const task = tasks.get(id);
      if (!task || task.done || error) return;
      if (label) activeLabel = String(label);
      else if (task.label) activeLabel = task.label;

      const hasTotal =
        lengthComputable !== false &&
        Number.isFinite(total) &&
        total > 0 &&
        Number.isFinite(loaded) &&
        loaded >= 0;

      if (hasTotal) {
        const nextFrac = clamp01(loaded / total);
        if (nextFrac > task.fraction) task.fraction = nextFrac;
        task.loadedBytes = Math.max(task.loadedBytes, Math.min(loaded, total));
        task.totalBytes = Math.max(task.totalBytes, total);
        updateHighWater();
      }
    },
    complete(id, nextLabel) {
      const task = tasks.get(id);
      if (task && !task.done) {
        task.fraction = 1;
        task.done = true;
        if (task.totalBytes > 0) task.loadedBytes = task.totalBytes;
        updateHighWater();
      }
      if (nextLabel && !error) {
        activeLabel = String(nextLabel);
      } else if (!error && task) {
        const remaining = [...tasks.values()].find((t) => !t.done);
        activeLabel = remaining ? remaining.label : 'Ready';
      }
    },
    setStatus(label) {
      if (label && !error) activeLabel = String(label);
    },
    fail(err) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'string' && err.trim()
            ? err.trim()
            : 'Unexpected error while loading Pinta Bar.';
      error = msg;
      activeLabel = 'Could not open Pinta Bar';
    },
    reset() {
      for (const t of tasks.values()) {
        t.fraction = 0;
        t.done = false;
        t.loadedBytes = 0;
        t.totalBytes = 0;
      }
      maxFraction = 0;
      activeLabel = 'Opening the doors…';
      error = null;
    },
    getState() {
      let completed = 0;
      let loadedBytes = 0;
      let totalBytes = 0;
      for (const t of tasks.values()) {
        if (t.done) completed += 1;
        loadedBytes += t.loadedBytes;
        totalBytes += t.totalBytes;
      }
      const totalSteps = tasks.size;
      const allDone = totalSteps > 0 && completed === totalSteps;
      const fraction = allDone && !error ? 1 : clamp01(maxFraction);
      const percent = error
        ? Math.min(99, Math.max(0, Math.floor(fraction * 100)))
        : allDone
          ? 100
          : Math.min(99, Math.max(0, Math.floor(fraction * 100)));
      return {
        percent,
        fraction,
        completed,
        totalSteps,
        label: activeLabel,
        loadedBytes,
        totalBytes,
        error,
        done: allDone && !error,
      };
    },
  };
}
