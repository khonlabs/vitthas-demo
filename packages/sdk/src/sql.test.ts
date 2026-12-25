import { describe, expect, test } from 'bun:test'
import { sanitizeSql, summarizeSql } from './sql'

describe('sanitizeSql', () => {
  test('ค่าทุกชนิดหายไป เหลือแต่โครงของคำสั่ง', () => {
    const sql = `SELECT "e-mail", total FROM orders WHERE name = 'O''Brien' AND total > 12.50 AND id = 0xFF`
    expect(sanitizeSql(sql, 'postgresql')).toBe(
      'SELECT "e-mail", total FROM orders WHERE name = ? AND total > ? AND id = ?',
    )
  })

  test('ตำแหน่ง parameter และตัวเลขในชื่อยังอยู่', () => {
    expect(sanitizeSql('SELECT col1 FROM table2 WHERE a = $1 AND b = $2', 'postgresql')).toBe(
      'SELECT col1 FROM table2 WHERE a = $1 AND b = $2',
    )
  })

  test('ข้อความแบบ dollar quote และ escape ของ PostgreSQL ไม่หลุดออกไป', () => {
    expect(
      sanitizeSql(String.raw`SELECT $body$it's secret$body$, E'a\'secret', $$secret$$`, 'postgresql'),
    ).toBe('SELECT ?, ?, ?')
  })

  test('MySQL ใช้เครื่องหมายคำพูดคู่เป็นข้อความ และ backslash ไม่ปิดข้อความ', () => {
    expect(
      sanitizeSql(String.raw`SELECT ${'`id`'} FROM t WHERE a = "secret" AND b = 'it\'s secret'`, 'mysql'),
    ).toBe('SELECT `id` FROM t WHERE a = ? AND b = ?')
  })

  test('comment ถูกตัด และข้อความที่ไม่มีเครื่องหมายปิดถือเป็นค่าไปจนจบ', () => {
    expect(
      sanitizeSql(`SELECT 1 /* user=somchai */ -- secret\n FROM t WHERE a = 'secret`, 'postgresql'),
    ).toBe('SELECT ? FROM t WHERE a = ?')
  })

  test('comment แบบ # ของ MySQL ถูกตัด แต่ PostgreSQL ใช้ # เป็นเครื่องหมายของ JSON', () => {
    expect(sanitizeSql('SELECT 1 # user=somchai\n FROM t', 'mysql')).toBe('SELECT ? FROM t')
    expect(sanitizeSql('SELECT data #> $1 FROM t', 'postgresql')).toBe('SELECT data #> $1 FROM t')
  })

  test('คำสั่งยาวมากไม่ทำให้แอปค้าง', () => {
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
