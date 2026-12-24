// The 3D figure: skin, hair, shorts, eyes and the full skeleton inside. It draws only when something changes.
import {
  AmbientLight, Color, CustomBlending, DirectionalLight, EqualDepth, Group, HemisphereLight, MathUtils, Mesh, MeshBasicMaterial,
  OneFactor, PerspectiveCamera, Raycaster, Scene, ShaderChunk, SRGBColorSpace, Vector2, Vector3, Vector4, WebGLRenderer, ZeroFactor, ACESFilmicToneMapping,
} from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { bodyAreas } from '../shared/body-areas.mjs';

const assets = `${import.meta.env.BASE_URL}assets/`;
const points = bodyAreas.flatMap(({ id, at }) => at.map(([x, y, z, r]) => ({ id, place: new Vector3(x, y, z), r })));
const HEIGHT = 1.72;

/** Lights the chosen areas and, for skin, lets the skeleton show through while its outline stays clear. */
function lit(material, shared, seeThrough) {
  const hair = material.name === 'Hair', skin = material.name === 'Skin';
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, shared);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform vec4 uSpots[${points.length}]; uniform float uOn[${points.length}]; varying float vHot; varying vec3 vAt;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vAt = position;
        vHot = 0.0;
        for (int i = 0; i < ${points.length}; i++) { vec3 away = (position - uSpots[i].xyz) / uSpots[i].w; vHot = max(vHot, uOn[i] * exp(-dot(away, away) * 1.5)); }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uHot; uniform float uSee; varying float vHot; varying vec3 vAt;
        float chance(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
        float grain(vec3 p) { vec3 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); vec2 n = vec2(0.0, 1.0);
          return mix(mix(mix(chance(i), chance(i + n.yxx), f.x), mix(chance(i + n.xyx), chance(i + n.yyx), f.x), f.y),
            mix(mix(chance(i + n.xxy), chance(i + n.yxy), f.x), mix(chance(i + n.xyy), chance(i + n.yyy), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, uHot, vHot * .52);`)
      // Skin shines unevenly, stubble hardly at all, and its pores show only when the figure is close enough to see them.
      .replace('#include <roughnessmap_fragment>', skin ? `#include <roughnessmap_fragment>
        float close = 1.0 - smoothstep(.0008, .0022, length(fwidth(vAt)));
        roughnessFactor = clamp(roughnessFactor + .12 * (grain(vAt * 130.0) - .5) + .07 * close * (grain(vAt * 540.0) - .5) + .05 + .4 * (1.0 - smoothstep(.03, .16, diffuseColor.g)), .3, 1.0);
        diffuseColor.rgb *= 1.0 + .06 * close * (grain(vAt * 640.0) - .5);` : '#include <roughnessmap_fragment>')
      // A strand is lit the same whichever of its two sides faces the visitor.
      .replace('#include <normal_fragment_begin>', hair ? ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0') : '#include <normal_fragment_begin>')
      // A strand mirrors far less light at its edge than a flat sheet; without this the far side of the head looks grey.
      .replace('#include <lights_physical_fragment>', hair ? `#include <lights_physical_fragment>
        material.specularColor *= .35; material.specularColorBlended *= .35; material.specularF90 = .12;` : '#include <lights_physical_fragment>')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uHot * vHot * .16;')
      .replace('#include <opaque_fragment>', seeThrough ? `
        float edge = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.2);
        // Fingers are almost all edge, which would hide the small bones inside them.
        edge *= 1.0 - .6 * smoothstep(.33, .38, abs(vAt.x)) * (1.0 - smoothstep(.87, .93, vAt.y));
        diffuseColor.a = ${hair ? 'min(diffuseColor.a * 1.35, 1.0) * (1.0 - uSee)' : 'mix(1.0, .07 + .5 * edge + .16 * vHot, uSee)'};
        #include <opaque_fragment>` : '#include <opaque_fragment>');
  };
}

