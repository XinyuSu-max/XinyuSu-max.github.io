import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/* ------------------------------------------------------------------ 内容
   坐标说明：模型在 Blender 里是 (x 东西, y 进深, z 高)，
   导出后在 three 里是 (x, 高, -进深)。下面的 box 用 Blender 坐标写。 */
const CATS = {
  product: { name: '产品', color: '#e8964e' },
  paper: { name: '论文', color: '#5fbccb' },
  life: { name: '生活', color: '#e6bd52' },
  about: { name: '简介', color: '#e08fa6' },
};
// 剖面上的五间房。box 是房间的净空范围（Blender 坐标，米）。
const ROOMS = [
  { key: 'studio', cat: 'product', name: 'SenHOME 工作室', line: '走进去，在屏幕上给整间房换一种风格。',
    period: 'AI 空间设计平台 · 网页端 · 2025.09 至今',
    body: '【占位】我在生境科技负责的产品：先做产品与项目管理，后来一个人把网页端开发出来。这间 55 ㎡ 的房间会布置成工作室，点电脑屏幕上的选项，整间房换一种风格。',
    items: [], todo: '房间内部待布置',
    box: { x: [-10.03, -2.63], z: [10.2, 13.8], y: [-4.02, 4.83] } },
  { key: 'life', cat: 'life', name: '钢琴与手帐', line: '一间卧室，一架钢琴，一本可以翻的手帐。',
    period: '一直都在的事',
    body: '【占位】工作之外的部分。走进去可以看到钢琴和手帐。',
    items: [], todo: '房间内部待布置 · 需要手帐照片和钢琴录音',
    box: { x: [5.07, 7.82], z: [9.2, 12.2], y: [-2.47, 3.13] } },
  { key: 'generate', cat: 'paper', name: '生成空间', line: '两篇关于“把空间生成出来”的研究。',
    period: '研究 · 抽象的房间',
    body: '【占位】同一个白模房间，用来演示两篇论文各自生成了什么。',
    items: [['Text to Terminal', 'eCAADe 2024 · 用文字生成航站楼布局'], ['SceneHub', 'CAADRIA 2026 · 人机协作生成室内场景']], todo: '房间内部待布置',
    box: { x: [3.47, 6.22], z: [6.2, 8.8], y: [-2.47, 3.13] } },
  { key: 'read', cat: 'paper', name: '读懂空间', line: '两篇关于“量空间、评价空间”的研究。',
    period: '研究 · 抽象的房间',
    body: '【占位】同一个白模房间，用来演示怎么量出它的尺寸、怎么评价它的质量。',
    items: [['ZoeLength', 'eCAADe 2024 · 单张照片的室内测量'], ['HiSQ-Bench', 'eCAADe 2026 · 以人为中心的室内生成评价基准']], todo: '房间内部待布置',
    box: { x: [3.47, 6.22], z: [3.0, 5.8], y: [-2.47, 3.13] } },
  { key: 'about', cat: 'about', name: '关于我', line: '建筑学出身的 AI 产品经理。',
    period: '厦门大学 · 华南理工大学 · 生境科技',
    body: '【占位】内容待定。',
    items: [], todo: '内容待定',
    box: { x: [-10.03, -6.63], z: [0, 3.0], y: [-4.02, 4.83] } },
];
// 视角用方位角 az（绕竖轴）和仰角 el 表示。开场从东南看轴测，剖面从背面（北侧）正对着看，
// 中间镜头绕着楼的东侧转过去。
const EL0 = Math.atan2(0.8, Math.SQRT2);
const AXON = { az: Math.PI / 4, el: EL0 };
const FRONT = { az: Math.PI, el: 0 };
const NOCUT = 6.5;
let CUT = parseFloat(new URLSearchParams(location.search).get('cut') ?? '3.0'); // 剖切面的进深位置（米），数值越大越靠近观看者
const rc = (c) => c ?? CUT;

// side：画面左边留给文字的比例；fit：窗口变窄时缩小建筑，保证不压到文字
const KEYS = [
  { dir: AXON, target: [0, 7.6], halfH: 13, halfW: 15, cut: NOCUT, side: 0.27, fit: true },
  { dir: FRONT, target: [0, 7.6], halfH: 10.5, halfW: 13, cut: null, side: 0.19 },
];
const QS = new URLSearchParams(location.search);
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const roomKey = (r) => ({ dir: FRONT, target: [(r.box.x[0] + r.box.x[1]) / 2, (r.box.z[0] + r.box.z[1]) / 2],
  halfH: (r.box.z[1] - r.box.z[0]) / 2 + 2.6, halfW: (r.box.x[1] - r.box.x[0]) / 2 + 1.6, cut: null });
const N = KEYS.length;

/* ------------------------------------------------------------------ 场景 */
const canvas = document.getElementById('stage');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true });
} catch (e) {
  document.getElementById('loading').classList.add('done');
  document.getElementById('quick').hidden = false;
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.localClippingEnabled = true;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const PAPER = new THREE.Color('#efeeea');
renderer.setClearColor('#16171b'); // 封面和剖面页同一块深色背景

const scene = new THREE.Scene();
// 透视相机，投影矩阵每帧自己算（见 update）：封面上离得极远、视角极窄，看起来就是轴测；
// 转到正面时推近到 blender/section.py 里那台 85 mm 相机的位置，和剖面照片的透视完全一致
const camera = new THREE.PerspectiveCamera();
const PHOTO_CAM = { x: -1.0, y: 8.0, dist: 30.0 * 85 / 36 }; // section.py：VIEW 的中心 (cx, cz)，相机离剖切面 DIST = w * 85 / 36
const D_AXON = 4000; // 封面：相机离楼 4 km，进深方向的透视缩放不到 1%，等同轴测
const camR = new THREE.Vector3(), camU = new THREE.Vector3(), camE = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const hemi = new THREE.HemisphereLight(0xffffff, 0xd8d4cc, 1.5);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff4e6, 2.1);
sun.position.set(14, 30, 34);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 26, bottom: -6, near: 1, far: 90 });
sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04; sun.shadow.radius = 5;
scene.add(sun);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ opacity: 0.13 }));
ground.rotation.x = -Math.PI / 2; ground.position.y = -0.01; ground.receiveShadow = true;
scene.add(ground);

const texLoader = new THREE.TextureLoader();
const bakeTex = texLoader.load('assets/bake.jpg?v=17');
bakeTex.colorSpace = THREE.SRGBColorSpace; bakeTex.flipY = false;
bakeTex.generateMipmaps = false; bakeTex.minFilter = THREE.LinearFilter; // 不用缩小贴图：缩小后相邻贴图块的颜色会串到棱边上，变成一段段的杂线
const groundTex = texLoader.load('assets/ground.jpg?v=17');
groundTex.colorSpace = THREE.SRGBColorSpace;
const bakedGround = new THREE.Mesh(new THREE.PlaneGeometry(90, 90),
  new THREE.MeshBasicMaterial({ map: groundTex, transparent: true, blending: THREE.AdditiveBlending, toneMapped: false, depthWrite: false })); // 台面上的光和影，加色叠在深色背景上
