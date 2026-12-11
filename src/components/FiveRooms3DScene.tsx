import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RotateCcw, Eye } from 'lucide-react';
import type { PlatformLocale } from '../types';
import type {
  AgentRoleId,
  Room3DNode,
  Room3DStatus,
  RoomTransferPulse,
} from '../services/fiveRooms3DBridge';

interface FiveRooms3DSceneProps {
  rooms: Room3DNode[];
  pulses: RoomTransferPulse[];
  selectedRoomId: AgentRoleId | null;
  onSelectRoom: (agent: AgentRoleId) => void;
  lang: PlatformLocale;
}

interface RoomSpatialConfig {
  agent: AgentRoleId;
  code: string;
  x: number;
  z: number;
  scale: number;
  accentHex: number;
  accentCss: string;
}

const ROOM_LAYOUT: Record<AgentRoleId, RoomSpatialConfig> = {
  supervisor: {
    agent: 'supervisor',
    code: 'CMD-01',
    x: 0,
    z: 0,
    scale: 1.18,
    accentHex: 0xfbbf24,
    accentCss: '#fbbf24',
  },
  data_secrets: {
    agent: 'data_secrets',
    code: 'MAP-02',
    x: -9.2,
    z: -6.2,
    scale: 1.0,
    accentHex: 0x38bdf8,
    accentCss: '#38bdf8',
  },
  news_publish: {
    agent: 'news_publish',
    code: 'FED-03',
    x: 9.2,
    z: -6.2,
    scale: 1.0,
    accentHex: 0x10b981,
    accentCss: '#10b981',
  },
  auto_coding: {
    agent: 'auto_coding',
    code: 'DEV-04',
    x: -9.2,
    z: 6.2,
    scale: 1.0,
    accentHex: 0xa855f7,
    accentCss: '#a855f7',
  },
  health_guard: {
    agent: 'health_guard',
    code: 'GRD-05',
    x: 9.2,
    z: 6.2,
    scale: 1.0,
    accentHex: 0xfb7185,
    accentCss: '#fb7185',
  },
};

const CONDUIT_PAIRS: Array<[AgentRoleId, AgentRoleId]> = [
  ['supervisor', 'data_secrets'],
  ['supervisor', 'news_publish'],
  ['supervisor', 'auto_coding'],
  ['supervisor', 'health_guard'],
  ['health_guard', 'data_secrets'],
  ['health_guard', 'auto_coding'],
  ['health_guard', 'news_publish'],
];

const STATUS_HEX: Record<Room3DStatus, number> = {
  idle: 0x64748b,
  working: 0x34d399,
  meeting: 0xfbbf24,
  alert: 0xfb7185,
};

const DEFAULT_CAMERA_POS = new THREE.Vector3(0, 18.5, 22.5);
const DEFAULT_CAMERA_TARGET = new THREE.Vector3(0, 0.8, 0.5);

// Pre-allocated math helpers for zero-GC animation ticks
const _vec3 = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _targetCamPos = new THREE.Vector3();
const _targetLookAt = new THREE.Vector3();
const _tmpColor = new THREE.Color();

interface ScreenProjection {
  agent: AgentRoleId;
  x: number;
  y: number;
  visible: boolean;
}

function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createFloorDeckTexture(
  code: string,
  accentCss: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0c131f';
    ctx.fillRect(0, 0, 512, 512);

    // Subtle tactical grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 512; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }

    // Accent perimeter frame
    ctx.strokeStyle = accentCss;
    ctx.lineWidth = 6;
    ctx.globalAlpha = 0.65;
    ctx.strokeRect(24, 24, 464, 464);

    // Center crosshair ring
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.arc(256, 256, 132, 0, Math.PI * 2);
    ctx.stroke();

    // Room stencil code
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = accentCss;
    ctx.font = 'bold 34px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(code, 42, 74);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.max(1, Math.min(8, maxAnisotropy));
  texture.needsUpdate = true;
  return texture;
}

function createTerrainHoloTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#061a2b';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 2;
    for (let r = 24; r < 116; r += 22) {
      ctx.beginPath();
      ctx.ellipse(128, 128, r * 1.15, r * 0.82, 0.35, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(92, 110, 5, 0, Math.PI * 2);
    ctx.arc(164, 146, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, Math.min(4, maxAnisotropy));
  return tex;
}

function buildOctagonalPlinthShape(halfSize: number, chamfer: number): THREE.Shape {
  const s = new THREE.Shape();
  const c = chamfer;
  const h = halfSize;
  s.moveTo(-h + c, -h);
  s.lineTo(h - c, -h);
  s.lineTo(h, -h + c);
  s.lineTo(h, h - c);
  s.lineTo(h - c, h);
  s.lineTo(-h + c, h);
  s.lineTo(-h, h - c);
  s.lineTo(-h, -h + c);
  s.closePath();
  return s;
}

function buildConduitCurve(from: AgentRoleId, to: AgentRoleId): THREE.CatmullRomCurve3 {
  const a = ROOM_LAYOUT[from];
  const b = ROOM_LAYOUT[to];
  const isDirectPair =
    from === 'supervisor' ||
    to === 'supervisor' ||
    CONDUIT_PAIRS.some(([p1, p2]) => (p1 === from && p2 === to) || (p1 === to && p2 === from));

  if (isDirectPair) {
    const midX = (a.x + b.x) * 0.5;
    const midZ = (a.z + b.z) * 0.5;
    return new THREE.CatmullRomCurve3([
      new THREE.Vector3(a.x, 0.35, a.z),
      new THREE.Vector3(midX, 0.95, midZ),
      new THREE.Vector3(b.x, 0.35, b.z),
    ]);
  }

  // Cross-hub packets arc smoothly over Supervisor command ring
  return new THREE.CatmullRomCurve3([
    new THREE.Vector3(a.x, 0.45, a.z),
    new THREE.Vector3(a.x * 0.45, 2.2, a.z * 0.45),
    new THREE.Vector3(0, 3.1, 0),
    new THREE.Vector3(b.x * 0.45, 2.2, b.z * 0.45),
    new THREE.Vector3(b.x, 0.45, b.z),
  ]);
}

function statusBadgeLabel(status: Room3DStatus, isAr: boolean): string {
  switch (status) {
    case 'working':
      return isAr ? 'يعمل الآن' : 'Working';
    case 'meeting':
      return isAr ? 'اجتماع' : 'Meeting';
    case 'alert':
      return isAr ? 'تنبيه' : 'Alert';
    case 'idle':
    default:
      return isAr ? 'جاهز' : 'Idle';
  }
}

export const FiveRooms3DScene: React.FC<FiveRooms3DSceneProps> = ({
  rooms,
  pulses,
  selectedRoomId,
  onSelectRoom,
  lang,
}) => {
  const isAr = lang === 'ar';
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [hoveredAgent, setHoveredAgent] = useState<AgentRoleId | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [projections, setProjections] = useState<ScreenProjection[]>([]);

  const roomsRef = useRef<Room3DNode[]>(rooms);
  roomsRef.current = rooms;
  const pulsesRef = useRef<RoomTransferPulse[]>(pulses);
  pulsesRef.current = pulses;
  const selectedRoomRef = useRef<AgentRoleId | null>(selectedRoomId);
  selectedRoomRef.current = selectedRoomId;
  const onSelectRoomRef = useRef(onSelectRoom);
  onSelectRoomRef.current = onSelectRoom;

  const cameraPresetRequestRef = useRef<{
    camPos: THREE.Vector3;
    target: THREE.Vector3;
  } | null>(null);

  useEffect(() => {
    if (!selectedRoomId) return;
    const cfg = ROOM_LAYOUT[selectedRoomId];
    cameraPresetRequestRef.current = {
      camPos: new THREE.Vector3(cfg.x + 5.8, 9.2, cfg.z + 10.2),
      target: new THREE.Vector3(cfg.x, 1.0, cfg.z),
    };
  }, [selectedRoomId]);

  const handleResetCamera = () => {
    cameraPresetRequestRef.current = {
      camPos: DEFAULT_CAMERA_POS.clone(),
      target: DEFAULT_CAMERA_TARGET.clone(),
    };
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const width = Math.max(320, container.clientWidth || 720);
    const height = Math.max(320, container.clientHeight || 430);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070b11);
    scene.fog = new THREE.FogExp2(0x070b11, 0.0155);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.5, 140);
    camera.position.copy(DEFAULT_CAMERA_POS);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(DEFAULT_CAMERA_TARGET);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2.15;
    controls.minPolarAngle = 0.28;
    controls.minDistance = 11;
    controls.maxDistance = 38;
    controls.enablePan = true;

    const handleControlsStart = () => {
      cameraPresetRequestRef.current = null;
    };
    controls.addEventListener('start', handleControlsStart);

    // 3-Point Studio Lighting (Key + Cool Hemisphere + Rim)
    const hemiLight = new THREE.HemisphereLight(0x60a5fa, 0x090d14, 0.72);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1dd, 1.85);
    keyLight.position.set(14, 24, 16);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 65;
      keyLight.shadow.camera.left = -20;
      keyLight.shadow.camera.right = 20;
      keyLight.shadow.camera.top = 20;
      keyLight.shadow.camera.bottom = -20;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.65);
    rimLight.position.set(-16, 11, -15);
    scene.add(rimLight);

    // Ground tactical floor plane & subtle grid
    const groundGeo = new THREE.PlaneGeometry(110, 110);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x070b11,
      roughness: 0.92,
      metalness: 0.08,
    });
    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.rotation.x = -Math.PI / 2;
    groundMesh.position.y = -0.02;
    groundMesh.receiveShadow = !isSoftwareGl;
    scene.add(groundMesh);

    const gridHelper = new THREE.GridHelper(52, 26, 0x1e293b, 0x0f172a);
    gridHelper.position.y = 0.01;
    scene.add(gridHelper);

    const disposableGeometries: THREE.BufferGeometry[] = [groundGeo];
    const disposableMaterials: THREE.Material[] = [groundMat];
    const disposableTextures: THREE.Texture[] = [];

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      disposableGeometries.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      disposableMaterials.push(m);
      return m;
    };
    const trackTex = <T extends THREE.Texture>(t: T): T => {
      disposableTextures.push(t);
      return t;
    };

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const terrainHoloTex = trackTex(createTerrainHoloTexture(maxAniso));

    // Shared materials with varied roughness/metalness
    const metalDarkMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x162030,
        roughness: 0.35,
        metalness: 0.85,
      }),
    );
    const plinthSlateMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.78,
        metalness: 0.16,
      }),
    );
    const glassRailMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x93c5fd,
        roughness: 0.1,
        metalness: 0.05,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      }),
    );

    const plinthShape = buildOctagonalPlinthShape(2.6, 0.45);
    const plinthGeo = trackGeo(
      new THREE.ExtrudeGeometry(plinthShape, {
        depth: 0.34,
        bevelEnabled: true,
        bevelThickness: 0.06,
        bevelSize: 0.06,
        bevelSegments: 2,
      }),
    );
    plinthGeo.rotateX(-Math.PI / 2);

    const deckGeo = trackGeo(new THREE.PlaneGeometry(4.3, 4.3));
    const pillarGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 1.35, 10));
    const railGeo = trackGeo(new THREE.BoxGeometry(3.4, 0.42, 0.07));
    const ringGeo = trackGeo(new THREE.TorusGeometry(1.38, 0.055, 10, 42));
    const beaconGeo = trackGeo(new THREE.OctahedronGeometry(0.32, 0));
    const hitProxyGeo = trackGeo(new THREE.BoxGeometry(5.5, 3.6, 5.5));
    const hitProxyMat = trackMat(new THREE.MeshBasicMaterial({ visible: false }));

    interface RoomVisualRig {
      agent: AgentRoleId;
      group: THREE.Group;
      beaconMesh: THREE.Mesh;
      statusRing: THREE.Mesh;
      beaconMat: THREE.MeshStandardMaterial;
      ringMat: THREE.MeshStandardMaterial;
      heroSpinner: THREE.Object3D;
      hitMesh: THREE.Mesh;
    }

    const roomRigs = new Map<AgentRoleId, RoomVisualRig>();
    const clickableMeshes: THREE.Object3D[] = [];

    (Object.keys(ROOM_LAYOUT) as AgentRoleId[]).forEach((agent) => {
      const cfg = ROOM_LAYOUT[agent];
      const group = new THREE.Group();
      group.position.set(cfg.x, 0, cfg.z);
      group.scale.setScalar(cfg.scale);

      // 1. Grounded architectural plinth (y >= 0)
      const plinth = new THREE.Mesh(plinthGeo, plinthSlateMat);
      plinth.position.y = 0.06;
      plinth.castShadow = !isSoftwareGl;
      plinth.receiveShadow = !isSoftwareGl;
      group.add(plinth);

      // 2. Procedural deck surface with room stencil
      const deckTex = trackTex(createFloorDeckTexture(cfg.code, cfg.accentCss, maxAniso));
      const deckMat = trackMat(
        new THREE.MeshStandardMaterial({
          map: deckTex,
          roughness: 0.62,
          metalness: 0.2,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        }),
      );
      const deck = new THREE.Mesh(deckGeo, deckMat);
      deck.rotation.x = -Math.PI / 2;
      deck.position.y = 0.465;
      deck.receiveShadow = !isSoftwareGl;
      group.add(deck);

      // 3. Corner brushed-metal pillars + transparent glass perimeter rails
      const offsets: Array<[number, number]> = [
        [-2.05, -2.05],
        [2.05, -2.05],
        [2.05, 2.05],
        [-2.05, 2.05],
      ];
      offsets.forEach(([px, pz]) => {
        const pillar = new THREE.Mesh(pillarGeo, metalDarkMat);
        pillar.position.set(px, 1.12, pz);
        pillar.castShadow = !isSoftwareGl;
        group.add(pillar);
      });

      const backRail = new THREE.Mesh(railGeo, glassRailMat);
      backRail.position.set(0, 0.85, -2.05);
      backRail.renderOrder = 4;
      group.add(backRail);

      const leftRail = new THREE.Mesh(railGeo, glassRailMat);
      leftRail.rotation.y = Math.PI / 2;
      leftRail.position.set(-2.05, 0.85, 0);
      leftRail.renderOrder = 4;
      group.add(leftRail);

      // 4. Room-specific multi-part centerpiece console
      const accentMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: cfg.accentHex,
          emissive: cfg.accentHex,
          emissiveIntensity: 0.55,
          roughness: 0.25,
          metalness: 0.75,
        }),
      );
      const heroSpinner = new THREE.Group();
      heroSpinner.position.set(0, 0.48, 0);

      if (agent === 'supervisor') {
        const daisGeo = trackGeo(new THREE.CylinderGeometry(1.15, 1.35, 0.42, 24));
        const dais = new THREE.Mesh(daisGeo, metalDarkMat);
        dais.position.y = 0.21;
        dais.castShadow = !isSoftwareGl;
        group.add(dais);

        const holoDiscGeo = trackGeo(new THREE.CylinderGeometry(0.92, 0.92, 0.08, 24));
        const holoDisc = new THREE.Mesh(holoDiscGeo, accentMat);
        holoDisc.position.y = 0.46;
        group.add(holoDisc);

        const radarArmGeo = trackGeo(new THREE.BoxGeometry(1.65, 0.08, 0.14));
        const radarArm = new THREE.Mesh(radarArmGeo, accentMat);
        radarArm.position.y = 0.78;
        heroSpinner.add(radarArm);
      } else if (agent === 'data_secrets') {
        const rackGeo = trackGeo(new THREE.BoxGeometry(0.55, 1.35, 0.55));
        const rackL = new THREE.Mesh(rackGeo, metalDarkMat);
        rackL.position.set(-1.1, 1.15, -0.8);
        rackL.castShadow = !isSoftwareGl;
        const rackR = new THREE.Mesh(rackGeo, metalDarkMat);
        rackR.position.set(1.1, 1.15, -0.8);
        rackR.castShadow = !isSoftwareGl;
        group.add(rackL, rackR);

        const mapTableGeo = trackGeo(new THREE.BoxGeometry(1.7, 0.48, 1.25));
        const mapTable = new THREE.Mesh(mapTableGeo, metalDarkMat);
        mapTable.position.set(0, 0.7, 0.25);
        group.add(mapTable);

        const holoMapGeo = trackGeo(new THREE.PlaneGeometry(1.45, 1.05));
        const holoMapMat = trackMat(
          new THREE.MeshStandardMaterial({
            map: terrainHoloTex,
            emissive: 0x0ea5e9,
            emissiveIntensity: 0.45,
            roughness: 0.35,
            metalness: 0.2,
          }),
        );
        const holoMap = new THREE.Mesh(holoMapGeo, holoMapMat);
        holoMap.rotation.x = -Math.PI / 2;
        holoMap.position.set(0, 0.96, 0.25);
        group.add(holoMap);
      } else if (agent === 'news_publish') {
        const deskGeo = trackGeo(new THREE.CylinderGeometry(1.05, 1.15, 0.5, 16, 1, false, 0, Math.PI * 1.3));
        const desk = new THREE.Mesh(deskGeo, metalDarkMat);
        desk.position.set(0, 0.72, 0.1);
        desk.rotation.y = Math.PI * 0.85;
        group.add(desk);

        const screenGeo = trackGeo(new THREE.BoxGeometry(1.85, 0.75, 0.1));
        const screen = new THREE.Mesh(screenGeo, accentMat);
        screen.position.set(0, 1.35, -0.85);
        group.add(screen);

        const mastGeo = trackGeo(new THREE.CylinderGeometry(0.05, 0.08, 1.1, 8));
        const mast = new THREE.Mesh(mastGeo, metalDarkMat);
        mast.position.set(1.25, 1.02, -1.1);
        group.add(mast);
      } else if (agent === 'auto_coding') {
        const podGeo = trackGeo(new THREE.CylinderGeometry(0.95, 0.95, 0.45, 18));
        const pod = new THREE.Mesh(podGeo, metalDarkMat);
        pod.position.set(0, 0.68, 0.15);
        group.add(pod);

        const monGeo = trackGeo(new THREE.BoxGeometry(0.8, 0.55, 0.08));
        const monL = new THREE.Mesh(monGeo, accentMat);
        monL.position.set(-0.62, 1.2, -0.55);
        monL.rotation.y = 0.35;
        const monR = new THREE.Mesh(monGeo, accentMat);
        monR.position.set(0.62, 1.2, -0.55);
        monR.rotation.y = -0.35;
        group.add(monL, monR);
      } else {
        // health_guard: triple stabilizer pylons + core crystal
        const pylonGeo = trackGeo(new THREE.BoxGeometry(0.28, 1.25, 0.28));
        for (let idx = 0; idx < 3; idx += 1) {
          const ang = (idx * Math.PI * 2) / 3;
          const pylon = new THREE.Mesh(pylonGeo, metalDarkMat);
          pylon.position.set(Math.cos(ang) * 0.95, 1.08, Math.sin(ang) * 0.95);
          group.add(pylon);
        }
        const coreGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.95, 16));
        const core = new THREE.Mesh(coreGeo, accentMat);
        core.position.set(0, 0.96, 0);
        heroSpinner.add(core);
      }

      group.add(heroSpinner);

      // 5. Overhead Status Ring + Rotating Beacon
      const ringMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: cfg.accentHex,
          emissive: cfg.accentHex,
          emissiveIntensity: 0.7,
          roughness: 0.25,
          metalness: 0.8,
        }),
      );
      const statusRing = new THREE.Mesh(ringGeo, ringMat);
      statusRing.rotation.x = Math.PI / 2;
      statusRing.position.y = 2.05;
      group.add(statusRing);

      const beaconMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: cfg.accentHex,
          emissive: cfg.accentHex,
          emissiveIntensity: 1.0,
          roughness: 0.2,
          metalness: 0.6,
        }),
      );
      const beaconMesh = new THREE.Mesh(beaconGeo, beaconMat);
      beaconMesh.position.y = 2.45;
      group.add(beaconMesh);

      // 6. Layer-1 invisible raycast proxy for reliable clicking
      const hitMesh = new THREE.Mesh(hitProxyGeo, hitProxyMat);
      hitMesh.position.y = 1.6;
      hitMesh.layers.set(1);
      hitMesh.userData.agent = agent;
      group.add(hitMesh);
      clickableMeshes.push(hitMesh);

      scene.add(group);
      roomRigs.set(agent, {
        agent,
        group,
        beaconMesh,
        statusRing,
        beaconMat,
        ringMat,
        heroSpinner,
        hitMesh,
      });
    });

    // Connected Pipeline Conduits (TubeGeometry)
    const conduitMaterials = new Map<string, THREE.MeshStandardMaterial>();
    CONDUIT_PAIRS.forEach(([from, to]) => {
      const curve = buildConduitCurve(from, to);
      const tubeGeo = trackGeo(new THREE.TubeGeometry(curve, 24, 0.08, 8, false));
      const tubeMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x334155,
          emissive: ROOM_LAYOUT[to].accentHex,
          emissiveIntensity: 0.25,
          roughness: 0.35,
          metalness: 0.7,
        }),
      );
      const tube = new THREE.Mesh(tubeGeo, tubeMat);
      scene.add(tube);
      conduitMaterials.set(`${from}:${to}`, tubeMat);
    });

    // Pool of luminous Pipeline Transfer Pulse packets
    const MAX_PULSE_PACKETS = 8;
    const packetGeo = trackGeo(new THREE.SphereGeometry(0.22, 12, 12));
    interface PacketVisual {
      mesh: THREE.Mesh;
      mat: THREE.MeshStandardMaterial;
    }
    const packetPool: PacketVisual[] = [];
    for (let i = 0; i < MAX_PULSE_PACKETS; i += 1) {
      const mat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          emissive: 0x38bdf8,
          emissiveIntensity: 1.8,
          roughness: 0.15,
          metalness: 0.2,
        }),
      );
      const mesh = new THREE.Mesh(packetGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      packetPool.push({ mesh, mat });
    }

    // Raycaster on Layer 1
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointerNdc = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };
    let lastHoverCheckMs = 0;

    const updateNdc = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (moved > 8) return; // Dragging OrbitControls, not clicking a room
      updateNdc(e.clientX, e.clientY);
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      if (hits.length > 0) {
        const agent = hits[0].object.userData.agent as AgentRoleId | undefined;
        if (agent) {
          onSelectRoomRef.current(agent);
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheckMs < 50) return;
      lastHoverCheckMs = now;
      updateNdc(e.clientX, e.clientY);
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      const nextHover =
        hits.length > 0
          ? ((hits[0].object.userData.agent as AgentRoleId | undefined) ?? null)
          : null;
      renderer.domElement.style.cursor = nextHover ? 'pointer' : 'grab';
      setHoveredAgent((prev) => (prev === nextHover ? prev : nextHover));
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    // ResizeObserver for clean container responsiveness
    let currentWidth = width;
    let currentHeight = height;
    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver((entries) => {
            const entry = entries[0];
            if (!entry) return;
            const w = Math.max(280, Math.floor(entry.contentRect.width));
            const h = Math.max(280, Math.floor(entry.contentRect.height));
            if (w === currentWidth && h === currentHeight) return;
            currentWidth = w;
            currentHeight = h;
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            renderer.setSize(w, h);
          })
        : null;
    resizeObserver?.observe(container);

    // Pre-compile shaders on real GPUs
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;
    let lastProjectionEmitMs = 0;
    const cachedCurves = new Map<string, THREE.CatmullRomCurve3>();

    const getCurve = (from: AgentRoleId, to: AgentRoleId): THREE.CatmullRomCurve3 => {
      const key = `${from}->${to}`;
      const existing = cachedCurves.get(key);
      if (existing) return existing;
      const created = buildConduitCurve(from, to);
      cachedCurves.set(key, created);
      return created;
    };

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (disposed) return;
      const delta = Math.min(0.1, clock.getDelta());
      const elapsed = clock.getElapsedTime();

      // Smooth damped camera preset transitions
      const preset = cameraPresetRequestRef.current;
      if (preset) {
        _targetCamPos.copy(preset.camPos);
        _targetLookAt.copy(preset.target);
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetCamPos.x, 6, delta);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetCamPos.y, 6, delta);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetCamPos.z, 6, delta);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetLookAt.x, 6, delta);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetLookAt.y, 6, delta);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetLookAt.z, 6, delta);
        if (
          camera.position.distanceTo(_targetCamPos) < 0.08 &&
          controls.target.distanceTo(_targetLookAt) < 0.08
        ) {
          cameraPresetRequestRef.current = null;
        }
      }

      controls.update();

      // Update each room visual state from live bridge data
      const liveRooms = roomsRef.current;
      const selected = selectedRoomRef.current;
      liveRooms.forEach((node) => {
        const rig = roomRigs.get(node.agent);
        if (!rig) return;
        const cfg = ROOM_LAYOUT[node.agent];
        const isSel = selected === node.agent;
        const statusColor = node.status === 'idle' ? cfg.accentHex : STATUS_HEX[node.status];
        _tmpColor.setHex(statusColor);

        rig.beaconMat.color.copy(_tmpColor);
        rig.beaconMat.emissive.copy(_tmpColor);
        rig.ringMat.color.copy(_tmpColor);
        rig.ringMat.emissive.copy(_tmpColor);

        const spinSpeed =
          node.status === 'working'
            ? 1.9
            : node.status === 'meeting'
              ? 1.3
              : node.status === 'alert'
                ? 2.4
                : 0.45;
        rig.beaconMesh.rotation.y += delta * spinSpeed;
        rig.beaconMesh.position.y = 2.42 + Math.sin(elapsed * 2.4 + cfg.x) * 0.09;
        rig.heroSpinner.rotation.y += delta * (node.status === 'working' ? 1.4 : 0.35);

        const ringTargetScale = isSel ? 1.15 : 1.0;
        rig.statusRing.scale.x = THREE.MathUtils.damp(rig.statusRing.scale.x, ringTargetScale, 8, delta);
        rig.statusRing.scale.y = rig.statusRing.scale.x;
        rig.ringMat.emissiveIntensity = isSel ? 1.25 : node.status === 'idle' ? 0.45 : 0.95;
      });

      // Animate active pipeline transfer pulses along 3D conduits
      const activePulses = pulsesRef.current.slice(0, MAX_PULSE_PACKETS);
      for (let i = 0; i < MAX_PULSE_PACKETS; i += 1) {
        const pkt = packetPool[i];
        const pulse = activePulses[i];
        if (!pulse || !ROOM_LAYOUT[pulse.from] || !ROOM_LAYOUT[pulse.to]) {
          pkt.mesh.visible = false;
          continue;
        }
        pkt.mesh.visible = true;
        const curve = getCurve(pulse.from, pulse.to);
        const speed = 0.48 + (i % 3) * 0.08;
        const t = (elapsed * speed + i * 0.23) % 1;
        curve.getPointAt(t, _vec3);
        pkt.mesh.position.copy(_vec3);
        const hex = ROOM_LAYOUT[pulse.to].accentHex;
        pkt.mat.color.setHex(hex);
        pkt.mat.emissive.setHex(hex);
      }

      renderer.render(scene, camera);

      // Update projected screen coordinates for semantic DOM labels (~15fps max to avoid React churn)
      const nowMs = performance.now();
      if (nowMs - lastProjectionEmitMs >= 70) {
        lastProjectionEmitMs = nowMs;
        const nextProj: ScreenProjection[] = (Object.keys(ROOM_LAYOUT) as AgentRoleId[]).map(
          (agent) => {
            const cfg = ROOM_LAYOUT[agent];
            _projVec.set(cfg.x, 3.05 * cfg.scale, cfg.z);
            _projVec.project(camera);
            const visible = _projVec.z >= -1 && _projVec.z <= 1;
            return {
              agent,
              x: ((_projVec.x + 1) * 0.5) * currentWidth,
              y: ((-_projVec.y + 1) * 0.5) * currentHeight,
              visible,
            };
          },
        );
        setProjections(nextProj);
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver?.disconnect();
      controls.removeEventListener('start', handleControlsStart);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

      disposableGeometries.forEach((g) => g.dispose());
      disposableMaterials.forEach((m) => m.dispose());
      disposableTextures.forEach((t) => t.dispose());
      envTex.dispose();
      renderer.dispose();
      container.innerHTML = '';
    };
  }, []);

  const roomByAgent = useMemo(() => {
    const map = new Map<AgentRoleId, Room3DNode>();
    rooms.forEach((r) => map.set(r.agent, r));
    return map;
  }, [rooms]);

  if (webglUnavailable || contextLost) {
    return (
      <div className="w-full min-h-[430px] flex flex-col items-center justify-center p-6 text-center bg-[#070b11] text-slate-300 space-y-3">
        <p className="text-sm font-bold text-white">
          {contextLost
            ? isAr
              ? 'تم تعليق سياق WebGL مؤقتاً — يمكنك التبديل للوحة السريعة 2D.'
              : 'WebGL context paused — switch to 2D Fast Board.'
            : isAr
              ? 'المتصفح لا يدعم WebGL حالياً — اختر أي غرفة من القائمة أو بدّل إلى 2D.'
              : 'WebGL unavailable — pick any room below or switch to 2D mode.'}
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          {rooms.map((r) => (
            <button
              key={r.agent}
              type="button"
              onClick={() => onSelectRoom(r.agent)}
              className="px-3 py-1.5 rounded-lg border border-white/15 bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              {isAr ? r.titleAr : r.titleEn}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="five-rooms-3d-viewport"
      className="relative w-full h-[450px] sm:h-[490px] bg-[#070b11] overflow-hidden select-none"
    >
      {/* Isolated WebGL Mount Container */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Semantic Projected Room Labels (no backdrop-filter over WebGL, no pulsing dots) */}
      <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
        {projections.map((p) => {
          if (!p.visible) return null;
          const node = roomByAgent.get(p.agent);
          const cfg = ROOM_LAYOUT[p.agent];
          if (!node) return null;
          const isSelected = selectedRoomId === p.agent;
          const isHovered = hoveredAgent === p.agent;
          const statusColor =
            node.status === 'working'
              ? '#34d399'
              : node.status === 'meeting'
                ? '#fbbf24'
                : node.status === 'alert'
                  ? '#fb7185'
                  : '#94a3b8';

          return (
            <button
              key={p.agent}
              type="button"
              data-testid={`blueprint-room-${p.agent}`}
              onClick={() => onSelectRoom(p.agent)}
              style={{
                left: `${Math.round(p.x)}px`,
                top: `${Math.round(p.y)}px`,
                borderColor: isSelected || isHovered ? cfg.accentCss : 'rgba(255,255,255,0.16)',
              }}
              className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-full rounded-lg border px-2.5 py-1 text-start transition-transform cursor-pointer ${
                isSelected
                  ? 'bg-slate-950 text-white scale-105'
                  : 'bg-[#090d14]/92 text-slate-100 hover:scale-105'
              }`}
            >
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="text-[10px] font-mono font-bold" style={{ color: cfg.accentCss }}>
                  {cfg.code}
                </span>
                <span className="text-[11px] font-bold">
                  {(isAr ? node.titleAr : node.titleEn).slice(0, 22)}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[10px] font-mono" style={{ color: statusColor }}>
                <span>{statusBadgeLabel(node.status, isAr)}</span>
                <span aria-hidden="true">·</span>
                <span className="text-slate-400 truncate max-w-[130px]">{node.lastOutputSummary}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Collapsible Bottom Control Dock inside 3D Viewport */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 max-w-[94%]">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="px-2.5 py-0.5 rounded-md border border-white/15 bg-[#090d14]/95 text-[10px] font-semibold text-slate-300 hover:text-white cursor-pointer"
        >
          <span className="inline-flex items-center gap-1">
            <Eye className="w-3 h-3" />
            <span>
              {dockCollapsed
                ? isAr
                  ? 'إظهار الغرف ▴'
                  : 'Show Rooms ▴'
                : isAr
                  ? 'إخفاء الشريط ▾'
                  : 'Hide Bar ▾'}
            </span>
          </span>
        </button>

        {!dockCollapsed && (
          <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#090d14]/95 px-2.5 py-1.5">
            {rooms.map((node) => {
              const cfg = ROOM_LAYOUT[node.agent];
              const isSelected = selectedRoomId === node.agent;
              return (
                <button
                  key={node.agent}
                  type="button"
                  onClick={() => onSelectRoom(node.agent)}
                  style={isSelected ? { borderColor: cfg.accentCss } : undefined}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-slate-800 text-white'
                      : 'border-white/10 bg-slate-900/90 text-slate-300 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  <span style={{ color: cfg.accentCss }} className="font-mono me-1">
                    {cfg.code}
                  </span>
                  {isAr ? node.titleAr : node.titleEn}
                </button>
              );
            })}
            <button
              type="button"
              onClick={handleResetCamera}
              title={isAr ? 'إعادة ضبط الكاميرا' : 'Reset 3D Camera'}
              className="px-2.5 py-1 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-[11px] font-semibold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{isAr ? 'إعادة الكاميرا' : 'Reset View'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