/** onPick(area), onTurn(side), still() for reduced motion, quiet() resolves once the visitor has stopped scrolling. */
export async function createBodyScene(host, { onPick, onTurn, still, quiet, signal }) {
  const draco = new DRACOLoader();
  const loader = new GLTFLoader().setDRACOLoader(draco);
  const figure = await loader.loadAsync(`${assets}casa-body.glb`);
  await quiet();
  if (signal.aborted) { draco.dispose(); return null; }

  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');

  const scene = new Scene();
  const camera = new PerspectiveCamera(24, 1, .1, 20);
  scene.add(new AmbientLight(0xfff4ea, .55), new HemisphereLight(0xffffff, 0xb89a86, 1.15));
  // The light from behind stays weak: nothing casts a shadow here, so a strong one would shine through the head onto the face.
  for (const [colour, power, x, y, z] of [[0xfff1e2, 2.7, -2, 2.6, 3], [0xdcecff, 1, 3, 1.4, 2], [0xffffff, .25, 1.5, 2.2, -3]]) {
    const light = new DirectionalLight(colour, power);
    light.position.set(x, y, z);
    scene.add(light);
  }

  const shared = {
    uSpots: { value: points.map(({ place, r }) => new Vector4(place.x, place.y, place.z, r)) },
    uOn: { value: points.map(() => 0) }, uHot: { value: new Color(0xe0321f) }, uSee: { value: 0 },
  };
  // Hands hang beside the shorts, so choosing them must not colour the cloth. The hair lights up with the head only, the eyes never.
  const clothOn = { value: points.map(() => 0) };
  const hairOn = { value: points.map(() => 0) };
  const never = { value: points.map(() => 0) };
  const body = new Group();
  scene.add(body);
  const outside = [];
  figure.scene.updateMatrixWorld(true);
  figure.scene.traverse(object => { if (object.isMesh) outside.push(object); });
  const skin = outside.find(mesh => mesh.material.name === 'Skin');
  // Fine strands: each covers part of a pixel instead of all of it or none. A second pass then closes the holes this leaves in the
  // picture's own transparency, so the page behind the figure never shines through the hair.
  const strands = outside.find(mesh => mesh.material.name === 'Hair');
  let sealed = null;
  if (strands) {
    Object.assign(strands.material, { alphaToCoverage: true, alphaTest: 0 });
    strands.material.map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    sealed = new Mesh(strands.geometry, new MeshBasicMaterial({ side: strands.material.side, depthFunc: EqualDepth, depthWrite: false,
      blending: CustomBlending, blendSrc: ZeroFactor, blendDst: OneFactor, blendSrcAlpha: OneFactor, blendDstAlpha: ZeroFactor }));
    sealed.renderOrder = 3;
    strands.matrixWorld.decompose(sealed.position, sealed.quaternion, sealed.scale);
    body.add(sealed);
  }
  for (const mesh of outside) {
    lit(mesh.material, { ...shared, uOn: { Shorts: clothOn, Eyes: never, Hair: hairOn }[mesh.material.name] ?? shared.uOn }, true);
    mesh.renderOrder = 2;
    // A depth-only pass first, so see-through skin shows its nearest surface once and never a tangle of layers.
    const depth = new Mesh(mesh.geometry, new MeshBasicMaterial({ colorWrite: false }));
    depth.renderOrder = 1;
    depth.visible = false;
    mesh.userData.depth = depth;
    mesh.matrixWorld.decompose(depth.position, depth.quaternion, depth.scale);
    body.add(depth);
  }
  body.add(figure.scene);

  let bones = null;
  let bonesLoad = null;
  const now = { yaw: 0, tilt: 0, zoom: 1, focus: HEIGHT / 2, see: 0, on: points.map(() => 0) };
  const goal = { yaw: 0, tilt: 0, zoom: 1, focus: HEIGHT / 2, see: 0, on: points.map(() => 0) };
  let frame = 0;
  let last = 0;
  let disposed = false;
  let visible = true;

  // Half of the height the camera sees when the whole figure fits, by height or by the width of its hands, whichever is tighter.
  const halfView = () => Math.max(HEIGHT * 1.09, .98 / camera.aspect) / 2;
  let asked = 1;
  let aimed = null;
  /** Points the camera at the chosen area: never so close that one of a pair leaves the picture, and never past the head or the feet. */
  function aim() {
    const reach = aimed ? Math.max(...aimed.at.map(([x, , , r]) => Math.abs(x) + r / 2)) : 0;
    goal.zoom = reach ? Math.max(1, Math.min(asked, halfView() * camera.aspect / reach)) : asked;
    const half = halfView() / goal.zoom;
    goal.focus = MathUtils.clamp(aimed ? aimed.at[0][1] : 1.15, half - .08, HEIGHT + .06 - half);
  }

  function draw() {
    body.rotation.set(now.tilt, now.yaw, 0);
    const fit = halfView() / Math.tan(MathUtils.degToRad(camera.fov / 2));
    camera.position.set(0, now.focus, fit / now.zoom);
    camera.lookAt(0, now.focus, 0);
    shared.uSee.value = now.see;
    shared.uOn.value = now.on;
    clothOn.value = now.on.map((value, index) => points[index].id === 'hands' ? 0 : value);
    hairOn.value = now.on.map((value, index) => points[index].id === 'head' ? value : 0);
    const through = now.see > .001;
    for (const mesh of outside) {
      if (mesh.material.transparent !== through) { mesh.material.transparent = through; mesh.material.depthWrite = !through; mesh.material.needsUpdate = true; }
      mesh.userData.depth.visible = through && mesh.material.name !== 'Hair';
      if (mesh.material.name === 'Hair') mesh.visible = now.see < .98;
    }
    if (sealed) sealed.visible = !through;
    if (bones) bones.visible = through;
    renderer.render(scene, camera);
  }

  function step(time) {
    frame = 0;
    if (disposed || !visible) { last = 0; return; }
    const part = still() ? 1 : 1 - Math.exp(-Math.min(50, last ? time - last : 16) / 115);
    last = time;
    let moving = false;
    const move = (from, to) => { const next = from + (to - from) * part; if (Math.abs(to - next) < .0008) return to; moving = true; return next; };
    for (const key of ['yaw', 'tilt', 'zoom', 'focus', 'see']) now[key] = move(now[key], goal[key]);
    now.on = now.on.map((value, index) => move(value, goal.on[index]));
    draw();
    if (moving) frame = requestAnimationFrame(step); else last = 0;
  }
  const request = () => { if (!frame && !disposed) frame = requestAnimationFrame(step); };

  function resize() {
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    aim();
    now.zoom = goal.zoom;
    now.focus = goal.focus;
    draw();
  }

  const facing = () => Math.cos(goal.yaw) >= 0 ? 'front' : 'back';
  /** Turns the short way round to an angle, so the figure never spins more than half a turn. */
  function turnTo(angle) {
    goal.yaw += Math.atan2(Math.sin(angle - goal.yaw), Math.cos(angle - goal.yaw));
    goal.tilt = 0;
    onTurn(facing());
    request();
  }

  const ray = new Raycaster();
  function areaAt(event) {
    const box = canvas.getBoundingClientRect();
    ray.setFromCamera(new Vector2((event.clientX - box.left) / box.width * 2 - 1, 1 - (event.clientY - box.top) / box.height * 2), camera);
    const hit = ray.intersectObjects(outside, false)[0];
    if (!hit) return null;
    const place = body.worldToLocal(hit.point.clone());
    let best = null;
    for (const point of points) {
      const far = place.distanceTo(point.place) / point.r;
      if (!best || far < best.far) best = { id: point.id, far };
    }
    return best.id;
  }

  let drag = null;
  function down(event) {
    if (!event.isPrimary || event.button > 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, turned: false };
  }
  function move(event) {
    if (drag?.id !== event.pointerId) return;
    if (!drag.turned && Math.abs(event.clientX - drag.startX) > 6) {
      drag.turned = true;
      canvas.setPointerCapture(event.pointerId);
    }
    if (!drag.turned) return;
    goal.yaw += (event.clientX - drag.x) * .011;
    if (event.pointerType === 'mouse') goal.tilt = MathUtils.clamp(goal.tilt + (event.clientY - drag.y) * .004, -.3, .3);
    now.yaw = goal.yaw;
    now.tilt = goal.tilt;
    drag.x = event.clientX;
    drag.y = event.clientY;
    onTurn(facing());
    request();
  }
  function up(event) {
    if (drag?.id !== event.pointerId) return;
    const tapped = event.type === 'pointerup' && !drag.turned && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 10;
    drag = null;
    if (!tapped) return;
    const id = areaAt(event);
    if (id) onPick(id);
  }
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  // Shaders and pictures are made ready before anything is drawn, so a scroll never stops for them.
  async function prepare(meshes) {
    await renderer.compileAsync(scene, camera);
    for (const { material } of meshes) {
      for (const picture of [material.map, material.normalMap]) {
        if (!picture || disposed) continue;
        await quiet();
        renderer.initTexture(picture);
      }
    }
  }
  await prepare(outside);
  await quiet();
  if (signal.aborted) { renderer.dispose(); draco.dispose(); return null; }

  const sizes = new ResizeObserver(resize);
  const seen = new IntersectionObserver(entries => { visible = entries.at(-1).isIntersecting; if (visible) request(); });
  host.append(canvas);
  resize();
  sizes.observe(host);
  seen.observe(host);

  function loadBones() {
    bonesLoad ||= loader.loadAsync(`${assets}casa-skeleton.glb`).then(async ({ scene: model }) => {
      await quiet();
      if (disposed) return;
      model.updateMatrixWorld(true);
      model.traverse(object => { if (object.isMesh) lit(object.material, shared, false); });
      model.visible = false;
      body.add(model);
      // The see-through skin uses its own shaders: make those now too. draw() sets the materials back.
      for (const { material } of outside) { material.transparent = true; material.needsUpdate = true; }
      await prepare([]);
      if (disposed) return;
      bones = model;
      request();
    }).catch(error => { bonesLoad = null; throw error; });
    return bonesLoad;
  }

  return {
    canvas,
    loadBones,
    async showBones(show) {
      if (show) await loadBones();
      goal.see = show ? 1 : 0;
      request();
    },
    choose(ids) { goal.on = points.map(({ id }) => ids.includes(id) ? 1 : 0); request(); },
    look(area) {
      turnTo((area.side === 'back' ? Math.PI : 0) + (area.turn ?? 0));
      aimed = area;
      aim();
    },
    face(side) { turnTo(side === 'back' ? Math.PI : 0); },
    zoom(value, area) { asked = value; aimed = area ?? null; aim(); request(); },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      sizes.disconnect();
      seen.disconnect();
      scene.traverse(object => {
        object.geometry?.dispose();
        for (const value of Object.values(object.material ?? {})) if (value?.isTexture) value.dispose();
        object.material?.dispose();
      });
      draco.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