bakedGround.rotation.x = -Math.PI / 2; bakedGround.position.y = -0.005;
scene.add(bakedGround);
const BAKED_SUN = new THREE.Vector3(1, 1.1, 0.35).normalize().multiplyScalar(50);

const clip = new THREE.Plane(new THREE.Vector3(0, 0, 1), NOCUT);

// 着色器里每间房的“填色”范围和颜色
const REDUCED_EARLY = matchMedia('(prefers-reduced-motion: reduce)').matches;
const PAD = 0.14;
const U = {
  uMin: { value: ROOMS.map(r => new THREE.Vector3(r.box.x[0] - PAD, r.box.z[0] - PAD, -r.box.y[1] - PAD)) },
  uMax: { value: ROOMS.map(r => new THREE.Vector3(r.box.x[1] + PAD, r.box.z[1] + PAD, -r.box.y[0] + PAD)) },
  uLamp: { value: ROOMS.map(r => new THREE.Vector3((r.box.x[0] + r.box.x[1]) / 2, (r.box.z[0] + r.box.z[1]) / 2, -(r.box.y[0] + Math.min(r.box.y[1], CUT)) / 2)) },
  uTint: { value: ROOMS.map(r => new THREE.Color(CATS[r.cat].color)) },
  uProg: { value: ROOMS.map(() => 0) },
  uPoche: { value: new THREE.Color('#2b2a27') },
  uPaper: { value: new THREE.Color('#efeeea') },
  uBake: { value: null }, uBakeMix: { value: 1 }, uFloor: { value: 0 }, // Blender 烘焙的白模光影
  uCool: { value: 0 }, uCut: { value: 0 }, uFlat: { value: 0 }, uPeek: { value: ROOMS.map(() => 0) },
  uIntro: { value: REDUCED_EARLY ? 1 : 0 }, // 开场亮灯的进度 // 正视时，离剖切面越远的东西越淡
};
U.uBake.value = bakeTex;

