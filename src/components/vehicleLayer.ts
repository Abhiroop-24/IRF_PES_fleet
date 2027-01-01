import { MercatorCoordinate, type CustomLayerInterface, type Map as GlMap } from 'maplibre-gl';
import {
  AmbientLight, BackSide, BoxGeometry, CircleGeometry, CylinderGeometry, DirectionalLight, Group, Matrix4, Mesh, MeshBasicMaterial,
  MeshLambertMaterial, PerspectiveCamera, Scene, WebGLRenderer, type Material,
} from 'three';
import { HOSPITAL } from '../data/places';

// Small models built from boxes. Units are metres: x is right, y is forward, z is up.
const paint = (color: string) => new MeshLambertMaterial({ color });
const glow = (color: string) => new MeshBasicMaterial({ color });

function box(group: Group, material: Material, size: [number, number, number], at: [number, number, number], name = '') {
  const mesh = new Mesh(new BoxGeometry(...size), material);
  mesh.position.set(...at);
  mesh.name = name;
  group.add(mesh);
}
/** A dark shell seen only round the edges, so white paint stands out on a pale map. */
function outline(group: Group, size: [number, number, number], at: [number, number, number]) {
  box(group, new MeshBasicMaterial({ color: '#0b2c5d', side: BackSide }), [size[0] + 0.3, size[1] + 0.3, size[2] + 0.3], at);
}
function wheel(group: Group, x: number, y: number, r: number, width: number) {
  const mesh = new Mesh(new CylinderGeometry(r, r, width, 14), paint('#1d2126'));
  mesh.rotation.z = Math.PI / 2;
  mesh.position.set(x, y, r);
  group.add(mesh);
}
function shadow(group: Group, w: number, l: number) {
  const mesh = new Mesh(new CircleGeometry(1, 24), new MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.22, depthWrite: false }));
  mesh.scale.set(w, l, 1);
  mesh.position.z = 0.02;
  group.add(mesh);
}

function van(): Group {
  const g = new Group();
  const [white, red, glass, grey] = [paint('#ffffff'), paint('#cf2424'), paint('#22303f'), paint('#8d979f')];
  shadow(g, 1.9, 3.6);
  outline(g, [2.1, 3.9, 2], [0, -0.9, 1.55]);
  outline(g, [2, 1.3, 1.5], [0, 1.65, 1.25]);
  outline(g, [2, 0.8, 0.8], [0, 2.6, 0.9]);
  box(g, white, [2.1, 3.9, 2], [0, -0.9, 1.55]);
  box(g, white, [2, 1.3, 1.5], [0, 1.65, 1.25]);
  box(g, white, [2, 0.8, 0.8], [0, 2.6, 0.9]);
  box(g, glass, [1.8, 0.08, 0.75], [0, 2.32, 1.62]);
  box(g, glass, [2.04, 0.8, 0.6], [0, 1.65, 1.6]);
  box(g, grey, [2.06, 0.15, 0.3], [0, 3.02, 0.62]);
  box(g, red, [2.14, 3.92, 0.34], [0, -0.9, 1.15]);
  box(g, red, [2.04, 1.3, 0.28], [0, 1.65, 1.02]);
  // Crosses on the roof, sides and back.
  box(g, red, [0.4, 1.4, 0.05], [0, -1.1, 2.58]);
  box(g, red, [1.4, 0.4, 0.05], [0, -1.1, 2.58]);
  box(g, red, [2.16, 0.22, 0.8], [0, -1.1, 1.95]);
  box(g, red, [2.16, 0.8, 0.22], [0, -1.1, 1.95]);
  box(g, red, [0.2, 3.98, 0.7], [0, -0.9, 1.95]);
  box(g, red, [0.7, 3.98, 0.2], [0, -0.9, 1.95]);
  box(g, grey, [1.8, 0.45, 0.1], [0, 0.72, 2.6]);
  box(g, glow('#ff2d2d'), [0.8, 0.42, 0.3], [-0.48, 0.72, 2.78], 'red');
  box(g, glow('#2d7bff'), [0.8, 0.42, 0.3], [0.48, 0.72, 2.78], 'blue');
  for (const x of [-0.7, 0.7]) box(g, glow('#fff3c0'), [0.36, 0.06, 0.22], [x, 3.03, 0.95]);
  for (const x of [-0.95, 0.95]) for (const y of [-2, 1.9]) wheel(g, x, y, 0.42, 0.3);
  return g;
}

