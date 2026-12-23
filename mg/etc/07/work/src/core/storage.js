export function readNumber(key, fallback = 0) {
  try {
    return parseInt(localStorage.getItem(key) || '', 10) || fallback;
  } catch {
    return fallback;
  }
}

export function writeNumber(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    /* storage unavailable */
  }
}
