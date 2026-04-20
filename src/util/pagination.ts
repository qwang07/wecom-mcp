export interface OffsetPage<T> {
  items: T[];
  total?: number;
  has_more: boolean;
  next?: number;
}

export interface CursorPage<T> {
  items: T[];
  next_cursor?: string;
}

export async function paginateAll<T, P>(
  fetchPage: (pageParams: P) => Promise<OffsetPage<T>>,
  initial: P,
  buildNext: (prev: P, offset: number) => P,
): Promise<T[]> {
  const out: T[] = [];
  let params = initial;
  while (true) {
    const page = await fetchPage(params);
    out.push(...page.items);
    if (!page.has_more) return out;
    if (page.next === undefined) {
      throw new Error("pagination: has_more=true but next missing");
    }
    params = buildNext(params, page.next);
  }
}

export async function paginateAllCursor<T, P>(
  fetchPage: (pageParams: P) => Promise<CursorPage<T>>,
  initial: P,
  buildNext: (prev: P, cursor: string) => P,
): Promise<T[]> {
  const out: T[] = [];
  let params = initial;
  while (true) {
    const page = await fetchPage(params);
    out.push(...page.items);
    if (!page.next_cursor) return out;
    params = buildNext(params, page.next_cursor);
  }
}
