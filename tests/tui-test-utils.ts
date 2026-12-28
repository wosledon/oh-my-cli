import { EventEmitter } from 'node:events';
import { stripVTControlCharacters } from 'node:util';
import type { ReactNode } from 'react';
import { render as renderInk } from 'ink';

process.env.OH_MY_CLI_LANG = 'en';

export const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 5));

export async function waitFor(predicate: () => boolean, description: string, timeoutMs = 5_000): Promise<void> {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started >= timeoutMs) {
      throw new Error(`Timed out waiting for ${description}.`);
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 10));
  }
}

export async function waitForFrame(lastFrame: () => string | undefined, expected: RegExp): Promise<void> {
  await waitFor(() => expected.test(lastFrame() ?? ''), `frame matching ${expected}`);
}

class TtyOutput extends EventEmitter {
  isTTY = true;
  chunks: string[] = [];

  constructor(
    public columns: number,
    public rows: number,
  ) {
    super();
  }

  write = (chunk: unknown, encoding?: unknown, callback?: () => void): boolean => {
    this.chunks.push(String(chunk));
    const done = typeof encoding === 'function' ? encoding : callback;
    done?.();
    return true;
  };
}

class TtyInput extends EventEmitter {
  isTTY = true;
  data: unknown = null;

  write = (data: unknown): void => {
    this.data = data;
    this.emit('readable');
    this.emit('data', data);
  };

  read = (): unknown => {
    const { data } = this;
    this.data = null;
    return data;
  };

  setEncoding(): void {}
  setRawMode(): void {}
  resume(): void {}
  pause(): void {}
  ref(): void {}
  unref(): void {}
}

export function renderTty(
  tree: ReactNode,
  {
    columns = 100,
    rows = 24,
    alternateScreen = false,
  }: {
    columns?: number;
    rows?: number;
    alternateScreen?: boolean;
  } = {},
) {
  const stdout = new TtyOutput(columns, rows);
  const stderr = new TtyOutput(columns, rows);
  const stdin = new TtyInput();
  const instance = renderInk(tree, {
    stdout: stdout as unknown as NodeJS.WritableStream,
    stderr: stderr as unknown as NodeJS.WritableStream,
    stdin: stdin as unknown as NodeJS.ReadableStream,
    interactive: true,
    alternateScreen,
    debug: false,
    exitOnCtrlC: false,
    patchConsole: false,
  });
  return {
    stdin,
    stdout,
    stderr,
    output: () => stdout.chunks.join(''),
    text: () => stripVTControlCharacters(stdout.chunks.join('')),
    resize: (nextColumns: number, nextRows: number) => {
      stdout.columns = nextColumns;
      stdout.rows = nextRows;
      stdout.emit('resize');
    },
    unmount: () => {
      stdout.isTTY = false;
      instance.unmount();
    },
    cleanup: () => instance.cleanup(),
    waitUntilExit: () => instance.waitUntilExit(),
  };
}
