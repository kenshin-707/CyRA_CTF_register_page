// Preserve abort propagation. Keep form values and identifiers out of diagnostics.
export function registrationFetch(_operation: string, url: string, init: RequestInit) {
  return fetch(url, {...init, cache: 'no-store', redirect: 'error'});
}
