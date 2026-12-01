// The single-file export embeds the same assets used by the hosted build.
export function asset(path) {
  return globalThis.__AGGIELAND_FILES__?.[path] ?? (import.meta.env.BASE_URL + path.slice(1));
}
