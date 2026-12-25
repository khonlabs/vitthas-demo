/** Rewrites a query that fetches one row to fetch many at once, with PostgreSQL or MySQL placeholders. */
export const batchedQuery = (statement: string) =>
  statement.replace(/= \$1\b/, '= ANY($1)').replace(/= \?/, 'IN (?)')