// 剖切用的裁剪坐标改成 centroid 插值。开了抗锯齿（MSAA）时，一个像素只盖到三角形边上一点点，片元着色器仍在像素中心算，
// 插值是外推出来的；几乎侧对镜头的细长三角形（被切掉那一侧的墙片）外推得离谱，裁剪判断就漏了，画出一条细线。
// centroid 保证在三角形内部取值。只有 WebGL2 支持这个写法
function centroidClip(s) {
  if (!renderer.capabilities.isWebGL2) return;
  s.vertexShader = s.vertexShader.replace('#include <clipping_planes_pars_vertex>',
    THREE.ShaderChunk.clipping_planes_pars_vertex.replace('varying vec3 vClipPosition', 'centroid varying vec3 vClipPosition'));
  s.fragmentShader = s.fragmentShader.replace('#include <clipping_planes_pars_fragment>',
    THREE.ShaderChunk.clipping_planes_pars_fragment.replace('varying vec3 vClipPosition', 'centroid varying vec3 vClipPosition'));
}
function buildingMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xf1efea, roughness: 0.95, side: THREE.DoubleSide, clippingPlanes: [clip], clipShadows: true }); // 被切掉的那一半不再投影
  m.onBeforeCompile = (s) => {
    centroidClip(s);
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWp; varying vec2 vBakeUv;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz; vBakeUv = uv;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWp; varying vec2 vBakeUv; uniform sampler2D uBake; uniform float uBakeMix; uniform float uFloor; uniform float uCool;
        uniform vec3 uMin[5]; uniform vec3 uMax[5]; uniform vec3 uLamp[5]; uniform vec3 uTint[5]; uniform float uProg[5]; uniform vec3 uPoche; uniform vec3 uPaper; uniform float uCut; uniform float uFlat; uniform float uPeek[5]; uniform float uIntro;
        float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float lit = 0.0; vec3 tintC = vec3(1.0);
        for (int i = 0; i < 5; i++) {
          vec3 a = step(uMin[i], vWp) * step(vWp, uMax[i]);
          float reach = uProg[i] * 16.0;
          float wave = 1.0 - smoothstep(reach - 2.5, reach, distance(vWp, uLamp[i]));
          float l = a.x * a.y * a.z * wave * step(0.001, uProg[i]);
          if (l > lit) { lit = l; tintC = uTint[i]; }
        }
        vec3 wn = normalize(cross(dFdx(vWp), dFdy(vWp)));
        vec3 tint = mix(mix(vec3(1.0), tintC, 0.5), tintC, step(0.7, abs(wn.y)));
        diffuseColor.rgb = mix(diffuseColor.rgb, tint, lit * 0.9);`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        vec3 bk = max(texture2D(uBake, vBakeUv).rgb, gl_FragColor.rgb * uFloor); // 切开后露出来的面在烘焙里是全黑的，给它垫一点底光
        // 背对封面镜头的外墙（北面、西面）烘焙时只有一点环境光，绕到背面时是一块块深灰的板。只提亮暗的那些，明暗关系留着
        vec3 fn = normalize(cross(dFdx(vWp), dFdy(vWp)));
        float away = smoothstep(0.2, 0.65, -dot(fn.xz, vec2(0.7071))) * (1.0 - smoothstep(0.42, 0.7, dot(bk, vec3(0.299, 0.587, 0.114))));
        bk = mix(bk, 0.45 + 0.55 * bk, away);
        float inNav = 0.0; // 五间导航房间里的灯一直亮着，和剖面照片里亮灯的房间接上
        for (int i = 0; i < 5; i++) { vec3 q = step(uMin[i], vWp) * step(vWp, uMax[i]); inNav = max(inNav, q.x * q.y * q.z); }
        bk = mix(bk, (0.55 + 0.45 * dot(bk, vec3(0.299, 0.587, 0.114))) * vec3(0.97, 0.985, 1.0), uCool * (1.0 - inNav)); // 转正时其余房间的灯收掉、背光面提亮（烘焙的主光在南侧，北面偏暗），柔和的明暗留着
        // 封面图签“楼里有”：指到某一类，那几间房的灯单独亮着，其余暗下去
        float pkIn = 0.0, pkAny = 0.0;
        for (int i = 0; i < 5; i++) { vec3 q = step(uMin[i], vWp) * step(vWp, uMax[i]); pkIn = max(pkIn, q.x * q.y * q.z * uPeek[i]); pkAny = max(pkAny, uPeek[i]); }
        bk = mix(bk * mix(1.0, 0.68, pkAny), min(bk * 1.12, vec3(1.0)), pkIn);
        // 开场：楼先是暗的，灯一格一格亮起来。烘焙里灯光和棚光是合在一起的，这里按“偏暖的程度”估出灯光的部分，没亮的格子把它去掉
        if (uIntro < 1.0) {
          vec3 cell = floor(vec3(vWp.x / 5.2 + 0.3, vWp.y / 3.4, vWp.z / 5.2 + 0.6));
          float tOn = 0.08 + 0.74 * hash21(cell.xz + cell.y * 7.3); // 每一格开灯的时刻
          float on = smoothstep(tOn, tOn + 0.07, uIntro);
          on *= 1.0 - 0.35 * step(tOn + 0.07, uIntro) * step(uIntro, tOn + 0.11); // 刚亮时闪一下
          float lum = dot(bk, vec3(0.299, 0.587, 0.114)), warm = clamp((bk.r - bk.b) * 5.0, 0.0, 1.0);
          vec3 off = mix(bk, lum * vec3(0.5, 0.52, 0.56), warm) * 0.8;
          bk = mix(off, bk, on);
        }
        gl_FragColor.rgb = mix(gl_FragColor.rgb, bk, uBakeMix);
        float behind = max(vWp.z + uCut, 0.0);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uPaper, uFlat * 0.15 * smoothstep(0.4, 9.0, behind));
        if (!gl_FrontFacing) gl_FragColor = vec4(uPoche, 1.0);`);
  };
  return m;
}
const matWhite = buildingMaterial();
const matGlass = new THREE.MeshStandardMaterial({ color: 0xcecdcb, transparent: true, opacity: 0.16, roughness: 0.1, depthWrite: false, clippingPlanes: [clip], side: THREE.DoubleSide });
// 封面从东南看过来，北立面和西立面上的玻璃只能隔着楼看到。封面的玻璃几乎全透明，视线会一路穿出楼外，
// 看到黑背景（屋顶天井里那块黑洞就是这样来的）。这些“远侧玻璃”在从楼里往外看的时候，像亮着灯的房间的夜窗，泛一层室内的暖光。
const FAR_GLOW = { value: 1 }, FAR_COL = { value: new THREE.Color('#e8cfb4') }, FAR_RAY = { value: new THREE.Vector3() }, NAV_GLASS = { value: 0 }, NAV_COL = { value: new THREE.Color('#f0dcc8') }; // NAV_COL：剖面照片里亮灯房间的中间色
matGlass.onBeforeCompile = (s) => {
  centroidClip(s);
  Object.assign(s.uniforms, { uFarGlow: FAR_GLOW, uFarCol: FAR_COL, uRay: FAR_RAY, uNavGlass: NAV_GLASS, uNavCol: NAV_COL, uMin: U.uMin, uMax: U.uMax });
  s.vertexShader = s.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec3 aOut; varying vec3 vOut; varying vec3 vWpG;')
    .replace('#include <project_vertex>', '#include <project_vertex>\nvOut = aOut; vWpG = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vOut; varying vec3 vWpG; uniform float uFarGlow; uniform vec3 uFarCol; uniform vec3 uRay; uniform float uNavGlass; uniform vec3 uNavCol; uniform vec3 uMin[5]; uniform vec3 uMax[5];')
    .replace('#include <opaque_fragment>', `#include <opaque_fragment>
      float fg = uFarGlow * smoothstep(0.1, 0.35, dot(vOut, uRay)); // 视线朝楼外穿过这块玻璃时才亮
      // 转到剖面时，五间导航房间的玻璃被室内灯照着，是暖色的，和剖面照片里亮灯的房间接上
      float nav = 0.0;
      for (int i = 0; i < 5; i++) { vec3 q = step(uMin[i] - 0.25, vWpG) * step(vWpG, uMax[i] + 0.25); nav = max(nav, q.x * q.y * q.z); }
      gl_FragColor = mix(gl_FragColor, vec4(uFarCol, 0.85), fg);
      gl_FragColor = mix(gl_FragColor, vec4(uNavCol, 0.85), nav * uNavGlass);`);
};
// 给玻璃的每个三角形标记：沿它的法线方向，朝封面镜头一侧有楼、背向镜头一侧什么都没有，就是远侧玻璃，aOut 记下朝楼外的方向
function markFarGlass(glass, solids) {
  const geo = glass.geometry.index ? glass.geometry.toNonIndexed() : glass.geometry;
  glass.geometry = geo;
  const pos = geo.attributes.position, out = new Float32Array(pos.count * 3), rc = new THREE.Raycaster();
  rc.far = 60;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), cen = new THREE.Vector3(), ax = new THREE.Vector3(), back = new THREE.Vector3();
  const blocked = (dir) => { rc.set(cen.clone().addScaledVector(dir, 0.25), dir); return rc.intersectObjects(solids, false).length > 0; }; // 0.25 m：跳过玻璃自身的厚度
  for (let t = 0; t < pos.count; t += 3) {
    a.fromBufferAttribute(pos, t).applyMatrix4(glass.matrixWorld);
    b.fromBufferAttribute(pos, t + 1).applyMatrix4(glass.matrixWorld);
    c.fromBufferAttribute(pos, t + 2).applyMatrix4(glass.matrixWorld);
    n.subVectors(b, a).cross(back.subVectors(c, a)).normalize();
    if (Math.abs(n.x) > 0.9) ax.set(1, 0, 0); else if (Math.abs(n.z) > 0.9) ax.set(0, 0, 1); else continue; // 只看竖直的玻璃
    cen.copy(a).add(b).add(c).divideScalar(3);
    if (blocked(ax) && !blocked(back.copy(ax).negate())) for (let k = t; k < t + 3; k++) back.toArray(out, k * 3);
  }
  geo.setAttribute('aOut', new THREE.BufferAttribute(out, 3));
}
const matEdge = new THREE.LineBasicMaterial({ color: 0x1c1c1a, transparent: true, opacity: 0.22, clippingPlanes: [clip] });
matEdge.onBeforeCompile = (s) => {
  s.uniforms.uCut = U.uCut; s.uniforms.uFlat = U.uFlat;
  s.vertexShader = s.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vWp;')
    .replace('#include <project_vertex>', '#include <project_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vWp; uniform float uCut; uniform float uFlat;')
    .replace('#include <opaque_fragment>', `#include <opaque_fragment>
      gl_FragColor.a *= 1.0 - uFlat * 0.75 * smoothstep(0.4, 7.0, max(vWp.z + uCut, 0.0));`);
};

// 剖切断面：用模板缓冲数出剖切面上哪些位置落在实体内部，再在剖切面上铺一层红色。
// 这样墙和楼板互相穿插的地方也能画全，不会漏。
const stencilBase = { depthWrite: false, depthTest: false, colorWrite: false, stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc, clippingPlanes: [clip] };
const matStBack = new THREE.MeshBasicMaterial({ ...stencilBase, side: THREE.BackSide,
  stencilFail: THREE.IncrementWrapStencilOp, stencilZFail: THREE.IncrementWrapStencilOp, stencilZPass: THREE.IncrementWrapStencilOp });
