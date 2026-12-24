import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export type SceneVerdict = "idle" | "safe" | "caution" | "ask" | "discard";

export const VERDICT_COLOR: Record<SceneVerdict, number> = {
  idle: 0x12b5e5,
  safe: 0x1fbf6b,
  caution: 0xffb020,
  ask: 0x8b5cf6,
  discard: 0xe5383b,
};

export interface SceneApi {
  set(state: { verdict: SceneVerdict; fraction: number | null; heat: number }): void;
  dispose(): void;
}

function noiseTexture(size: number, base: string, line: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  const img = g.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 34;
    img.data[i] += n; img.data[i + 1] += n * 0.8; img.data[i + 2] += n * 0.7;
  }
  g.putImageData(img, 0, 0);
  g.strokeStyle = line;
  g.lineWidth = 5;
  const step = size / 2;
  for (let i = 0; i <= 2; i++) {
    g.beginPath(); g.moveTo(i * step, 0); g.lineTo(i * step, size); g.stroke();
    g.beginPath(); g.moveTo(0, i * step); g.lineTo(size, i * step); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(0.35, "rgba(255,255,255,0.35)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export function createScene(canvas: HTMLCanvasElement): SceneApi | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  } catch {
    return null;
  }
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 80);
  camera.position.set(0, 2.2, 9.4);
  camera.lookAt(0, 1.5, 0);

  // lights
  const sun = new THREE.DirectionalLight(0xfff0cf, 3.2);
  sun.position.set(-5, 8, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -6; sun.shadow.camera.right = 6;
  sun.shadow.camera.top = 6; sun.shadow.camera.bottom = -6;
  sun.shadow.bias = -0.0004;
  scene.add(sun);
  const rim = new THREE.PointLight(VERDICT_COLOR.idle, 30, 14);
  rim.position.set(3.2, 2.6, 3);
  scene.add(rim);

  // terracotta tile floor
  const tex = noiseTexture(512, "#c8613a", "#8f3f22");
  tex.repeat.set(5, 5);
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(14, 64),
    new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 0.6, roughness: 0.78, metalness: 0 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // stone pedestal
  const ped = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 1.1, 0.34, 64),
    new THREE.MeshStandardMaterial({ color: 0xf1e3cf, roughness: 0.55 }),
  );
  ped.position.y = 0.17;
  ped.castShadow = ped.receiveShadow = true;
  scene.add(ped);

  // injector pen, built with lathe profiles
  const pen = new THREE.Group();
  const pearl = new THREE.MeshPhysicalMaterial({ color: 0xf8f4ec, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.12 });
  const accent = new THREE.MeshPhysicalMaterial({ color: 0x0e8f9e, roughness: 0.3, clearcoat: 1, metalness: 0.1 });
  const coral = new THREE.MeshPhysicalMaterial({ color: 0xff5a3c, roughness: 0.35, clearcoat: 0.8 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xbfe9f5, roughness: 0.05, transmission: 0.9, thickness: 0.2, ior: 1.45, transparent: true });
  const lathe = (pts: [number, number][], m: THREE.Material, y: number) => {
    const mesh = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), 48), m);
    mesh.position.y = y; mesh.castShadow = true; pen.add(mesh); return mesh;
  };
  lathe([[0.001, 0], [0.26, 0], [0.27, 0.05], [0.27, 1.25], [0.25, 1.32], [0.001, 1.32]], pearl, 0);
  lathe([[0.001, 1.32], [0.285, 1.32], [0.285, 2.15], [0.26, 2.3], [0.001, 2.3]], accent, 0);
  lathe([[0.001, 0.0], [0.275, 0.0], [0.275, 0.55], [0.001, 0.55]], glass, 0.55);
  lathe([[0.001, -0.18], [0.2, -0.18], [0.23, -0.1], [0.26, 0], [0.001, 0]], coral, 0);
  lathe([[0.001, 2.3], [0.08, 2.3], [0.08, 2.52], [0.001, 2.52]], coral, 0);
  pen.position.y = 0.52;
  pen.rotation.z = 0.05;
  scene.add(pen);

  // clock ring behind the pen
  const ring = new THREE.Group();
  ring.position.set(0, 1.85, -1.1);
  const trackMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, transparent: true, opacity: 0.45 });
  const track = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.12, 24, 128), trackMat);
  track.castShadow = true;
  ring.add(track);
  const arcMat = new THREE.MeshPhysicalMaterial({ color: VERDICT_COLOR.idle, emissive: VERDICT_COLOR.idle, emissiveIntensity: 0.18, roughness: 0.42, clearcoat: 0.25, metalness: 0 });
  let arc = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.2, 28, 128, Math.PI * 2), arcMat);
  arc.rotation.z = Math.PI / 2;
  arc.scale.x = -1;
  ring.add(arc);
  const tickMat = new THREE.MeshStandardMaterial({ color: 0xfff6e0, roughness: 0.5 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const tick = new THREE.Mesh(new THREE.BoxGeometry(0.07, i % 3 === 0 ? 0.34 : 0.2, 0.07), tickMat);
    tick.position.set(Math.sin(a) * 1.78, Math.cos(a) * 1.78, 0);
    tick.rotation.z = -a;
    ring.add(tick);
  }
  scene.add(ring);

  // clay pot (lathe) beside the pedestal
  const potPts: [number, number][] = [[0.001, 0], [0.5, 0], [0.82, 0.35], [0.9, 0.78], [0.68, 1.1], [0.52, 1.28], [0.6, 1.36], [0.54, 1.42], [0.001, 1.42]];
  const pot = new THREE.Mesh(
    new THREE.LatheGeometry(potPts.map(([r, h]) => new THREE.Vector2(r, h)), 56),
    new THREE.MeshStandardMaterial({ map: noiseTexture(256, "#b4532f", "#b4532f"), roughness: 0.9 }),
  );
  pot.position.set(3.4, 0, 0.4);
  pot.castShadow = pot.receiveShadow = true;
  scene.add(pot);

  // sun disc with glow (visual heat cue)
  const glowTex = glowTexture();
  const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffd36b, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  sunGlow.position.set(-5.2, 6.4, -4);
  sunGlow.scale.set(6, 6, 1);
  scene.add(sunGlow);
  const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(0.7, 32, 32), new THREE.MeshBasicMaterial({ color: 0xfff1b8 }));
  sunDisc.position.copy(sunGlow.position);
  scene.add(sunDisc);

  // heat haze: soft sprites rising
  const N = 46;
  const haze: THREE.Sprite[] = [];
  const hazeSeed: number[] = [];
  for (let i = 0; i < N; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffa24a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    scene.add(s);
    haze.push(s);
    hazeSeed.push(Math.random());
  }

  // state
  const target = { color: new THREE.Color(VERDICT_COLOR.idle), fraction: 1, heat: 0 };
  const cur = { color: new THREE.Color(VERDICT_COLOR.idle), fraction: 1, heat: 0 };
  let arcFraction = -1;

  const rebuildArc = (f: number) => {
    const frac = Math.max(0.001, Math.min(1, f));
    arc.geometry.dispose();
    arc.geometry = new THREE.TorusGeometry(2.15, 0.2, 28, 128, Math.PI * 2 * frac);
    arcFraction = f;
  };

  const resize = () => {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // keep the scene visible on narrow screens: pull the camera back and shift it
    camera.position.z = w / h < 0.9 ? 13.5 : 9.4;
    camera.position.x = w / h < 0.9 ? 0 : -1.4;
    camera.position.y = w / h < 0.9 ? 3.2 : 2.2;
    camera.lookAt(camera.position.x * 0.2, w / h < 0.9 ? -0.2 : 1.5, 0);
    camera.updateProjectionMatrix();
  };
  window.addEventListener("resize", resize);
  resize();

  let mx = 0, my = 0;
  const onMove = (e: PointerEvent) => {
    mx = (e.clientX / window.innerWidth - 0.5) * 2;
    my = (e.clientY / window.innerHeight - 0.5) * 2;
  };
  window.addEventListener("pointermove", onMove);

  const w0 = () => (canvas.clientWidth || window.innerWidth) / (canvas.clientHeight || window.innerHeight) < 0.9;
  const clock = new THREE.Clock();
  let raf = 0;
  let running = true;

  const frame = () => {
    if (!running) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    const tt = clock.elapsedTime;
    const k = 1 - Math.pow(0.0015, dt);
    cur.color.lerp(target.color, k);
    cur.fraction += (target.fraction - cur.fraction) * k;
    cur.heat += (target.heat - cur.heat) * k;

    arcMat.color.copy(cur.color).multiplyScalar(0.82);
    arcMat.emissive.copy(cur.color);
    rim.color.copy(cur.color);
    if (Math.abs(cur.fraction - arcFraction) > 0.003) rebuildArc(cur.fraction);

    sun.intensity = 2.4 + cur.heat * 2.4;
    sunGlow.material.opacity = 0.35 + cur.heat * 0.65;
    sunGlow.scale.setScalar(5 + cur.heat * 4);

    if (!reduce) {
      pen.rotation.y = tt * 0.45;
      pen.position.y = 0.52 + Math.sin(tt * 1.4) * 0.04;
      ring.rotation.y = Math.sin(tt * 0.3) * 0.12;
      camera.position.y += ((w0() ? 3.2 : 2.2) + -my * 0.4 - camera.position.y) * 0.04;
      ring.position.x = mx * 0.15;
    }

    for (let i = 0; i < N; i++) {
      const s = haze[i];
      const life = (tt * (0.12 + hazeSeed[i] * 0.1) + hazeSeed[i] * 7) % 1;
      s.position.set(-2.6 + hazeSeed[i] * 5.6 + Math.sin(tt + i) * 0.2, 0.2 + life * 4.2, 1 + Math.sin(i * 1.7) * 1.2);
      const sc = 0.9 + life * 1.8;
      s.scale.set(sc, sc, 1);
      s.material.opacity = cur.heat * 0.16 * Math.sin(life * Math.PI);
    }

    renderer.render(scene, camera);
    if (!reduce) raf = requestAnimationFrame(frame);
  };
  frame();

  return {
    set({ verdict, fraction, heat }) {
      target.color.setHex(VERDICT_COLOR[verdict]);
      target.fraction = fraction === null ? 1 : fraction;
      target.heat = Math.max(0, Math.min(1, heat));
      if (reduce) { cur.color.copy(target.color); cur.fraction = target.fraction; cur.heat = target.heat; frame(); }
      else if (!raf) raf = requestAnimationFrame(frame);
    },
    dispose() {
      running = false;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      renderer.dispose();
    },
  };
}
