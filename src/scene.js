import * as THREE from 'three';

const WIDTH = 1080;
const HEIGHT = 1920;
const TOTAL_DURATION = 30.0;

const glCanvas = document.getElementById('glCanvas');
const hudCanvas = document.getElementById('hudCanvas');
const compositeCanvas = document.getElementById('compositeCanvas');
const hudCtx = hudCanvas.getContext('2d');
const compCtx = compositeCanvas.getContext('2d');

// ---------------------------------------------------------------------------
// 1. WebGL Renderer & Scene Setup (Optimized for CPU SwiftShader Runners)
// ---------------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({
  canvas: glCanvas,
  antialias: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: true
});
renderer.setPixelRatio(1);
renderer.setSize(WIDTH, HEIGHT, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x16222f);
scene.fog = new THREE.FogExp2(0x16222f, 0.032);

const camera = new THREE.PerspectiveCamera(38, WIDTH / HEIGHT, 0.05, 80);
camera.position.set(0, 1.35, 5.2);

// ---------------------------------------------------------------------------
// 2. Procedural CanvasTexture Generators (Albedo, Bump, Roughness, Backdrop)
// ---------------------------------------------------------------------------
function makeKitchenBackdropTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, '#e8eef3');
  grad.addColorStop(0.45, '#cfd9e2');
  grad.addColorStop(1, '#9fb0bf');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Soft sunlit window bokeh patches (pre-blurred aesthetic without BokehPass)
  ctx.filter = 'blur(18px)';
  ctx.fillStyle = 'rgba(255, 250, 238, 0.72)';
  ctx.fillRect(45, 40, 175, 220);
  ctx.fillStyle = 'rgba(182, 206, 186, 0.45)';
  ctx.beginPath();
  ctx.arc(390, 290, 75, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(116, 136, 154, 0.45)';
  ctx.fillRect(0, 355, 512, 157);
  ctx.filter = 'none';

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSkinTextures() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#eab99f');
  g.addColorStop(0.5, '#e2ab8e');
  g.addColorStop(1, '#d4987b');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle warm subsurface micro-variation & pores
  for (let i = 0; i < 3200; i++) {
    const x = (i * 73) % 512;
    const y = (i * 137) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,220,205,0.06)' : 'rgba(175,105,82,0.05)';
    ctx.fillRect(x, y, 2, 2);
  }

  const albedo = new THREE.CanvasTexture(c);
  albedo.colorSpace = THREE.SRGBColorSpace;
  return albedo;
}

function makeMucosaTextures() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#e78593';
  ctx.fillRect(0, 0, 512, 512);

  // Longitudinal mucosal rugae folds & fine capillary network
  for (let x = 0; x < 512; x += 16) {
    const grad = ctx.createLinearGradient(x, 0, x + 16, 0);
    grad.addColorStop(0, 'rgba(182, 68, 86, 0.34)');
    grad.addColorStop(0.5, 'rgba(255, 178, 190, 0.28)');
    grad.addColorStop(1, 'rgba(182, 68, 86, 0.34)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, 16, 512);
  }

  ctx.strokeStyle = 'rgba(175, 42, 62, 0.25)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 48; i++) {
    ctx.beginPath();
    let sx = (i * 41) % 512;
    let sy = (i * 89) % 512;
    ctx.moveTo(sx, sy);
    for (let s = 0; s < 5; s++) {
      sx += Math.sin(i + s * 1.4) * 14;
      sy += 24;
      ctx.lineTo(sx, sy);
    }
    ctx.stroke();
  }

  // Bump map
  const b = document.createElement('canvas');
  b.width = 512;
  b.height = 512;
  const bctx = b.getContext('2d');
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 512, 512);
  for (let x = 0; x < 512; x += 16) {
    const bg = bctx.createLinearGradient(x, 0, x + 16, 0);
    bg.addColorStop(0, '#444444');
    bg.addColorStop(0.5, '#dcdcdc');
    bg.addColorStop(1, '#444444');
    bctx.fillStyle = bg;
    bctx.fillRect(x, 0, 16, 512);
  }

  const albedo = new THREE.CanvasTexture(c);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = albedo.wrapT = THREE.RepeatWrapping;
  albedo.repeat.set(2, 4);

  const bump = new THREE.CanvasTexture(b);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(2, 4);

  return { albedo, bump };
}

function makeFabricTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#334e68';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = 'rgba(255,255,255,0.04)';
  for (let y = 0; y < 256; y += 4) {
    ctx.fillRect(0, y, 256, 1);
  }
  for (let x = 0; x < 256; x += 4) {
    ctx.fillRect(x, 0, 1, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  return tex;
}

const kitchenTex = makeKitchenBackdropTexture();
const skinTex = makeSkinTextures();
const mucosaTex = makeMucosaTextures();
const fabricTex = makeFabricTexture();

// ---------------------------------------------------------------------------
// 3. Lighting Setup
// ---------------------------------------------------------------------------
const hemiLight = new THREE.HemisphereLight(0xf6fbff, 0x263547, 1.15);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xfff5e8, 2.1);
keyLight.position.set(3.2, 5.2, 4.4);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024, 1024);
keyLight.shadow.camera.near = 0.5;
keyLight.shadow.camera.far = 16;
keyLight.shadow.camera.left = -3.5;
keyLight.shadow.camera.right = 3.5;
keyLight.shadow.camera.top = 3.5;
keyLight.shadow.camera.bottom = -3.5;
keyLight.shadow.bias = -0.0005;
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0x7cc4fa, 0.85);
rimLight.position.set(-3.5, 2.5, -2.5);
scene.add(rimLight);

const internalLight = new THREE.PointLight(0xffb3c1, 0, 4.5);
internalLight.position.set(0, 0.9, 1.1);
scene.add(internalLight);

// ---------------------------------------------------------------------------
// 4. Kitchen Environment Backdrop
// ---------------------------------------------------------------------------
const kitchenGroup = new THREE.Group();
scene.add(kitchenGroup);

const backdropPlane = new THREE.Mesh(
  new THREE.PlaneGeometry(14, 18),
  new THREE.MeshBasicMaterial({ map: kitchenTex })
);
backdropPlane.position.set(0, 1.2, -5.5);
kitchenGroup.add(backdropPlane);

const counterMesh = new THREE.Mesh(
  new THREE.BoxGeometry(8, 1.4, 2.4),
  new THREE.MeshStandardMaterial({ color: 0xd9e2ec, roughness: 0.35, metalness: 0.05 })
);
counterMesh.position.set(0, -0.75, -0.4);
counterMesh.receiveShadow = true;
kitchenGroup.add(counterMesh);

// ---------------------------------------------------------------------------
// 5. Sculpted 3D Human Character (LatheGeometry + Subdivided Organic Meshes)
// ---------------------------------------------------------------------------
const humanGroup = new THREE.Group();
scene.add(humanGroup);

const skinMat = new THREE.MeshPhysicalMaterial({
  map: skinTex,
  roughness: 0.48,
  metalness: 0.0,
  sheen: 0.35,
  sheenColor: new THREE.Color(0xffb49a),
  transparent: true,
  opacity: 1.0
});

