export type TagTone = {
  color: string;
  text: string;
  border: string;
};

function parseHex(color: string): [number, number, number] | null {
  const hex = color.trim().replace(/^#/, '');
  if (!/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) return null;
  const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

/**
 * Devuelve el color de una tag junto con un color de texto legible.
 * Evita texto oscuro sobre tags oscuras (problema reportado en perfiles).
 */
export function tagTone(input?: string | null): TagTone {
  const raw = (input || '').trim();
  const color = raw && /^#?[0-9a-f]{3,6}$/i.test(raw)
    ? (raw.startsWith('#') ? raw : `#${raw}`)
    : '#C98300';

  const rgb = parseHex(color) ?? ([201, 131, 0] as [number, number, number]);
  const [r, g, b] = rgb.map((value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const light = luminance > 0.45;

  return {
    color,
    text: light ? '#0b0b0b' : '#ffffff',
    border: light ? 'rgba(0,0,0,0.28)' : 'rgba(255,255,255,0.32)',
  };
}

export function tagStyle(input?: string | null): string {
  const tone = tagTone(input);
  return `--tag-c:${tone.color};--tag-text:${tone.text};--tag-border:${tone.border};`;
}
