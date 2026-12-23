const paths = {
  "class-run": '<path d="m2 8 10-5 10 5-10 5zM6 10v5q6 5 12 0v-5m4-2v7"/>',
  people:
    '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m1-15a3 3 0 0 1 0 6m1 3a5 5 0 0 1 4 5"/>',
  sliders:
    '<path d="M3 6h5m4 0h9M3 12h10m4 0h4M3 18h2m4 0h12"/><circle cx="10" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="7" cy="18" r="2"/>',
  scooter:
    '<circle cx="4.6" cy="18.5" r="2.6"/><circle cx="19.4" cy="18.5" r="2.6"/><path d="M5 15.7h7.4l4.4-5.4m2.6 8.2-3.2-14h-3.1"/>',
  orbit:
    '<ellipse cx="12" cy="12" rx="10" ry="5" transform="rotate(-32 12 12)"/><circle cx="12" cy="12" r="3"/><circle cx="20" cy="6.4" r="1.4" fill="currentColor"/>',
  book: '<path d="M12 6C8 3 4 4 2 5v14c4-1.5 7-1 10 1 3-2 6-2.5 10-1V5c-3-1-6-2-10 1Zm0 0v14"/>',
  keyboard:
    '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M5.5 9h1m3 0h1m3 0h1m3 0h1M5.5 12h1m3 0h1m3 0h1m3 0h1M8 15.5h8"/>',
  expand: '<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',
  "expand-small": '<path d="M14 4h6v6m-1-5-6 6M4 14v6h6m-5-1 6-6"/>',
  pin: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 0 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  sunset:
    '<path d="M2 17h20M4 20h16M7 16a5 5 0 0 1 10 0M12 5v3M4.5 9l2 2m13-2-2 2M2 14h2m16 0h2"/>',
  moon: '<path d="M20 15a8.5 8.5 0 0 1-11-11 9 9 0 1 0 11 11Z"/>',
  "cloud-sun":
    '<circle cx="8" cy="8" r="3.2"/><path d="M8 1.8v1.4M1.8 8h1.4M3.6 3.6l1 1m7.8-1-1 1M10 19h8a3.7 3.7 0 0 0 .4-7.4A5.3 5.3 0 0 0 8.3 13 3 3 0 0 0 10 19Z"/>',
  cloud: '<path d="M7 19h10.5a4.2 4.2 0 0 0 .5-8.4A6.3 6.3 0 0 0 5.8 12 3.6 3.6 0 0 0 7 19Z"/>',
  rain: '<path d="M7 14h10.5a4 4 0 0 0 .5-8A6 6 0 0 0 6.2 7.4 3.4 3.4 0 0 0 7 14Zm1 3-1 4m5.5-4-1 4m5.500-4-1 4"/>',
  storm: '<path d="M7 14h1m7 0h2.500a4 4 0 0 0 .5-8A6 6 0 0 0 6.200 7.400 3.400 3.400 0 0 0 7 14Zm5.500-4L9.500 16h4l-2 6"/>',
  fog: '<path d="M7 12h10.500a3.600 3.600 0 0 0 .5-7.200A6 6 0 0 0 6.400 6 3 3 0 0 0 7 12ZM3 16h13m3 0h2M6 20h15M3 20h.1"/>',
  snow: '<path d="M12 2v20M3.300 7l17.400 10m0-10L3.300 17M9.500 3.500 12 6l2.500-2.500m-5 17L12 18l2.500 2.500"/>',
  "chevron-down": '<path d="m6 9 6 6 6-6"/>',
  left: '<path d="m14 5-7 7 7 7"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  plus: '<path d="M5 12h14m-7-7v14"/>',
  minus: '<path d="M5 12h14"/>',
  focus:
    '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
  walk: '<circle cx="14" cy="4" r="2"/><path d="m7 21 4-7m4 7-1-5-4-4 2-5-4 3-2 3m6-6 3 4 4 1"/>',
  "arrow-up-right": '<path d="M6 18 18 6M7 6h11v11"/>',
  map: '<path d="m2 5 6-2 8 3 6-2v15l-6 2-8-3-6 2V5Zm6-2v15m8-12v15"/>',
  mouse: '<rect x="6" y="2" width="12" height="20" rx="6"/><path d="M12 3v6"/>',
  x: '<path d="m6 6 12 12M6 18 18 6"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-11v1"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
};
export function icon(name) {
  return (
    '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">' +
    (paths[name] || "") +
    "</svg>"
  );
}
export function mountIcons() {
  document.querySelectorAll("i[data-icon]").forEach((el) => {
    el.outerHTML = icon(el.dataset.icon);
  });
}
