// The real board's serial output as lines for the screen. Bytes arrive in
// chunks that end anywhere, so the last line stays open until its line ending
// comes. Pure, so the cap and the line handling are tested without a port.

/** Lines kept: older ones scroll away, as in any serial monitor. */
export const LOG_MAX_LINES = 2000;
/** A line with no ending is broken here, so a board that never sends one cannot grow a line without end. */
export const LOG_MAX_LINE = 2000;

export type SerialLog = {
  /** Finished lines, oldest first. */
  lines: string[];
  /** The line still arriving. */
  open: string;
  /** How many old lines have scrolled away. */
  dropped: number;
};

export const EMPTY_LOG: SerialLog = { lines: [], open: "", dropped: 0 };

// Everything a terminal would act on is dropped, since this is a plain log:
// control characters other than tab, and the bidirectional overrides that
// could make a line read as something it is not.
const UNSHOWN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f‪-‮⁦-⁩]/g;

/** The log after `chunk` arrives. Line endings may be \n, \r\n or \r, and may be split across chunks. */
export function appendLog(log: SerialLog, chunk: string): SerialLog {
  if (!chunk) return log;
  const lines = [...log.lines];
  let open = log.open;
  // A \r\n split across two chunks: the \r already ended the line.
  const text = log.open === "" && log.lines.length > 0 && chunk.startsWith("\n") && pendingCr.has(log) ? chunk.slice(1) : chunk;
  const parts = text.split(/\r\n|\n|\r/);
  for (let i = 0; i < parts.length; i++) {
    open += parts[i].replace(UNSHOWN, "");
    while (open.length > LOG_MAX_LINE) {
      lines.push(open.slice(0, LOG_MAX_LINE));
      open = open.slice(LOG_MAX_LINE);
    }
    if (i < parts.length - 1) {
      lines.push(open);
      open = "";
    }
  }
  const over = Math.max(0, lines.length - LOG_MAX_LINES);
  const next: SerialLog = { lines: over ? lines.slice(over) : lines, open, dropped: log.dropped + over };
  if (text.endsWith("\r")) pendingCr.add(next);
  return next;
}

// Logs whose last chunk ended in a bare \r: a \n that opens the next chunk belongs to it.
const pendingCr = new WeakSet<SerialLog>();
