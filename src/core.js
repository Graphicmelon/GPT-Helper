export function currentId(path) { return path.match(/\/(?:c)\/([a-zA-Z0-9-]+)(?:\/|$)/)?.[1] || null; }

const DELETE_GAP_MS = 700;

export function createCountdown(animationMs) {
  let previous = Infinity;
  let budget = Infinity;
  let lastRemaining;
  return (remaining, averageRequestMs, sinceSuccessMs) => {
    if (!remaining) return '';
    const interval = averageRequestMs + animationMs + DELETE_GAP_MS;
    // If requests slow down, spread the displayed time over the remaining rows.
    if (remaining !== lastRemaining) {
      budget = Math.min(previous, remaining * interval);
      lastRemaining = remaining;
    }
    const progress = Math.min(1, sinceSuccessMs / interval);
    previous = Math.min(previous, budget * (1 - progress / remaining));
    if (previous <= 0) return '';
    const seconds = Math.ceil(previous / 1000);
    const pad = n => String(n).padStart(2, '0');
    const minutes = Math.floor(seconds / 60);
    const prefix = minutes < 60 ? minutes : `${Math.floor(minutes / 60)}:${pad(minutes % 60)}`;
    return `${prefix}:${pad(seconds % 60)}`;
  };
}

export async function deleteSequential(ids, remove, { signal, onResult = () => {}, pause = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  const unique = [...new Set(ids)], results = [];
  for (const id of unique) {
    if (signal?.aborted) break;
    try {
      await remove(id, signal);
      const result = { id, ok: true }; results.push(result); onResult(result);
    } catch (e) {
      // A transport failure can occur after the server accepted deletion. Never retry blindly.
      const result = { id, ok: false, error: e.message }; results.push(result); onResult(result); break;
    }
    if (results.length < unique.length && !signal?.aborted) await pause(DELETE_GAP_MS);
  }
  return { results, remaining: unique.filter(id => !results.some(r => r.id === id && r.ok)) };
}
