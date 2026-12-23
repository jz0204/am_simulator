// Exploring starts with quiet traffic and no scooter riders. Runs offer the
// other levels, with ordinary traffic unless the player asks for more.
export const trafficLevels = {
  quiet: { label: "Quiet", density: 0.5, speed: 1, scooters: false, madness: false },
  normal: { label: "Normal", density: 1, speed: 1, scooters: true, madness: false, pace: 1.30 },
  busy: { label: "Busy", density: 1.5, speed: 1, scooters: true, madness: false, pace: 1.10 },
  madness: { label: "Scooter Madness", density: 1.5, speed: 1.5, scooters: true, madness: true, pace: 1 },
};
export function trafficSettings(level) {
  const { density, speed, scooters, madness } = trafficLevels[level];
  return { density, speed, scooters, madness };
}