const shirtMat = new THREE.MeshStandardMaterial({
  map: fabricTex,
  roughness: 0.72,
  metalness: 0.04,
  transparent: true,
  opacity: 1.0
});

// Sculpted Torso using LatheGeometry profile
const torsoPts = [
  new THREE.Vector2(0.01, -0.85),
  new THREE.Vector2(0.46, -0.82),
  new THREE.Vector2(0.43, -0.25),
  new THREE.Vector2(0.52, 0.25),
  new THREE.Vector2(0.56, 0.56),
  new THREE.Vector2(0.24, 0.68),
  new THREE.Vector2(0.01, 0.69)
];
const torsoGeo = new THREE.LatheGeometry(torsoPts, 36);
torsoGeo.scale(1.05, 1.0, 0.64);
const torsoMesh = new THREE.Mesh(torsoGeo, shirtMat);
torsoMesh.position.set(0, 0.55, 0);
torsoMesh.castShadow = true;
torsoMesh.receiveShadow = true;
humanGroup.add(torsoMesh);

// Sculpted Neck using LatheGeometry
const neckPts = [
  new THREE.Vector2(0.19, 0.0),
  new THREE.Vector2(0.165, 0.14),
  new THREE.Vector2(0.155, 0.28),
  new THREE.Vector2(0.17, 0.42)
];
const neckGeo = new THREE.LatheGeometry(neckPts, 32);
const neckMesh = new THREE.Mesh(neckGeo, skinMat);
neckMesh.position.set(0, 1.18, 0.02);
neckMesh.castShadow = true;
humanGroup.add(neckMesh);

// Sculpted Head & Jaw Profile (LatheGeometry + Subdivided Brow/Nose)
const headGroup = new THREE.Group();
headGroup.position.set(0, 1.78, 0.05);
humanGroup.add(headGroup);

const headPts = [
  new THREE.Vector2(0.01, -0.26),
  new THREE.Vector2(0.13, -0.24),
  new THREE.Vector2(0.21, -0.14),
  new THREE.Vector2(0.245, 0.02),
  new THREE.Vector2(0.24, 0.16),
  new THREE.Vector2(0.18, 0.26),
  new THREE.Vector2(0.01, 0.29)
];
const headGeo = new THREE.LatheGeometry(headPts, 36);
headGeo.scale(0.92, 1.04, 1.02);
const headMesh = new THREE.Mesh(headGeo, skinMat);
headMesh.castShadow = true;
headGroup.add(headMesh);

// Sculpted Hair Cap
const hairPts = [
  new THREE.Vector2(0.242, 0.02),
  new THREE.Vector2(0.252, 0.14),
  new THREE.Vector2(0.20, 0.265),
  new THREE.Vector2(0.01, 0.305)
];
const hairGeo = new THREE.LatheGeometry(hairPts, 32);
hairGeo.scale(0.94, 1.05, 1.05);
const hairMat = new THREE.MeshStandardMaterial({
  color: 0x241c18,
  roughness: 0.62,
  transparent: true,
  opacity: 1.0
});
const hairMesh = new THREE.Mesh(hairGeo, hairMat);
hairMesh.position.set(0, 0.01, -0.02);
headGroup.add(hairMesh);

// Nose (Sculpted tapered cone/lathe)
const noseGeo = new THREE.ConeGeometry(0.032, 0.09, 16);
noseGeo.rotateX(Math.PI * 0.42);
const noseMesh = new THREE.Mesh(noseGeo, skinMat);
noseMesh.position.set(0, -0.01, 0.245);
headGroup.add(noseMesh);

// Expressive Eyes & Eyelids
const eyeWhiteMat = new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.15, clearcoat: 1.0, transparent: true, opacity: 1 });
const irisMat = new THREE.MeshStandardMaterial({ color: 0x3b281e, roughness: 0.25, transparent: true, opacity: 1 });

function createEye(xOffset) {
  const g = new THREE.Group();
  g.position.set(xOffset, 0.04, 0.215);
  const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.028, 20, 20), eyeWhiteMat);
  sclera.scale.set(1.1, 0.85, 0.85);
  g.add(sclera);

  const iris = new THREE.Mesh(new THREE.SphereGeometry(0.015, 16, 16), irisMat);
  iris.position.set(0, 0, 0.018);
  g.add(iris);

  const brow = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.007, 0.042, 6, 12),
    hairMat
  );
  brow.rotation.z = Math.PI / 2 + (xOffset > 0 ? -0.08 : 0.08);
  brow.position.set(0, 0.038, 0.014);
  g.add(brow);
  return { group: g, brow };
}
const leftEye = createEye(-0.082);
const rightEye = createEye(0.082);
headGroup.add(leftEye.group, rightEye.group);

// Mouth (Subtle expression curve)
const mouthCurve = new THREE.CatmullRomCurve3([
  new THREE.Vector3(-0.045, -0.105, 0.228),
  new THREE.Vector3(0, -0.11, 0.236),
  new THREE.Vector3(0.045, -0.105, 0.228)
]);
const mouthMesh = new THREE.Mesh(
  new THREE.TubeGeometry(mouthCurve, 16, 0.006, 8, false),
  new THREE.MeshStandardMaterial({ color: 0xb86b64, roughness: 0.5, transparent: true, opacity: 1 })
);
headGroup.add(mouthMesh);

// Articulated Right Arm & Hand Holding Refractive Glass Tumbler
const armGroup = new THREE.Group();
armGroup.position.set(0.52, 0.98, 0.08);
humanGroup.add(armGroup);

const upperArmCurve = new THREE.CatmullRomCurve3([
  new THREE.Vector3(0, 0, 0),
  new THREE.Vector3(0.14, -0.28, 0.16),
  new THREE.Vector3(0.02, -0.42, 0.44)
]);
const armMesh = new THREE.Mesh(
  new THREE.TubeGeometry(upperArmCurve, 24, 0.085, 16, false),
  shirtMat
);
armGroup.add(armMesh);

const handMesh = new THREE.Mesh(
  new THREE.SphereGeometry(0.075, 20, 20),
  skinMat
);
handMesh.scale.set(0.95, 1.15, 1.1);
handMesh.position.set(0.01, -0.42, 0.47);
armGroup.add(handMesh);

// Refractive Glass Tumbler + Dynamic Water Level
const glassGroup = new THREE.Group();
glassGroup.position.set(-0.04, -0.36, 0.54);
armGroup.add(glassGroup);

const glassPts = [
  new THREE.Vector2(0.001, 0.0),
  new THREE.Vector2(0.078, 0.0),
  new THREE.Vector2(0.095, 0.26),
  new THREE.Vector2(0.088, 0.26),
  new THREE.Vector2(0.072, 0.018),
  new THREE.Vector2(0.001, 0.018)
];
const glassMat = new THREE.MeshPhysicalMaterial({
  color: 0xeaf6ff,
  roughness: 0.06,
  metalness: 0.0,
  transmission: 0.88,
  ior: 1.5,
  thickness: 0.12,
  transparent: true,
  opacity: 0.85
});
const glassMesh = new THREE.Mesh(new THREE.LatheGeometry(glassPts, 32), glassMat);
glassGroup.add(glassMesh);

