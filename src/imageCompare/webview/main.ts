/**
 * The image compare webview. It receives both images as bytes, shows them in one of four modes,
 * measures the pixel difference and reports it back, and sends Approve and Reject to the extension.
 */
import { describeDiff, diffImages, type DiffResult } from '../diff';
import {
  IMAGE_COMPARE_MODES,
  isImageCompareMode,
  type DiffStats,
  type FromWebview,
  type ImageCompareMode,
  type ImageFile,
  type ToWebview,
} from '../protocol';

interface VsCodeApi {
  postMessage(message: FromWebview): void;
  getState(): unknown;
  setState(state: unknown): void;
}
declare function acquireVsCodeApi(): VsCodeApi;

interface LoadedImage {
  readonly file: ImageFile;
  readonly url: string;
  readonly width: number;
  readonly height: number;
  readonly pixels: ImageData;
}

interface SavedState {
  readonly tolerance?: number;
  readonly opacity?: number;
  readonly swipe?: number;
}

const ZOOM_STEPS = [0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8, 12, 16];
const MAX_FIT_ZOOM = 4;

const vscode = acquireVsCodeApi();
const saved = (vscode.getState() ?? {}) as SavedState;

const state = {
  mode: 'side-by-side' as ImageCompareMode,
  zoom: 'fit' as number | 'fit',
  tolerance: saved.tolerance ?? 0,
  opacity: saved.opacity ?? 50,
  swipe: saved.swipe ?? 50,
  approved: null as LoadedImage | null,
  received: null as LoadedImage | null,
  diff: null as DiffResult | null,
  diffCanvas: null as HTMLCanvasElement | null,
  loaded: false,
};

const stage = element('stage');
const toleranceInput = input('tolerance');
const opacityInput = input('opacity');
toleranceInput.value = String(state.tolerance);
opacityInput.value = String(state.opacity);

// ---------------------------------------------------------------------------------------------
// Messages

window.addEventListener('message', (event: MessageEvent<ToWebview>) => {
  const message = event.data;
  if (message.type === 'load') {
    void load(message.approved, message.received, message.mode);
  } else if (isImageCompareMode(message.mode)) {
    setMode(message.mode);
  }
});

async function load(
  approved: ImageFile | null,
  received: ImageFile | null,
  mode: ImageCompareMode,
): Promise<void> {
  try {
    const [a, r] = await Promise.all([decode(approved), decode(received)]);
    for (const old of [state.approved, state.received]) {
      if (old) {
        URL.revokeObjectURL(old.url);
      }
    }
    state.approved = a;
    state.received = r;
    state.diff = null;
    state.diffCanvas = null;
    if (a && r) {
      measure();
    }
    showInfo();
    if (!state.loaded) {
      // Later loads come from a test run rewriting a file: keep the mode the user is in.
      state.mode = mode;
      state.loaded = true;
    }
    render();
  } catch (error) {
    stage.replaceChildren(messageElement('These images could not be shown.'));
    vscode.postMessage({ type: 'error', message: String(error) });
  }
}

async function decode(file: ImageFile | null): Promise<LoadedImage | null> {
  if (!file) {
    return null;
  }
  const url = URL.createObjectURL(new Blob([fromBase64(file.base64)], { type: file.mime }));
  const img = new Image();
  img.src = url;
  await img.decode();
  // An SVG with no size of its own reports 0×0; give it the browser's default size.
  const width = img.naturalWidth || 300;
  const height = img.naturalHeight || 150;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) {
    throw new Error('No 2D canvas');
  }
  context.drawImage(img, 0, 0, width, height);
  return { file, url, width, height, pixels: context.getImageData(0, 0, width, height) };
}

// ---------------------------------------------------------------------------------------------
// Difference

function measure(): void {
  const a = state.approved;
  const r = state.received;
  if (!a || !r) {
    return;
  }
  const diff = diffImages(a.pixels, r.pixels, { tolerance: state.tolerance });
  state.diff = diff;
  state.diffCanvas = null;
  const stats: DiffStats = {
    approvedWidth: a.width,
    approvedHeight: a.height,
    receivedWidth: r.width,
    receivedHeight: r.height,
    overlap: diff.overlap,
    changed: diff.changed,
    outside: diff.outside,
    identical: diff.identical,
    tolerance: state.tolerance,
  };
  vscode.postMessage({ type: 'stats', stats });
}

