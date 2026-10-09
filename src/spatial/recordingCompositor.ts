/** Keep a resized source inside the recording's original frame. */
export function fitRecordingFrame(
  sourceWidth: number,
  sourceHeight: number,
  width: number,
  height: number,
) {
  const scale = Math.min(
    width / Math.max(1, sourceWidth),
    height / Math.max(1, sourceHeight),
  );
  const fittedWidth = Math.max(1, sourceWidth) * scale;
  const fittedHeight = Math.max(1, sourceHeight) * scale;
  return {
    x: (width - fittedWidth) / 2,
    y: (height - fittedHeight) / 2,
    width: fittedWidth,
    height: fittedHeight,
  };
}

/** Bounded work, word wrapping and Unicode-safe ellipsis for user-authored captions. */
export function wrapCaption(
  text: string,
  measure: (text: string) => number,
  width: number,
  maxLines: number,
): string[] {
  if (width <= 0 || maxLines <= 0) return [];
  const normalized = text.replace(/\s+/g, " ").trim();
  const characters = Array.from(normalized).slice(0, 2000);
  const lines: string[] = [];
  let offset = 0;
  while (offset < characters.length && lines.length < maxLines) {
    let end = offset;
    while (
      end < characters.length &&
      measure(characters.slice(offset, end + 1).join("")) <= width
    )
      end++;
    if (end === offset) end++; // Always make progress, including on tiny canvases.
    if (end < characters.length && characters[end] !== " ") {
      const space = characters.slice(offset, end).lastIndexOf(" ");
      if (space > 0) end = offset + space;
    }
    let line = characters.slice(offset, end).join("").trim();
    offset = end;
    while (characters[offset] === " ") offset++;
    if (
      lines.length === maxLines - 1 &&
      (offset < characters.length ||
        normalized.length > characters.join("").length)
    ) {
      const shortened = Array.from(line);
      while (shortened.length && measure(shortened.join("") + "…") > width)
        shortened.pop();
      line = measure("…") <= width ? shortened.join("").trimEnd() + "…" : "";
    }
    if (line) lines.push(line);
  }
  return lines;
}

export function createRecordingCompositor(
  source: HTMLCanvasElement,
  getCaption: () => string,
  onError: () => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(2, source.width);
  canvas.height = Math.max(2, source.height);
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw Error("A canvas compositor is unavailable.");
  const { width, height } = canvas;
  let stopped = false;
  let raf = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  function dispose() {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(raf);
    clearInterval(timer);
    timer = undefined;
  }
  function draw() {
    const ctx = context!;
    ctx.fillStyle = "#101820";
    ctx.fillRect(0, 0, width, height);
    if (source.width && source.height) {
      const frame = fitRecordingFrame(
        source.width,
        source.height,
        width,
        height,
      );
      ctx.drawImage(source, frame.x, frame.y, frame.width, frame.height);
    }
    const fontSize = Math.max(1, Math.min(48, height * 0.043));
    const padding = Math.max(1, Math.min(width * 0.04, height * 0.03));
    const lineHeight = fontSize * 1.3;
    ctx.font = `600 ${fontSize}px system-ui, sans-serif`;
    const lines = wrapCaption(
      getCaption(),
      (text) => ctx.measureText(text).width,
      Math.max(1, width - padding * 4),
      3,
    );
    if (!lines.length) return;
    const boxHeight = lines.length * lineHeight + padding * 2;
    const top = Math.max(0, height - boxHeight - padding);
    ctx.fillStyle = "rgba(8, 16, 26, 0.84)";
    ctx.fillRect(padding, top, width - padding * 2, boxHeight);
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    lines.forEach((line, index) =>
      ctx.fillText(line, width / 2, top + padding + lineHeight * (index + 0.5)),
    );
  }
  function safeDraw() {
    if (stopped) return;
    try {
      draw();
    } catch {
      dispose();
      onError();
    }
  }
  function animate() {
    safeDraw();
    if (!stopped) raf = requestAnimationFrame(animate);
  }
  // Fail synchronously before acquiring the stream when the first draw fails.
  draw();
  raf = requestAnimationFrame(animate);
  // Hidden documents suspend RAF. A throttled timer still feeds the encoder.
  timer = setInterval(() => {
    if (document.hidden) safeDraw();
  }, 1000 / 30);
  return { canvas, dispose };
}
