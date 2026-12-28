import { useEffect, type MutableRefObject } from 'react';
import { useStdout } from 'ink';
import type { MouseAreaMetrics } from './tui-theme.js';

export function useMouseInput(
  stdin: NodeJS.ReadStream & { read: () => unknown },
  mouseRegistry: MutableRefObject<Map<string, MouseAreaMetrics>>,
  wheelScroll: MutableRefObject<((delta: number) => void) | null>,
): void {
  const { stdout } = useStdout();
  const interactive = Boolean((stdout as NodeJS.WriteStream).isTTY);
  useEffect(() => {
    if (!interactive) return;
    const readable = stdin;
    const originalRead = readable.read.bind(readable);
    let pending = '';
    const handleChunk = (chunk: unknown) => {
      if (typeof chunk !== 'string' && !Buffer.isBuffer(chunk)) return;
      pending += chunk.toString();
      const pattern = /\u001B\[<(\d+);(\d+);(\d+)([Mm])/g;
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(pending)) !== null) {
        const button = Number(match[1]);
        const x = Number(match[2]) - 1;
        const y = Number(match[3]) - 1;
        if (match[4] === 'M' && (button & 64) !== 0) {
          wheelScroll.current?.(button & 1 ? -3 : 3);
          continue;
        }
        if (match[4] !== 'M' || (button & 3) !== 0 || (button & 32) !== 0) continue;
        const areas = Array.from(mouseRegistry.current.entries());
        for (let index = areas.length - 1; index >= 0; index -= 1) {
          const [id, area] = areas[index]!;
          if (x >= area.x && x < area.x + area.width && y >= area.y && y < area.y + area.height) {
            mouseRegistry.current.delete(id);
            area.onSelect();
            mouseRegistry.current.set(id, area);
            break;
          }
        }
      }
      pending = pending.slice(pattern.lastIndex);
      if (pending.length > 64) pending = '';
    };
    readable.read = () => {
      const chunk = originalRead();
      handleChunk(chunk);
      return chunk;
    };
    return () => {
      readable.read = originalRead;
    };
  }, [stdin, interactive, mouseRegistry, wheelScroll]);
}
