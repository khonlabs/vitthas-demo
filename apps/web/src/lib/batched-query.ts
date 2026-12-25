/** query ที่ดึงทีละแถว เขียนเป็นดึงหลายแถวในครั้งเดียว ตามวิธีเขียนตัวแปรของ PostgreSQL หรือ MySQL */
export const batchedQuery = (statement: string) =>
  statement.replace(/= \$1\b/, '= ANY($1)').replace(/= \?/, 'IN (?)')
