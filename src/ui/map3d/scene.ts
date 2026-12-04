// The three.js scene of the 3D map: shaded terrain, streets, water, the second wave (hatching and particles), pins and overlays.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { PUDDLE_M } from "@/model/water";
import type { District, Pump, Report } from "@/model/types";
import type { FloodPolygons } from "./inputs";
import { SceneGeo } from "./scene-geo";
import { NIGHT, type LayerState } from "./types";

const PARTICLES = 1400;
const WATER_FADE = 0.9;
const SECOND_WAVE_WATER = 0.55;

const hex = (css: string) => new THREE.Color(css);

/** What the scene needs once, when it starts. */
export interface SceneSetup {
  container: HTMLElement;
  geo: SceneGeo;
  river: Uint8Array;
  /** The streets canvas, or null when no tile loaded. */
  streets: HTMLCanvasElement | null;
  pumps: Pump[];
  places: { lat: number; lon: number; market: boolean }[];
  /** Press-flooded places and blind basins, with whether the model wets them. */
  press: { lat: number; lon: number; wet: boolean }[];
  basins: { lat: number; lon: number; wet: boolean }[];
  unosat: FloodPolygons;
  districts: District[];
  reduceMotion: boolean;
}

export interface SceneStats {
  /** Cells drawn as water (2 cm or more, not river) on the shown day. */
  waterCells: number;
  /** Cells with mosquito hatching drawn on the shown day. */
  hatchCells: number;
  particles: number;
}

const GROUND_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const GROUND_FRAGMENT = /* glsl */ `
uniform sampler2D relief;
uniform sampler2D streets;
uniform sampler2D mosquito;
uniform float streetsOn;
uniform float secondWave;
uniform float cells;
varying vec2 vUv;
void main() {
  vec3 base = texture2D(relief, vUv).rgb;
  vec3 street = texture2D(streets, vUv).rgb * streetsOn;
  vec3 color = 1.0 - (1.0 - base) * (1.0 - street);
  float v = texture2D(mosquito, vec2(vUv.x, 1.0 - vUv.y)).r;
  float stripes = step(0.5, fract((vUv.x + vUv.y) * cells * 0.35));
  float hatch = secondWave * smoothstep(0.08, 0.6, v) * stripes * 0.75;
  color = mix(color, vec3(1.0, 0.239, 0.553), hatch);
  gl_FragColor = vec4(color, 1.0);
}`;

const WATER_FRAGMENT = /* glsl */ `
uniform sampler2D depthTex;
uniform float fade;
varying vec2 vUv;
void main() {
  float d = texture2D(depthTex, vec2(vUv.x, 1.0 - vUv.y)).r;
  if (d < 0.02) discard;
  vec3 shallow = vec3(0.122, 0.62, 1.0);
  vec3 deep = vec3(0.322, 0.922, 1.0);
  vec3 color = mix(shallow, deep, clamp(d / 0.5, 0.0, 1.0));
  float alpha = min(0.62, 0.22 + d / 0.6) * fade;
  gl_FragColor = vec4(color, alpha);
}`;

const PARTICLE_VERTEX = /* glsl */ `
attribute float phase;
uniform float time;
uniform float rise;
uniform float size;
varying float life;
void main() {
  float t = fract(time * 0.12 + phase);
  life = sin(t * 3.14159);
  vec3 p = position;
  p.y += t * rise;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = size * (300.0 / -mv.z);
  gl_Position = projectionMatrix * mv;
}`;

const PARTICLE_FRAGMENT = /* glsl */ `
varying float life;
uniform vec3 tint;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  if (dot(c, c) > 0.25) discard;
  gl_FragColor = vec4(tint, life * 0.9);
}`;