function bike(): Group {
  const g = new Group();
  const [red, dark, white, skin] = [paint('#cf2424'), paint('#22303f'), paint('#ffffff'), paint('#e9a13b')];
  shadow(g, 0.7, 1.4);
  wheel(g, 0, 0.9, 0.42, 0.2);
  wheel(g, 0, -0.9, 0.42, 0.2);
  box(g, red, [0.4, 1.5, 0.45], [0, 0, 0.85]);
  box(g, dark, [1, 0.12, 0.1], [0, 0.65, 1.25]);
  box(g, white, [0.85, 0.6, 0.6], [0, -0.85, 1.3]);
  box(g, red, [0.87, 0.2, 0.62], [0, -0.85, 1.3]);
  box(g, skin, [0.55, 0.4, 0.8], [0, -0.1, 1.5]);
  box(g, white, [0.4, 0.42, 0.4], [0, -0.05, 2.1]);
  box(g, glow('#ff2d2d'), [0.3, 0.2, 0.2], [-0.2, -1, 1.7], 'red');
  box(g, glow('#2d7bff'), [0.3, 0.2, 0.2], [0.2, -1, 1.7], 'blue');
  return g;
}

export interface Model { id: string; bike: boolean; lng: number; lat: number; turn: number; beacon: boolean }

/** Draws the vehicles above the map. Returns the layer and a way to say where they are. */
export function vehicleLayer(): { layer: CustomLayerInterface; place: (models: Iterable<Model>) => void } {
  const scene = new Scene();
  const camera = new PerspectiveCamera();
  const groups = new Map<string, Group>();
  const origin = MercatorCoordinate.fromLngLat(HOSPITAL, 0);
  const unit = origin.meterInMercatorCoordinateUnits();
  // Mercator y points south, so it is flipped.
  const toWorld = new Matrix4().set(unit, 0, 0, origin.x, 0, -unit, 0, origin.y, 0, 0, unit, 0, 0, 0, 0, 1);
  let renderer: WebGLRenderer | null = null;
  let map: GlMap | null = null;

  const clear = (group: Group) => {
    scene.remove(group);
    group.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.geometry.dispose();
      (o.material as Material).dispose();
    });
  };
  const place = (models: Iterable<Model>) => {
    if (!map) return;
    const metresPerPixel = (78271.5 * Math.cos((HOSPITAL.lat * Math.PI) / 180)) / 2 ** map.getZoom();
    // Drawn larger than life when zoomed out, so they never shrink to a speck.
    const scale = Math.max(1, (map.getZoom() > 15.5 ? 62 : 46) * metresPerPixel / 6.2);
    const flash = Math.floor(performance.now() / 220) % 2 === 0;
    const seen = new Set<string>();
    for (const m of models) {
      seen.add(m.id);
      let group = groups.get(m.id);
      if (!group) {
        group = m.bike ? bike() : van();
        groups.set(m.id, group);
        scene.add(group);
      }
      const at = MercatorCoordinate.fromLngLat([m.lng, m.lat], 0);
      group.position.set((at.x - origin.x) / unit, (origin.y - at.y) / unit, 0);
      group.rotation.z = (-m.turn * Math.PI) / 180;
      group.scale.setScalar(m.bike ? scale * 1.25 : scale);
      for (const light of group.children) {
        if (light.name) light.visible = !m.beacon || (light.name === 'red') === flash;
      }
    }
    for (const [id, group] of groups) {
      if (seen.has(id)) continue;
      clear(group);
      groups.delete(id);
    }
  };

  const layer: CustomLayerInterface = {
    id: 'vehicles',
    type: 'custom',
    renderingMode: '3d',
    onAdd(m, gl) {
      map = m;
      scene.add(new AmbientLight('#ffffff', 1.5));
      const sun = new DirectionalLight('#ffffff', 1.7);
      sun.position.set(-40, -60, 100);
      scene.add(sun);
      renderer = new WebGLRenderer({ canvas: m.getCanvas(), context: gl as WebGL2RenderingContext, antialias: true });
      renderer.autoClear = false;
    },
    render(_gl, { defaultProjectionData }) {
      if (!renderer) return;
      camera.projectionMatrix.fromArray(defaultProjectionData.mainMatrix as unknown as number[]).multiply(toWorld);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      renderer.resetState();
      renderer.clearDepth(); // a building must not hide the ambulance
      renderer.render(scene, camera);
      renderer.resetState();
    },
    onRemove() {
      for (const group of groups.values()) clear(group);
      groups.clear();
      renderer?.dispose();
      renderer = null;
      map = null;
    },
  };
  return { layer, place };
}
