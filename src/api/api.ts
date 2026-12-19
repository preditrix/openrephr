import {apiUrl, AuthRequest, AuthResponse, XH_TOKEN} from '../core/common';

/** Error response of the server (JSON `{code, message}`) or a network failure. */
export class ApiError extends Error {
  constructor(
    public status: number, // 0 = network error or an in-stream failure
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const authHeaders = (token?: string): Record<string, string> => (token ? { [XH_TOKEN]: token } : {});

export async function toApiError(res: Response): Promise<ApiError> {
  const body = (await res.json().catch(() => null)) as { code?: string; message?: string } | null;
  return new ApiError(res.status, body?.code ?? 'internal', body?.message ?? res.statusText);
}

/** fetch + JSON error mapping. An AbortError passes through untouched. */
async function request(path: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(apiUrl(path), init);
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new ApiError(0, 'network', e instanceof Error ? e.message : String(e));
  }
  if (!res.ok) throw await toApiError(res);
  return res;
}

/** GET /r/usage → monthly quota used, 0..100. */
export async function fetchUsagePct(token?: string): Promise<number> {
  const res = await request('/r/usage', { headers: authHeaders(token) });
  return ((await res.json()) as { pct: number }).pct;
}

/** POST /u/auth — exchange the Google auth code for a session of our own. */
export async function exchangeAuthCode(req: AuthRequest): Promise<AuthResponse> {
  const res = await request('/u/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
  });
  return (await res.json()) as AuthResponse;
}

/** Body of POST /r/rephrase. */
export interface RephraseReq {
  text: string;
  instruction: string; // the mode's style description
  modeId?: string;
  lang: string;
  prov: string;
  adjust?: 'shorter' | 'longer'; // text = the current result
  retry?: boolean; // text = the original
}

interface Frame {
  i: number;
  c?: string;
  err?: string;
  done?: boolean;
  pct?: number;
}

/**
 * POST /r/rephrase (SSE). Calls onChunk for every text piece and resolves with the final quota
 * `pct`. Rejects with ApiError: a JSON error before the stream (status > 0), an in-stream `err`
 * frame or a stream that ends without the final frame (status 0). An abort rejects with the
 * fetch AbortError — the caller checks its own signal.
 */
export async function streamRephrase(
  req: RephraseReq,
  token: string | undefined,
  signal: AbortSignal,
  onChunk: (text: string) => void,
): Promise<{ pct: number }> {
  const res = await request('/r/rephrase', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', ...authHeaders(token) },
    body: JSON.stringify(req),
    signal,
  });
  if (!res.body) throw new ApiError(0, 'stream', 'empty response body');

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';

  // One frame = lines "data: {json}"; returns the final {pct} when the frame is the last one.
  const handle = (raw: string): { pct: number } | null => {
    const data = raw
      .split('\n')
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).trimStart())
      .join('\n');
    if (!data) return null; // comment or keep-alive
    const frame = JSON.parse(data) as Frame;
    if (frame.err) throw new ApiError(0, 'stream', frame.err);
    if (frame.done) return { pct: frame.pct ?? 0 };
    if (frame.c) onChunk(frame.c);
    return null;
  };

  for (;;) {
    const { value, done } = await reader.read();
    buf += decoder.decode(value, { stream: !done }).replace(/\r\n/g, '\n');
    // Frames end with a blank line and may be split across network chunks: keep the tail buffered.
    let end: number;
    while ((end = buf.indexOf('\n\n')) >= 0) {
      const finished = handle(buf.slice(0, end));
      buf = buf.slice(end + 2);
      if (finished) return finished;
    }
    if (done) break;
  }
  if (buf.trim()) {
    const finished = handle(buf);
    if (finished) return finished;
  }
  throw new ApiError(0, 'stream', 'the stream ended without a final frame');
}
