/** Names of data stores by their OpenTelemetry `db.system.name`. */
const LABELS: Record<string, string> = {
  postgresql: 'PostgreSQL',
  mysql: 'MySQL',
  mariadb: 'MariaDB',
  'microsoft.sql_server': 'SQL Server',
  'oracle.db': 'Oracle',
  sqlite: 'SQLite',
  redis: 'Redis',
  mongodb: 'MongoDB',
  clickhouse: 'ClickHouse',
  elasticsearch: 'Elasticsearch',
  memcached: 'Memcached',
  'aws.dynamodb': 'DynamoDB',
}

export const storeLabel = (system: string) => LABELS[system] ?? system
