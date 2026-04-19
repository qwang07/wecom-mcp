import type { HttpFetchFn } from "../../../src/api/client";

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

// Pattern 1 — single canned response for every request.
export function mockSingle(response: unknown): HttpFetchFn {
  return async () => jsonResponse(response);
}

// Pattern 2 — URL-dispatched. Keys are substrings matched against the request URL
// (longest key wins). `fallback` serves unmatched URLs.
export function mockByUrl(
  routes: Record<string, unknown>,
  fallback: unknown = { errcode: -1, errmsg: "unmocked endpoint" },
): HttpFetchFn {
  const keys = Object.keys(routes).sort((a, b) => b.length - a.length);
  return async (url: string) => {
    for (const key of keys) {
      if (url.includes(key)) return jsonResponse(routes[key]);
    }
    return jsonResponse(fallback);
  };
}

// Pattern 3 — call-count-aware. `sequence[i]` serves the i-th call; the last entry is
// reused for subsequent calls. Exposes `calls` for post-test assertions.
export interface SequencedMock {
  fetchFn: HttpFetchFn;
  calls: Array<{ url: string; init?: RequestInit }>;
}

export function mockSequence(sequence: unknown[]): SequencedMock {
  if (sequence.length === 0) throw new Error("mockSequence requires at least one response");
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetchFn: HttpFetchFn = async (url, init) => {
    const idx = Math.min(calls.length, sequence.length - 1);
    calls.push({ url, init });
    return jsonResponse(sequence[idx]);
  };
  return { fetchFn, calls };
}

// Pattern 4 — error injection (WeCom-style { errcode, errmsg }).
export function mockError(errcode: number, errmsg: string): HttpFetchFn {
  return async () => jsonResponse({ errcode, errmsg });
}