const matStFront = new THREE.MeshBasicMaterial({ ...stencilBase, side: THREE.FrontSide,
  stencilFail: THREE.DecrementWrapStencilOp, stencilZFail: THREE.DecrementWrapStencilOp, stencilZPass: THREE.DecrementWrapStencilOp });
matStBack.onBeforeCompile = matStFront.onBeforeCompile = centroidClip;
const NIGHT = new THREE.Color('#16171b'), INK = new THREE.Color('#2b2a27'), CARD = new THREE.Color('#e9e8e5'), FAR = new THREE.Color('#cfcfd1'), tmpCol = new THREE.Color();
let GLASS_OP = 1;
const cap = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshBasicMaterial({
  color: U.uPoche.value, side: THREE.DoubleSide, stencilWrite: true, stencilRef: 0, stencilFunc: THREE.NotEqualStencilFunc,
  stencilFail: THREE.ReplaceStencilOp, stencilZFail: THREE.ReplaceStencilOp, stencilZPass: THREE.ReplaceStencilOp }));
cap.position.y = 8; cap.renderOrder = 1.1;
cap.onAfterRender = (r) => r.clearStencil();
scene.add(cap);

GLASS_OP = matGlass.opacity;

let loadedAt = 0;
new GLTFLoader().load('assets/building.glb?v=14', (g) => {
  const meshes = [];
  g.scene.traverse((o) => { if (o.isMesh) meshes.push(o); });
  for (const o of meshes) {
    const glass = o.material.name === 'glass';
    o.material = glass ? matGlass : matWhite;
    o.castShadow = !glass; o.receiveShadow = !glass;
    if (glass) continue;
    o.add(new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 30), matEdge));
    o.geometry.computeBoundingBox();
    const size = o.geometry.boundingBox.getSize(new THREE.Vector3());
    if (Math.min(size.x, size.y, size.z) < 0.01 || o.name.startsWith('sheets')) continue; // 没有厚度的面片不参与断面
    for (const m of [matStBack, matStFront]) { const st = new THREE.Mesh(o.geometry, m); st.renderOrder = 1; o.add(st); }
  }
  g.scene.updateMatrixWorld(true);
  for (const o of meshes) if (o.material === matGlass) markFarGlass(o, meshes);
  scene.add(g.scene);
  document.getElementById('loading').classList.add('done');
  document.body.classList.add('ready'); loadedAt = performance.now();
}, undefined, () => { document.getElementById('loading').textContent = '模型加载失败'; });

/* ------------------------------------------------------------------ 滚动 */
const track = document.getElementById('track');
for (let i = 0; i < N; i++) { const s = document.createElement('section'); s.id = 'k' + i; track.appendChild(s); }

// 页面本身不滚动。滚轮、触摸、按键只表达“往下 / 往上”的意图，一有动作转场立刻开始播放。
let dest = QS.has('k') ? Math.min(N - 1, Math.max(0, +QS.get('k'))) : 0;
function goTo(i) { dest = Math.min(N - 1, Math.max(0, i)); if (dest === 0 && focus >= 0) leave(); }
const inPanel = (e) => roomOpen || !quick.hidden || (e.target instanceof Element && e.target.closest('.card, .sheet, .room, .pop'));
addEventListener('wheel', (e) => {
  if (inPanel(e) || Math.abs(e.deltaY) < 3) return;
  if (e.deltaY > 0) goTo(1); else if (focus < 0) goTo(0);
}, { passive: true });
let touchY = null;
addEventListener('touchstart', (e) => { touchY = inPanel(e) ? null : e.touches[0].clientY; }, { passive: true });
addEventListener('touchmove', (e) => {
  if (touchY === null) return;
  const dy = e.touches[0].clientY - touchY;
  if (dy < -28) { goTo(1); touchY = null; } else if (dy > 28 && focus < 0) { goTo(0); touchY = null; }
}, { passive: true });
addEventListener('keydown', (e) => {
  if (roomOpen || !quick.hidden) return;
  if (['ArrowDown', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); goTo(1); }
  else if (['ArrowUp', 'PageUp', 'Home'].includes(e.key) && focus < 0) { e.preventDefault(); goTo(0); }
});
document.querySelector('.top .name').addEventListener('click', (e) => { e.preventDefault(); goTo(0); });

const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const tmpDir = new THREE.Vector3();
let progress = 0, navReady = false, lastT = performance.now();
const par = { x: 0, y: 0, tx: 0, ty: 0 }; // 封面上，楼跟着鼠标轻轻转一点
addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { par.tx = e.clientX / innerWidth * 2 - 1; par.ty = e.clientY / innerHeight * 2 - 1; } });
const snapUntil = QS.has('k') ? performance.now() + 2500 : 0; // 调试跳转时不播放转场
let forcedIntro = null; // 调试：__site.setIntro(0.5) 把开场亮灯停在某一帧
let forced = null; // 调试：__site.setProgress(0.5) 把转场停在某一帧
const SPEED = 1 / 2.6, SPEED_BACK = 1 / 2.0; // 转场按时间播放，整段约 2.6 秒
const hov = ROOMS.map(() => 0);
let arriveT = -99;
let hover = -1, legendCat = null, focus = -1, lastFocus = 0, focusF = 0;

function frameFor(k, aspect) {
  // 宽屏把建筑让到右侧，窄屏让到上方，给文字留位置
  const wide = aspect > 1.15, side = k.side ?? 0.19;
  let halfH = Math.max(k.halfH, k.halfW / (wide && k.fit ? aspect * (1 - side) : aspect));
  let tx = k.target[0], ty = k.target[1];
  let pan = 0;
  if (wide) pan = halfH * aspect * side; else ty -= halfH * 0.3;
  return { halfH, tx, ty, pan };
}

