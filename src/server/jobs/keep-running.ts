export type WorkerLogEntry = { level: "error"; task: string; error: string };

/** Writes one JSON line to stderr; process supervision collects it. */
export const logToStderr = (entry: WorkerLogEntry) => process.stderr.write(`${JSON.stringify({ ...entry, at: new Date().toISOString() })}\n`);

/**
 * Runs one worker task so a failure (for example a database error) is logged and the worker carries on with its loop.
 * Only the error's name is logged: messages can carry recipient addresses or connection secrets.
 */
export async function keepRunning<T, F>(task: string, run: () => Promise<T>, onFailure: F, log: (entry: WorkerLogEntry) => void = logToStderr): Promise<T | F> {
  try {
    return await run();
  } catch (error) {
    log({ level: "error", task, error: error instanceof Error ? error.name : "unknown" });
    return onFailure;
  }
}
