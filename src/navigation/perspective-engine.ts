import * as T from "three";
import { makeFloor } from "../indoor/architecture";
import type { Floor } from "../indoor/plan";
import { tr } from "../language";
import type { View, Overlay } from "./Scene";
import { equipmentLayer } from "./equipment";
import { eyeLevel } from "./eye";
import { interior } from "./interior";
import { release } from "./release";
import type { Hotspot } from "./underground";
import { undergroundLayer } from "./underground-layer";

const references: Record<Floor, string> = {
  B2: "parking西",
  B1: "metro",
  "1F": "bus",
  "2F": "L32F",
  "3F": "taxi42",
  "4F": "L54F",
};

// Free look changes only the camera. The route and simulated time are supplied
// by the same Live/preview controller that drives the overhead views.
export function mountPerspective(
  host: HTMLDivElement,
  view: View,
  current: Overlay,
  handlers: {
    fail: () => void;
    ready: () => void;
    turn: (turned: boolean) => void;
    select: (kind: Hotspot["kind"]) => void;
  },
) {
  const floor = view.floor as Floor;
  const below = floor === "B1" || floor === "B2";
  const ref = view.t2.points.find((point) => point.id === references[floor]);
  const origin = [ref?.x ?? 0, 0, ref?.z ?? 0];
  const compact =
    host.clientWidth < 760 || window.matchMedia("(pointer: coarse)").matches;
  const renderer = new T.WebGLRenderer({ antialias: !compact });
  const canvas = renderer.domElement;
  const scene = new T.Scene();
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0,
    ready = false,
    disposed = false;
  const cleanup: (() => void)[] = [];
  function invalidate() {
    if (!disposed && !frame) frame = requestAnimationFrame(draw);
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    for (const fn of cleanup) fn();
    release(scene);
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  }
  function lost(event: Event) {
    event.preventDefault();
    if (!disposed) handlers.fail();
  }

  let draw: FrameRequestCallback;
  try {
    canvas.tabIndex = 0;
    canvas.setAttribute(
      "aria-label",
      floor +
        tr(
          " 第一人称导航。拖动或用方向键环视，双击或按 R 回正。",
          " first-person view. Drag or use arrow keys to look around. Double tap or press R to recenter.",
        ),
    );
    host.append(canvas);
    canvas.addEventListener("webglcontextlost", lost);
    cleanup.push(() => canvas.removeEventListener("webglcontextlost", lost));
    scene.background = new T.Color(0xc7def6);
    scene.fog = new T.Fog(0xd8eafa, 90, 480);
    const light = new T.DirectionalLight(0xfff7e7, 1.86);
    light.position.set(-240, 525, 230);
    scene.add(light, new T.HemisphereLight(0xf9fcff, 0xc0d9fa, 1.69));
    scene.add(makeFloor(floor, view.t2, view.gate, [], !below));
    scene.add(interior(view));
    const equipment = equipmentLayer(scene, view);
    const underground = below
      ? undergroundLayer(host, canvas, view, scene, handlers.select, compact)
      : undefined;
    if (underground) cleanup.push(underground.dispose);
    const eye = eyeLevel(
      canvas,
      invalidate,
      floor,
      handlers.turn,
      underground?.tap,
    );
    cleanup.push(eye.dispose);
    scene.add(eye.layer);
    let width = 0,
      height = 0;
    function resize() {
      width = host.clientWidth;
      height = host.clientHeight;
      if (disposed || !width || !height) return;
      renderer.setPixelRatio(
        Math.min(
          window.devicePixelRatio,
          compact ? 1.25 : 1.6,
          Math.sqrt((compact ? 850_000 : 2_000_000) / (width * height)),
        ),
      );
      renderer.setSize(width, height);
      eye.resize(width, height);
      invalidate();
    }
    draw = () => {
      frame = 0;
      if (disposed || !width || !height) return;
      try {
        const data = {
          ...current,
          traveler:
            current.traveler ??
            current.highlighted[0] ??
            current.lines[0]?.[0] ??
            origin,
          underground: current.underground ?? {
            crowd: "normal" as const,
            clock: 0,
            paused: true,
          },
        };
        eye.align(data);
        equipment(data.equipment);
        underground?.draw(data, eye.camera, width, height, reduced.matches);
        renderer.render(scene, eye.camera);
        if (!ready && !renderer.getContext().isContextLost()) {
          ready = true;
          handlers.ready();
        }
      } catch {
        handlers.fail();
      }
    };
    eye.set(true);
    const observer = new ResizeObserver(resize);
    cleanup.push(() => observer.disconnect());
    observer.observe(host);
    resize();
    return {
      dispose,
      reset: eye.reset,
      update(data: Overlay) {
        current = data;
        invalidate();
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
