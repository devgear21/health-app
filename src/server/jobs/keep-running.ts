export type LoggedError = { name: string; message?: string; code?: string };
export type WorkerLogEntry = { level: "error"; task: string; error: LoggedError };

/** Writes one JSON line to stderr; process supervision collects it. */
export const logToStderr = (entry: WorkerLogEntry) => process.stderr.write(`${JSON.stringify({ ...entry, at: new Date().toISOString() })}\n`);

/**
 * An error message fit for the logs: email addresses, connection-string credentials and numbers (which could be reading
 * values) are blanked out, and long messages are cut short.
 */
function redact(message: string): string {
  return message
    .replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi, "$1[redacted]@")
    .replace(/[^\s@<>()"',;]+@[^\s@<>()"',;]+\.[a-z]{2,}/gi, "[email]")
    .replace(/\d+(?:\.\d+)?/g, "#")
    .slice(0, 300);
}

function loggedError(error: unknown): LoggedError {
  if (!(error instanceof Error)) return { name: "unknown" };
  const code = (error as { code?: unknown }).code;
  return { name: error.name, message: redact(error.message), ...(typeof code === "string" || typeof code === "number" ? { code: String(code) } : {}) };
}

/**
 * Runs one worker task so a failure (for example a database error) is logged and the worker carries on with its loop.
 * The error's name, code and a redacted message are logged, never health data or personal details.
 */
export async function keepRunning<T, F>(task: string, run: () => Promise<T>, onFailure: F, log: (entry: WorkerLogEntry) => void = logToStderr): Promise<T | F> {
  try {
    return await run();
  } catch (error) {
    log({ level: "error", task, error: loggedError(error) });
    return onFailure;
  }
}
