// Il disegno del Negozio con three.js: stanza, scaffali, custodie, cartelli e il disco che
// tieni in mano. Le regole (dove sta ogni cosa, cosa guardi) sono in `lib/shop.ts`: qui si
// disegna soltanto. Questo file si carica solo aprendo il Negozio (import() in App.tsx),
// così three.js non pesa sul resto del sito.

import {
  AmbientLight,
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Euler,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Raycaster,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
  Texture,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { SHOP, caseHue, nearSlots, type Pose, type ShopItem, type ShopLayout } from "../lib/shop";

/** I colori del negozio: scuro come il sito, o pop (crema, giallo, contorni neri). */
interface Palette {
  background: number;
  wall: number;
  ceiling: number;
  floor: [string, string, string];
  shelf: number;
  board: number;
  lamp: number;
  accent: number;
  signBack: string;
  signText: string;
  signBorder: string;
  labelBack: string;
  labelText: string;
  labelBorder: string;
  caseSaturation: number;
  caseLightness: number;
  plastic: number;
  /** La luce che torna su dal pavimento (illumina soffitto e ripiani da sotto) e quella diffusa. */
  ground: number;
  ambient: number;
}

const DARK: Palette = {
  background: 0x0d0d12,
  wall: 0x1c1c26,
  ceiling: 0x101016,
  floor: ["#3b2a1d", "#33241a", "#44301f"],
  shelf: 0x4a3423,
  board: 0x5d4330,
  lamp: 0xffe2b8,
  accent: 0xff7a59,
  signBack: "#16161d",
  signText: "#ff7a59",
  signBorder: "#ff7a59",
  labelBack: "#f3ead8",
  labelText: "#16161d",
  labelBorder: "#3b2a1d",
  caseSaturation: 0.42,
  caseLightness: 0.36,
  plastic: 0x15151a,
  ground: 0x3a2a1c,
  ambient: 0.6,
};

const POP: Palette = {
  background: 0xfff4d6,
  wall: 0xfff4d6,
  ceiling: 0xfffaf0,
  floor: ["#e7c68b", "#dcb877", "#efd19b"],
  shelf: 0xffffff,
  board: 0x111111,
  lamp: 0xffffff,
  accent: 0xe11d48,
  signBack: "#ffd23f",
  signText: "#111111",
  signBorder: "#111111",
  labelBack: "#ffffff",
  labelText: "#111111",
  labelBorder: "#111111",
  caseSaturation: 0.7,
  caseLightness: 0.55,
  plastic: 0x222222,
  ground: 0xfff0d0,
  ambient: 1.0,
};

const CASE_DEPTH = 0.03;
/** Le custodie stanno un po' inclinate all'indietro, come su un espositore. */
const TILT = -0.14;
/** Copertine sugli scaffali: quante al massimo, entro quanti metri, e fin dove restano caricate. */
const COVERS_MAX = 240;
const COVERS_NEAR = 9;
const COVERS_KEEP = 13;
const COVERS_LOADING = 6;
const LABELS_PER_REFRESH = 48;
const KIND_LABEL = { album: "ALBUM", artist: "ARTISTA", collection: "RACCOLTA", playlist: "PLAYLIST" } as const;

/**
 * L'immagine che Navidrome manda per un artista di cui non ha la foto: una stella bianca su
 * grigio chiaro. Si riconosce perché è tutta chiara e senza colore.
 */
function isPlaceholder(img: HTMLImageElement): boolean {
  try {
    const c = document.createElement("canvas");
    c.width = c.height = 8;
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.drawImage(img, 0, 0, 8, 8);
    const px = g.getImageData(0, 0, 8, 8).data;
    for (let i = 0; i < px.length; i += 4) {
      const max = Math.max(px[i], px[i + 1], px[i + 2]);
      const min = Math.min(px[i], px[i + 1], px[i + 2]);
      if (min < 185 || max - min > 18) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** Spezza [text] in righe larghe al massimo [width], parola per parola. */
function wrap(g: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && g.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}
/** Quanto si apre la custodia in mano (radianti) e quanto ci mette a venire e ad aprirsi (secondi). */
const LID_OPEN = -2.95;
const TAKE_S = 0.45;
const OPEN_S = 0.5;

const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export class ShopScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(70, 1, 0.05, 90);
  private readonly palette: Palette;
  private readonly cases: InstancedMesh;
  private readonly caseGeometry = new BoxGeometry(SHOP.caseSize, SHOP.caseSize, CASE_DEPTH);
  private readonly coverGeometry = new PlaneGeometry(SHOP.caseSize * 0.97, SHOP.caseSize * 0.97);
  private readonly frame: Mesh;
  private readonly held = new Group();
  private readonly lid = new Group();
  private readonly disc: Mesh;
  private readonly tray: Mesh;
  private readonly lidFront: Mesh;
  private readonly lidInner: Mesh;
  private readonly raycaster = new Raycaster();
  private readonly disposables: { dispose(): void }[] = [];

  /** Le copertine sugli scaffali, per posto. */
  private readonly covers = new Map<number, Mesh>();
  /** Le etichette coi nomi sul bordo dei ripiani, per posto. */
  private readonly labels = new Map<number, Mesh>();
  private readonly labelGeometry = new PlaneGeometry(SHOP.colPitch - 0.03, 0.075);
  private readonly loading = new Set<number>();
  private queue: number[] = [];
  private sinceRefresh = 1;

  private heldSlot = -1;
  private taking = false;
  /** 0 sullo scaffale, 1 in mano. */
  private takeT = 0;
  /** 0 chiusa, 1 aperta. */
  private openT = 0;
  private spinning = false;
  private readonly from = { position: new Vector3(), quaternion: new Quaternion() };
  private readonly to = { position: new Vector3(), quaternion: new Quaternion() };
  private heldTexture: Texture | null = null;
  private walked = 0;
  private disposed = false;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly layout: ShopLayout,
    private readonly coverUrl: (id: string, size: number) => string | undefined,
    pop: boolean,
  ) {
    this.palette = pop ? POP : DARK;
    this.renderer = new WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.scene.background = new Color(this.palette.background);
    this.scene.fog = new Fog(this.palette.background, 14, 60);
    this.camera.rotation.order = "YXZ";

    this.scene.add(new HemisphereLight(0xfff1dd, this.palette.ground, 1.7), new AmbientLight(0xffffff, this.palette.ambient));
    const sun = new DirectionalLight(0xffffff, 0.7);
    sun.position.set(0.4, 1, -0.3);
    this.scene.add(sun);

    this.buildRoom();
    this.buildShelves();
    this.buildSigns();
    this.cases = this.buildCases();

    // Il contorno attorno al disco che stai guardando.
    const frameMaterial = this.keep(new MeshBasicMaterial({ color: this.palette.accent }));
    this.frame = new Mesh(this.keep(new PlaneGeometry(SHOP.caseSize + 0.06, SHOP.caseSize + 0.06)), frameMaterial);
    this.frame.visible = false;
    this.scene.add(this.frame);

    // La custodia in mano: fondo, disco e coperchio che si apre come un libro (cerniera a sinistra).
    const plastic = this.keep(new MeshStandardMaterial({ color: this.palette.plastic, roughness: 0.35, metalness: 0.1 }));
    this.tray = new Mesh(this.caseGeometry, plastic);
    this.disc = new Mesh(this.keep(new CircleGeometry(SHOP.caseSize * 0.44, 64)), this.keep(new MeshBasicMaterial({ map: this.discTexture(), transparent: true })));
    this.disc.position.z = CASE_DEPTH / 2 + 0.002;
    this.lid.position.set(-SHOP.caseSize / 2, 0, CASE_DEPTH / 2 + 0.006);
    const lidBody = new Mesh(this.keep(new BoxGeometry(SHOP.caseSize, SHOP.caseSize, 0.008)), plastic);
    lidBody.position.x = SHOP.caseSize / 2;
    this.lidFront = new Mesh(this.coverGeometry, this.keep(new MeshBasicMaterial({ color: 0xffffff })));
    this.lidFront.position.set(SHOP.caseSize / 2, 0, 0.0045);
    this.lidInner = new Mesh(this.coverGeometry, this.keep(new MeshBasicMaterial({ color: 0xffffff })));
    this.lidInner.position.set(SHOP.caseSize / 2, 0, -0.0045);
    this.lidInner.rotation.y = Math.PI;
    this.lid.add(lidBody, this.lidFront, this.lidInner);
    this.held.add(this.tray, this.disc, this.lid);
    this.held.visible = false;
    this.scene.add(this.held);
  }

  private keep<T extends { dispose(): void }>(thing: T): T {
    this.disposables.push(thing);
    return thing;
  }

  // --- La stanza ---------------------------------------------------------

  private buildRoom() {
    const { width, depth } = this.layout;
    const floorTexture = this.keep(this.woodTexture());
    floorTexture.repeat.set(width / 2.4, depth / 2.4);
    const floor = new Mesh(this.keep(new PlaneGeometry(width, depth)), this.keep(new MeshStandardMaterial({ map: floorTexture, roughness: 0.85 })));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(width / 2, 0, depth / 2);
    const ceiling = new Mesh(floor.geometry, this.keep(new MeshStandardMaterial({ color: this.palette.ceiling, roughness: 1 })));
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(width / 2, SHOP.height, depth / 2);
    this.scene.add(floor, ceiling);

    const wall = this.keep(new MeshStandardMaterial({ color: this.palette.wall, roughness: 0.95, side: DoubleSide }));
    const along = this.keep(new PlaneGeometry(width, SHOP.height));
    const across = this.keep(new PlaneGeometry(depth, SHOP.height));
    const add = (geometry: PlaneGeometry, x: number, z: number, turn: number) => {
      const m = new Mesh(geometry, wall);
      m.position.set(x, SHOP.height / 2, z);
      m.rotation.y = turn;
      this.scene.add(m);
    };
    add(along, width / 2, 0, 0);
    add(along, width / 2, depth, Math.PI);
    add(across, 0, depth / 2, Math.PI / 2);
    add(across, width, depth / 2, -Math.PI / 2);

    // Il logo sul muro in fondo a ogni corsia e su quello dell'ingresso.
    const logo = this.keep(new MeshBasicMaterial({ map: this.logoTexture(), transparent: true }));
    const badge = this.keep(new PlaneGeometry(1.3, 1.3));
    for (const [x, z, turn] of [...this.layout.aisles.map((a) => [a.x, depth - 0.02, Math.PI] as const), [width / 2, 0.02, 0] as const]) {
      const m = new Mesh(badge, logo);
      m.position.set(x, 1.75, z);
      m.rotation.y = turn;
      this.scene.add(m);
    }

    // Una striscia di luce sopra ogni corsia.
    const lamp = this.keep(new MeshBasicMaterial({ color: this.palette.lamp }));
    const strip = this.keep(new BoxGeometry(0.22, 0.04, 1));
    for (const aisle of this.layout.aisles) {
      const m = new Mesh(strip, lamp);
      m.scale.z = this.layout.shelfEnd - this.layout.shelfStart - 0.6;
      m.position.set(aisle.x, SHOP.height - 0.03, (this.layout.shelfStart + this.layout.shelfEnd) / 2);
      this.scene.add(m);
    }
  }

  private buildShelves() {
    const { aisles, pitch, shelfStart, shelfEnd, width } = this.layout;
    const length = shelfEnd - shelfStart;
    const middle = (shelfStart + shelfEnd) / 2;
    const top = SHOP.firstRowY + (SHOP.rows - 1) * SHOP.rowPitch + SHOP.caseSize / 2 + 0.12;
    const unit = this.keep(new BoxGeometry(1, 1, 1));
    const wood = this.keep(new MeshStandardMaterial({ color: this.palette.shelf, roughness: 0.8 }));
    const board = this.keep(new MeshStandardMaterial({ color: this.palette.board, roughness: 0.7 }));
    const box = (material: MeshStandardMaterial, x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
      const m = new Mesh(unit, material);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      this.scene.add(m);
    };
    // Un blocco tra una corsia e l'altra (due scaffali schiena contro schiena), mezzo ai due muri.
    for (let b = 0; b <= aisles.length; b++) {
      const edge = b === 0 || b === aisles.length;
      const blockWidth = edge ? SHOP.shelfDepth : 2 * SHOP.shelfDepth;
      const x = b === 0 ? SHOP.shelfDepth / 2 : b === aisles.length ? width - SHOP.shelfDepth / 2 : b * pitch;
      const spine = b === 0 ? 0.03 : b === aisles.length ? width - 0.03 : x;
      box(wood, spine, top / 2, middle, 0.06, top, length);
      box(wood, x, 0.11, middle, blockWidth, 0.22, length);
      box(wood, x, top + 0.02, middle, blockWidth, 0.04, length);
      box(wood, x, top / 2, shelfStart + 0.03, blockWidth, top, 0.06);
      box(wood, x, top / 2, shelfEnd - 0.03, blockWidth, top, 0.06);
      for (let row = 0; row < SHOP.rows; row++) {
        const y = SHOP.firstRowY + row * SHOP.rowPitch - SHOP.caseSize / 2 - 0.03;
        box(board, x, y, middle, blockWidth, 0.03, length - 0.12);
      }
    }
  }

  private buildSigns() {
    const { aisles, marks, shelfStart, shelfEnd } = this.layout;
    const big = this.keep(new PlaneGeometry(2.1, 0.56));
    for (const aisle of aisles) {
      const material = this.keep(new MeshBasicMaterial({ map: this.signTexture(aisle.label, 600, 160, 68) }));
      // In testa e in fondo alla corsia, leggibile da tutte e due le parti (due facce, non una vista da dietro).
      for (const z of [shelfStart - 0.2, shelfEnd + 0.2]) {
        for (const turn of [0, Math.PI]) {
          const m = new Mesh(big, material);
          m.position.set(aisle.x, 2.62, z + (turn ? -0.004 : 0.004));
          m.rotation.y = turn;
          this.scene.add(m);
        }
      }
    }
    // I cartellini sopra la colonna dove comincia una lettera (quadrati) o un gruppo di raccolte
    // («Metal», «Colonne sonore»: targhette larghe quanto la colonna).
    const small = this.keep(new PlaneGeometry(0.2, 0.2));
    const wide = this.keep(new PlaneGeometry(SHOP.colPitch - 0.02, 0.15));
    const byText = new Map<string, MeshBasicMaterial>();
    const y = SHOP.firstRowY + (SHOP.rows - 1) * SHOP.rowPitch + SHOP.caseSize / 2 + 0.26;
    for (const mark of marks) {
      const plate = mark.letter.length > 3;
      let material = byText.get(mark.letter);
      if (!material) byText.set(mark.letter, (material = this.keep(new MeshBasicMaterial({ map: plate ? this.signTexture(mark.letter, 380, 150, 64) : this.signTexture(mark.letter, 128, 128, 88) }))));
      const m = new Mesh(plate ? wide : small, material);
      m.position.set(mark.x - mark.side * 0.1, y, mark.z);
      m.rotation.y = -mark.side * (Math.PI / 2);
      this.scene.add(m);
    }
  }

  private buildCases(): InstancedMesh {
    const { slots, items } = this.layout;
    const material = this.keep(new MeshStandardMaterial({ roughness: 0.55 }));
    const mesh = new InstancedMesh(this.caseGeometry, material, Math.max(1, slots.length));
    mesh.count = slots.length;
    const color = new Color();
    const matrix = new Matrix4();
    slots.forEach((slot, i) => {
      mesh.setMatrixAt(i, this.slotMatrix(i, matrix));
      mesh.setColorAt(i, color.setHSL(caseHue(items[slot.item].key) / 360, this.palette.caseSaturation, this.palette.caseLightness));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    // I conti per sapere cosa guardi li fa lib/shop.ts: qui non serve il raycast.
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    this.disposables.push(mesh);
    return mesh;
  }

  private readonly scratch = new Object3D();

  /** Dove sta e com'è girata la custodia del posto [i]: verso la corsia, un po' inclinata. */
  private place(i: number, target: Object3D, forward = 0): Object3D {
    const slot = this.layout.slots[i];
    target.position.set(slot.x, slot.y, slot.z);
    target.rotation.copy(new Euler(TILT, -slot.side * (Math.PI / 2), 0, "YXZ"));
    target.scale.set(1, 1, 1);
    if (forward) target.translateZ(forward);
    target.updateMatrix();
    return target;
  }

  private slotMatrix(i: number, into: Matrix4): Matrix4 {
    return into.copy(this.place(i, this.scratch).matrix);
  }

  // --- Disegni fatti a mano (canvas) -------------------------------------

  private woodTexture(): CanvasTexture {
    const c = document.createElement("canvas");
    c.width = c.height = 512;
    const g = c.getContext("2d")!;
    const [a, b, d] = this.palette.floor;
    const planks = 8;
    for (let i = 0; i < planks; i++) {
      g.fillStyle = [a, b, d][(i * 7) % 3];
      g.fillRect(0, (i * 512) / planks, 512, 512 / planks);
      g.fillStyle = "rgba(0,0,0,0.28)";
      g.fillRect(0, (i * 512) / planks, 512, 2);
      // La giunta tra due assi, sfalsata da una fila all'altra.
      g.fillRect((i * 197) % 512, (i * 512) / planks, 2, 512 / planks);
    }
    const t = new CanvasTexture(c);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }

  private signTexture(text: string, w: number, h: number, size: number): CanvasTexture {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d")!;
    g.fillStyle = this.palette.signBack;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = this.palette.signBorder;
    g.lineWidth = Math.max(6, h / 16);
    g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, w - g.lineWidth, h - g.lineWidth);
    g.fillStyle = this.palette.signText;
    g.textAlign = "center";
    g.textBaseline = "middle";
    let px = size;
    do g.font = `800 ${px}px "Archivo Black", "Inter", system-ui, sans-serif`;
    while (g.measureText(text).width > w - 40 && (px -= 4) > 16);
    g.fillText(text, w / 2, h / 2 + px * 0.04);
    const t = this.keep(new CanvasTexture(c));
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }

  /** Il logo del sito (public/logo.svg), disegnato su una tela quando arriva. */
  private logoTexture(): CanvasTexture {
    const c = document.createElement("canvas");
    c.width = c.height = 512;
    const t = this.keep(new CanvasTexture(c));
    t.colorSpace = SRGBColorSpace;
    const img = new Image();
    img.onload = () => {
      c.getContext("2d")!.drawImage(img, 0, 0, 512, 512);
      t.needsUpdate = true;
    };
    img.src = "./logo.svg";
    return t;
  }

  /** Un CD: riflessi a raggiera (si vede quando gira), bordo, e il foro al centro. */
  private discTexture(): CanvasTexture {
    const size = 512;
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const g = c.getContext("2d")!;
    const r = size / 2;
    const sheen = g.createConicGradient(0, r, r);
    const stops = ["#d9dde4", "#f6f7fa", "#b8f0ff", "#e4d2ff", "#ffe1c4", "#f6f7fa", "#c9ced6", "#f6f7fa", "#c8ffd9", "#ffd0ea", "#eef0f4", "#d9dde4"];
    stops.forEach((color, i) => sheen.addColorStop(i / (stops.length - 1), color));
    g.fillStyle = sheen;
    g.beginPath();
    g.arc(r, r, r - 2, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "rgba(0,0,0,0.35)";
    g.lineWidth = 3;
    g.stroke();
    // L'anello interno trasparente del CD e il foro.
    g.fillStyle = "rgba(235,238,242,0.9)";
    g.beginPath();
    g.arc(r, r, r * 0.3, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "rgba(0,0,0,0.25)";
    g.lineWidth = 2;
    g.stroke();
    g.globalCompositeOperation = "destination-out";
    g.beginPath();
    g.arc(r, r, r * 0.12, 0, Math.PI * 2);
    g.fill();
    const t = this.keep(new CanvasTexture(c));
    t.colorSpace = SRGBColorSpace;
    return t;
  }

  // --- Copertine ed etichette ---------------------------------------------

  /** Carica copertine ed etichette dei posti vicini e lascia andare quelle lontane. */
  private refreshCovers(x: number, z: number) {
    const near = nearSlots(this.layout, x, z, COVERS_NEAR, COVERS_MAX);
    const far = (slot: number) => {
      const s = this.layout.slots[slot];
      return Math.hypot(s.x - x, s.z - z) > COVERS_KEEP;
    };
    for (const [slot, mesh] of this.covers) if (far(slot)) this.drop(this.covers, slot, mesh);
    for (const [slot, mesh] of this.labels) if (far(slot)) this.drop(this.labels, slot, mesh);
    // Le etichette si disegnano qui (niente rete): poche per volta, per non fermare il passo.
    let made = 0;
    for (const slot of near) {
      if (made >= LABELS_PER_REFRESH) break;
      if (this.labels.has(slot)) continue;
      this.addLabel(slot);
      made++;
    }
    this.queue = near.filter((slot) => !this.covers.has(slot) && !this.loading.has(slot));
    this.pump();
  }

  private drop(from: Map<number, Mesh>, slot: number, mesh: Mesh) {
    this.scene.remove(mesh);
    const material = mesh.material as MeshBasicMaterial;
    material.map?.dispose();
    material.dispose();
    from.delete(slot);
  }

  /** L'etichetta col nome sul bordo del ripiano, sotto la custodia: come nei negozi. */
  private addLabel(slot: number) {
    const s = this.layout.slots[slot];
    const mesh = new Mesh(this.labelGeometry, new MeshBasicMaterial({ map: this.labelTexture(this.layout.items[s.item].title) }));
    mesh.position.set(s.x - s.side * (SHOP.faceInset + 0.006), s.y - SHOP.caseSize / 2 - 0.055, s.z);
    mesh.rotation.y = -s.side * (Math.PI / 2);
    this.labels.set(slot, mesh);
    this.scene.add(mesh);
  }

  private labelTexture(text: string): CanvasTexture {
    const c = document.createElement("canvas");
    c.width = 320;
    c.height = 64;
    const g = c.getContext("2d")!;
    g.fillStyle = this.palette.labelBack;
    g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = this.palette.labelBorder;
    g.lineWidth = 4;
    g.strokeRect(2, 2, c.width - 4, c.height - 4);
    g.fillStyle = this.palette.labelText;
    g.textAlign = "center";
    g.textBaseline = "middle";
    // Prima più piccolo, poi tagliato coi puntini: un nome lungo deve restare leggibile.
    let px = 32;
    do g.font = `700 ${px}px "Inter", system-ui, sans-serif`;
    while (g.measureText(text).width > c.width - 20 && (px -= 2) >= 22);
    let shown = text;
    while (shown.length > 1 && g.measureText(shown === text ? shown : `${shown}…`).width > c.width - 20) shown = shown.slice(0, -1).trimEnd();
    g.fillText(shown === text ? shown : `${shown}…`, c.width / 2, c.height / 2 + 2);
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }

  private pump() {
    while (this.loading.size < COVERS_LOADING && this.queue.length > 0) {
      const slot = this.queue.shift()!;
      this.loading.add(slot);
      this.faceTexture(this.layout.items[this.layout.slots[slot].item], 256)
        .then((texture) => {
          if (this.disposed) return texture.dispose();
          const mesh = new Mesh(this.coverGeometry, new MeshBasicMaterial({ map: texture }));
          this.place(slot, mesh, CASE_DEPTH / 2 + 0.002);
          mesh.visible = slot !== this.heldSlot;
          this.covers.set(slot, mesh);
          this.scene.add(mesh);
        })
        .finally(() => {
          this.loading.delete(slot);
          if (!this.disposed) this.pump();
        });
    }
  }

  /**
   * La faccia di un disco: la sua copertina; per un artista senza foto (Navidrome manda una
   * stella bianca su grigio) la copertina di un suo disco; se non c'è niente, un cartoncino col
   * nome. Non fallisce mai: ogni custodia vicina ha qualcosa da mostrare.
   */
  private async faceTexture(item: ShopItem, size: number): Promise<Texture> {
    for (const id of [item.cover, item.altCover]) {
      const url = id && this.coverUrl(id, size);
      if (!url) continue;
      try {
        const img = await this.loadImage(url);
        if (item.kind === "artist" && id === item.cover && isPlaceholder(img)) continue;
        const t = new Texture(img);
        t.colorSpace = SRGBColorSpace;
        t.anisotropy = 4;
        t.needsUpdate = true;
        return t;
      } catch {
        // Si prova la prossima, o il cartoncino.
      }
    }
    return this.nameCard(item);
  }

  /** Un cartoncino col nome, del colore della custodia: per chi non ha né foto né copertina. */
  private nameCard(item: ShopItem): CanvasTexture {
    const size = 256;
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const g = c.getContext("2d")!;
    const hue = caseHue(item.key);
    const fill = g.createLinearGradient(0, 0, size, size);
    fill.addColorStop(0, `hsl(${hue} 55% 42%)`);
    fill.addColorStop(1, `hsl(${(hue + 40) % 360} 60% 24%)`);
    g.fillStyle = fill;
    g.fillRect(0, 0, size, size);
    g.fillStyle = "rgba(255,255,255,0.75)";
    g.font = '700 15px "Inter", system-ui, sans-serif';
    g.textBaseline = "top";
    g.fillText(KIND_LABEL[item.kind], 18, 18);
    // Il nome su tre righe al massimo, grande quanto ci sta.
    g.fillStyle = "#fff";
    g.textBaseline = "alphabetic";
    let px = 44;
    let lines: string[] = [];
    for (; px >= 20; px -= 4) {
      g.font = `800 ${px}px "Archivo Black", "Inter", system-ui, sans-serif`;
      lines = wrap(g, item.title, size - 36);
      if (lines.length <= 3) break;
    }
    lines = lines.slice(0, 3);
    lines.forEach((line, i) => g.fillText(line, 18, size - 22 - (lines.length - 1 - i) * px * 1.12));
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }

  private loadImage(url: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("copertina non caricata"));
      img.src = url;
    });
  }

  // --- Quello che la pagina comanda --------------------------------------

  resize(width: number, height: number) {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  /** Il disco sotto il mirino (−1 = nessuno). */
  setHover(slot: number) {
    this.frame.visible = slot >= 0 && slot !== this.heldSlot;
    if (this.frame.visible) this.place(slot, this.frame, -CASE_DEPTH / 2 + 0.004);
  }

  /** Prende dallo scaffale il disco del posto [slot]: viene davanti agli occhi e si apre. */
  take(slot: number, pose: Pose) {
    this.putBackNow();
    this.heldSlot = slot;
    this.taking = true;
    this.takeT = 0;
    this.openT = 0;
    this.setPose(pose, 0);
    this.place(slot, this.scratch);
    this.from.position.copy(this.scratch.position);
    this.from.quaternion.copy(this.scratch.quaternion);
    // Davanti agli occhi, un po' a sinistra: a destra c'è l'elenco dei brani.
    const forward = new Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const right = new Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    this.to.position.copy(this.camera.position).addScaledVector(forward, 0.72).addScaledVector(right, -0.1);
    this.to.quaternion.copy(this.camera.quaternion).multiply(new Quaternion().setFromEuler(new Euler(0, 0.22, 0)));

    // Via dallo scaffale la custodia e la sua copertina, finché è in mano.
    this.cases.setMatrixAt(slot, new Matrix4().makeScale(0, 0, 0));
    this.cases.instanceMatrix.needsUpdate = true;
    const shelfCover = this.covers.get(slot);
    if (shelfCover) shelfCover.visible = false;

    const item = this.layout.items[this.layout.slots[slot].item];
    const front = this.lidFront.material as MeshBasicMaterial;
    const inner = this.lidInner.material as MeshBasicMaterial;
    const flat = new Color().setHSL(caseHue(item.key) / 360, this.palette.caseSaturation, this.palette.caseLightness);
    front.map = (shelfCover?.material as MeshBasicMaterial | undefined)?.map ?? null;
    front.color.copy(front.map ? new Color(0xffffff) : flat);
    inner.map = front.map;
    inner.color.set(front.map ? 0xffffff : flat.multiplyScalar(0.6).getHex());
    front.needsUpdate = inner.needsUpdate = true;
    // La copertina più grande, per vederla bene da vicino (stessa regola degli scaffali).
    this.faceTexture(item, 600).then((texture) => {
      if (this.disposed || this.heldSlot !== slot) return texture.dispose();
      this.heldTexture?.dispose();
      this.heldTexture = texture;
      front.map = inner.map = texture;
      front.color.set(0xffffff);
      inner.color.set(0xffffff);
      front.needsUpdate = inner.needsUpdate = true;
    });
    this.held.visible = true;
    this.frame.visible = false;
  }

  /** Rimette il disco al suo posto (con l'animazione). */
  release() {
    this.taking = false;
  }

  private putBackNow() {
    if (this.heldSlot < 0) return;
    const slot = this.heldSlot;
    this.heldSlot = -1;
    this.held.visible = false;
    this.cases.setMatrixAt(slot, this.slotMatrix(slot, new Matrix4()));
    this.cases.instanceMatrix.needsUpdate = true;
    const cover = this.covers.get(slot);
    if (cover) cover.visible = true;
    (this.lidFront.material as MeshBasicMaterial).map = null;
    (this.lidInner.material as MeshBasicMaterial).map = null;
    this.heldTexture?.dispose();
    this.heldTexture = null;
  }

  /** Il disco gira mentre suona. */
  setSpinning(on: boolean) {
    this.spinning = on;
  }

  /** Cosa c'è sotto il mouse del disco che tieni in mano: il CD, la custodia o niente. */
  heldHit(clientX: number, clientY: number, rect: DOMRect): "disc" | "case" | null {
    if (this.heldSlot < 0) return null;
    const point = new Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(point, this.camera);
    const hit = this.raycaster.intersectObject(this.held, true)[0];
    if (!hit) return null;
    return hit.object === this.disc ? "disc" : "case";
  }

  private setPose(pose: Pose, bob: number) {
    this.camera.position.set(pose.x, SHOP.eye + bob, pose.z);
    this.camera.rotation.set(pose.pitch, pose.yaw + Math.PI, 0);
    this.camera.updateMatrixWorld();
  }

  /** Un fotogramma: [moving] per il passo di chi cammina. */
  render(pose: Pose, dt: number, moving: boolean) {
    if (this.disposed) return;
    if (moving) this.walked += dt;
    this.setPose(pose, moving ? Math.sin(this.walked * 11) * 0.018 : 0);

    this.sinceRefresh += dt;
    if (this.sinceRefresh > 0.25) {
      this.sinceRefresh = 0;
      this.refreshCovers(pose.x, pose.z);
    }

    if (this.heldSlot >= 0) {
      if (this.taking) {
        this.takeT = Math.min(1, this.takeT + dt / TAKE_S);
        if (this.takeT >= 1) this.openT = Math.min(1, this.openT + dt / OPEN_S);
      } else {
        // Al contrario: prima si chiude, poi torna sullo scaffale.
        if (this.openT > 0) this.openT = Math.max(0, this.openT - dt / (OPEN_S * 0.6));
        else this.takeT = Math.max(0, this.takeT - dt / TAKE_S);
      }
      const t = ease(this.takeT);
      this.held.position.lerpVectors(this.from.position, this.to.position, t);
      this.held.quaternion.slerpQuaternions(this.from.quaternion, this.to.quaternion, t);
      this.lid.rotation.y = LID_OPEN * ease(this.openT);
      if (this.spinning) this.disc.rotation.z -= dt * 7;
      if (!this.taking && this.takeT <= 0) this.putBackNow();
    }
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    for (const mesh of this.covers.values()) {
      const material = mesh.material as MeshBasicMaterial;
      material.map?.dispose();
      material.dispose();
    }
    this.covers.clear();
    for (const mesh of this.labels.values()) {
      const material = mesh.material as MeshBasicMaterial;
      material.map?.dispose();
      material.dispose();
    }
    this.labels.clear();
    this.labelGeometry.dispose();
    this.heldTexture?.dispose();
    this.caseGeometry.dispose();
    this.coverGeometry.dispose();
    for (const d of this.disposables) d.dispose();
    this.renderer.dispose();
  }
}
