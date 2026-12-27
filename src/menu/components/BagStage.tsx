import { useEffect, useRef, useState, type ReactNode } from 'react';
import { logger } from '../../telemetry';
import type { Mood } from '../tracker3d/scenes';
import type { Stage } from '../tracker3d/stage';

// three.js is large, so it stays out of the menu's own bundle.
const loadStage = () => import('../tracker3d/stage');

let supported: boolean | null = null;
/** Whether to try 3D: needs WebGL 2, and respects a phone's data saver. */
export function canUse3D() {
  if (supported !== null) return supported;
  try {
    const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;
    const gl = saving ? null : document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    supported = Boolean(gl);
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    supported = false;
  }
  return supported;
}

/** Fetches the 3D code early, so it is ready when the tracker opens. */
export const preloadBagStage = () => {
  if (canUse3D()) loadStage().catch(() => undefined);
};

type Props = {
  mood: Mood;
  brand: string;
  dark: boolean;
  fed: number;
  party: number;
  /** `shown` is whether the scene had been on screen before it was lost. */
  onFail: (shown: boolean) => void;
  /** Shown until the 3D scene is ready. */
  children: ReactNode;
};

export default function BagStage({ mood, brand, dark, fed, party, onFail, children }: Props) {
  const host = useRef<HTMLSpanElement>(null);
  const stage = useRef<Stage | null>(null);
  const latest = useRef({ mood, onFail });
  latest.current = { mood, onFail };
  const [ready, setReady] = useState(0);

  useEffect(() => {
    const parent = host.current!;
    // A canvas cannot be reused once its context is released, so each stage gets its own.
    const canvas = document.createElement('canvas');
    let created: Stage | null = null;
    let cancelled = false;
    const observers: Array<{ disconnect: () => void }> = [];
    const fail = (error?: unknown) => {
      if (cancelled) return;
      logger.warn('3D order tracker unavailable', {
        module: 'menu', operation: 'tracker.stage', errorCode: error ? 'TRACKER_3D_FAILED' : 'TRACKER_3D_CONTEXT_LOST',
      });
      latest.current.onFail(stage.current !== null);
    };

    loadStage().then(({ Stage }) => {
      if (cancelled) return;
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      created = new Stage({ canvas, brand, dark, still, onLost: () => fail() });
      parent.append(canvas);
      const current = created;
      current.resize(parent.clientWidth, parent.clientHeight);
      current.setMood(latest.current.mood);
      const resizing = new ResizeObserver(() => current.resize(parent.clientWidth, parent.clientHeight));
      resizing.observe(parent);
      const visibility = new IntersectionObserver(([entry]) => (entry.isIntersecting ? current.wake() : current.sleep()));
      visibility.observe(parent);
      observers.push(resizing, visibility);
      stage.current = current;
      setReady(count => count + 1);
    }).catch(fail);

    return () => {
      cancelled = true;
      observers.forEach(observer => observer.disconnect());
      stage.current = null;
      created?.dispose();
      canvas.remove();
    };
  }, [brand, dark]);

  useEffect(() => stage.current?.setMood(mood), [mood, ready]);
  useEffect(() => { if (party) stage.current?.celebrate(); }, [party, ready > 0]);
  useEffect(() => { if (fed) stage.current?.feed(); }, [fed]);

  // Drag or hover to look around the scene. It turns back when let go.
  const drag = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const button = host.current!.closest('button')!;
    let dragged = false;
    const down = (event: PointerEvent) => { drag.current = { x: event.clientX, y: event.clientY }; dragged = false; };
    const move = (event: PointerEvent) => {
      if (drag.current) {
        const dx = event.clientX - drag.current.x;
        if (Math.abs(dx) > 8) dragged = true;
        stage.current?.look(-dx / 130, (event.clientY - drag.current.y) / 200);
      } else if (event.pointerType === 'mouse' && button.contains(event.target as Node)) {
        const box = button.getBoundingClientRect();
        stage.current?.look(-((event.clientX - box.left) / box.width - 0.5) * 0.7, ((event.clientY - box.top) / box.height - 0.5) * 0.5);
      }
    };
    const end = () => { drag.current = null; stage.current?.look(0, 0); };
    const leave = () => { if (!drag.current) end(); };
    const click = (event: MouseEvent) => {
      // Turning the scene is not a tap.
      if (dragged && event.detail > 0) { event.preventDefault(); event.stopPropagation(); }
      dragged = false;
    };
    button.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    button.addEventListener('pointerleave', leave);
    button.addEventListener('click', click, true);
    return () => {
      button.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      button.removeEventListener('pointerleave', leave);
      button.removeEventListener('click', click, true);
    };
  }, []);

  return (
    <span className="tracker-scene" data-ready={ready > 0 || undefined}>
      <span className="tracker-flat">{children}</span>
      <span className="tracker-canvas" ref={host} />
    </span>
  );
}
