/** EDITH emblem: an open aperture ring with an indicator dot and a glowing core. One SVG string (server and client safe) used for the favicon, the app mark and /icons/logo.svg. */

const C = 256;
const R = 154; // ring radius
const CIRC = 2 * Math.PI * R;
const GAP_DEG = 25;
const START_DEG = -35; // the visible arc starts here and runs clockwise
const visible = (CIRC * (360 - GAP_DEG)) / 360;
const gapMid = ((START_DEG - GAP_DEG / 2) * Math.PI) / 180; // centre of the opening
const dotX = (C + R * Math.cos(gapMid)).toFixed(1);
const dotY = (C + R * Math.sin(gapMid)).toFixed(1);

export function logoSvg(prefix = 'hya'): string {
  const id = (n: string) => prefix + '-' + n;
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="100%" height="100%" role="img" aria-label="EDITH">' +
    '<defs>' +
    '<radialGradient id="' + id('bg') + '" cx="50%" cy="40%" r="80%"><stop offset="0" stop-color="#202633"/><stop offset=".6" stop-color="#0f1319"/><stop offset="1" stop-color="#07090c"/></radialGradient>' +
    '<linearGradient id="' + id('ring') + '" x1="110" y1="110" x2="400" y2="400" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ffd98a"/><stop offset="1" stop-color="#ff7a2e"/></linearGradient>' +
    '<radialGradient id="' + id('core') + '" cx="42%" cy="38%" r="70%"><stop offset="0" stop-color="#fff4da"/><stop offset=".45" stop-color="#ffb23e"/><stop offset="1" stop-color="#ff7a2e"/></radialGradient>' +
    '<filter id="' + id('glow') + '" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="12"/></filter>' +
    '</defs>' +
    '<rect width="512" height="512" rx="112" fill="url(#' + id('bg') + ')"/>' +
    '<circle cx="256" cy="256" r="' + R + '" fill="none" stroke="#ff9a3a" stroke-width="30" stroke-dasharray="' + visible.toFixed(1) + ' ' + (CIRC - visible).toFixed(1) + '" transform="rotate(' + START_DEG + ' 256 256)" filter="url(#' + id('glow') + ')" opacity=".55"/>' +
    '<circle cx="256" cy="256" r="' + R + '" fill="none" stroke="url(#' + id('ring') + ')" stroke-width="26" stroke-linecap="round" stroke-dasharray="' + visible.toFixed(1) + ' ' + (CIRC - visible).toFixed(1) + '" transform="rotate(' + START_DEG + ' 256 256)"/>' +
    '<circle cx="256" cy="256" r="104" fill="none" stroke="#ffffff" stroke-opacity=".28" stroke-width="5"/>' +
    '<circle cx="256" cy="256" r="60" fill="#ff9a3a" filter="url(#' + id('glow') + ')" opacity=".6"/>' +
    '<circle cx="256" cy="256" r="52" fill="url(#' + id('core') + ')"/>' +
    '<circle cx="' + dotX + '" cy="' + dotY + '" r="13" fill="#fff4da"/>' +
    '</svg>'
  );
}

export const LOGO_SVG = logoSvg('hya');
