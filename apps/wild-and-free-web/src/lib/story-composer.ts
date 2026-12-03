// Compositor de historias (cámara, galería, texto, stickers y fondos).
// Uso: openStoryComposer(userId, (story) => { ... })

import { supabase } from './supabase';
import { showToast } from './toast';
import { playUiSound } from './reaction-sounds';

export type StoryRecord = {
  id: string;
  media_url: string | null;
  text_content: string | null;
  background: string | null;
  created_at: string;
  close_friends_only?: boolean | null;
};

type Gradient = { css: string; a: string; b: string };

type OverlayItem = {
  id: string;
  type: 'text' | 'emoji';
  content: string;
  x: number;
  y: number;
  color: string;
  size: number;
};

const STYLE_ID = 'wg-story-composer-style';
const STAGE_W = 1080;
const STAGE_H = 1920;

const GRADIENTS: Gradient[] = [
  { css: 'linear-gradient(135deg, #C98300, #8A0303)', a: '#C98300', b: '#8A0303' },
  { css: 'linear-gradient(135deg, #111111, #C98300)', a: '#111111', b: '#C98300' },
  { css: 'linear-gradient(135deg, #8A0303, #111111)', a: '#8A0303', b: '#111111' },
  { css: 'linear-gradient(135deg, #0F2027, #2C5364)', a: '#0F2027', b: '#2C5364' },
  { css: 'linear-gradient(135deg, #42275A, #734B6D)', a: '#42275A', b: '#734B6D' },
  { css: 'linear-gradient(135deg, #C98300, #FFD700)', a: '#C98300', b: '#FFD700' },
];

const TEXT_COLORS = ['#ffffff', '#000000', '#C98300', '#FF4D6D', '#4DD0FF', '#7CFF6B'];

let root: HTMLElement | null = null;
let refs: Record<string, any> | null = null;
let currentUserId = '';
let onPublished: ((story: StoryRecord) => void | Promise<void>) | null = null;

let stream: MediaStream | null = null;
let facingMode: 'user' | 'environment' = 'environment';
let photoDataUrl: string | null = null;
let activeGradient: Gradient = GRADIENTS[0];
let overlays: OverlayItem[] = [];
let selectedOverlay: string | null = null;
let textColor = TEXT_COLORS[0];
let publishing = false;
let closeFriendsOnly = false;

