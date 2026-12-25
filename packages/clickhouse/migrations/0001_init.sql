-- Every duration is in milliseconds. How long data is kept (TTL) is set during migrate from RETENTION_DAYS.

-- One row per request or job, written every time, even when sampling drops the spans
CREATE TABLE IF NOT EXISTS requests
(
    project_id UUID,
    trace_id String CODEC(ZSTD(1)),
    span_id String CODEC(ZSTD(1)),
    start_time DateTime64(3, 'UTC') CODEC(Delta, ZSTD(1)),
    duration_ms Float64 CODEC(ZSTD(1)),
    is_root Bool,
    service LowCardinality(String),
    service_version LowCardinality(String),
    environment LowCardinality(String),
    framework LowCardinality(String),
    route_id LowCardinality(String),
    method LowCardinality(String),
    route LowCardinality(String),
    status_code UInt16,
    failed Bool,
    layers Map(LowCardinality(String), Float64) CODEC(ZSTD(1)),
    service_layers Map(LowCardinality(String), Float64) CODEC(ZSTD(1)),
    fingerprint LowCardinality(String),
    sampled Bool,
    sample_reason LowCardinality(String),
    INDEX idx_trace_id trace_id TYPE bloom_filter(0.001) GRANULARITY 1
)
ENGINE = MergeTree
PARTITION BY toDate(start_time)
ORDER BY (project_id, start_time)
SETTINGS ttl_only_drop_parts = 1;

-- Details of the traces that sampling kept, ordered by trace_id so a waterfall opens at once
CREATE TABLE IF NOT EXISTS spans
(
    project_id UUID,
    trace_id String CODEC(ZSTD(1)),
    span_id String CODEC(ZSTD(1)),
    parent_span_id String CODEC(ZSTD(1)),
    start_time DateTime64(6, 'UTC') CODEC(Delta, ZSTD(1)),
    duration_ms Float64 CODEC(ZSTD(1)),
    self_ms Float64 CODEC(ZSTD(1)),
    service LowCardinality(String),
    service_version LowCardinality(String),
    environment LowCardinality(String),
    framework LowCardinality(String),
    name String CODEC(ZSTD(1)),
    kind LowCardinality(String),
    layer LowCardinality(String),
    native LowCardinality(String),
    failed Bool,
    status_message String CODEC(ZSTD(1)),
    attributes Map(LowCardinality(String), String) CODEC(ZSTD(1))
)
ENGINE = MergeTree
PARTITION BY toDate(start_time)
ORDER BY (project_id, trace_id, start_time)
SETTINGS ttl_only_drop_parts = 1;

-- One row per error, written every time, like requests
CREATE TABLE IF NOT EXISTS exceptions
(
    project_id UUID,
    fingerprint String CODEC(ZSTD(1)),
    time DateTime64(3, 'UTC') CODEC(Delta, ZSTD(1)),
    trace_id String CODEC(ZSTD(1)),
    span_id String CODEC(ZSTD(1)),
    service LowCardinality(String),
    service_version LowCardinality(String),
    environment LowCardinality(String),
    framework LowCardinality(String),
    route_id LowCardinality(String),
    method LowCardinality(String),
    route LowCardinality(String),
    layer LowCardinality(String),
    native LowCardinality(String),
    span_name String CODEC(ZSTD(1)),
    type LowCardinality(String),
    message String CODEC(ZSTD(1)),
    stack Array(Tuple(fn String, file String, line UInt32, inApp Bool)) CODEC(ZSTD(1)),
    INDEX idx_trace_id trace_id TYPE bloom_filter(0.001) GRANULARITY 1
)
ENGINE = MergeTree
PARTITION BY toDate(time)
ORDER BY (project_id, fingerprint, time)
SETTINGS ttl_only_drop_parts = 1;

-- Per-minute stats for long periods and for evaluating alert rules
CREATE TABLE IF NOT EXISTS request_stats_1m
(
    project_id UUID,
    route_id LowCardinality(String),
    minute DateTime('UTC') CODEC(Delta, ZSTD(1)),
    service LowCardinality(String),
    service_version LowCardinality(String),
    environment LowCardinality(String),
    framework LowCardinality(String),
    method LowCardinality(String),
    route LowCardinality(String),
    is_root Bool,
    requests SimpleAggregateFunction(sum, UInt64),
    failures SimpleAggregateFunction(sum, UInt64),
    duration AggregateFunction(quantilesTDigest(0.5, 0.95, 0.99), Float64),
    layers SimpleAggregateFunction(sumMap, Map(String, Float64))
)
ENGINE = AggregatingMergeTree
PARTITION BY toMonday(minute)
ORDER BY (project_id, route_id, minute, service, service_version, environment, framework, method, route, is_root)
SETTINGS ttl_only_drop_parts = 1;

CREATE MATERIALIZED VIEW IF NOT EXISTS request_stats_1m_mv TO request_stats_1m AS
SELECT
    project_id,
    route_id,
    toStartOfMinute(start_time) AS minute,
    service,
    service_version,
    environment,
    framework,
    method,
    route,
    is_root,
    count() AS requests,
    countIf(failed) AS failures,
    quantilesTDigestState(0.5, 0.95, 0.99)(duration_ms) AS duration,
    sumMap(r.layers) AS layers
FROM requests AS r
GROUP BY ALL;

-- Service versions seen so far. The worker uses them to detect deploys and the web app to list services.
CREATE TABLE IF NOT EXISTS service_versions
(
    project_id UUID,
    service LowCardinality(String),
    environment LowCardinality(String),
    service_version LowCardinality(String),
    framework SimpleAggregateFunction(anyLast, LowCardinality(String)),
    is_worker SimpleAggregateFunction(min, Bool),
    first_seen SimpleAggregateFunction(min, DateTime64(3, 'UTC')),
    last_seen SimpleAggregateFunction(max, DateTime64(3, 'UTC'))
)
ENGINE = AggregatingMergeTree
ORDER BY (project_id, service, environment, service_version);

CREATE MATERIALIZED VIEW IF NOT EXISTS service_versions_mv TO service_versions AS
SELECT
    project_id,
    service,
    environment,
    service_version,
    anyLast(r.framework) AS framework,
    min(method = 'JOB') AS is_worker,
    min(start_time) AS first_seen,
    max(start_time) AS last_seen
FROM requests AS r
GROUP BY project_id, service, environment, service_version;
