import type { Layer1LogEntry, SubsystemId } from "../types/index.js";

export type LogListener = (entry: Layer1LogEntry) => void;

export class StructuredLogger {
  private listeners: LogListener[] = [];

  onLog(fn: LogListener): () => void {
    this.listeners.push(fn);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== fn);
    };
  }

  log(entry: Omit<Layer1LogEntry, "timestamp"> & { timestamp?: Date }): void {
    const full: Layer1LogEntry = {
      ...entry,
      timestamp: entry.timestamp ?? new Date(),
    };
    for (const l of this.listeners) {
      try {
        l(full);
      } catch {
        /* ignore listener errors */
      }
    }
    const line = JSON.stringify({
      ...full,
      timestamp: full.timestamp.toISOString(),
    });
    if (full.level === "error") console.error(line);
    else if (full.level === "warn") console.warn(line);
    else console.log(line);
  }

  child(requestId: string, subsystem: SubsystemId) {
    return {
      debug: (message: string, context?: Layer1LogEntry["context"], duration = 0) =>
        this.log({ requestId, subsystemId: subsystem, level: "debug", message, context: context ?? {}, duration }),
      info: (message: string, context?: Layer1LogEntry["context"], duration = 0) =>
        this.log({ requestId, subsystemId: subsystem, level: "info", message, context: context ?? {}, duration }),
      warn: (message: string, context?: Layer1LogEntry["context"], duration = 0) =>
        this.log({ requestId, subsystemId: subsystem, level: "warn", message, context: context ?? {}, duration }),
      error: (message: string, err: unknown, context?: Layer1LogEntry["context"], duration = 0) =>
        this.log({
          requestId,
          subsystemId: subsystem,
          level: "error",
          message,
          context: context ?? {},
          duration,
          error:
            err instanceof Error
              ? {
                  type: err.name,
                  message: err.message,
                  ...(err.stack ? { stack: err.stack } : {}),
                }
              : { type: "unknown", message: String(err) },
        }),
    };
  }
}
