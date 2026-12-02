// Point on the north end-zone apron, in the stadium model's local metres.
export const gateLocal = [-15, -56];
const angle = 0.694,
  [x, z] = gateLocal;
export const fieldExit = [
  175.4 + x * Math.cos(angle) + z * Math.sin(angle),
  416.9 - x * Math.sin(angle) + z * Math.cos(angle),
];
export const plazaExit = [70, 289];