const waterMat = new THREE.MeshPhysicalMaterial({
  color: 0x38bdf8,
  roughness: 0.08,
  transmission: 0.78,
  ior: 1.333,
  transparent: true,
  opacity: 0.78
});
const glassWaterMesh = new THREE.Mesh(
  new THREE.CylinderGeometry(0.084, 0.072, 0.21, 28),
  waterMat
);
glassWaterMesh.position.y = 0.125;
glassGroup.add(glassWaterMesh);

// Left Hand holding a Capsule in Beat 1
const leftArmGroup = new THREE.Group();
leftArmGroup.position.set(-0.52, 0.98, 0.08);
humanGroup.add(leftArmGroup);

const leftArmCurve = new THREE.CatmullRomCurve3([
  new THREE.Vector3(0, 0, 0),
  new THREE.Vector3(-0.12, -0.28, 0.16),
  new THREE.Vector3(0.04, -0.38, 0.46)
]);
leftArmGroup.add(new THREE.Mesh(new THREE.TubeGeometry(leftArmCurve, 20, 0.085, 16, false), shirtMat));

const leftHandMesh = new THREE.Mesh(new THREE.SphereGeometry(0.072, 20, 20), skinMat);
leftHandMesh.position.set(0.05, -0.38, 0.49);
leftArmGroup.add(leftHandMesh);

// Helper to build a two-tone glossy gelatin capsule with internal micro-pellets
function createGelatinCapsule(scale = 1.0) {
  const capGroup = new THREE.Group();
  capGroup.scale.setScalar(scale);

  const halfPts = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(0.022, 0.0),
    new THREE.Vector2(0.022, 0.032),
    new THREE.Vector2(0.016, 0.048),
    new THREE.Vector2(0.001, 0.054)
  ];
  const halfGeo = new THREE.LatheGeometry(halfPts, 24);

  const amberShellMat = new THREE.MeshPhysicalMaterial({
    color: 0xf59e0b,
    roughness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    transmission: 0.45,
    transparent: true,
    opacity: 0.92
  });
  const whiteShellMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08
  });

  const topHalf = new THREE.Mesh(halfGeo, amberShellMat);
  capGroup.add(topHalf);

  const bottomHalf = new THREE.Mesh(halfGeo, whiteShellMat);
  bottomHalf.rotation.x = Math.PI;
  capGroup.add(bottomHalf);

  // Tiny internal drug granules visible through translucent amber cap
  const granuleGeo = new THREE.SphereGeometry(0.0042, 8, 8);
  const granuleMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.3 });
  for (let i = 0; i < 16; i++) {
    const g = new THREE.Mesh(granuleGeo, granuleMat);
    const angle = i * 2.39996;
    const rad = 0.008 + (i % 3) * 0.003;
    g.position.set(Math.cos(angle) * rad, 0.006 + (i % 5) * 0.007, Math.sin(angle) * rad);
    capGroup.add(g);
  }

  return { group: capGroup, topHalf, bottomHalf, amberShellMat, whiteShellMat };
}

const handCapsule = createGelatinCapsule(0.85);
handCapsule.group.position.set(0.05, -0.30, 0.52);
handCapsule.group.rotation.z = 0.45;
leftArmGroup.add(handCapsule.group);

// ---------------------------------------------------------------------------
// 6. Detailed 3D Anatomical Esophagus Cutaway Assembly
// ---------------------------------------------------------------------------
const anatomyGroup = new THREE.Group();
anatomyGroup.position.set(0, 0.92, 0.14);
anatomyGroup.visible = false;
scene.add(anatomyGroup);

// Esophageal centerline spline (top pharynx down to lower esophageal sphincter)
const esoCurve = new THREE.CatmullRomCurve3([
  new THREE.Vector3(-0.02, 0.72, 0.02),
  new THREE.Vector3(0.01, 0.44, 0.0),
  new THREE.Vector3(0.035, 0.16, -0.02), // mid-esophageal aortic arch constriction
  new THREE.Vector3(0.01, -0.14, 0.0),
  new THREE.Vector3(-0.03, -0.44, 0.03),
  new THREE.Vector3(-0.08, -0.68, 0.05)
]);

// Build open-front cutaway esophageal wall (thetaLength = 1.32 * PI so interior lumen is fully visible)
const radialSegs = 40;
const tubularSegs = 96;
const baseRadius = 0.145;
const esoGeo = new THREE.TubeGeometry(esoCurve, tubularSegs, baseRadius, radialSegs, false);

// Carve open the front window & store rest positions for peristalsis + lesion vertex colors
const posAttr = esoGeo.attributes.position;
const basePositions = new Float32Array(posAttr.array.length);
const colors = new Float32Array(posAttr.count * 3);
const ringIndices = new Float32Array(posAttr.count);
const radialAngles = new Float32Array(posAttr.count);

for (let i = 0; i <= tubularSegs; i++) {
  const centerPt = esoCurve.getPointAt(i / tubularSegs);
  for (let j = 0; j <= radialSegs; j++) {
    const idx = i * (radialSegs + 1) + j;
    const theta = (j / radialSegs) * Math.PI * 2;
    radialAngles[idx] = theta;
    ringIndices[idx] = i / tubularSegs;

    let vx = posAttr.getX(idx);
    let vy = posAttr.getY(idx);
    let vz = posAttr.getZ(idx);

    // Flatten/recess front-facing vertices (vz > centerPt.z) to create a clean anatomical longitudinal cutaway
    const dz = vz - centerPt.z;
    if (dz > 0.025) {
      vz = centerPt.z + 0.025;
      // Slightly flare cut edges for realistic wall thickness
      vx = centerPt.x + (vx - centerPt.x) * 1.12;
    }

    posAttr.setXYZ(idx, vx, vy, vz);
    basePositions[idx * 3] = vx;
    basePositions[idx * 3 + 1] = vy;
    basePositions[idx * 3 + 2] = vz;

    colors[idx * 3] = 0.94;
    colors[idx * 3 + 1] = 0.56;
    colors[idx * 3 + 2] = 0.62;
  }
}
esoGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
esoGeo.computeVertexNormals();

const esoMat = new THREE.MeshPhysicalMaterial({
  map: mucosaTex.albedo,
  bumpMap: mucosaTex.bump,
  bumpScale: 0.012,
  vertexColors: true,
  roughness: 0.2,
  metalness: 0.0,
  clearcoat: 0.92,
  clearcoatRoughness: 0.12,
  side: THREE.DoubleSide
});
const esoMesh = new THREE.Mesh(esoGeo, esoMat);
anatomyGroup.add(esoMesh);

// Outer muscular ring ribs framing the cutaway
const outerWallMat = new THREE.MeshStandardMaterial({
  color: 0xa63a49,
  roughness: 0.55,
  side: THREE.DoubleSide
});
for (let r = 0; r < 14; r++) {
  const u = 0.04 + (r / 13) * 0.92;
  const pt = esoCurve.getPointAt(u);
  const tangent = esoCurve.getTangentAt(u);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(baseRadius * 1.07, 0.012, 10, 32, Math.PI * 1.12),
    outerWallMat
  );
  ring.position.copy(pt);
  ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tangent);
  ring.rotateZ(Math.PI * 0.94);
  anatomyGroup.add(ring);
}