export class MapScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly geo: SceneGeo;
  private readonly cells: number;
  private readonly river: Uint8Array;
  private readonly ground: THREE.Mesh;
  private readonly groundUniforms: Record<string, THREE.IUniform>;
  private readonly waterUniforms: Record<string, THREE.IUniform>;
  private readonly depthTexture: THREE.DataTexture;
  private readonly mosquitoTexture: THREE.DataTexture;
  private readonly particles: THREE.Points;
  private readonly particleUniforms: Record<string, THREE.IUniform>;
  private readonly particleCount: number;
  private readonly groups: Record<keyof LayerState | "pins" | "radar", THREE.Group>;
  private readonly resizer: ResizeObserver;
  private frame = 0;
  private lastDraw = 0;
  private disposed = false;
  private secondWave = false;
  private radarMesh: THREE.Mesh | null = null;
  stats: SceneStats = { waterCells: 0, hatchCells: 0, particles: 0 };

  constructor(private readonly setup: SceneSetup) {
    const { container, geo } = setup;
    this.geo = geo;
    this.river = setup.river;
    this.cells = geo.columns * geo.rows;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(NIGHT.background, 1);
    this.renderer.localClippingEnabled = true;
    this.renderer.domElement.setAttribute("data-testid", "scene-canvas");
    container.appendChild(this.renderer.domElement);
    this.camera = new THREE.PerspectiveCamera(45, 1, 10, geo.width * 6);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.minDistance = geo.width * 0.04;
    this.controls.maxDistance = geo.width * 2.2;
    this.controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    this.setStartingView();
    this.controls.saveState();

    // ---- ground: terrain mesh with the baked relief, the streets and the hatching
    const geometry = new THREE.PlaneGeometry(geo.width, geo.depth, geo.columns - 1, geo.rows - 1);
    geometry.rotateX(-Math.PI / 2);
    const position = geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < position.count; i++) position.setY(i, geo.height[i]);
    geometry.computeVertexNormals();
    const reliefTexture = new THREE.CanvasTexture(bakeRelief(geo));
    reliefTexture.colorSpace = THREE.NoColorSpace;
    const streetsTexture = setup.streets ? new THREE.CanvasTexture(setup.streets) : new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    streetsTexture.colorSpace = THREE.NoColorSpace;
    streetsTexture.needsUpdate = true;
    this.mosquitoTexture = floatTexture(geo.columns, geo.rows);
    this.groundUniforms = {
      relief: { value: reliefTexture },
      streets: { value: streetsTexture },
      mosquito: { value: this.mosquitoTexture },
      streetsOn: { value: setup.streets ? 1 : 0 },
      secondWave: { value: 0 },
      cells: { value: geo.columns },
    };
    this.ground = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ uniforms: this.groundUniforms, vertexShader: GROUND_VERTEX, fragmentShader: GROUND_FRAGMENT }));
    this.scene.add(this.ground);

    // ---- water: the same surface a little above, additive, only where the shader finds 2 cm or more
    this.depthTexture = floatTexture(geo.columns, geo.rows);
    this.waterUniforms = { depthTex: { value: this.depthTexture }, fade: { value: WATER_FADE } };
    const water = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: this.waterUniforms,
        vertexShader: GROUND_VERTEX,
        fragmentShader: WATER_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    water.position.y = 0.4;
    water.renderOrder = 2;
    this.scene.add(water);

    // ---- particles that rise where mosquitoes hatch
    this.particleCount = setup.reduceMotion ? Math.round(PARTICLES * 0.3) : PARTICLES;
    const particleGeometry = new THREE.BufferGeometry();
    particleGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.particleCount * 3), 3));
    const phases = new Float32Array(this.particleCount);
    for (let i = 0; i < phases.length; i++) phases[i] = (i * 0.61803398875) % 1;
    particleGeometry.setAttribute("phase", new THREE.BufferAttribute(phases, 1));
    this.particleUniforms = { time: { value: 0 }, rise: { value: geo.width * 0.02 }, size: { value: 3.2 }, tint: { value: hex(NIGHT.mosquito) } };
    this.particles = new THREE.Points(
      particleGeometry,
      new THREE.ShaderMaterial({
        uniforms: this.particleUniforms,
        vertexShader: PARTICLE_VERTEX,
        fragmentShader: PARTICLE_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.particles.frustumCulled = false;
    this.particles.visible = false;
    this.scene.add(this.particles);

    // ---- overlays
    const names = ["streets", "zones", "pumps", "flooding", "radar", "dengue", "places", "pins"] as const;
    this.groups = Object.fromEntries(names.map((n) => [n, new THREE.Group()])) as MapScene["groups"];
    for (const g of Object.values(this.groups)) this.scene.add(g);
    this.buildZones();
    this.buildPumps(setup.pumps);
    this.buildFlooding();
    this.buildPlaces();
    this.buildDengue();

    this.resizer = new ResizeObserver(() => this.resize());
    this.resizer.observe(container);
    this.resize();
    this.loop = this.loop.bind(this);
    this.frame = requestAnimationFrame(this.loop);
  }

  private setStartingView(): void {
    const { width } = this.geo;
    this.camera.position.set(0, width * 0.32, width * 0.42);
    this.controls.target.set(0, 0, width * 0.02);
    this.camera.lookAt(this.controls.target);
  }

  resetView(): void {
    this.controls.reset();
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.setup.container;
    if (w === 0 || h === 0) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- the day
  /** Shows a day: the end-of-day depth, and the mosquito value of each cell (0 to 1 and more). */
  setDay(depth: Float32Array, mosquito: Float32Array, secondWave: boolean): void {
    const dData = this.depthTexture.image.data as unknown as Float32Array;
    let water = 0;
    for (let q = 0; q < this.cells; q++) {
      const v = this.river[q] === 1 ? 0 : depth[q];
      dData[q] = v;
      if (v >= PUDDLE_M) water++;
    }
    this.depthTexture.needsUpdate = true;
    const mData = this.mosquitoTexture.image.data as unknown as Float32Array;
    const candidates: number[] = [];
    let hatch = 0;
    for (let q = 0; q < this.cells; q++) {
      const v = secondWave && this.river[q] === 0 ? mosquito[q] : 0;
      mData[q] = v;
      if (v > 0.3) candidates.push(q);
      if (v > 0.08) hatch++;
    }
    this.mosquitoTexture.needsUpdate = true;
    this.secondWave = secondWave;
    this.groundUniforms.secondWave.value = secondWave ? 1 : 0;
    this.waterUniforms.fade.value = WATER_FADE * (secondWave ? SECOND_WAVE_WATER : 1);
    this.placeParticles(candidates, mData);
    this.stats = { waterCells: water, hatchCells: secondWave ? hatch : 0, particles: this.particles.visible ? this.particleCount : 0 };
  }

  private placeParticles(candidates: number[], values: Float32Array): void {
    const show = this.secondWave && candidates.length > 0;
    this.particles.visible = show;
    if (!show) return;
    const { geo } = this;
    const attribute = this.particles.geometry.attributes.position as THREE.BufferAttribute;
    // weighted by the cell's value, with a fixed sequence so the same day always looks the same
    let total = 0;
    for (const q of candidates) total += values[q];
    let seed = 12345;
    const next = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const cellW = geo.width / geo.columns;
    const cellD = geo.depth / geo.rows;
    for (let i = 0; i < this.particleCount; i++) {
      let pick = next() * total;
      let q = candidates[candidates.length - 1];
      for (const c of candidates) {
        pick -= values[c];
        if (pick <= 0) {
          q = c;
          break;
        }
      }
      const col = q % geo.columns;
      const row = Math.floor(q / geo.columns);
      const x = (col + next()) * cellW - geo.width / 2;
      const z = (row + next()) * cellD - geo.depth / 2;
      attribute.setXYZ(i, x, geo.heightAt(x, z) + 1, z);
    }
    attribute.needsUpdate = true;
  }

  // ---------------------------------------------------------------- layers
  setLayers(layers: LayerState, showPins: boolean): void {
    this.groundUniforms.streetsOn.value = layers.streets && this.setup.streets ? 1 : 0;
    this.groups.zones.visible = layers.zones;
    this.groups.pumps.visible = layers.pumps;
    this.groups.flooding.visible = layers.flooding;
    this.groups.radar.visible = layers.radar;
    this.groups.dengue.visible = layers.dengue;
    this.groups.places.visible = layers.places || layers.flooding;
    this.groups.pins.visible = showPins;
  }

  /** Reads of the layer state for the tests: what is visible now. */
  visibleLayers(): string[] {
    return Object.entries(this.groups).filter(([, g]) => g.visible).map(([n]) => n);
  }

  private drape(points: { lat: number; lon: number }[], lift: number): number[] {
    const out: number[] = [];
    for (const p of points) {
      const w = this.geo.onGround(p.lat, p.lon, lift);
      out.push(w.x, w.y, w.z);
    }
    return out;
  }

  private line(coords: number[], color: string, opacity = 1, dashed = false, closed = false): THREE.Line {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(coords, 3));
    const material = dashed
      ? new THREE.LineDashedMaterial({ color, transparent: true, opacity, dashSize: this.geo.width * 0.01, gapSize: this.geo.width * 0.006 })
      : new THREE.LineBasicMaterial({ color, transparent: true, opacity });
    const line = closed ? new THREE.LineLoop(geometry, material) : new THREE.Line(geometry, material);
    if (dashed) line.computeLineDistances();
    return line;
  }

  private buildZones(): void {
    const { geo } = this;
    const step = 17;
    const samples = 48;
    const points = (fixed: "col" | "row", at: number) => {
      const out: { lat: number; lon: number }[] = [];
      const t = geo.terrain;
      for (let i = 0; i <= samples; i++) {
        const f = i / samples;
        if (fixed === "col") out.push({ lon: t.west + (at / t.columns) * (t.east - t.west), lat: t.north - f * (t.north - t.south) });
        else out.push({ lat: t.north - (at / t.rows) * (t.north - t.south), lon: t.west + f * (t.east - t.west) });
      }
      return out;
    };
    for (let c = 0; c <= geo.columns; c += step) this.groups.zones.add(this.line(this.drape(points("col", c), 2), "#5a7690", 0.8));
    for (let r = 0; r <= geo.rows; r += step) this.groups.zones.add(this.line(this.drape(points("row", r), 2), "#5a7690", 0.8));
    this.groups.zones.add(this.line(this.drape(points("col", geo.columns), 2), "#5a7690", 0.8));
    this.groups.zones.add(this.line(this.drape(points("row", geo.rows), 2), "#5a7690", 0.8));
  }

  private buildPumps(pumps: Pump[]): void {
    const geometry = new THREE.CylinderGeometry(7, 7, 28, 12);
    const material = new THREE.MeshBasicMaterial({ color: NIGHT.pump });
    for (const pump of pumps) {
      if (this.geo.cellOf(pump.lat, pump.lon) < 0) continue;
      const mesh = new THREE.Mesh(geometry, material);
      const p = this.geo.onGround(pump.lat, pump.lon, 14);
      mesh.position.set(p.x, p.y, p.z);
      this.groups.pumps.add(mesh);
    }
  }

  private diamonds(group: THREE.Group, list: { lat: number; lon: number }[], colorOf: (i: number) => string, size: number): void {
    const geometry = new THREE.OctahedronGeometry(size, 0);
    list.forEach((item, i) => {
      if (this.geo.cellOf(item.lat, item.lon) < 0) return;
      const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: colorOf(i) }));
      const p = this.geo.onGround(item.lat, item.lon, size + 6);
      mesh.position.set(p.x, p.y, p.z);
      group.add(mesh);
    });
  }

  private buildFlooding(): void {
    const { setup } = this;
    // the reported flood extent (UNOSAT) as thin outlines
    for (const feature of setup.unosat.features) {
      const g = feature.geometry;
      const polygons = (g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : []) as number[][][][];
      for (const polygon of polygons) {
        const ring = polygon[0];
        if (!ring || ring.length < 3) continue;
        this.groups.flooding.add(this.line(this.drape(ring.map(([lon, lat]) => ({ lat, lon })), 3), "#6fd0ff", 0.55, false, true));
      }
    }
    this.diamonds(this.groups.flooding, setup.press, (i) => (setup.press[i].wet ? NIGHT.basinWet : NIGHT.press), 13);
    this.diamonds(this.groups.flooding, setup.basins, (i) => (setup.basins[i].wet ? NIGHT.basinWet : "#7a8ea3"), 9);
  }

  private buildPlaces(): void {
    const geometry = new THREE.SphereGeometry(5, 8, 6);
    const amber = new THREE.MeshBasicMaterial({ color: NIGHT.press });
    const white = new THREE.MeshBasicMaterial({ color: NIGHT.text });
    for (const place of this.setup.places) {
      if (this.geo.cellOf(place.lat, place.lon) < 0) continue;
      const mesh = new THREE.Mesh(geometry, place.market ? amber : white);
      const p = this.geo.onGround(place.lat, place.lon, 6);
      mesh.position.set(p.x, p.y, p.z);
      this.groups.places.add(mesh);
    }
  }

  private buildDengue(): void {
    const { districts } = this.setup;
    const rates = districts.map((d) => d.ratePer100k);
    const lo = Math.min(...rates);
    const hi = Math.max(...rates);
    const t = this.geo.terrain;
    // the fill is cut at the block's edges
    const clip = [
      new THREE.Plane(new THREE.Vector3(1, 0, 0), this.geo.width / 2),
      new THREE.Plane(new THREE.Vector3(-1, 0, 0), this.geo.width / 2),
      new THREE.Plane(new THREE.Vector3(0, 0, 1), this.geo.depth / 2),
      new THREE.Plane(new THREE.Vector3(0, 0, -1), this.geo.depth / 2),
    ];
    const level = this.geo.height.reduce((m, v) => Math.max(m, v), 0) + 4;
    for (const district of districts) {
      // alpha from 0.04 to 0.18, linear in the rate across the districts
      const alpha = 0.04 + (hi > lo ? (district.ratePer100k - lo) / (hi - lo) : 0) * 0.14;
      for (const polygon of district.polygons) {
        const ring = polygon[0];
        if (!ring || ring.length < 3) continue;
        const toXZ = ([lon, lat]: number[]) => {
          const p = this.geo.toWorld(lat, lon);
          return new THREE.Vector2(p.x, -p.z);
        };
        const shape = new THREE.Shape(ring.map(toXZ));
        const geometry = new THREE.ShapeGeometry(shape);
        geometry.rotateX(-Math.PI / 2);
        const mesh = new THREE.Mesh(
          geometry,
          new THREE.MeshBasicMaterial({ color: "#dc1e3c", transparent: true, opacity: alpha, depthWrite: false, side: THREE.DoubleSide, clippingPlanes: clip }),
        );
        mesh.position.y = level;
        this.groups.dengue.add(mesh);
        const border = this.line(ring.flatMap(([lon, lat]) => { const p = this.geo.toWorld(lat, lon); return [p.x, level, p.z]; }), NIGHT.dengueBorder, 0.9, true, true);
        (border.material as THREE.Material).clippingPlanes = clip;
        this.groups.dengue.add(border);
      }
    }
    void t;
  }

  // ---------------------------------------------------------------- pins
  setPins(reports: Report[]): void {
    const group = this.groups.pins;
    for (const child of [...group.children]) {
      group.remove(child);
      (child as THREE.Mesh).geometry?.dispose();
    }
    const make = (geometry: THREE.BufferGeometry, color: string, list: { x: number; y: number; z: number; scale: number }[]) => {
      if (list.length === 0) return;
      const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial({ color }), list.length);
      const m = new THREE.Matrix4();
      list.forEach((p, i) => {
        m.compose(new THREE.Vector3(p.x, p.y, p.z), new THREE.Quaternion(), new THREE.Vector3(1, p.scale, 1));
        mesh.setMatrixAt(i, m);
      });
      group.add(mesh);
    };
    const water: { x: number; y: number; z: number; scale: number }[] = [];
    const dried: typeof water = [];
    const containers: typeof water = [];
    for (const r of reports) {
      if (this.geo.cellOf(r.lat, r.lon) < 0) continue;
      if (r.type === "water") {
        // taller for deeper water: 1 for 30 cm, up to 3.3 for 1 m
        const scale = Math.max(0.4, (r.depthCm ?? 30) / 30);
        const p = this.geo.onGround(r.lat, r.lon, 10 * scale);
        water.push({ ...p, scale });
      } else if (r.type === "dried") {
        dried.push({ ...this.geo.onGround(r.lat, r.lon, 11), scale: 1 });
      } else {
        containers.push({ ...this.geo.onGround(r.lat, r.lon, 11), scale: 1 });
      }
    }
    make(new THREE.CylinderGeometry(4, 4, 20, 10), "#2f7bff", water);
    make(new THREE.ConeGeometry(6, 22, 10), "#ffffff", dried);
    make(new THREE.ConeGeometry(6, 22, 10), NIGHT.press, containers);
  }

  // ---------------------------------------------------------------- radar
  /** The satellite flood extent as a layer: a texture of 0 and 1 over the block, or null to clear it. */
  setRadar(extent: { width: number; height: number; data: Uint8Array } | null): void {
    if (this.radarMesh) {
      this.groups.radar.remove(this.radarMesh);
      this.radarMesh.geometry.dispose();
      this.radarMesh = null;
    }
    if (!extent) return;
    const texture = new THREE.DataTexture(extent.data as unknown as BufferSource, extent.width, extent.height, THREE.RedFormat, THREE.UnsignedByteType);
    texture.needsUpdate = true;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    const material = new THREE.ShaderMaterial({
      uniforms: { tex: { value: texture } },
      vertexShader: GROUND_VERTEX,
      fragmentShader: /* glsl */ `uniform sampler2D tex; varying vec2 vUv; void main(){ float v = texture2D(tex, vec2(vUv.x, 1.0 - vUv.y)).r; if (v < 0.5) discard; gl_FragColor = vec4(0.82, 0.55, 1.0, 0.45); }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(this.ground.geometry, material);
    mesh.position.y = 0.8;
    this.radarMesh = mesh;
    this.groups.radar.add(mesh);
  }

  // ---------------------------------------------------------------- frame loop
  private loop(now: number): void {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.loop);
    if (now - this.lastDraw < 1000 / 40) return;
    this.lastDraw = now;
    this.particleUniforms.time.value = this.setup.reduceMotion ? now * 0.0003 : now * 0.001;
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.resizer.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

function floatTexture(columns: number, rows: number): THREE.DataTexture {
  const texture = new THREE.DataTexture(new Float32Array(columns * rows), columns, rows, THREE.RedFormat, THREE.FloatType);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

/** The relief as a picture: dark in the low ground, lighter higher up, shaded with light from the northwest. */
function bakeRelief(geo: SceneGeo): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = geo.columns;
  canvas.height = geo.rows;
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(geo.columns, geo.rows);
  const span = Math.max(1e-6, (geo.maxZ - geo.minZ) * 3);
  const cellW = geo.width / geo.columns;
  const cellD = geo.depth / geo.rows;
  const light = new THREE.Vector3(-1, 1.2, -1).normalize(); // from the northwest, above
  for (let r = 0; r < geo.rows; r++) {
    for (let c = 0; c < geo.columns; c++) {
      const h = (rr: number, cc: number) => geo.height[Math.min(geo.rows - 1, Math.max(0, rr)) * geo.columns + Math.min(geo.columns - 1, Math.max(0, cc))];
      const dx = (h(r, c + 1) - h(r, c - 1)) / (2 * cellW);
      const dz = (h(r + 1, c) - h(r - 1, c)) / (2 * cellD);
      const normal = new THREE.Vector3(-dx, 1, -dz).normalize();
      const shade = 0.55 + 0.9 * Math.max(0, normal.dot(light)) - 0.45;
      const tone = geo.height[r * geo.columns + c] / span; // 0 low, about 1 high
      const base = 0.07 + 0.22 * Math.min(1, tone);
      const v = Math.min(1, Math.max(0, base * (0.6 + shade)));
      const i = (r * geo.columns + c) * 4;
      image.data[i] = Math.round(v * 255 * 0.85);
      image.data[i + 1] = Math.round(v * 255 * 0.95);
      image.data[i + 2] = Math.round(v * 255 * 1.1);
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}
