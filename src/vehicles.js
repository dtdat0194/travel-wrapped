const ICONS = {
  airplane: `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <path fill="currentColor" d="M32 3.5c1.6 0 2.8 3.8 3.2 10.2l.4 8.6 18.8 8.2c1.2.5 1.8 1.4 1.6 2.5-.2 1-1.2 1.6-2.6 1.4L35.8 31.2l-.6 12.4 6.6 4.2c.8.5 1 1.4.6 2.1-.4.7-1.3.9-2.2.5L32 46.8l-8.2 3.6c-.9.4-1.8.2-2.2-.5-.4-.7-.2-1.6.6-2.1l6.6-4.2-.6-12.4-17.6 3.2c-1.4.2-2.4-.4-2.6-1.4-.2-1.1.4-2 1.6-2.5l18.8-8.2.4-8.6C29.2 7.3 30.4 3.5 32 3.5z"/>
    </svg>`,
  'paper-plane': `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <path fill="currentColor" d="M8 30.5 56 8 38.5 56l-7.2-16.2L8 30.5zm24.2 6.4 4.4 9.8L50.2 16 32.2 36.9z"/>
    </svg>`,
  car: `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <path fill="currentColor" d="M20 14h24c2.4 0 4.2 1.4 5 3.6L54 32v16c0 2.2-1.8 4-4 4h-2.2c-.5 2.3-2.5 4-4.8 4s-4.3-1.7-4.8-4H25.8c-.5 2.3-2.5 4-4.8 4s-4.3-1.7-4.8-4H14c-2.2 0-4-1.8-4-4V32l5-14.4C15.8 15.4 17.6 14 20 14zm2.2 6-3.4 10h26.4l-3.4-10H22.2zM18 40.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zm28 0a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z"/>
    </svg>`,
  train: `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <path fill="currentColor" d="M22 8h20c5 0 9 4 9 9v24c0 3.4-1.8 6.3-4.6 7.8L50 56h-6l-2.2-5H22.2L20 56h-6l3.6-7.2C14.8 47.3 13 44.4 13 41V17c0-5 4-9 9-9zm-3 12v10h26V20H19zm5 18.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zm16 0a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"/>
    </svg>`,
  boat: `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <path fill="currentColor" d="M32 6 46 28H34v6h16.5L54 42c-4.8 8.4-12.2 12-22 12S14.8 50.4 10 42l3.5-8H30v-6H18L32 6z"/>
    </svg>`,
  bike: `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <path fill="currentColor" d="M18 38a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 4a6 6 0 1 1 0 12 6 6 0 0 1 0-12zm28-4a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 4a6 6 0 1 1 0 12 6 6 0 0 1 0-12zM28 16h8l2 6h8v4h-6.2L36 38h8.5l2.2-8H52v-4h-8.8L40.4 16H28v4h8.2L38 26h-8.4L26 16h2zm-2.2 14H34l-3.2 12H22.6L25.8 30z"/>
    </svg>`,
  walker: `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <circle fill="currentColor" cx="34" cy="12" r="5"/>
      <path fill="currentColor" d="M28 20h10l4 12 8 4-2 4-8.5-4.2L36 46l6 12h-6l-5.2-11.2L26 58h-6l8-18-4-10-6 4-2.4-3.6L24 24l4-4z"/>
    </svg>`,
  balloon: `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <path fill="currentColor" d="M32 4c10 0 18 8.2 18 18.4 0 8.8-6.2 16.2-14.4 18.1L38 48h4v4H22v-4h4l2.4-7.5C20.2 38.6 14 31.2 14 22.4 14 12.2 22 4 32 4zm-6 50h12v6H26v-6z"/>
    </svg>`,
  helicopter: `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <path fill="currentColor" d="M8 16h48v4H36v4h8c6 0 10 4 10 9v5c0 3-2 5-5 5H28l-8 8H12l8-8h-4c-3 0-5-2-5-5v-4c0-4 3-7 8-7h9v-4H8v-4zm22 16v6h16v-6H30z"/>
    </svg>`,
};

export function vehicleSvg(icon) {
  return ICONS[icon] || '';
}

export function vehicleMarkup(icon, size = 1) {
  const svg = vehicleSvg(icon);
  if (!svg) return '';
  const px = Math.round(36 * size);
  return `<div class="vehicle-icon" style="width:${px}px;height:${px}px">${svg}</div>`;
}

export function modeGlyph(mode, icon) {
  if (icon && icon !== 'none') return vehicleSvg(icon);
  if (mode === 'flight') return vehicleSvg('airplane');
  if (mode === 'driving') return vehicleSvg('car');
  if (mode === 'walking') return vehicleSvg('walker');
  if (mode === 'cycling') return vehicleSvg('bike');
  if (mode === 'train') return vehicleSvg('train');
  if (mode === 'sea') return vehicleSvg('boat');
  return vehicleSvg('paper-plane');
}
