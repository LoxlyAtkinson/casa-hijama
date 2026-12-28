// The original Casa Hijama skeleton is loaded only near this chapter.
// The adjacent area list remains the accessible path when WebGL is unavailable.
import { bodyAreas } from '../shared/body-areas.mjs';
export async function createSkeletonScene(section, onHotspot, onOrbit, onView, lifecycle) {
  const THREE = await import('three');
  const [{ GLTFLoader }, { DRACOLoader }] = await Promise.all([
    import('three/addons/loaders/GLTFLoader.js'),
    import('three/addons/loaders/DRACOLoader.js'),
  ]);
  if (lifecycle.cancelled) return null;
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath(`${import.meta.env.BASE_URL}assets/draco/`);
  loader.setDRACOLoader(draco);
  let gltf;
  try { gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}assets/casa-skeleton.glb`); }
  catch { draco.dispose(); return null; }
  if (lifecycle.cancelled) { draco.dispose(); return null; }
  const host = section.querySelector('.bj-webgl-host');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'low-power' }); }
  catch { draco.dispose(); return null; }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.45;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  host.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xdffaff, 0x183d4a, 2.8));
  const key = new THREE.DirectionalLight(0xe8ffff, 3.1);
  key.position.set(-3, 5, 5);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x63d9f1, 2.4);
  rim.position.set(3, 2, -5);
  scene.add(rim);
  const camera = new THREE.PerspectiveCamera(33, 1, .1, 30);
  const figure = new THREE.Group();
  figure.position.y = 0;
  figure.add(gltf.scene);
  scene.add(figure);

  const spots = bodyAreas.flatMap(area => area.at.map(([x, y, z, radius]) => ({ id: area.id, point: new THREE.Vector4(x, y, z, radius) })));
  const uniforms = {
    uSpots: { value: spots.map(spot => spot.point) },
    uOn: { value: spots.map(() => 0) },
    uHot: { value: new THREE.Color(0xe0321f) },
  };
  const boneMeshes = [];
  gltf.scene.traverse(object => {
    if (!object.isMesh) return;
    const material = object.material.clone();
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n uniform vec4 uSpots[${spots.length}]; uniform float uOn[${spots.length}]; varying float vHot;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n vHot = 0.0; for (int i=0; i<${spots.length}; i++) { vec3 away = (position-uSpots[i].xyz)/uSpots[i].w; vHot = max(vHot, uOn[i]*exp(-dot(away,away)*1.5)); }`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n uniform vec3 uHot; varying float vHot;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = mix(diffuseColor.rgb,uHot,vHot*.52);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += uHot*vHot*.16;');
    };
    object.material = material;
    boneMeshes.push(object);
  });
  const pins = bodyAreas.map((area, index) => {
    const [x, y, z] = area.at[0];
    const group = new THREE.Group();
    group.position.set(x, y, z);
    const outer = new THREE.Mesh(new THREE.SphereGeometry(.035, 12, 10), new THREE.MeshBasicMaterial({ color: 0xd94f3c, transparent: true, opacity: .35, depthWrite: false }));
    const core = new THREE.Mesh(new THREE.SphereGeometry(.013, 12, 10), new THREE.MeshBasicMaterial({ color: 0xf9d3bb }));
    const pick = new THREE.Mesh(new THREE.SphereGeometry(.10, 8, 6), new THREE.MeshBasicMaterial({ visible: false }));
    pick.userData.region = index;
    group.add(outer, core, pick);
    figure.add(group);
    return { group, outer, core, pick, area };
  });
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const projected = new THREE.Vector3();
  const tag = section.querySelector('.bj-3d-tags span');
  const visual = section.querySelector('.bj-visual');
  let progress = 0, active = 0, zoom = 1, orbitYaw = 0, pitch = 0, drag = null;
  let selected = new Set(), disposed = false, suppressClickUntil = 0, manualOrientation = false;
  const chapterTurn = value => Math.max(0, Math.min(1, (value - .22) / .31));
  const turnAngle = () => (manualOrientation ? 0 : Math.PI * chapterTurn(progress)) + orbitYaw;
  const orientationFromFacing = facing => facing > Math.SQRT1_2 ? 'front' : facing < -Math.SQRT1_2 ? 'back' : 'side';

  function paintBones() {
    const chosen = new Set([...selected].map(index => bodyAreas[index]?.id));
    uniforms.uOn.value.forEach((_, index) => { uniforms.uOn.value[index] = chosen.has(spots[index].id) ? 1 : 0; });
  }
  function draw(nextProgress = progress, nextActive = active) {
    if (disposed) return;
    progress = nextProgress;
    active = nextActive;
    const angle = turnAngle();
    figure.rotation.set(pitch, angle, 0);
    const wrapped = ((angle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const facing = Math.cos(angle);
    const side = facing < 0 ? 'back' : 'front';
    const orientation = orientationFromFacing(facing);
    const focusedY = bodyAreas[active]?.at[0]?.[1] ?? .86;
    const targetY = zoom > 1.05 ? .86 + (focusedY - .86) * (zoom - 1) : .86;
    const fit = Math.max(1.72 * 1.09, .98 / camera.aspect) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    camera.position.set(0, targetY, fit / zoom);
    camera.lookAt(0, targetY, 0);
    camera.updateMatrixWorld(true);
    paintBones();
    pins.forEach(({ group, outer, core, area }, index) => {
      group.visible = area.side === side;
      outer.visible = core.visible = selected.has(index);
      outer.material.opacity = index === active ? .75 : selected.has(index) ? .48 : .16;
      group.scale.setScalar(index === active ? 1.5 : 1);
    });
    figure.updateMatrixWorld(true);
    const pin = pins[active];
    tag.hidden = !pin?.group.visible || !selected.has(active);
    if (!tag.hidden) {
      tag.textContent = pin.area.label.toUpperCase();
      pin.group.getWorldPosition(projected).project(camera);
      tag.style.left = `${Math.max(8, Math.min(host.clientWidth - 100, (projected.x + 1) * host.clientWidth / 2 + 9))}px`;
      tag.style.top = `${Math.max(12, Math.min(host.clientHeight - 12, (1 - projected.y) * host.clientHeight / 2))}px`;
    }
    renderer.render(scene, camera);
    onView(orientation);
  }
  function resize() {
    const width = Math.max(1, host.clientWidth), height = Math.max(1, host.clientHeight);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    draw();
  }
  function pick(event) {
    const box = renderer.domElement.getBoundingClientRect();
    pointer.set(((event.clientX - box.left) / box.width) * 2 - 1, -((event.clientY - box.top) / box.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    return raycaster.intersectObjects(pins.map(pin => pin.pick), false).find(hit => hit.object.parent.visible)?.object.userData.region;
  }
  function down(event) {
    if (drag || !event.isPrimary || (event.pointerType !== 'touch' && event.button !== 0) || event.target.closest('button')) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY, moved: false };
  }
  function move(event) {
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.moved && Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) { drag = null; return; }
    if (Math.abs(dx) > 5) drag.moved = true;
    if (!drag.moved) return;
    if (!manualOrientation) { orbitYaw = turnAngle(); manualOrientation = true; }
    orbitYaw += (event.clientX - drag.lastX) * .015;
    pitch = THREE.MathUtils.clamp(pitch + (event.clientY - drag.lastY) * .004, -.28, .28);
    drag.lastX = event.clientX; drag.lastY = event.clientY;
    draw();
    const angle = turnAngle();
    const back = Math.cos(angle) < 0;
    onOrbit(back ? (bodyAreas[active]?.side === 'back' ? active : 5) : (bodyAreas[active]?.side === 'front' ? active : 1), false, orientationFromFacing(Math.cos(angle)));
    event.preventDefault();
  }
  function end(event) {
    if (!drag || drag.id !== event.pointerId) return;
    if (drag.moved) {
      suppressClickUntil = performance.now() + 280;
      const angle = turnAngle();
      const index = Math.cos(angle) < 0 ? (bodyAreas[active]?.side === 'back' ? active : 5) : (bodyAreas[active]?.side === 'front' ? active : 1);
      onOrbit(index, true, orientationFromFacing(Math.cos(angle)));
      draw(progress, index);
    }
    else if (event.type !== 'pointercancel') {
      const index = pick(event);
      if (index !== undefined) { suppressClickUntil = performance.now() + 280; onHotspot(index, renderer.domElement); }
    }
    drag = null;
  }
  function click(event) {
    if (performance.now() < suppressClickUntil) return;
    const index = pick(event);
    if (index !== undefined) onHotspot(index, renderer.domElement);
  }
  visual.addEventListener('pointerdown', down);
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
  renderer.domElement.addEventListener('click', click);
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  await new Promise(resolve => requestAnimationFrame(resolve));
  if (lifecycle.cancelled) { dispose(); return null; }
  section.classList.add('bj--webgl');
  const instance = { render: draw, setZoom(value) { zoom = value; draw(); }, setSelected(values) { selected = new Set(values); draw(); }, focus(index) { manualOrientation = true; orbitYaw = bodyAreas[index]?.side === 'back' ? Math.PI : 0; draw(0, index); }, turn() { if (!manualOrientation) { orbitYaw = turnAngle(); manualOrientation = true; } orbitYaw += Math.PI; draw(); }, dispose };
  lifecycle.pending = instance;
  return instance;
  function dispose() {
    if (disposed) return;
    disposed = true;
    observer.disconnect();
    visual.removeEventListener('pointerdown', down);
    document.removeEventListener('pointermove', move);
    document.removeEventListener('pointerup', end);
    document.removeEventListener('pointercancel', end);
    renderer.domElement.removeEventListener('click', click);
    scene.traverse(object => { object.geometry?.dispose(); object.material?.dispose?.(); });
    renderer.dispose();
    draco.dispose();
    renderer.domElement.remove();
    section.classList.remove('bj--webgl');
  }
}
