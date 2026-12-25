-- One row per group of errors, so the worker and the web app do not read the whole exceptions table
-- Tuples compare by their first field, which is time, so min gives the first occurrence and max the latest
CREATE TABLE IF NOT EXISTS error_groups
(
    project_id UUID,
    fingerprint String CODEC(ZSTD(1)),
    first SimpleAggregateFunction(min, Tuple(time DateTime64(3, 'UTC'), environment String, service_version String)),
    latest SimpleAggregateFunction(max, Tuple(time DateTime64(3, 'UTC'), trace_id String, environment String, service_version String, service String, route_id String, method String, route String, layer String, native String, span_name String, type String, message String))
)
ENGINE = AggregatingMergeTree
ORDER BY (project_id, fingerprint);

CREATE MATERIALIZED VIEW IF NOT EXISTS error_groups_mv TO error_groups AS
SELECT
    project_id,
    fingerprint,
    min((time, environment, service_version)) AS first,
    max((time, trace_id, environment, service_version, service, route_id, method, route, layer, native, span_name, type, message)) AS latest
FROM exceptions
GROUP BY project_id, fingerprint;

-- Errors received before this table existed. Running it again gives the same result.
INSERT INTO error_groups
SELECT
    project_id,
    fingerprint,
    min((time, environment, service_version)) AS first,
    max((time, trace_id, environment, service_version, service, route_id, method, route, layer, native, span_name, type, message)) AS latest
FROM exceptions
GROUP BY project_id, fingerprint;