function diffCanvas(): HTMLCanvasElement {
  if (state.diffCanvas) {
    return state.diffCanvas;
  }
  const diff = state.diff;
  const canvas = document.createElement('canvas');
  if (diff?.image) {
    canvas.width = diff.width;
    canvas.height = diff.height;
    canvas
      .getContext('2d')
      ?.putImageData(
        new ImageData(new Uint8ClampedArray(diff.image), diff.width, diff.height),
        0,
        0,
      );
  }
  canvas.className = 'layer diff-canvas';
  state.diffCanvas = canvas;
  return canvas;
}

// ---------------------------------------------------------------------------------------------
// Info bar

function showInfo(): void {
  element('approved-info').textContent = state.approved
    ? `Approved: ${describeFile(state.approved)}`
    : 'Approved: no approved file yet';
  element('received-info').textContent = state.received
    ? `Received: ${describeFile(state.received)}`
    : 'Received: no received file';
  const a = state.approved;
  const r = state.received;
  element('size-badge').hidden = !(a && r && (a.width !== r.width || a.height !== r.height));
  const summary = element('diff-summary');
  summary.textContent = state.diff ? describeDiff(state.diff) : '';
  summary.classList.toggle('identical', state.diff?.identical === true);
  summary.classList.toggle('different', state.diff?.identical === false);
  button('approve').disabled = !r;
  button('reject').disabled = !r;
}