const kk = (x, lo, hi) => ease(THREE.MathUtils.clamp((x - lo) / (hi - lo), 0, 1));
function update() {
  const aspect = innerWidth / innerHeight;
  const now = performance.now(), dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  const goal = dest;
  if (forced !== null) progress = forced;
  else if (REDUCED || now < snapUntil) progress = goal;
  else progress += THREE.MathUtils.clamp(goal - progress, -SPEED_BACK * dt, SPEED * dt);
  const i = Math.min(N - 2, Math.floor(progress)), t = kk(progress - i, 0, 0.86);
  const a = KEYS[i], b = KEYS[i + 1], fa = frameFor(a, aspect), fb = frameFor(b, aspect);
  let halfH = lerp(fa.halfH, fb.halfH, t), tx = lerp(fa.tx, fb.tx, t), ty = lerp(fa.ty, fb.ty, t);
  let pan = lerp(fa.pan, fb.pan, t);
  // 点进某间房：镜头推近这间
  focusF += ((focus >= 0 ? 1 : 0) - focusF) * 0.09; if (focusF < 0.001) focusF = 0;
  // 入场：模型加载完，镜头从略远处推到位
  const arrive = loadedAt ? 1 - Math.pow(1 - Math.min(1, (now - loadedAt) / 1800), 3) : 0;
  halfH *= 1 + 0.07 * (1 - arrive) * (1 - progress);
  if (focusF > 0) {
    const fr = frameFor(roomKey(ROOMS[lastFocus]), aspect), e = ease(Math.min(1, focusF));
    halfH = lerp(halfH, fr.halfH, e); tx = lerp(tx, fr.tx, e); ty = lerp(ty, fr.ty, e); pan = lerp(pan, fr.pan, e);
  }
  let az, el, cut, bakeMix = 0, persp = 0;
  if (a.dir === b.dir) { az = a.dir.az; el = a.dir.el; cut = lerp(rc(a.cut), rc(b.cut), t); persp = a.dir === FRONT ? 1 : 0; }
  else {
    // 轴测 ↔ 剖面：先绕到背面（楼还是完整的），再把楼切开，最后带着切口转到正对剖面。
    // 切开之后的每一帧，剖切位置都是最终位置。
    const raw = progress - i, u = a.dir === AXON ? raw : 1 - raw, sectionCut = rc(a.dir === AXON ? b.cut : a.cut);
    const BACK = Math.PI * 0.75, k = (x, lo, hi) => ease(THREE.MathUtils.clamp((x - lo) / (hi - lo), 0, 1));
    // 时间表：0.04–0.24 切开 · 0–0.86 从东南绕到正北 · 0.5–0.86 压平成正视、转成和照片一样的透视 · 0.88–1 模型照片显影
    // 切口朝北，镜头还在东南侧时就切完：切的过程（剖切面扫过时留下的半截墙板、背光的深色墙面）看不到，绕过来看到的就是切好的剖面
    az = lerp(AXON.az, FRONT.az, 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, u / 0.86)));
    el = lerp(EL0, 0, k(u, 0.5, 0.86));
    persp = k(u, 0.5, 0.86); // 压平成正视的同时，轴测慢慢变成照片的透视
    cut = lerp(NOCUT, sectionCut, k(u, 0.04, 0.24));
    // 带室内灯的烘焙光影一路保留：切开之后看到的就是亮着灯的房间。
    // 转正的时候灯慢慢收掉大半，换成棚拍的白光，接上那张模型照片
    if (i === 0) { bakeMix = 1; U.uCool.value = k(u, 0.6, 0.86); } // 一直用烘焙光影，不换成实时光照（实时光照下的面是一块块平涂的灰，和前后都接不上）
    par.x += (par.tx - par.x) * 0.05; par.y += (par.ty - par.y) * 0.05;
    const still = 1 - k(u, 0, 0.25);
    az += par.x * 0.05 * still; el -= par.y * 0.02 * still;
  }
  tmpDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  // 取景：在过目标点、垂直于视线的平面上，画面框住宽 2·halfH·aspect、高 2·halfH 的一块，目标点在画面中心偏左 pan（把建筑让到画面右侧）。
  // 推拉变焦：相机沿视线从 D_AXON 推近到照片相机的距离，同时横移到照片相机的位置；参考平面上的取景保持不变，进深方向出现透视。
  // 正视时参考平面就是剖切面，相机正好在照片相机的位置上，所以剖面照片和实时画面每个深度都对得上
  camR.crossVectors(UP, tmpDir).normalize(); camU.crossVectors(tmpDir, camR);
  const D = 1 / lerp(1 / D_AXON, 1 / PHOTO_CAM.dist, persp);
  const lx = persp * ((PHOTO_CAM.x - tx) * camR.x + (PHOTO_CAM.y - ty) * camR.y);
  const ly = persp * ((PHOTO_CAM.x - tx) * camU.x + (PHOTO_CAM.y - ty) * camU.y);
  camE.set(tx, ty, 0).addScaledVector(tmpDir, cut * persp + D).addScaledVector(camR, lx).addScaledVector(camU, ly);
  camera.position.copy(camE); camera.up.copy(UP); camera.lookAt(camE.x - tmpDir.x, camE.y - tmpDir.y, camE.z - tmpDir.z);
  const near = Math.max(0.5, D - 150), far = D + 300, f = near / D, hw = halfH * aspect;
  camera.projectionMatrix.makePerspective((-hw - pan - lx) * f, (hw - pan - lx) * f, (halfH - ly) * f, (-halfH - ly) * f, near, far);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  camera.updateMatrixWorld();
  clip.constant = cut;

  // 正视剖面时减弱直射光、加强环境光，让切开的室内保持明亮
  const flat = THREE.MathUtils.clamp(1 - el / EL0, 0, 1);
  sun.intensity = lerp(2.1, 1.5, flat); hemi.intensity = lerp(1.5, 1.9, flat);
  sun.shadow.intensity = lerp(1, 0.42, flat);
  // 正视时光从观看者一侧低角度照进切口，楼板和侧墙在背墙上留下一道浅影，读得出进深
  const sa = az + lerp(0.5, 0.3, flat);
  sun.position.set(Math.sin(sa) * 40, lerp(30, 10, flat), Math.cos(sa) * 40);
  U.uCut.value = cut; U.uFlat.value = flat;
  U.uBakeMix.value = bakeMix; U.uFloor.value = 0.2 + 0.14 * kk(progress, 0.25, 0.5); // 没被灯照到的面不留死黑
  bakedGround.material.opacity = bakeMix * (1 - 0.8 * kk(progress, 0.55, 0.78)); ground.material.opacity = 0.13 * (1 - bakeMix); // 转低视角时台面上的暖光压成一条泥黄的带子，跟着其余房间的灯一起退掉
  sun.position.lerp(BAKED_SUN, bakeMix);
  cap.position.z = -cut + 0.002;
  // 转向剖面的路上，背景暗下来，剖断面从墨色变成白卡纸，暖光和线稿退掉，整体靠向后面那张模型照片的色调
  const night = kk(progress, 0.52, 0.82);
  U.uPoche.value.copy(CARD); cap.material.color.copy(CARD); U.uPaper.value.copy(FAR); // 剖断面一直是白卡纸
  matEdge.opacity = 0; // 不要线稿，只留干净的白模
  matWhite.color.copy(WALL0).lerp(WALL1, night);
  sun.color.copy(SUN0).lerp(SUN1, night); hemi.groundColor.copy(HEMI0).lerp(HEMI1, night);
  sun.shadow.intensity *= 1 - 0.45 * night;
  ground.material.opacity *= 1 - night; // 地面的影子在转暗时退掉，深色背景上只留模型
  // 封面上玻璃几乎是透明的，只带一点暖色，看到的是里面的灯光；转向剖面时变成无色的亚克力片（2026-12-10 去色，原来是浅青色）
  const acr = kk(progress, 0.5, 0.84);
  matGlass.color.copy(GLASS_WARM).lerp(GLASS_CLEAR, acr); matGlass.opacity = lerp(0.05, 0.48, acr);
  matGlass.emissive.copy(GLASS_LIT).multiplyScalar(0.38 * acr); // 浅色的亚克力片，自己带一点亮度；颜色、深浅按剖面照片里的玻璃对过（中性的浅灰，略偏暖）
  NAV_GLASS.value = acr;
  FAR_RAY.value.copy(tmpDir).negate(); FAR_GLOW.value = 1 - acr; // 玻璃变成亚克力片时，远侧玻璃的暖光一起收掉

  const ready = progress > 0.985;
  if (ready !== navReady) { navReady = ready; if (!ready) { focus = -1; hover = -1; } else arriveT = performance.now() / 1000; syncUI(); }
  ROOMS.forEach((r, n) => {
    const want = navReady && (hover === n || focus === n || legendCat === r.cat) ? 1 : 0;
    hov[n] += (want - hov[n]) * 0.12;
  });
  // 亮灯图同一时间只显示一张：常态是五间全亮；悬停、点进去或指到图例时，只留那一间（或那一类）亮着
  let key = null;
  if (navReady) {
    const n = focus >= 0 ? focus : hover;
    if (n >= 0) key = ROOMS[n].key;
    else if (legendCat) { const rs = ROOMS.filter(r => r.cat === legendCat); key = rs.length > 1 ? legendCat : rs[0].key; }
    else key = 'all';
  }
  for (const k in lit) lit[k].f += ((k === key ? 1 : 0) - lit[k].f) * (k === key ? 0.16 : 0.07);
  // 开场亮灯：模型到位后 0.4–2.6 秒，灯一格一格亮起来
  const intro = forcedIntro !== null ? forcedIntro : !loadedAt ? 0 : REDUCED ? 1 : THREE.MathUtils.clamp((now - loadedAt - 400) / 2200, 0, 1);
  U.uIntro.value = Math.max(intro, kk(progress, 0, 0.1)); bakedGround.material.opacity *= U.uIntro.value * U.uIntro.value; FAR_GLOW.value *= U.uIntro.value;
  ROOMS.forEach((r, n) => { U.uPeek.value[n] += ((peekCat === r.cat && progress < 0.02 ? 1 : 0) - U.uPeek.value[n]) * 0.1; });
  placeHits(); drawDeco();
  const coverOp = 1 - kk(progress, 0, 0.2);
  for (const el of coverEls) { el.style.opacity = coverOp; el.style.visibility = coverOp < 0.01 ? 'hidden' : ''; }
  introEl.style.transform = `translateY(calc(${introEl.dataset.base || '-50%'} - ${(1 - coverOp) * 18}px))`;
  nameEl.style.opacity = kk(progress, 0.12, 0.3); // 大标题退场后，名字出现在页眉
}
const introEl = document.getElementById('introCopy'), coverEls = [introEl, document.getElementById('plate')], nameEl = document.querySelector('.top .name');
const GLASS_WARM = new THREE.Color(0xffe6c2), GLASS_CLEAR = new THREE.Color(0xcecdcb), GLASS_LIT = new THREE.Color(0xb6b5b3);
const WALL0 = new THREE.Color(0xf1efea), WALL1 = new THREE.Color(0xf7f7f6), SUN0 = new THREE.Color(0xfff4e6), SUN1 = new THREE.Color(0xffffff), HEMI0 = new THREE.Color(0xd8d4cc), HEMI1 = new THREE.Color(0xcdd0d6);
const setIntroBase = () => { introEl.dataset.base = innerWidth <= 760 ? '0px' : '-50%'; };
addEventListener('resize', setIntroBase); setIntroBase();
document.getElementById('goSection').addEventListener('click', () => goTo(1));
// 图签上的“楼里有”：指上去预告那几间房，点了就剖开
let peekCat = null;
for (const b of document.querySelectorAll('.inside button')) {
  b.addEventListener('pointerenter', () => { peekCat = b.dataset.cat; });
  b.addEventListener('pointerleave', () => { peekCat = null; });
  b.addEventListener('click', () => { peekCat = null; goTo(1); });
}
// 问候语跟着访客当地的时间走
{ const h = new Date().getHours();
  document.getElementById('hello').textContent = h < 5 ? '夜深了，我是' : h < 11 ? '早上好，我是' : h < 13 ? '中午好，我是' : h < 18 ? '下午好，我是' : '晚上好，我是'; }

