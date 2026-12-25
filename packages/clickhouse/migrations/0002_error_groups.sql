-- กลุ่มข้อผิดพลาดหนึ่งแถวต่อหนึ่งกลุ่ม worker และหน้าเว็บจึงไม่ต้องอ่าน exceptions ทั้งตาราง
-- tuple เทียบจากช่องแรกคือเวลา min จึงได้ข้อมูลของครั้งแรก และ max ได้ของครั้งล่าสุด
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

-- ข้อผิดพลาดที่ได้รับก่อนมีตารางนี้ รันซ้ำแล้วผลเท่าเดิม
INSERT INTO error_groups
SELECT
    project_id,
    fingerprint,
    min((time, environment, service_version)) AS first,
    max((time, trace_id, environment, service_version, service, route_id, method, route, layer, native, span_name, type, message)) AS latest
FROM exceptions
GROUP BY project_id, fingerprint;