// Active Pill inside Esophagus (used in Beats 1, 2, 3, 5, 6, 7)
const lumenCapsule = createGelatinCapsule(1.18);
anatomyGroup.add(lumenCapsule.group);

// Micro-adhesive mucus bridges (visible when stuck in Beats 3, 5, 6)
const mucusGroup = new THREE.Group();
anatomyGroup.add(mucusGroup);
const mucusMat = new THREE.MeshPhysicalMaterial({
  color: 0xffe4e6,
  roughness: 0.1,
  transmission: 0.7,
  transparent: true,
  opacity: 0.85
});
for (let m = 0; m < 6; m++) {
  const strand = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.006, 0.045, 8), mucusMat);
  strand.position.set(0.025, (m - 2.5) * 0.016, -0.01);
  strand.rotation.z = Math.PI / 2 + (m % 2 === 0 ? 0.18 : -0.18);
  mucusGroup.add(strand);
}

// Water Bolus Wave inside Esophagus (Full glass vs. Thin one-sip trickle)
const waterBolusGroup = new THREE.Group();
anatomyGroup.add(waterBolusGroup);

const bolusMat = new THREE.MeshPhysicalMaterial({
  color: 0x38bdf8,
  emissive: 0x0284c7,
  emissiveIntensity: 0.25,
  roughness: 0.05,
  transmission: 0.82,
  ior: 1.333,
  transparent: true,
  opacity: 0.75
});

const waterDrops = [];
for (let w = 0; w < 28; w++) {
  const drop = new THREE.Mesh(new THREE.SphereGeometry(0.045, 14, 14), bolusMat);
  waterBolusGroup.add(drop);
  waterDrops.push(drop);
}

// Dissolving Drug Particles (Beat 5 & 6)
const drugParticlesGroup = new THREE.Group();
anatomyGroup.add(drugParticlesGroup);
const drugParticles = [];
const drugPartMat = new THREE.MeshStandardMaterial({
  color: 0xfbbf24,
  emissive: 0xf59e0b,
  emissiveIntensity: 0.65,
  roughness: 0.3
});
for (let p = 0; p < 36; p++) {
  const pt = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 8, 8), drugPartMat);
  drugParticlesGroup.add(pt);
  drugParticles.push({
    mesh: pt,
    angle: (p * 137.5 * Math.PI) / 180,
    speed: 0.4 + (p % 5) * 0.15,
    offset: (p % 9) * 0.11
  });
}

// ---------------------------------------------------------------------------
// 7. Side-by-Side Capsule vs. Tablet Macro Comparison Rig (Beat 4: 09s–13s)
// ---------------------------------------------------------------------------
const compareGroup = new THREE.Group();
compareGroup.position.set(0, 1.05, 0.45);
compareGroup.visible = false;
scene.add(compareGroup);

function createMucosalStrip(xPos) {
  const stripGeo = new THREE.PlaneGeometry(0.32, 1.05, 16, 32);
  const stripMat = new THREE.MeshPhysicalMaterial({
    map: mucosaTex.albedo,
    bumpMap: mucosaTex.bump,
    bumpScale: 0.015,
    roughness: 0.18,
    clearcoat: 0.95
  });
  const mesh = new THREE.Mesh(stripGeo, stripMat);
  mesh.position.set(xPos, 0, -0.05);
  return mesh;
}

compareGroup.add(createMucosalStrip(-0.24)); // Left: Smooth Tablet
compareGroup.add(createMucosalStrip(0.24));  // Right: Gelatin Capsule

// Left: Smooth Film-Coated Tablet (LatheGeometry beveled disc)
const tabletPts = [
  new THREE.Vector2(0.001, -0.016),
  new THREE.Vector2(0.036, -0.016),
  new THREE.Vector2(0.044, -0.008),
  new THREE.Vector2(0.044, 0.008),
  new THREE.Vector2(0.036, 0.016),
  new THREE.Vector2(0.001, 0.016)
];
const tabletGeo = new THREE.LatheGeometry(tabletPts, 32);
tabletGeo.rotateX(Math.PI / 2);
const tabletMat = new THREE.MeshPhysicalMaterial({
  color: 0xffffff,
  roughness: 0.12,
  clearcoat: 1.0
});
const compareTablet = new THREE.Mesh(tabletGeo, tabletMat);
compareGroup.add(compareTablet);

// Right: Gelatin Capsule sticking to tissue
const compareCapsule = createGelatinCapsule(1.45);
compareCapsule.group.position.set(0.24, 0.02, 0.015);
compareCapsule.group.rotation.z = 0.14;
compareGroup.add(compareCapsule.group);

// ---------------------------------------------------------------------------
// 8. Deterministic Animation & Peristalsis Update Function
// ---------------------------------------------------------------------------
function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}
function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}
function lerp(a, b, t) {
  return a + (b - a) * t;
}

function updateEsophagusDeformation(t, peristalsisPhase, lesionIntensity) {
  const pos = esoGeo.attributes.position;
  const col = esoGeo.attributes.color;
  const stuckU = 0.46; // Mid-esophageal constriction point

  for (let idx = 0; idx < pos.count; idx++) {
    const u = ringIndices[idx];
    const theta = radialAngles[idx];
    const bx = basePositions[idx * 3];
    const by = basePositions[idx * 3 + 1];
    const bz = basePositions[idx * 3 + 2];

    // Smooth traveling peristaltic contraction wave
    const wave = Math.sin((u * 3.2 - peristalsisPhase) * Math.PI * 2);
    const constrict = 1.0 - 0.08 * Math.max(0, wave);

    const centerPt = esoCurve.getPointAt(u);
    const dx = bx - centerPt.x;
    const dz = bz - centerPt.z;

    pos.setXYZ(idx, centerPt.x + dx * constrict, by, centerPt.z + dz * constrict);

    // Localized crimson chemical burn patch around u = 0.46 on the inner right wall
    const du = (u - stuckU) * 6.5;
    const dTheta = Math.sin(theta) > 0 ? 0 : 1.5;
    const dist = Math.sqrt(du * du + dTheta * dTheta);
    const burn = clamp01(1.0 - dist) * lesionIntensity;

    // Healthy pink (0.94, 0.56, 0.62) -> Inflamed crimson (0.72, 0.09, 0.13)
    col.setXYZ(
      idx,
      lerp(0.94, 0.72, burn),
      lerp(0.56, 0.09, burn),
      lerp(0.62, 0.13, burn)
    );
  }
  pos.needsUpdate = true;
  col.needsUpdate = true;
  esoGeo.computeVertexNormals();
}