function describeFile(image: LoadedImage): string {
  return `${String(image.width)} × ${String(image.height)}, ${formatBytes(image.file.size)}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${String(bytes)} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// ---------------------------------------------------------------------------------------------
// Modes

function bothImages(): boolean {
  return state.approved !== null && state.received !== null;
}

function setMode(mode: ImageCompareMode): void {
  if (!bothImages() && mode !== 'side-by-side') {
    return;
  }
  if (mode !== state.mode) {
    state.mode = mode;
    vscode.postMessage({ type: 'mode', mode });
  }
  render();
}

function render(): void {
  const mode = bothImages() ? state.mode : 'side-by-side';
  for (const modeButton of document.querySelectorAll<HTMLButtonElement>('[data-mode]')) {
    const selected = modeButton.dataset['mode'] === mode;
    modeButton.classList.toggle('selected', selected);
    modeButton.setAttribute('aria-checked', String(selected));
    modeButton.disabled = !bothImages() && modeButton.dataset['mode'] !== 'side-by-side';
  }
  element('tolerance-control').hidden = mode !== 'difference';
  element('opacity-control').hidden = mode !== 'onion-skin';
  document.body.dataset['mode'] = mode;

  if (!state.approved && !state.received) {
    stage.replaceChildren(messageElement('Neither file exists any more.'));
  } else if (mode === 'side-by-side') {
    renderSideBySide();
  } else if (mode === 'difference') {
    renderStack([diffCanvas()]);
  } else if (mode === 'swipe') {
    renderSwipe();
  } else {
    renderOnionSkin();
  }
  applyZoom();
  vscode.postMessage({ type: 'rendered', mode });
}

function renderSideBySide(): void {
  const panes = [
    pane('Approved', state.approved, 'No approved file yet'),
    pane('Received', state.received, 'The received file is gone'),
  ];
  const [left, right] = panes.map((p) => p.querySelector<HTMLElement>('.scroller'));
  if (left && right) {
    syncScroll(left, right);
  }
  const wrap = document.createElement('div');
  wrap.className = 'side-by-side';
  wrap.append(...panes);
  stage.replaceChildren(wrap);
}

function pane(title: string, image: LoadedImage | null, missing: string): HTMLElement {
  const box = document.createElement('section');
  box.className = 'pane';
  const heading = document.createElement('h2');
  heading.textContent = title;
  const scroller = document.createElement('div');
  scroller.className = 'scroller';
  if (image) {
    const content = document.createElement('div');
    content.className = 'content';
    content.append(imageElement(image, 'single'));
    scroller.append(content);
    enablePan(scroller);
  } else {
    scroller.append(messageElement(missing));
  }
  box.append(heading, scroller);
  return box;
}

/** One scrolling area holding layers stacked at the top-left corner. */
function renderStack(layers: HTMLElement[], extra: HTMLElement[] = []): HTMLElement {
  const scroller = document.createElement('div');
  scroller.className = 'scroller single';
  const content = document.createElement('div');
  content.className = 'content stack';
  content.append(...layers, ...extra);
  scroller.append(content);
  enablePan(scroller);
  stage.replaceChildren(scroller);
  return content;
}

function renderSwipe(): void {
  const a = state.approved;
  const r = state.received;
  if (!a || !r) {
    return;
  }
  const top = document.createElement('div');
  top.className = 'layer swipe-top';
  top.append(imageElement(r, 'layer'));
  const divider = document.createElement('div');
  divider.className = 'swipe-divider';
  divider.setAttribute('role', 'slider');
  divider.setAttribute('aria-label', 'Swipe position');
  divider.tabIndex = 0;
  const handle = document.createElement('span');
  handle.className = 'swipe-handle';
  divider.append(handle);
  const content = renderStack([imageElement(a, 'layer'), top], [divider, swipeLabels()]);

  const place = (): void => {
    top.style.clipPath = `inset(0 0 0 ${String(state.swipe)}%)`;
    divider.style.left = `${String(state.swipe)}%`;
    divider.setAttribute('aria-valuenow', String(Math.round(state.swipe)));
  };
  const moveTo = (clientX: number): void => {
    const box = content.getBoundingClientRect();
    state.swipe = Math.min(100, Math.max(0, ((clientX - box.left) / box.width) * 100));
    saveState();
    place();
  };
  divider.addEventListener('pointerdown', (event) => {
    event.stopPropagation();
    divider.setPointerCapture(event.pointerId);
    const move = (e: PointerEvent): void => {
      moveTo(e.clientX);
    };
    divider.addEventListener('pointermove', move);
    divider.addEventListener(
      'pointerup',
      () => {
        divider.removeEventListener('pointermove', move);
      },
      { once: true },
    );
  });
  divider.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      state.swipe = Math.min(100, Math.max(0, state.swipe + (event.key === 'ArrowLeft' ? -2 : 2)));
      saveState();
      place();
      event.preventDefault();
    }
  });
  place();
}

function swipeLabels(): HTMLElement {
  const labels = document.createElement('div');
  labels.className = 'swipe-labels';
  const left = document.createElement('span');
  left.textContent = 'Approved';
  const right = document.createElement('span');
  right.textContent = 'Received';
  labels.append(left, right);
  return labels;
}

function renderOnionSkin(): void {
  const a = state.approved;
  const r = state.received;
  if (!a || !r) {
    return;
  }
  const top = imageElement(r, 'layer');
  top.classList.add('onion-top');
  top.style.opacity = String(state.opacity / 100);
  renderStack([imageElement(a, 'layer'), top]);
}

function imageElement(image: LoadedImage, kind: 'single' | 'layer'): HTMLImageElement {
  const img = document.createElement('img');
  img.src = image.url;
  img.alt = image.file.name;
  img.draggable = false;
  img.className = kind === 'layer' ? 'layer' : 'picture';
  img.dataset['width'] = String(image.width);
  img.dataset['height'] = String(image.height);
  return img;
}

// ---------------------------------------------------------------------------------------------
// Zoom and pan

function largest(): { width: number; height: number } {
  const images = [state.approved, state.received].filter((i): i is LoadedImage => i !== null);
  return {
    width: Math.max(1, ...images.map((i) => i.width)),
    height: Math.max(1, ...images.map((i) => i.height)),
  };
}

function fitZoom(): number {
  const scroller = stage.querySelector<HTMLElement>('.scroller');
  if (!scroller) {
    return 1;
  }
  const { width, height } = largest();
  const available = {
    width: Math.max(1, scroller.clientWidth - 24),
    height: Math.max(1, scroller.clientHeight - 24),
  };
  return Math.min(MAX_FIT_ZOOM, available.width / width, available.height / height);
}

function currentZoom(): number {
  return state.zoom === 'fit' ? fitZoom() : state.zoom;
}

function applyZoom(): void {
  const zoom = currentZoom();
  const { width, height } = largest();
  for (const content of stage.querySelectorAll<HTMLElement>('.content')) {
    if (content.classList.contains('stack')) {
      content.style.width = `${String(width * zoom)}px`;
      content.style.height = `${String(height * zoom)}px`;
    }
  }
  for (const node of stage.querySelectorAll<HTMLElement>('img, canvas')) {
    const w = Number(node.dataset['width'] ?? (node as HTMLCanvasElement).width);
    const h = Number(node.dataset['height'] ?? (node as HTMLCanvasElement).height);
    node.style.width = `${String(w * zoom)}px`;
    node.style.height = `${String(h * zoom)}px`;
  }
  document.body.classList.toggle('pixelated', zoom >= 2);
  element('zoom-label').textContent = `${String(Math.round(zoom * 100))}%`;
  element('zoom-fit').classList.toggle('selected', state.zoom === 'fit');
}

function zoomBy(direction: 1 | -1): void {
  const zoom = currentZoom();
  const next =
    direction > 0
      ? ZOOM_STEPS.find((step) => step > zoom + 1e-6)
      : [...ZOOM_STEPS].reverse().find((step) => step < zoom - 1e-6);
  state.zoom = next ?? zoom;
  applyZoom();
}

function setZoom(zoom: number | 'fit'): void {
  state.zoom = zoom;
  applyZoom();
}

function enablePan(scroller: HTMLElement): void {
  scroller.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) {
      return;
    }
    const start = {
      x: event.clientX,
      y: event.clientY,
      left: scroller.scrollLeft,
      top: scroller.scrollTop,
    };
    scroller.setPointerCapture(event.pointerId);
    scroller.classList.add('panning');
    const move = (e: PointerEvent): void => {
      scroller.scrollLeft = start.left - (e.clientX - start.x);
      scroller.scrollTop = start.top - (e.clientY - start.y);
    };
    scroller.addEventListener('pointermove', move);
    scroller.addEventListener(
      'pointerup',
      () => {
        scroller.removeEventListener('pointermove', move);
        scroller.classList.remove('panning');
      },
      { once: true },
    );
  });
}

function syncScroll(a: HTMLElement, b: HTMLElement): void {
  let syncing = false;
  const follow = (from: HTMLElement, to: HTMLElement) => (): void => {
    if (syncing) {
      syncing = false;
      return;
    }
    syncing = true;
    to.scrollLeft = from.scrollLeft;
    to.scrollTop = from.scrollTop;
  };
  a.addEventListener('scroll', follow(a, b));
  b.addEventListener('scroll', follow(b, a));
}

// ---------------------------------------------------------------------------------------------
// Controls

for (const modeButton of document.querySelectorAll<HTMLButtonElement>('[data-mode]')) {
  modeButton.addEventListener('click', () => {
    const mode = modeButton.dataset['mode'];
    if (isImageCompareMode(mode)) {
      setMode(mode);
    }
  });
}
element('zoom-in').addEventListener('click', () => {
  zoomBy(1);
});
element('zoom-out').addEventListener('click', () => {
  zoomBy(-1);
});
element('zoom-fit').addEventListener('click', () => {
  setZoom('fit');
});
element('zoom-actual').addEventListener('click', () => {
  setZoom(1);
});
element('approve').addEventListener('click', () => {
  vscode.postMessage({ type: 'approve' });
});
element('reject').addEventListener('click', () => {
  vscode.postMessage({ type: 'reject' });
});

let toleranceTimer: ReturnType<typeof setTimeout> | undefined;
toleranceInput.addEventListener('input', () => {
  state.tolerance = Number(toleranceInput.value);
  element('tolerance-value').textContent = toleranceInput.value;
  saveState();
  clearTimeout(toleranceTimer);
  toleranceTimer = setTimeout(() => {
    measure();
    showInfo();
    if (state.mode === 'difference') {
      render();
    }
  }, 120);
});
element('tolerance-value').textContent = String(state.tolerance);

opacityInput.addEventListener('input', () => {
  state.opacity = Number(opacityInput.value);
  element('opacity-value').textContent = `${opacityInput.value}%`;
  saveState();
  const top = stage.querySelector<HTMLElement>('.onion-top');
  if (top) {
    top.style.opacity = String(state.opacity / 100);
  }
});
element('opacity-value').textContent = `${String(state.opacity)}%`;

window.addEventListener('keydown', (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey) {
    return; // Leave Alt+A, Alt+R and other shortcuts to VS Code.
  }
  const index = ['1', '2', '3', '4'].indexOf(event.key);
  const mode = IMAGE_COMPARE_MODES[index];
  if (mode) {
    setMode(mode);
  } else if (event.key === '+' || event.key === '=') {
    zoomBy(1);
  } else if (event.key === '-' || event.key === '_') {
    zoomBy(-1);
  } else if (event.key === '0') {
    setZoom('fit');
  } else {
    return;
  }
  event.preventDefault();
});

window.addEventListener('resize', () => {
  if (state.zoom === 'fit') {
    applyZoom();
  }
});

// ---------------------------------------------------------------------------------------------
// Helpers

function element(id: string): HTMLElement {
  const found = document.getElementById(id);
  if (!found) {
    throw new Error(`Missing #${id}`);
  }
  return found;
}

function input(id: string): HTMLInputElement {
  return element(id) as HTMLInputElement;
}

function button(id: string): HTMLButtonElement {
  return element(id) as HTMLButtonElement;
}

function messageElement(text: string): HTMLElement {
  const p = document.createElement('p');
  p.className = 'message';
  p.textContent = text;
  return p;
}

function fromBase64(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function saveState(): void {
  const next: SavedState = {
    tolerance: state.tolerance,
    opacity: state.opacity,
    swipe: state.swipe,
  };
  vscode.setState(next);
}

vscode.postMessage({ type: 'ready' });
