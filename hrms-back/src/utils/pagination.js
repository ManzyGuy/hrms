import { z } from 'zod';

// NFR-PERF-004: default 25, maximum 100 rows.
const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export function parsePagination(query = {}) {
  return paginationSchema.parse({
    page: query.page ?? 1,
    pageSize: query.pageSize ?? 25,
  });
}