// ---------------------------------------------------------------------------
// 9. 2D Medical HUD Overlays & Synchronized Pill Captions
// ---------------------------------------------------------------------------
const CAPTIONS = [
  { start: 0.0, end: 3.0, text: 'Every pill you swallow actually needs a FULL GLASS of water to travel safely.', highlight: 'FULL GLASS' },
  { start: 3.0, end: 6.0, text: 'When you wash it down with just a single tiny sip, the pill can GET STUCK halfway down.', highlight: 'GET STUCK' },
  { start: 6.0, end: 9.0, text: 'Instead of reaching your stomach, it parks directly against the moist lining of your FOOD PIPE.', highlight: 'FOOD PIPE' },
  { start: 9.0, end: 13.0, text: 'Gelatin capsules are actually THREE TIMES MORE LIKELY to adhere to that tissue than smooth tablets.', highlight: 'THREE TIMES MORE LIKELY' },
  { start: 13.0, end: 17.0, text: 'Trapped in place, the outer shell slowly dissolves and releases concentrated medicine onto THAT ONE SPOT.', highlight: 'THAT ONE SPOT' },
  { start: 17.0, end: 21.0, text: 'Roughly two hours later, that localized chemical irritation triggers a sharp CHEST PAIN that makes every swallow hurt.', highlight: 'CHEST PAIN' },
  { start: 21.0, end: 26.0, text: 'To protect your esophagus, always drink a FULL GLASS OF WATER and stay upright for at least ten minutes afterward.', highlight: 'FULL GLASS OF WATER' },
  { start: 26.0, end: 30.0, text: 'Be honest with yourself—do you take your pills with a full glass, a quick sip, or completely DRY?', highlight: 'DRY' }
];

