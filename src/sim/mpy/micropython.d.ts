// Types for the MicroPython WebAssembly port (PyScript variant), as far as
// Vizio uses it. The package ships no declarations. The build has no
// asyncify: every call runs to completion on the calling thread, and
// `time.sleep` busy-waits, so a program blocks its thread until it ends.

declare module "@micropython/micropython-webassembly-pyscript/micropython.mjs" {
  export interface MicroPythonFS {
    mkdir(path: string): void;
    writeFile(path: string, data: string | Uint8Array): void;
  }
  export interface PyProxyClass {
    /** Converts a Python list, tuple, dict or buffer proxy to a plain JS value; anything else is returned as is. */
    toJs(value: unknown): unknown;
  }
  export interface MicroPython {
    _module: { _mp_sched_keyboard_interrupt?: () => void } & Record<string, unknown>;
    PyProxy: PyProxyClass;
    FS: MicroPythonFS;
    globals: { get(key: string): unknown; set(key: string, value: unknown): void; delete(key: string): void };
    registerJsModule(name: string, module: object): void;
    pyimport(name: string): unknown;
    runPython(code: string): unknown;
    runPythonAsync(code: string): Promise<unknown>;
    replInit(): void;
    replProcessChar(chr: number): number;
    replProcessCharWithAsyncify(chr: number): Promise<number>;
  }
  export interface LoadOptions {
    url?: string;
    /** With `linebuffer: false`, one call per byte. */
    stdout?: (data: string | Uint8Array) => void;
    stderr?: (data: string | Uint8Array) => void;
    stdin?: () => number | null;
    linebuffer?: boolean;
    heapsize?: number;
    pystack?: number;
  }
  export function loadMicroPython(options?: LoadOptions): Promise<MicroPython>;
}