/* ------------------------------------------------------------------ 剖面导航 */
const hitsEl = document.getElementById('hits'), navPanel = document.getElementById('navPanel'), card = document.getElementById('card');
const touch = matchMedia('(hover: none)').matches;
const hitEls = ROOMS.map((r, n) => {
  const el = document.createElement('button');
  el.className = 'hit'; el.style.setProperty('--c', CATS[r.cat].color);
  el.setAttribute('aria-label', r.name);
  el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { hover = n; syncUI(); } });
  el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { hover = -1; syncUI(); } });
  el.addEventListener('click', () => { if (touch && hover !== n) { hover = n; syncUI(); } else enter(n); }); // 触屏：点一下预览，再点进入
  hitsEl.appendChild(el);
  return el;
});
const v3 = new THREE.Vector3();
const toScreen = (x, z) => { v3.set(x, z, -CUT).project(camera); return [(v3.x + 1) / 2 * innerWidth, (1 - v3.y) / 2 * innerHeight]; };
function placeHits() {
  const show = navReady && focusF < 0.03;
  hitsEl.classList.toggle('show', show);
  if (!show) return;
  ROOMS.forEach((r, n) => {
    const a = toScreen(r.box.x[0], r.box.z[0]), b = toScreen(r.box.x[1], r.box.z[1]), el = hitEls[n];
    el.style.left = Math.min(a[0], b[0]) + 'px'; el.style.top = Math.min(a[1], b[1]) + 'px';
    el.style.width = Math.abs(a[0] - b[0]) + 'px'; el.style.height = Math.abs(a[1] - b[1]) + 'px';
  });
}

/* ------------------------------------------------------------------ 剖面模型照片
   转正之后，实时模型换成 Blender 渲染的剖面白模（同一个正交视角，所以能严丝合缝地对上）。
   三层图：底图、整体暗下来的底图、每间房只有室内灯的图（用滤色叠加）。
   悬停时模型暗下来，那间房的灯亮起。 */
