/** Small fetch helpers shared by search and routing. */
export const abortError = () => new DOMException('Aborted', 'AbortError');

/** The server answered, so retrying at once will not help unless it was overloaded. */
export class HttpError extends Error {
  constructor(readonly status: number, readonly body: unknown) { super(`HTTP ${status}`); }
}

export const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal?.aborted) return reject(abortError());
  const stop = () => { clearTimeout(timer); reject(abortError()); };
  const timer = setTimeout(() => { signal?.removeEventListener('abort', stop); resolve(); }, ms);
  signal?.addEventListener('abort', stop, { once: true });
});

/** GET JSON with a timeout and one retry for network errors, timeouts, 429 and 5xx. Rejects with AbortError when `signal` aborts. */
export async function getJson<T>(url: string, { signal, timeout = 6000, retryDelay = 300 }: { signal?: AbortSignal; timeout?: number; retryDelay?: number } = {}): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    if (signal?.aborted) throw abortError();
    const ctl = new AbortController();
    const stop = () => ctl.abort();
    signal?.addEventListener('abort', stop, { once: true });
    const timer = setTimeout(stop, timeout);
    try {
      const res = await fetch(url, { signal: ctl.signal });
      if (!res.ok) throw new HttpError(res.status, await res.json().catch(() => null));
      return await res.json() as T;
    } catch (e) {
      if (signal?.aborted) throw abortError();
      const final = e instanceof HttpError && e.status < 500 && e.status !== 429;
      if (final || attempt >= 1) throw e;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
    }
    await sleep(retryDelay, signal);
  }
}
