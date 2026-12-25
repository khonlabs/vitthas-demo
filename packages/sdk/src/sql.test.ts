import { describe, expect, test } from 'bun:test'
import { sanitizeSql, summarizeSql } from './sql'

describe('sanitizeSql', () => {
  test('values of every kind are removed, leaving only the shape of the query', () => {
    const sql = `SELECT "e-mail", total FROM orders WHERE name = 'O''Brien' AND total > 12.50 AND id = 0xFF`
    expect(sanitizeSql(sql, 'postgresql')).toBe(
      'SELECT "e-mail", total FROM orders WHERE name = ? AND total > ? AND id = ?',
    )
  })

  test('parameter positions and digits in names stay', () => {
    expect(sanitizeSql('SELECT col1 FROM table2 WHERE a = $1 AND b = $2', 'postgresql')).toBe(
      'SELECT col1 FROM table2 WHERE a = $1 AND b = $2',
    )
  })

  test('dollar-quoted text and PostgreSQL escapes do not leak', () => {
    expect(
      sanitizeSql(String.raw`SELECT $body$it's secret$body$, E'a\'secret', $$secret$$`, 'postgresql'),
    ).toBe('SELECT ?, ?, ?')
  })

  test('MySQL uses double quotes for text, and a backslash does not end the text', () => {
    expect(
      sanitizeSql(String.raw`SELECT ${'`id`'} FROM t WHERE a = "secret" AND b = 'it\'s secret'`, 'mysql'),
    ).toBe('SELECT `id` FROM t WHERE a = ? AND b = ?')
  })

  test('comments are removed, and text without a closing quote counts as a value to the end', () => {
    expect(
      sanitizeSql(`SELECT 1 /* user=somchai */ -- secret\n FROM t WHERE a = 'secret`, 'postgresql'),
    ).toBe('SELECT ? FROM t WHERE a = ?')
  })

  test('MySQL comments with # are removed, but in PostgreSQL # is a JSON operator', () => {
    expect(sanitizeSql('SELECT 1 # user=somchai\n FROM t', 'mysql')).toBe('SELECT ? FROM t')
    expect(sanitizeSql('SELECT data #> $1 FROM t', 'postgresql')).toBe('SELECT data #> $1 FROM t')
  })

  test('a very long query does not hang the app', () => {
    const startedAt = performance.now()
    sanitizeSql(`INSERT INTO t VALUES ${"('x''y', 1), ".repeat(50_000)}`, 'postgresql')
    expect(performance.now() - startedAt).toBeLessThan(1_000)
  })
})

describe('summarizeSql', () => {
  test.each([
    ['select * from public."orders" where id = ?', 'SELECT orders'],
    ['INSERT INTO orders (id) VALUES (?)', 'INSERT orders'],
    ['UPDATE ONLY orders SET a = ?', 'UPDATE orders'],
    ['CREATE TABLE IF NOT EXISTS orders (id int)', 'CREATE orders'],
    ['SELECT EXTRACT(HOUR FROM created_at) FROM orders', 'SELECT orders'],
    ['BEGIN', 'BEGIN'],
    ['', ''],
  ])('%s', (sql, summary) => {
    expect(summarizeSql(sql)).toBe(summary)
  })
})