const PHOTO = { x: [14, -16], z: [17, -1] }; // 图片四边对应的位置（米），和 blender/section.py 里的 VIEW 一致
const photoEl = document.getElementById('photo');
const mk = (src, cls) => { const i = new Image(); i.src = src; i.className = cls; i.draggable = false; photoEl.appendChild(i); return i; };
mk('assets/section/section.jpg?v=10', 'base');
const nightEl = document.getElementById('night');
const lit = {};
['all', 'paper', ...ROOMS.map(r => r.key)].forEach(k => { lit[k] = { el: mk(`assets/section/lit-${k}.jpg?v=8`, 'light'), f: 0 }; });
function drawDeco() {
  const vis = kk(progress, 0.88, 1); // 镜头已经转正停稳，照片慢慢显影
  photoEl.style.opacity = vis; nightEl.style.opacity = kk(progress, 0.94, 1); // 深色底等照片差不多显出来再盖上，否则交叉淡入的中段整栋楼会暗一下
  if (!vis) return;
  const a = toScreen(PHOTO.x[0], PHOTO.z[0]), b = toScreen(PHOTO.x[1], PHOTO.z[1]);
  photoEl.style.transform = `translate(${a[0]}px, ${a[1]}px)`;
  photoEl.style.width = (b[0] - a[0]) + 'px'; photoEl.style.height = (b[1] - a[1]) + 'px';
  for (const k in lit) lit[k].el.style.opacity = lit[k].f.toFixed(3);
}

// 跟着鼠标走的小提示：房间名 + 进入
const tipEl = document.getElementById('tip');
addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') tipEl.style.transform = `translate(${e.clientX + 16}px, ${e.clientY + 18}px)`; });
const legendEl = document.getElementById('legend');
Object.entries(CATS).forEach(([k, c]) => {
  const b = document.createElement('button');
  b.style.setProperty('--c', c.color);
  b.innerHTML = `<span class="num">0${legendEl.children.length + 1}</span>${c.name}<small>${ROOMS.filter(r => r.cat === k).map(r => r.name).join(' · ')}</small>`;
  b.addEventListener('pointerenter', () => { legendCat = k; });
  b.addEventListener('pointerleave', () => { legendCat = null; });
  b.addEventListener('click', () => { const n = ROOMS.findIndex(r => r.cat === k); if (ROOMS.filter(r => r.cat === k).length === 1) enter(n); });
  legendEl.appendChild(b);
});
function syncUI() {
  const r = ROOMS[hover];
  hitEls.forEach((el, n) => el.classList.toggle('on', n === hover));
  tipEl.classList.toggle('show', !!r && focus < 0 && !touch); if (r) tipEl.firstElementChild.textContent = r.name;
  navPanel.hidden = !navReady || focus >= 0;
  document.getElementById('navEyebrow').textContent = r ? CATS[r.cat].name : '剖面 · 导航';
  document.getElementById('navTitle').textContent = r ? r.name : '一栋楼，五间房';
  document.getElementById('navBody').textContent = r ? r.line + (touch ? ' 再点一次进入。' : ' 点击进入。') : (touch ? '这是我读研时做的苏州葑门横街更新设计。亮着灯的房间可以进去，点一下看看。' : '这是我读研时做的苏州葑门横街更新设计。亮着灯的房间可以进去，把鼠标移上去看看。');
  card.hidden = focus < 0;
}
function enter(n) {
  focus = lastFocus = n; hover = -1;
  const r = ROOMS[n];
  document.getElementById('cardEyebrow').textContent = CATS[r.cat].name;
  document.getElementById('cardEyebrow').style.color = CATS[r.cat].color;
  document.getElementById('cardTitle').textContent = r.name;
  document.getElementById('cardPeriod').textContent = r.period;
  document.getElementById('cardBody').textContent = r.body;
  document.getElementById('cardItems').innerHTML = r.items.map(([a, b]) => `<li>${a}<small>${b}</small></li>`).join('');
  document.getElementById('cardItems').hidden = !r.items.length;
  document.getElementById('cardTodo').hidden = !r.todo; document.getElementById('cardTodo').textContent = r.todo || '';
  syncUI();
}
function leave() { focus = -1; syncUI(); }
document.getElementById('enterRoom').addEventListener('click', leave);
syncUI();

/* ------------------------------------------------------------------ 房间全景 */
const OLD_PANO = { pano: 'assets/pano.jpg', name: '旧版工作室（按悬挑盒子做的初稿）' };
const PANO_CAM = [6.485, 0.22, 10.65]; // Blender 坐标，朝 +y
const SPOTS = [
  { at: [5.82, 2.91, 10.3], label: 'SenHOME', eyebrow: '产品', title: 'SenHOME 网页端',
    body: '【占位】这里放可操作的产品演示：说一句话，隔壁那间房换一种风格。', link: ['打开 SenHOME', 'https://tools.senhome-ai.cn'] },
  { at: [7.36, 2.59, 9.98], label: '论文 2026', eyebrow: '研究', title: 'SceneHub · HiSQ-Bench',
    body: 'SceneHub（CAADRIA 2026）：人与 AI 协作生成室内场景。HiSQ-Bench（eCAADe 2026）：从“人住得好不好”评价生成结果，共 27 项指标。' },
  { at: [6.05, -2.32, 10.65], label: '论文 2024', eyebrow: '研究', title: 'Text to Terminal · ZoeLength',
    body: '读研期间发表于 eCAADe 2024：用文字生成航站楼布局；用一张照片测出室内尺寸。' },
  { at: [5.35, 0.07, 9.98], label: '这栋楼', eyebrow: '建筑', title: '葑门横街更新设计',
    body: '【占位】你现在就在这个模型里。苏州葑门横街历史街区更新设计，硕士期间作品。' },
];
const MEASURES = [
  { at: [6.44, 0.3, 9.25], text: '净宽 2.79 m' },
  { at: [6.44, 2.0, 12.15], text: '净高 3.00 m' },
  { at: [6.6, 1.5, 9.25], text: '回转直径 Ø 1.50 m · 达标' },
  { at: [5.9, 2.2, 9.95], text: '桌面高 0.74 m' },
];
const toYawPitch = (p) => {
  const dx = p[0] - PANO_CAM[0], dy = p[1] - PANO_CAM[1], dz = p[2] - PANO_CAM[2];
  return [Math.atan2(dx, dy), Math.atan2(dz, Math.hypot(dx, dy))];
};

const roomEl = document.getElementById('room'), panoCanvas = document.getElementById('pano'), spotsEl = document.getElementById('hotspots');
let pr, pScene, pCam, pMat, roomOpen = false, yaw = 0, pitch = -0.05, fov = 1.25, checkOn = false;
const spotEls = [], measureEls = [];