function projectToScreen(worldVec) {
  const v = worldVec.clone().project(camera);
  return {
    x: (v.x * 0.5 + 0.5) * WIDTH,
    y: (-v.y * 0.5 + 0.5) * HEIGHT
  };
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function renderHUDAndCaptions(t, pillWorldPos) {
  hudCtx.clearRect(0, 0, WIDTH, HEIGHT);

  // Subtle top progress bar
  hudCtx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  hudCtx.fillRect(60, 56, WIDTH - 120, 6);
  hudCtx.fillStyle = '#fbbf24';
  hudCtx.fillRect(60, 56, (WIDTH - 120) * clamp01(t / TOTAL_DURATION), 6);

  // Beat 1 (00:00–00:03): Hydration Protocol Badge
  if (t < 3.0) {
    const alpha = smoothstep(0.0, 0.35, t) * (1 - smoothstep(2.6, 3.0, t));
    hudCtx.save();
    hudCtx.globalAlpha = alpha;
    drawRoundedRect(hudCtx, 74, 120, 440, 84, 20);
    hudCtx.fillStyle = 'rgba(13, 25, 38, 0.82)';
    hudCtx.fill();
    hudCtx.strokeStyle = '#38bdf8';
    hudCtx.lineWidth = 3;
    hudCtx.stroke();

    hudCtx.fillStyle = '#38bdf8';
    hudCtx.font = '700 24px sans-serif';
    hudCtx.fillText('SAFE TRANSIT REQUIREMENT', 102, 156);
    hudCtx.fillStyle = '#ffffff';
    hudCtx.font = '800 30px sans-serif';
    hudCtx.fillText('240 mL (1 FULL GLASS)', 102, 190);
    hudCtx.restore();
  }

  // Beat 3 (00:06–00:09): Target Lock Reticle ("STUCK: MID-ESOPHAGUS")
  if (t >= 6.0 && t < 9.0) {
    const alpha = smoothstep(6.0, 6.3, t) * (1 - smoothstep(8.7, 9.0, t));
    const scr = projectToScreen(pillWorldPos);
    const pulse = 1 + Math.sin(t * 10) * 0.08;

    hudCtx.save();
    hudCtx.globalAlpha = alpha;
    hudCtx.strokeStyle = '#fbbf24';
    hudCtx.lineWidth = 4;
    hudCtx.beginPath();
    hudCtx.arc(scr.x, scr.y, 68 * pulse, 0, Math.PI * 2);
    hudCtx.stroke();

    hudCtx.setLineDash([10, 8]);
    hudCtx.beginPath();
    hudCtx.arc(scr.x, scr.y, 92, t * 1.5, t * 1.5 + Math.PI * 1.5);
    hudCtx.stroke();
    hudCtx.setLineDash([]);

    // Leader line to badge
    hudCtx.beginPath();
    hudCtx.moveTo(scr.x + 65, scr.y - 45);
    hudCtx.lineTo(scr.x + 150, scr.y - 125);
    hudCtx.lineTo(scr.x + 410, scr.y - 125);
    hudCtx.stroke();

    drawRoundedRect(hudCtx, scr.x + 140, scr.y - 185, 340, 54, 12);
    hudCtx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    hudCtx.fill();
    hudCtx.fillStyle = '#fbbf24';
    hudCtx.font = '800 24px sans-serif';
    hudCtx.fillText('STUCK: MID-ESOPHAGUS', scr.x + 160, scr.y - 150);
    hudCtx.restore();
  }

  // Beat 4 (00:09–00:13): Capsule vs. Tablet Comparison Callout
  if (t >= 9.0 && t < 13.0) {
    const alpha = smoothstep(9.0, 9.3, t) * (1 - smoothstep(12.6, 13.0, t));
    hudCtx.save();
    hudCtx.globalAlpha = alpha;

    // Top banner badge
    drawRoundedRect(hudCtx, 150, 140, 780, 96, 24);
    hudCtx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    hudCtx.fill();
    hudCtx.strokeStyle = '#fbbf24';
    hudCtx.lineWidth = 3;
    hudCtx.stroke();

    hudCtx.fillStyle = '#fbbf24';
    hudCtx.font = '900 34px sans-serif';
    hudCtx.textAlign = 'center';
    hudCtx.fillText('3x MORE LIKELY TO STICK', WIDTH / 2, 185);
    hudCtx.fillStyle = '#e2e8f0';
    hudCtx.font = '600 24px sans-serif';
    hudCtx.fillText('GELATIN CAPSULE VS. FILM-COATED TABLET', WIDTH / 2, 220);

    // Column labels
    drawRoundedRect(hudCtx, 130, 1320, 350, 74, 16);
    hudCtx.fillStyle = 'rgba(16, 185, 129, 0.22)';
    hudCtx.fill();
    hudCtx.strokeStyle = '#10b981';
    hudCtx.stroke();
    hudCtx.fillStyle = '#6ee7b7';
    hudCtx.font = '800 26px sans-serif';
    hudCtx.fillText('TABLET: SLIDES FREE', 305, 1366);

    drawRoundedRect(hudCtx, 600, 1320, 350, 74, 16);
    hudCtx.fillStyle = 'rgba(239, 68, 68, 0.24)';
    hudCtx.fill();
    hudCtx.strokeStyle = '#ef4444';
    hudCtx.stroke();
    hudCtx.fillStyle = '#fca5a5';
    hudCtx.font = '800 26px sans-serif';
    hudCtx.fillText('CAPSULE: BONDS FAST', 775, 1366);
    hudCtx.textAlign = 'left';
    hudCtx.restore();
  }

  // Beat 5 (00:13–00:17): Localized Chemical Concentration Arrow HUD
  if (t >= 13.0 && t < 17.0) {
    const alpha = smoothstep(13.0, 13.3, t) * (1 - smoothstep(16.6, 17.0, t));
    const scr = projectToScreen(pillWorldPos);
    hudCtx.save();
    hudCtx.globalAlpha = alpha;
    drawRoundedRect(hudCtx, 130, 150, 820, 88, 22);
    hudCtx.fillStyle = 'rgba(127, 29, 29, 0.88)';
    hudCtx.fill();
    hudCtx.strokeStyle = '#f87171';
    hudCtx.lineWidth = 3;
    hudCtx.stroke();
    hudCtx.fillStyle = '#ffffff';
    hudCtx.font = '800 30px sans-serif';
    hudCtx.textAlign = 'center';
    hudCtx.fillText('LOCALIZED MUCOSAL DISSOLUTION (2 cm ZONE)', WIDTH / 2, 204);
    hudCtx.textAlign = 'left';

    // Concentration arrow pointing into wall
    hudCtx.strokeStyle = '#fbbf24';
    hudCtx.lineWidth = 5;
    hudCtx.beginPath();
    hudCtx.moveTo(scr.x - 120, scr.y);
    hudCtx.lineTo(scr.x - 28, scr.y);
    hudCtx.stroke();
    hudCtx.restore();
  }

  // Beat 6 (00:17–00:21): Radial "02:00 HRS" Timer & Pain-Pulse Rings
  if (t >= 17.0 && t < 21.0) {
    const p = clamp01((t - 17.0) / 4.0);
    const alpha = smoothstep(17.0, 17.25, t) * (1 - smoothstep(20.7, 21.0, t));
    const scr = projectToScreen(pillWorldPos);

    hudCtx.save();
    hudCtx.globalAlpha = alpha;

    // Radiating pain waves
    for (let r = 0; r < 3; r++) {
      const waveProg = ((t * 1.4 + r * 0.33) % 1);
      hudCtx.strokeStyle = `rgba(239, 68, 68, ${1 - waveProg})`;
      hudCtx.lineWidth = 4;
      hudCtx.beginPath();
      hudCtx.arc(scr.x, scr.y, 40 + waveProg * 190, 0, Math.PI * 2);
      hudCtx.stroke();
    }

    // Radial clock badge top-right
    const cx = 860, cy = 240, rad = 84;
    hudCtx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    hudCtx.beginPath();
    hudCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    hudCtx.fill();
    hudCtx.strokeStyle = '#ef4444';
    hudCtx.lineWidth = 6;
    hudCtx.beginPath();
    hudCtx.arc(cx, cy, rad - 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p);
    hudCtx.stroke();

    const mins = Math.floor(p * 120);
    const hh = String(Math.floor(mins / 60)).padStart(2, '0');
    const mm = String(mins % 60).padStart(2, '0');
    hudCtx.fillStyle = '#ffffff';
    hudCtx.font = '900 30px sans-serif';
    hudCtx.textAlign = 'center';
    hudCtx.fillText(`${hh}:${mm}`, cx, cy + 6);
    hudCtx.fillStyle = '#fca5a5';
    hudCtx.font = '700 18px sans-serif';
    hudCtx.fillText('HOURS LATER', cx, cy + 32);
    hudCtx.textAlign = 'left';
    hudCtx.restore();
  }

  // Beat 7 (00:21–00:26): "90° UPRIGHT • 10 MIN" Posture Guide
  if (t >= 21.0 && t < 26.0) {
    const alpha = smoothstep(21.0, 21.35, t) * (1 - smoothstep(25.6, 26.0, t));
    hudCtx.save();
    hudCtx.globalAlpha = alpha;

    // 90-degree vertical posture guide lines on left
    const gx = 190, gy = 980;
    hudCtx.strokeStyle = '#10b981';
    hudCtx.lineWidth = 5;
    hudCtx.setLineDash([12, 10]);
    hudCtx.beginPath();
    hudCtx.moveTo(gx, gy - 280);
    hudCtx.lineTo(gx, gy);
    hudCtx.lineTo(gx + 160, gy);
    hudCtx.stroke();
    hudCtx.setLineDash([]);

    hudCtx.strokeRect(gx, gy - 36, 36, 36);

    drawRoundedRect(hudCtx, 120, 140, 840, 92, 22);
    hudCtx.fillStyle = 'rgba(6, 78, 59, 0.9)';
    hudCtx.fill();
    hudCtx.strokeStyle = '#34d399';
    hudCtx.lineWidth = 3;
    hudCtx.stroke();
    hudCtx.fillStyle = '#ffffff';
    hudCtx.font = '900 32px sans-serif';
    hudCtx.textAlign = 'center';
    hudCtx.fillText('✓ 1 FULL GLASS  •  90° UPRIGHT FOR 10 MIN', WIDTH / 2, 197);
    hudCtx.textAlign = 'left';
    hudCtx.restore();
  }

  // Beat 8 (00:26–00:30): Three Interactive Closing Choice Badges
  if (t >= 26.0) {
    const alpha = smoothstep(26.0, 26.35, t);
    const options = [
      { label: '1. FULL GLASS', color: '#10b981', y: 310, delay: 0.0 },
      { label: '2. ONE SIP', color: '#f59e0b', y: 420, delay: 0.35 },
      { label: '3. DRY SWALLOW', color: '#ef4444', y: 530, delay: 0.7 }
    ];
    hudCtx.save();
    options.forEach((opt) => {
      const a = alpha * smoothstep(26.0 + opt.delay, 26.35 + opt.delay, t);
      hudCtx.globalAlpha = a;
      drawRoundedRect(hudCtx, 650, opt.y, 355, 82, 18);
      hudCtx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      hudCtx.fill();
      hudCtx.strokeStyle = opt.color;
      hudCtx.lineWidth = 3.5;
      hudCtx.stroke();
      hudCtx.fillStyle = '#ffffff';
      hudCtx.font = '800 28px sans-serif';
      hudCtx.fillText(opt.label, 682, opt.y + 51);
    });
    hudCtx.restore();
  }

  // Synchronized Bottom Pill Captions
  const activeCap = CAPTIONS.find((c) => t >= c.start && t < c.end);
  if (activeCap) {
    const boxW = 940;
    const boxX = (WIDTH - boxW) / 2;
    const boxY = 1545;
    const lineHeight = 52;
    const maxTextW = boxW - 72;

    hudCtx.font = '800 40px sans-serif';
    const words = activeCap.text.split(' ');
    const lines = [];
    let currentLine = '';

    for (const w of words) {
      const test = currentLine ? `${currentLine} ${w}` : w;
      if (hudCtx.measureText(test).width > maxTextW && currentLine) {
        lines.push(currentLine);
        currentLine = w;
      } else {
        currentLine = test;
      }
    }
    if (currentLine) lines.push(currentLine);

    const boxH = lines.length * lineHeight + 52;
    drawRoundedRect(hudCtx, boxX, boxY, boxW, boxH, 28);
    hudCtx.fillStyle = 'rgba(10, 15, 24, 0.86)';
    hudCtx.fill();
    hudCtx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    hudCtx.lineWidth = 2;
    hudCtx.stroke();

    lines.forEach((line, idx) => {
      const ly = boxY + 58 + idx * lineHeight;
      const lineW = hudCtx.measureText(line).width;
      let cursorX = WIDTH / 2 - lineW / 2;

      const tokens = line.split(' ');
      tokens.forEach((tok) => {
        const clean = tok.replace(/[.,—?]/g, '');
        const isEmph = activeCap.highlight.split(' ').includes(clean) && clean.length > 1;
        hudCtx.fillStyle = isEmph ? '#fbbf24' : '#ffffff';
        hudCtx.fillText(tok, cursorX, ly);
        const tw = hudCtx.measureText(tok).width;
        if (isEmph) {
          hudCtx.fillStyle = '#fbbf24';
          hudCtx.fillRect(cursorX, ly + 8, tw, 4);
        }
        cursorX += tw + hudCtx.measureText(' ').width;
      });
    });
  }

  // Smooth 0.5s fade to black at end (29.5s–30.0s)
  if (t > 29.5) {
    const fade = smoothstep(29.5, 30.0, t);
    hudCtx.fillStyle = `rgba(0, 0, 0, ${fade})`;
    hudCtx.fillRect(0, 0, WIDTH, HEIGHT);
  }
}

// ---------------------------------------------------------------------------
// 10. Pure Deterministic Frame Renderer Exposed to Puppeteer
// ---------------------------------------------------------------------------
window.renderFrame = function renderFrame(t) {
  const time = Math.max(0, Math.min(TOTAL_DURATION, t));

  // Subtle organic breathing + handheld camera drift
  const breathe = Math.sin(time * 2.1) * 0.012;
  const driftX = Math.sin(time * 0.95) * 0.028;
  const driftY = Math.cos(time * 1.15) * 0.022;

  torsoMesh.position.y = 0.55 + breathe;
  headGroup.position.y = 1.78 + breathe * 1.15;
  headGroup.rotation.y = Math.sin(time * 0.6) * 0.05;

  // Eye blink cycle every 3.8s
  const blinkCycle = time % 3.8;
  const eyeScaleY = blinkCycle > 3.65 ? 0.12 : 1.0;
  leftEye.group.scale.y = eyeScaleY;
  rightEye.group.scale.y = eyeScaleY;

  // Default visibility states
  kitchenGroup.visible = true;
  humanGroup.visible = true;
  anatomyGroup.visible = false;
  compareGroup.visible = false;
  mucusGroup.visible = false;
  drugParticlesGroup.visible = false;
  internalLight.intensity = 0;

  let humanOpacity = 1.0;
  let pillU = 0.46;
  let lesionIntensity = 0.0;
  let camPos = new THREE.Vector3(driftX, 1.38 + driftY, 4.3);
  let camLook = new THREE.Vector3(0, 1.25, 0);

  // -------------------------------------------------------------------------
  // Beat 1 (00:00 – 00:03): Establishing Hydration Contrast + Full Flush Preview
  // -------------------------------------------------------------------------
  if (time < 3.0) {
    const p = time / 3.0;
    camPos.set(lerp(-0.18, 0.08, p) + driftX, lerp(1.36, 1.32, p) + driftY, lerp(4.2, 3.35, p));
    camLook.set(0, 1.18, 0.1);

    // Character raises glass slightly; translucent X-ray cutaway shows full-water flush
    armGroup.rotation.x = -0.35 * smoothstep(0.2, 0.8, p);
    glassWaterMesh.scale.y = lerp(1.0, 0.35, smoothstep(0.3, 0.9, p));
    glassWaterMesh.position.y = 0.02 + 0.105 * glassWaterMesh.scale.y;

    anatomyGroup.visible = true;
    humanOpacity = 0.42;
    internalLight.intensity = 1.4;

    pillU = lerp(0.05, 0.96, smoothstep(0.15, 0.95, p));
    waterDrops.forEach((d, idx) => {
      const du = clamp01(pillU - 0.12 + (idx / waterDrops.length) * 0.24);
      const pt = esoCurve.getPointAt(du);
      d.visible = true;
      d.scale.setScalar(1.25);
      d.position.set(
        pt.x + Math.sin(idx * 2.1) * 0.055,
        pt.y,
        pt.z + Math.cos(idx * 1.7) * 0.03
      );
    });
  }
  // -------------------------------------------------------------------------
  // Beat 2 (00:03 – 00:06): One-Sip Mistake & Rapid Push into Esophageal Cutaway
  // -------------------------------------------------------------------------
  else if (time < 6.0) {
    const p = (time - 3.0) / 3.0;
    const zoom = smoothstep(0.0, 0.65, p);
    camPos.set(lerp(0.08, 0.02, zoom) + driftX * 0.5, lerp(1.32, 1.02, zoom) + driftY * 0.5, lerp(3.35, 1.55, zoom));
    camLook.set(0.02, lerp(1.18, 0.96, zoom), 0.14);

    // Tiny single sip
    armGroup.rotation.x = -0.28 * Math.sin(Math.min(1, p * 2.2) * Math.PI);
    glassWaterMesh.scale.y = 0.92;
    glassWaterMesh.position.y = 0.115;

    anatomyGroup.visible = true;
    humanOpacity = lerp(0.45, 0.08, zoom);
    internalLight.intensity = lerp(1.4, 2.2, zoom);

    // Pill slows down and stalls at mid-esophageal constriction (u = 0.46)
    pillU = lerp(0.06, 0.46, smoothstep(0.1, 0.85, p));
    waterDrops.forEach((d, idx) => {
      if (idx > 6) {
        d.visible = false;
        return;
      }
      d.visible = true;
      d.scale.setScalar(0.45);
      const du = clamp01(lerp(0.05, 0.88, p) + idx * 0.02);
      const pt = esoCurve.getPointAt(du);
      d.position.set(pt.x + (idx % 2 === 0 ? -0.08 : 0.08), pt.y, pt.z - 0.02);
    });
  }
  // -------------------------------------------------------------------------
  // Beat 3 (00:06 – 00:09): Mucosal Sticking & Target Lock HUD
  // -------------------------------------------------------------------------
  else if (time < 9.0) {
    const p = (time - 6.0) / 3.0;
    const orbit = lerp(-0.18, 0.22, p);
    camPos.set(Math.sin(orbit) * 1.35, 0.98 + driftY * 0.3, Math.cos(orbit) * 1.35 + 0.14);
    camLook.set(0.03, 0.96, 0.14);

    anatomyGroup.visible = true;
    humanGroup.visible = false;
    internalLight.intensity = 2.4;
    pillU = 0.46;
    mucusGroup.visible = true;
    waterDrops.forEach((d) => { d.visible = false; });
  }
  // -------------------------------------------------------------------------
  // Beat 4 (00:09 – 00:13): Side-by-Side Capsule vs. Tablet Macro Comparison
  // -------------------------------------------------------------------------
  else if (time < 13.0) {
    const p = (time - 9.0) / 4.0;
    camPos.set(lerp(-0.08, 0.08, p), 1.05 + driftY * 0.3, 1.85);
    camLook.set(0, 1.05, 0.45);

    humanGroup.visible = false;
    anatomyGroup.visible = false;
    compareGroup.visible = true;
    internalLight.intensity = 2.0;

    // Left smooth tablet slides continuously down
    const slideY = 0.42 - ((p * 1.6) % 0.88);
    compareTablet.position.set(-0.24, slideY, 0.005);
    compareTablet.rotation.z = p * 4.5;

    // Right gelatin capsule sticks firmly with subtle quiver
    compareCapsule.group.position.set(0.24, 0.04, 0.015);
    compareCapsule.group.rotation.z = 0.14 + Math.sin(time * 18) * 0.015;
  }
  // -------------------------------------------------------------------------
  // Beat 5 (00:13 – 00:17): Macro Localized Shell Dissolution
  // -------------------------------------------------------------------------
  else if (time < 17.0) {
    const p = (time - 13.0) / 4.0;
    camPos.set(0.06, 0.96, lerp(1.25, 0.95, p));
    camLook.set(0.035, 0.95, 0.14);

    anatomyGroup.visible = true;
    humanGroup.visible = false;
    mucusGroup.visible = true;
    drugParticlesGroup.visible = true;
    internalLight.intensity = 2.5;
    pillU = 0.46;
    lesionIntensity = p * 0.35;

    // Dissolve capsule shell opacity and erode top half
    lumenCapsule.amberShellMat.opacity = lerp(0.92, 0.28, p);
    lumenCapsule.topHalf.scale.set(1 - p * 0.25, 1 - p * 0.35, 1 - p * 0.25);

    const pillPt = esoCurve.getPointAt(pillU);
    drugParticles.forEach((dp) => {
      const cycle = (p * dp.speed * 2.2 + dp.offset) % 1;
      dp.mesh.position.set(
        pillPt.x + 0.03 + cycle * 0.065,
        pillPt.y + Math.sin(dp.angle) * (0.02 + cycle * 0.05),
        pillPt.z + Math.cos(dp.angle) * 0.03
      );
      dp.mesh.scale.setScalar(1.0 - cycle * 0.4);
    });
    waterDrops.forEach((d) => { d.visible = false; });
  }
  // -------------------------------------------------------------------------
  // Beat 6 (00:17 – 00:21): 2-Hour Crimson Tissue Lesion & Pain Wave
  // -------------------------------------------------------------------------
  else if (time < 21.0) {
    const p = (time - 17.0) / 4.0;
    camPos.set(lerp(0.06, -0.05, p), 0.96, lerp(0.95, 1.38, p));
    camLook.set(0.035, 0.95, 0.14);

    anatomyGroup.visible = true;
    humanGroup.visible = false;
    mucusGroup.visible = true;
    drugParticlesGroup.visible = true;
    internalLight.intensity = 2.6;
    pillU = 0.46;
    lesionIntensity = lerp(0.35, 1.0, smoothstep(0.0, 0.85, p));
    lumenCapsule.amberShellMat.opacity = 0.25;
    waterDrops.forEach((d) => { d.visible = false; });
  }
  // -------------------------------------------------------------------------
  // Beat 7 (00:21 – 00:26): Safe Protocol — Full Glass + 90° Upright Posture
  // -------------------------------------------------------------------------
  else if (time < 26.0) {
    const p = (time - 21.0) / 5.0;
    camPos.set(lerp(0.55, 0.35, p) + driftX, 1.28 + driftY, lerp(3.4, 3.7, p));
    camLook.set(0, 1.18, 0.1);

    // Upright 90-degree posture & full glass drink
    humanGroup.rotation.y = -0.28;
    armGroup.rotation.x = -0.68 * Math.sin(clamp01(p * 1.6) * Math.PI * 0.85);
    glassWaterMesh.scale.y = lerp(1.0, 0.08, smoothstep(0.15, 0.65, p));
    glassWaterMesh.position.y = 0.02 + 0.105 * glassWaterMesh.scale.y;

    anatomyGroup.visible = true;
    humanOpacity = 0.36;
    internalLight.intensity = 1.8;
    lesionIntensity = lerp(0.5, 0.0, smoothstep(0.0, 0.4, p));
    lumenCapsule.amberShellMat.opacity = 0.92;
    lumenCapsule.topHalf.scale.set(1, 1, 1);

    pillU = lerp(0.04, 0.98, smoothstep(0.22, 0.88, p));
    waterDrops.forEach((d, idx) => {
      const du = clamp01(pillU - 0.14 + (idx / waterDrops.length) * 0.28);
      const pt = esoCurve.getPointAt(du);
      d.visible = true;
      d.scale.setScalar(1.35);
      d.position.set(
        pt.x + Math.sin(idx * 2.1) * 0.058,
        pt.y,
        pt.z + Math.cos(idx * 1.7) * 0.032
      );
    });
  }
  // -------------------------------------------------------------------------
  // Beat 8 (00:26 – 00:30): Direct Interactive Closing Question
  // -------------------------------------------------------------------------
  else {
    const p = (time - 26.0) / 4.0;
    camPos.set(lerp(0.35, 0.0, smoothstep(0, 0.5, p)) + driftX, 1.38 + driftY, lerp(3.7, 3.25, p));
    camLook.set(0.08, 1.32, 0.1);

    humanGroup.rotation.y = lerp(-0.28, 0.0, smoothstep(0, 0.5, p));
    armGroup.rotation.x = -0.15;
    glassWaterMesh.scale.y = 0.85;
    glassWaterMesh.position.y = 0.105;
    anatomyGroup.visible = false;
    humanOpacity = 1.0;
  }

  // Apply character material opacity smoothly
  skinMat.opacity = humanOpacity;
  shirtMat.opacity = humanOpacity;
  hairMat.opacity = humanOpacity;
  eyeWhiteMat.opacity = humanOpacity;
  irisMat.opacity = humanOpacity;
  mouthMesh.material.opacity = humanOpacity;

  // Position active capsule inside esophageal lumen
  const pillPt = esoCurve.getPointAt(clamp01(pillU));
  lumenCapsule.group.position.set(pillPt.x + (pillU === 0.46 ? 0.032 : 0.0), pillPt.y, pillPt.z + 0.01);
  lumenCapsule.group.rotation.z = pillU === 0.46 ? 0.18 : Math.sin(time * 5) * 0.22;

  const pillWorldPos = lumenCapsule.group.getWorldPosition(new THREE.Vector3());
  mucusGroup.position.copy(lumenCapsule.group.position);

  // Deform esophagus with peristalsis & lesion color
  updateEsophagusDeformation(time, time * 0.75, lesionIntensity);

  camera.position.copy(camPos);
  camera.lookAt(camLook);

  // Render WebGL + 2D HUD and composite onto single canvas for instant capture
  renderer.render(scene, camera);
  renderHUDAndCaptions(time, pillWorldPos);

  compCtx.clearRect(0, 0, WIDTH, HEIGHT);
  compCtx.drawImage(glCanvas, 0, 0);
  compCtx.drawImage(hudCanvas, 0, 0);
};

// Render initial frame at t = 0 on load
window.renderFrame(0);
window.__SCENE_READY__ = true;