function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
.wg-story { position: fixed; inset: 0; z-index: 10000; background: #000; color: #fff;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 10px; padding: 12px; font-family: 'Outfit', sans-serif; }
.wg-story[hidden] { display: none; }
.wg-story-stage { position: relative; width: min(94vw, calc(72dvh * 9 / 16)); aspect-ratio: 9 / 16;
  background: #000; border-radius: 16px; overflow: hidden; touch-action: none; }
.wg-story-stage video,
.wg-story-photo { width: 100%; height: 100%; object-fit: cover; display: block; }
.wg-story-stage video[hidden],
.wg-story-photo[hidden],
.wg-story-gradient[hidden] { display: none !important; }
.wg-story-stage video.mirror { transform: scaleX(-1); }
.wg-story-gradient { position: absolute; inset: 0; }
.wg-story-overlays { position: absolute; inset: 0; }
.wg-story-overlay { position: absolute; transform: translate(-50%, -50%);
  cursor: grab; user-select: none; white-space: pre; max-width: 92%; text-align: center;
  text-shadow: 0 2px 8px rgba(0,0,0,.55); touch-action: none; line-height: 1.15; }
.wg-story-overlay:active { cursor: grabbing; }
.wg-story-overlay-x { position: absolute; top: -12px; right: -14px; width: 20px; height: 20px;
  border-radius: 50%; background: rgba(0,0,0,.7); color: #fff; font-size: 11px;
  display: none; align-items: center; justify-content: center; cursor: pointer; }
.wg-story-overlay.selected .wg-story-overlay-x { display: flex; }
.wg-story-top { position: absolute; top: 10px; left: 10px; right: 10px;
  display: flex; justify-content: space-between; z-index: 4; pointer-events: none; }
.wg-story-top button { pointer-events: auto; width: 36px; height: 36px; border-radius: 50%;
  border: none; background: rgba(0,0,0,.5); color: #fff; font-size: 18px; cursor: pointer; }
.wg-story-top button[hidden] { display: none; }
.wg-story-shutter { position: absolute; bottom: 16px; left: 50%; transform: translateX(-50%);
  width: 64px; height: 64px; border-radius: 50%; border: 4px solid #fff;
  background: rgba(255,255,255,.22); z-index: 4; cursor: pointer; }
.wg-story-shutter[hidden] { display: none; }
.wg-story-hint { position: absolute; bottom: 92px; left: 50%; transform: translateX(-50%);
  font-size: 11px; color: rgba(255,255,255,.85); background: rgba(0,0,0,.4);
  padding: 4px 10px; border-radius: 999px; white-space: nowrap; max-width: 90%;
  overflow: hidden; text-overflow: ellipsis; pointer-events: none; z-index: 3; }
.wg-story-toolbar { display: flex; gap: 6px; flex-wrap: wrap; justify-content: center; max-width: 560px; }
.wg-story-toolbar button { background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.16);
  color: #fff; border-radius: 10px; padding: 7px 10px; font: inherit; font-size: 10px;
  font-weight: 800; cursor: pointer; display: flex; flex-direction: column; align-items: center;
  gap: 2px; min-width: 56px; }
.wg-story-toolbar button span { font-size: 9px; opacity: .8; }
.wg-story-toolbar button.is-primary { background: var(--primary, #C98300); color: #000; border-color: transparent; }
.wg-story-toolbar button.is-close { background: #7DD3FC; color: #06121c; border-color: transparent; }
.wg-story-toolbar button:disabled { opacity: .4; cursor: not-allowed; }
.wg-story-panel { position: absolute; left: 10px; right: 10px; bottom: 10px;
  background: rgba(10,10,10,.94); border: 1px solid rgba(255,255,255,.16);
  border-radius: 14px; padding: 10px; display: flex; flex-direction: column; gap: 8px; z-index: 6; }
.wg-story-panel[hidden] { display: none; }
.wg-story-panel input { width: 100%; padding: 9px 12px; border-radius: 9px;
  border: 1px solid rgba(255,255,255,.2); background: #111; color: #fff;
  font: inherit; font-size: 13px; outline: none; }
.wg-story-colors { display: flex; gap: 7px; align-items: center; }
.wg-story-colors button { width: 24px; height: 24px; border-radius: 50%;
  border: 2px solid rgba(255,255,255,.45); cursor: pointer; }
.wg-story-colors button.active { outline: 2px solid #fff; outline-offset: 1px; }
.wg-story-add { padding: 8px; border-radius: 9px; border: none; background: var(--primary, #C98300);
  color: #000; font-weight: 900; font-size: 11px; text-transform: uppercase; cursor: pointer; }
.wg-story-sticker-panel { flex-direction: row; flex-wrap: wrap; justify-content: center; }
.wg-story-sticker-panel button { font-size: 26px; background: none; border: none; cursor: pointer; padding: 4px; }
.wg-story-gradients { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 2px; }
.wg-story-gradients button { flex: 0 0 auto; width: 54px; height: 54px; border-radius: 10px;
  border: 2px solid rgba(255,255,255,.35); cursor: pointer; }
@media (max-width: 600px) {
  .wg-story { display: block; padding: 0; gap: 0; }
  .wg-story-stage {
    width: 100vw; height: 100dvh; max-height: none;
    aspect-ratio: auto; border-radius: 0;
  }
  .wg-story-top { top: calc(10px + env(safe-area-inset-top)); }
  .wg-story-shutter { bottom: calc(104px + env(safe-area-inset-bottom)); }
  .wg-story-hint { bottom: calc(174px + env(safe-area-inset-bottom)); }
  .wg-story-panel { bottom: calc(104px + env(safe-area-inset-bottom)); left: 8px; right: 8px; }
  .wg-story-toolbar {
    position: fixed; left: 0; right: 0; bottom: 0; z-index: 20;
    display: flex; flex-wrap: nowrap; overflow-x: auto; justify-content: flex-start;
    max-width: none; gap: 6px;
    padding: 8px 8px calc(8px + env(safe-area-inset-bottom));
    background: linear-gradient(to top, rgba(0,0,0,.88), rgba(0,0,0,.35));
  }
  .wg-story-toolbar button { flex: 0 0 auto; min-width: 54px; padding: 7px 8px; }
  .wg-story-toolbar button span { font-size: 8px; }
}
@media (min-width: 900px) {
  .wg-story {
    display: grid; grid-template-columns: minmax(0, 500px) 220px;
    gap: 24px; align-items: center; justify-content: center; padding: 28px;
  }
  .wg-story-stage {
    width: min(500px, calc((100dvh - 56px) * 9 / 16));
    max-height: calc(100dvh - 56px);
    border-radius: 20px;
    box-shadow: 0 30px 90px rgba(0,0,0,.65);
  }
  .wg-story-toolbar {
    flex-direction: column; align-items: stretch; max-width: 220px; gap: 8px;
  }
  .wg-story-toolbar button {
    flex-direction: row; justify-content: flex-start; gap: 10px;
    min-width: 0; padding: 11px 14px; font-size: 12px;
  }
  .wg-story-toolbar button span { font-size: 10px; }
  .wg-story-toolbar button.is-primary { order: 99; }
}
`;
  document.head.appendChild(style);
}

function ensureComposer(): void {
  if (root && document.body.contains(root)) return;
  ensureStyles();

  root = document.createElement('div');
  root.className = 'wg-story';
  root.hidden = true;
  root.innerHTML = `
    <div class="wg-story-stage" data-stage>
      <video data-video playsinline autoplay muted hidden></video>
      <img data-photo class="wg-story-photo" alt="" hidden />
      <div data-gradient class="wg-story-gradient"></div>
      <div data-overlays class="wg-story-overlays"></div>
      <div class="wg-story-top">
        <button type="button" data-close aria-label="Cerrar">✕</button>
        <button type="button" data-flip aria-label="Cambiar cámara" hidden>⟲</button>
      </div>
      <button type="button" data-capture class="wg-story-shutter" aria-label="Tomar foto" hidden></button>
      <div data-hint class="wg-story-hint"></div>

      <div data-text-panel class="wg-story-panel" hidden>
        <input data-text-input maxlength="80" placeholder="Escribe algo…" />
        <div class="wg-story-colors" data-colors></div>
        <button type="button" data-text-add class="wg-story-add">Agregar texto</button>
      </div>

      <div data-sticker-panel class="wg-story-panel wg-story-sticker-panel" hidden>
        ${['😀', '😍', '🔥', '💯', '🎤', '🎧', '✨', '👑', '🐺', '🤘', '💥', '📍'].map((emoji) => `<button type="button" data-emoji="${emoji}">${emoji}</button>`).join('')}
      </div>

      <div data-gradient-panel class="wg-story-panel" hidden>
        <div class="wg-story-gradients" data-gradients></div>
      </div>
    </div>

    <div class="wg-story-toolbar">
      <button type="button" data-tool="camera">📷<span>Cámara</span></button>
      <button type="button" data-tool="gallery">🖼️<span>Galería</span></button>
      <button type="button" data-tool="text">Aa<span>Texto</span></button>
      <button type="button" data-tool="sticker">😀<span>Sticker</span></button>
      <button type="button" data-tool="gradient">🎨<span>Fondo</span></button>
      <button type="button" data-tool="close">👥<span>Solo close</span></button>
      <button type="button" data-tool="publish" class="is-primary">Publicar</button>
    </div>

    <input type="file" data-file accept="image/*" hidden />
  `;
  document.body.appendChild(root);

  refs = {
    stage: root.querySelector('[data-stage]'),
    video: root.querySelector('[data-video]') as HTMLVideoElement,
    photo: root.querySelector('[data-photo]') as HTMLImageElement,
    gradient: root.querySelector('[data-gradient]') as HTMLElement,
    overlays: root.querySelector('[data-overlays]') as HTMLElement,
    capture: root.querySelector('[data-capture]') as HTMLButtonElement,
    flip: root.querySelector('[data-flip]') as HTMLButtonElement,
    hint: root.querySelector('[data-hint]') as HTMLElement,
    textPanel: root.querySelector('[data-text-panel]') as HTMLElement,
    textInput: root.querySelector('[data-text-input]') as HTMLInputElement,
    colors: root.querySelector('[data-colors]') as HTMLElement,
    textAdd: root.querySelector('[data-text-add]') as HTMLButtonElement,
    stickerPanel: root.querySelector('[data-sticker-panel]') as HTMLElement,
    gradientPanel: root.querySelector('[data-gradient-panel]') as HTMLElement,
    gradients: root.querySelector('[data-gradients]') as HTMLElement,
    file: root.querySelector('[data-file]') as HTMLInputElement,
    publish: root.querySelector('[data-tool="publish"]') as HTMLButtonElement,
  };

  // Colores de texto
  TEXT_COLORS.forEach((color) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.style.background = color;
    if (color === textColor) btn.classList.add('active');
    btn.addEventListener('click', () => {
      textColor = color;
      refs?.colors.querySelectorAll('button').forEach((b: HTMLElement) => b.classList.remove('active'));
      btn.classList.add('active');
    });
    refs?.colors.appendChild(btn);
  });

  // Fondos
  GRADIENTS.forEach((gradient) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.style.background = gradient.css;
    btn.setAttribute('aria-label', 'Fondo');
    btn.addEventListener('click', () => {
      activeGradient = gradient;
      photoDataUrl = null;
      showBackground('gradient');
      hidePanels();
      playUiSound('tap');
    });
    refs?.gradients.appendChild(btn);
  });

  root.querySelector('[data-close]')?.addEventListener('click', closeComposer);
  refs.capture.addEventListener('click', capturePhoto);
  refs.flip.addEventListener('click', () => {
    facingMode = facingMode === 'environment' ? 'user' : 'environment';
    void startCamera();
  });

  refs.textAdd.addEventListener('click', () => {
    const value = refs?.textInput.value.trim();
    if (!value) return;
    addOverlay('text', value);
    if (refs?.textInput) refs.textInput.value = '';
    hidePanels();
  });

  root.querySelectorAll('[data-emoji]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const emoji = btn.getAttribute('data-emoji') || '';
      if (emoji) addOverlay('emoji', emoji);
      hidePanels();
    });
  });

  refs.file.addEventListener('change', () => {
    const file = refs?.file.files?.[0];
    if (refs?.file) refs.file.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Solo se aceptan imágenes', { type: 'error' });
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      showToast('La imagen no puede pesar más de 20 MB', { type: 'error' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      photoDataUrl = String(reader.result || '');
      stopCamera();
      showBackground('image');
      setHint('Agrega texto o stickers, o publica así');
      playUiSound('pop');
    };
    reader.onerror = () => {
      showToast('No se pudo leer la imagen', { type: 'error' });
      setHint('Elige otra foto o usa la cámara');
    };
    setHint('Cargando foto…');
    reader.readAsDataURL(file);
  });

  root.querySelectorAll('[data-tool]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tool = btn.getAttribute('data-tool');
      if (tool === 'camera') void startCamera();
      else if (tool === 'gallery') refs?.file.click();
      else if (tool === 'text') {
        hidePanels();
        if (refs) {
          refs.textPanel.hidden = false;
          window.setTimeout(() => refs?.textInput.focus(), 40);
        }
      } else if (tool === 'sticker') {
        hidePanels();
        if (refs) refs.stickerPanel.hidden = false;
      } else if (tool === 'gradient') {
        hidePanels();
        if (refs) refs.gradientPanel.hidden = false;
      } else if (tool === 'close') {
        closeFriendsOnly = !closeFriendsOnly;
        btn.classList.toggle('is-close', closeFriendsOnly);
        const label = btn.querySelector('span');
        if (label) label.textContent = closeFriendsOnly ? 'Close ✓' : 'Solo close';
        playUiSound('toggle');
        setHint(closeFriendsOnly
          ? 'Solo tus close friends podrán ver esta historia'
          : 'Todos podrán ver esta historia');
      } else if (tool === 'publish') {
        void publishStory();
      }
    });
  });

  refs.stage.addEventListener('click', (event: Event) => {
    if (event.target === refs?.stage || event.target === refs?.gradient || event.target === refs?.photo) {
      selectedOverlay = null;
      renderOverlays();
    }
  });

  window.addEventListener('resize', () => {
    if (root && !root.hidden) renderOverlays();
  });
}

function setHint(text: string): void {
  if (refs?.hint) refs.hint.textContent = text;
}

function hidePanels(): void {
  if (!refs) return;
  refs.textPanel.hidden = true;
  refs.stickerPanel.hidden = true;
  refs.gradientPanel.hidden = true;
}

function showBackground(kind: 'camera' | 'image' | 'gradient'): void {
  if (!refs) return;
  refs.video.hidden = kind !== 'camera';
  refs.photo.hidden = kind !== 'image';
  refs.gradient.hidden = kind !== 'gradient';
  refs.capture.hidden = kind !== 'camera';
  refs.flip.hidden = kind !== 'camera';
  if (kind === 'image' && photoDataUrl) refs.photo.src = photoDataUrl;
  if (kind === 'gradient') refs.gradient.style.background = activeGradient.css;
}

function stopCamera(): void {
  if (stream) {
    stream.getTracks().forEach((track) => track.stop());
    stream = null;
  }
  if (refs?.video) refs.video.srcObject = null;
}

async function startCamera(): Promise<void> {
  if (!refs) return;
  stopCamera();
  hidePanels();

  if (!navigator.mediaDevices?.getUserMedia) {
    setHint('Cámara no disponible. Usa galería o un fondo.');
    showBackground('gradient');
    return;
  }

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode, width: { ideal: 1080 }, height: { ideal: 1920 } },
      audio: false,
    });
    refs.video.srcObject = stream;
    refs.video.classList.toggle('mirror', facingMode === 'user');
    await refs.video.play().catch(() => {});
    photoDataUrl = null;
    showBackground('camera');
    setHint('Toca el círculo para tomar la foto');
  } catch {
    setHint('No se pudo abrir la cámara. Usa galería o un fondo.');
    showBackground('gradient');
  }
}

function capturePhoto(): void {
  if (!refs?.video.videoWidth) return;
  const canvas = document.createElement('canvas');
  canvas.width = STAGE_W;
  canvas.height = STAGE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const vw = refs.video.videoWidth;
  const vh = refs.video.videoHeight;
  const scale = Math.max(STAGE_W / vw, STAGE_H / vh);
  const dw = vw * scale;
  const dh = vh * scale;

  ctx.save();
  if (facingMode === 'user') {
    ctx.translate(STAGE_W, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(refs.video, (STAGE_W - dw) / 2, (STAGE_H - dh) / 2, dw, dh);
  ctx.restore();

  photoDataUrl = canvas.toDataURL('image/jpeg', 0.92);
  stopCamera();
  showBackground('image');
  setHint('Agrega texto o stickers, o publica así');
  playUiSound('pop');
}

function addOverlay(type: 'text' | 'emoji', content: string): void {
  overlays.push({
    id: crypto.randomUUID(),
    type,
    content,
    x: 50,
    y: 50 + (overlays.length % 3) * 8,
    color: textColor,
    size: type === 'text' ? 68 : 104,
  });
  selectedOverlay = overlays[overlays.length - 1].id;
  renderOverlays();
  playUiSound('tap');
}

function renderOverlays(): void {
  if (!refs?.stage || !refs.overlays) return;
  const stageWidth = refs.stage.clientWidth || 320;
  const scale = stageWidth / STAGE_W;

  refs.overlays.innerHTML = '';

  overlays.forEach((item) => {
    const el = document.createElement('div');
    el.className = `wg-story-overlay${selectedOverlay === item.id ? ' selected' : ''}`;
    el.style.left = `${item.x}%`;
    el.style.top = `${item.y}%`;
    el.style.fontSize = `${Math.max(10, item.size * scale)}px`;
    el.style.fontWeight = item.type === 'text' ? '800' : '400';
    if (item.type === 'text') el.style.color = item.color;
    el.textContent = item.content;

    const remove = document.createElement('span');
    remove.className = 'wg-story-overlay-x';
    remove.textContent = '✕';
    remove.addEventListener('pointerdown', (event) => event.stopPropagation());
    remove.addEventListener('click', (event) => {
      event.stopPropagation();
      overlays = overlays.filter((o) => o.id !== item.id);
      selectedOverlay = null;
      renderOverlays();
    });
    el.appendChild(remove);

    el.addEventListener('click', (event) => {
      event.stopPropagation();
      selectedOverlay = item.id;
      renderOverlays();
    });

    el.addEventListener('dblclick', (event) => {
      event.stopPropagation();
      if (item.type !== 'text') return;
      const next = window.prompt('Editar texto', item.content);
      if (next === null) return;
      const value = next.trim();
      if (!value) return;
      item.content = value;
      renderOverlays();
    });

    el.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      selectedOverlay = item.id;
      refs?.overlays.querySelectorAll('.wg-story-overlay').forEach((node: Element) => node.classList.remove('selected'));
      el.classList.add('selected');
      const rect = refs?.stage.getBoundingClientRect();
      if (!rect) return;
      const startX = event.clientX;
      const startY = event.clientY;
      const startLeft = item.x;
      const startTop = item.y;

      const move = (ev: PointerEvent) => {
        item.x = Math.min(95, Math.max(5, startLeft + ((ev.clientX - startX) / rect.width) * 100));
        item.y = Math.min(95, Math.max(5, startTop + ((ev.clientY - startY) / rect.height) * 100));
        el.style.left = `${item.x}%`;
        el.style.top = `${item.y}%`;
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    });

    refs?.overlays.appendChild(el);
  });
}

function drawRoundedBackground(ctx: CanvasRenderingContext2D): void {
  const gradient = ctx.createLinearGradient(0, 0, STAGE_W, STAGE_H);
  gradient.addColorStop(0, activeGradient.a);
  gradient.addColorStop(1, activeGradient.b);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo cargar la imagen'));
    img.src = src;
  });
}

async function publishStory(): Promise<void> {
  if (publishing || !currentUserId) return;

  // Si la cámara está en vivo, tomamos la foto automáticamente al publicar
  if (!photoDataUrl && refs?.video && !refs.video.hidden && refs.video.videoWidth) {
    capturePhoto();
  }

  if (!photoDataUrl && overlays.length === 0) {
    showToast('Toma una foto, elige un fondo o agrega texto', { type: 'error' });
    return;
  }

  publishing = true;
  if (refs?.publish) refs.publish.disabled = true;

  try {
    const canvas = document.createElement('canvas');
    canvas.width = STAGE_W;
    canvas.height = STAGE_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No se pudo crear el lienzo');

    if (photoDataUrl) {
      const img = await loadImage(photoDataUrl);
      const scale = Math.max(STAGE_W / img.width, STAGE_H / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, (STAGE_W - dw) / 2, (STAGE_H - dh) / 2, dw, dh);
    } else {
      drawRoundedBackground(ctx);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    overlays.forEach((item) => {
      const x = (item.x / 100) * STAGE_W;
      const y = (item.y / 100) * STAGE_H;
      ctx.font = item.type === 'text'
        ? `800 ${item.size}px Outfit, sans-serif`
        : `${item.size}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
      if (item.type === 'text') {
        ctx.fillStyle = item.color;
        ctx.strokeStyle = 'rgba(0,0,0,0.45)';
        ctx.lineWidth = Math.max(4, item.size * 0.12);
        item.content.split('\n').forEach((line, index, lines) => {
          const offset = (index - (lines.length - 1) / 2) * item.size * 1.15;
          ctx.strokeText(line, x, y + offset);
          ctx.fillText(line, x, y + offset);
        });
      } else {
        ctx.fillText(item.content, x, y);
      }
    });

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((result) => resolve(result), 'image/jpeg', 0.92);
    });
    if (!blob) throw new Error('No se pudo generar la imagen');

    const path = `${currentUserId}/${crypto.randomUUID()}.jpg`;
    const { error: uploadError } = await supabase.storage
      .from('stories')
      .upload(path, blob, { contentType: 'image/jpeg', upsert: false });

    if (uploadError) {
      const message = uploadError.message || '';
      if (/bucket/i.test(message) || /not found/i.test(message)) {
        throw new Error('Falta el bucket "stories" en Supabase. Corre la migración 20261202_storage_buckets.sql');
      }
      throw uploadError;
    }

    const { data: publicData } = supabase.storage.from('stories').getPublicUrl(path);
    const mediaUrl = publicData?.publicUrl || null;
    if (!mediaUrl) throw new Error('No se pudo obtener la URL de la historia');

    const textContent = overlays
      .filter((item) => item.type === 'text')
      .map((item) => item.content)
      .join(' ')
      .trim();

    const { data, error } = await supabase
      .from('stories')
      .insert({
        user_id: currentUserId,
        media_url: mediaUrl,
        text_content: textContent || null,
        background: photoDataUrl ? null : activeGradient.css,
        expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        close_friends_only: closeFriendsOnly,
      })
      .select('id, media_url, text_content, background, created_at, close_friends_only')
      .single();

    if (error && /close_friends_only|column/i.test(error.message || '')) {
      const retry = await supabase
        .from('stories')
        .insert({
          user_id: currentUserId,
          media_url: mediaUrl,
          text_content: textContent || null,
          background: photoDataUrl ? null : activeGradient.css,
          expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        })
        .select('id, media_url, text_content, background, created_at, close_friends_only')
        .single();
      if (!retry.error && retry.data) {
        playUiSound('success');
        window.dispatchEvent(new CustomEvent('wg:story-created'));
        await onPublished?.(retry.data as StoryRecord);
        closeComposer();
        return;
      }
      throw retry.error || error;
    }

    if (error || !data) throw error || new Error('No se pudo guardar la historia');

    playUiSound('success');
    window.dispatchEvent(new CustomEvent('wg:story-created'));
    await onPublished?.(data as StoryRecord);
    closeComposer();
  } catch (error: any) {
    showToast(error?.message || 'No se pudo publicar la historia', { type: 'error' });
  } finally {
    publishing = false;
    if (refs?.publish) refs.publish.disabled = false;
  }
}

function closeComposer(): void {
  stopCamera();
  hidePanels();
  if (root) root.hidden = true;
  document.body.style.overflow = '';
}

async function checkStoriesBucket(): Promise<void> {
  try {
    const { error } = await supabase.storage.from('stories').list('', { limit: 1 });
    if (error && (/bucket/i.test(error.message) || /not found/i.test(error.message))) {
      showToast('Falta el bucket "stories". Corre 20261202_storage_buckets.sql en Supabase', { type: 'error' });
    }
  } catch (err) {
    console.warn('[story-composer] Bucket check:', err);
  }
}

export function openStoryComposer(
  userId: string,
  callback?: (story: StoryRecord) => void | Promise<void>,
): void {
  if (!userId) return;
  ensureComposer();
  if (!root || !refs) return;

  currentUserId = userId;
  onPublished = callback || null;
  overlays = [];
  selectedOverlay = null;
  photoDataUrl = null;
  closeFriendsOnly = false;
  activeGradient = GRADIENTS[Math.floor(Math.random() * GRADIENTS.length)];
  textColor = TEXT_COLORS[0];
  publishing = false;

  const closeBtn = root?.querySelector('[data-tool="close"]') as HTMLButtonElement | null;
  closeBtn?.classList.remove('is-close');
  const closeLabel = closeBtn?.querySelector('span');
  if (closeLabel) closeLabel.textContent = 'Solo close';

  refs.textInput.value = '';
  refs.colors.querySelectorAll('button').forEach((btn: HTMLElement, index: number) => {
    btn.classList.toggle('active', TEXT_COLORS[index] === textColor);
  });
  refs.publish.disabled = false;
  refs.video.classList.remove('mirror');
  refs.photo.removeAttribute('src');
  showBackground('gradient');
  hidePanels();
  renderOverlays();

  root.hidden = false;
  document.body.style.overflow = 'hidden';
  window.requestAnimationFrame(() => renderOverlays());
  void checkStoriesBucket();

  const isTouch = window.matchMedia('(pointer: coarse)').matches;
  if (isTouch) {
    setHint('Abriendo cámara…');
    void startCamera();
  } else {
    setHint('Elige una foto, un fondo o abre la cámara');
  }
}
