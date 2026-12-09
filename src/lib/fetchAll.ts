import { toAppError } from './errors';

/** PostgREST returns at most 1000 rows per request (max_rows); page past it. */
export const PAGE_SIZE = 1000;

/**
 * Reads every row of a query, one page at a time. The query must have a stable
 * order on a unique column, or pages can overlap or skip rows.
 */
export async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  pageSize = PAGE_SIZE,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await page(from, from + pageSize - 1);
    if (error) throw toAppError(error);
    const batch = data ?? [];
    rows.push(...batch);
    if (batch.length < pageSize) return rows;
  }
}
