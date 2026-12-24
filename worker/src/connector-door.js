export const SHARED_PATHS = Object.freeze([]);

export function isSharedConnector(path) {
  return SHARED_PATHS.includes(path);
}