function initPano(url) {
  pr = new THREE.WebGLRenderer({ canvas: panoCanvas, antialias: false });
  pr.setPixelRatio(Math.min(devicePixelRatio, 2));
  pScene = new THREE.Scene(); pCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const tex = new THREE.TextureLoader().load(url, () => { if (roomOpen) drawPano(); });
  tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
  pMat = new THREE.ShaderMaterial({
    uniforms: { tex: { value: tex }, yaw: { value: 0 }, pitch: { value: 0 }, tanF: { value: 1 }, aspect: { value: 1 } },
    vertexShader: 'varying vec2 v; void main(){ v = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `varying vec2 v; uniform sampler2D tex; uniform float yaw, pitch, tanF, aspect;
      void main(){
        vec3 d = normalize(vec3(v.x * tanF * aspect, v.y * tanF, 1.0));
        float cp = cos(pitch), sp = sin(pitch);
        d = vec3(d.x, d.y * cp + d.z * sp, d.z * cp - d.y * sp);
        float cy = cos(yaw), sy = sin(yaw);
        d = vec3(d.x * cy + d.z * sy, d.y, d.z * cy - d.x * sy);
        vec2 uv = vec2(0.5 + atan(d.x, d.z) / 6.28318530718, 0.5 + asin(clamp(d.y, -1.0, 1.0)) / 3.14159265359);
        gl_FragColor = texture2D(tex, uv);
        #include <colorspace_fragment>
      }`,
  });
  pScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), pMat));
  SPOTS.forEach((s) => {
    const el = document.createElement('button'); el.className = 'spot'; el.dataset.label = s.label;
    el.addEventListener('click', () => openPop(s)); spotsEl.appendChild(el); spotEls.push(el);
  });
  MEASURES.forEach((m) => { const el = document.createElement('div'); el.className = 'measure'; el.textContent = m.text; el.hidden = true; spotsEl.appendChild(el); measureEls.push(el); });
}
function place(el, p, visible) {
  const [y0, p0] = toYawPitch(p);
  let x = Math.sin(y0) * Math.cos(p0), y = Math.sin(p0), z = Math.cos(y0) * Math.cos(p0);
  const cy = Math.cos(-yaw), sy = Math.sin(-yaw);
  [x, z] = [x * cy + z * sy, z * cy - x * sy];
  const cp = Math.cos(-pitch), sp = Math.sin(-pitch);
  [y, z] = [y * cp + z * sp, z * cp - y * sp];
  const tanF = Math.tan(fov / 2), aspect = innerWidth / innerHeight;
  const ok = visible && z > 0.05;
  el.style.display = ok ? '' : 'none';
  if (ok) { el.style.left = (0.5 + x / z / (tanF * aspect) / 2) * 100 + '%'; el.style.top = (0.5 - y / z / tanF / 2) * 100 + '%'; }
}
function drawPano() {
  pr.setSize(innerWidth, innerHeight, false);
  Object.assign(pMat.uniforms, {});
  pMat.uniforms.yaw.value = yaw; pMat.uniforms.pitch.value = pitch;
  pMat.uniforms.tanF.value = Math.tan(fov / 2); pMat.uniforms.aspect.value = innerWidth / innerHeight;
  pr.render(pScene, pCam);
  SPOTS.forEach((s, i) => place(spotEls[i], s.at, !checkOn));
  MEASURES.forEach((m, i) => { measureEls[i].hidden = false; place(measureEls[i], m.at, checkOn); });
}
function openRoom(c) {
  if (!pr) initPano(c.pano);
  document.getElementById('roomName').textContent = c.name;
  roomEl.hidden = false; roomOpen = true; document.body.style.overflow = 'hidden';
  yaw = -0.25; pitch = -0.06; drawPano();
}
function closeRoom() { roomEl.hidden = true; roomOpen = false; document.body.style.overflow = ''; document.getElementById('pop').hidden = true; }
document.getElementById('leaveRoom').addEventListener('click', closeRoom);
document.getElementById('toggleCheck').addEventListener('click', (e) => { checkOn = !checkOn; e.currentTarget.classList.toggle('on', checkOn); drawPano(); });
let drag = null;
panoCanvas.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY, yaw, pitch]; panoCanvas.setPointerCapture(e.pointerId); });
panoCanvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const k = fov / innerHeight;
  yaw = drag[2] - (e.clientX - drag[0]) * k; pitch = THREE.MathUtils.clamp(drag[3] + (e.clientY - drag[1]) * k, -1.2, 1.2);
  drawPano();
});
panoCanvas.addEventListener('pointerup', () => { drag = null; });
panoCanvas.addEventListener('wheel', (e) => { e.preventDefault(); fov = THREE.MathUtils.clamp(fov + e.deltaY * 0.001, 0.7, 1.6); drawPano(); }, { passive: false });

function openPop(s) {
  document.getElementById('popEyebrow').textContent = s.eyebrow;
  document.getElementById('popTitle').textContent = s.title;
  document.getElementById('popBody').textContent = s.body;
  const a = document.getElementById('popLink');
  a.hidden = !s.link; if (s.link) { a.textContent = s.link[0] + ' ↗'; a.href = s.link[1]; }
  document.getElementById('pop').hidden = false;
}
document.getElementById('popClose').addEventListener('click', () => { document.getElementById('pop').hidden = true; });

/* ------------------------------------------------------------------ 速览 */
const quick = document.getElementById('quick');
document.getElementById('openQuick').addEventListener('click', () => { quick.hidden = false; });
document.getElementById('closeQuick').addEventListener('click', () => { quick.hidden = true; });
quick.addEventListener('click', (e) => { if (e.target === quick) quick.hidden = true; });
addEventListener('keydown', (e) => { if (e.key === 'Escape') { quick.hidden = true; if (roomOpen) closeRoom(); else if (focus >= 0) leave(); } });

/* ------------------------------------------------------------------ 循环 */
function resize() { renderer.setSize(innerWidth, innerHeight, false); if (roomOpen) drawPano(); }
addEventListener('resize', resize); resize();
(function loop() {
  requestAnimationFrame(loop);
  if (roomOpen) return;
  update();
  renderer.render(scene, camera);
})();
// 微调剖切位置：按 [ 和 ] 每次移动 5 厘米，右下角显示当前数值
const tune = document.createElement('div');
tune.style.cssText = 'position:fixed;right:24px;bottom:18px;z-index:6;font-size:11px;letter-spacing:.1em;color:#7b7a74;display:none';
document.body.appendChild(tune);
addEventListener('keydown', (e) => {
  if (e.key !== '[' && e.key !== ']') return;
  CUT = Math.round((CUT + (e.key === ']' ? 0.05 : -0.05)) * 100) / 100;
  tune.style.display = 'block'; tune.textContent = '剖切位置 ' + CUT.toFixed(2) + ' m';
});
// 调试用：?k=5 直接跳到某一层，?room=1 直接进房间
const q = QS;
if (q.has('room')) setTimeout(() => openRoom(OLD_PANO), 600);
if (q.has('enter')) setTimeout(() => enter(+q.get('enter')), 1500);
window.__site = { scene, camera, THREE, U, goTo, openRoom: () => openRoom(OLD_PANO), enter, leave, setProgress: (p) => { forced = p; }, setIntro: (p) => { forcedIntro = p; }, setHover: (n) => { hover = n; syncUI(); }, state: () => ({ progress, navReady, hover, focus }) };
