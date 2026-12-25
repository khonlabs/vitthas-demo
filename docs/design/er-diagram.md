# ER Diagram

PostgreSQL เก็บข้อมูลที่คนแก้ไขและสถานะของงาน ClickHouse เก็บ telemetry ที่เพิ่มอย่างเดียว ทั้งสองฝั่งเชื่อมกันด้วย `project_id`, `route_id` และ `fingerprint` โดยไม่มี foreign key ข้ามฐานข้อมูล

## PostgreSQL

```mermaid
erDiagram
  user {
    uuid id PK
    text name
    text email UK
    boolean email_verified
    text image
    boolean is_admin
    timestamptz created_at
    timestamptz updated_at
  }
  session {
    uuid id PK
    uuid user_id FK
    text token UK
    timestamptz expires_at
    text ip_address
    text user_agent
    timestamptz created_at
    timestamptz updated_at
  }
  account {
    uuid id PK
    uuid user_id FK
    text account_id
    text provider_id
    text access_token
    text refresh_token
    text id_token
    timestamptz access_token_expires_at
    timestamptz refresh_token_expires_at
    text scope
    text password
    timestamptz created_at
    timestamptz updated_at
  }
  verification {
    uuid id PK
    text identifier
    text value
    timestamptz expires_at
    timestamptz created_at
    timestamptz updated_at
  }
  organization {
    uuid id PK
    text name
    timestamptz created_at
    timestamptz updated_at
  }
  organization_member {
    uuid organization_id PK, FK
    uuid user_id PK, FK
    organization_role role
    timestamptz created_at
  }
  invitation {
    uuid id PK
    uuid organization_id FK
    text email
    organization_role role
    uuid created_by FK
    timestamptz expires_at
    timestamptz created_at
  }
  project {
    uuid id PK
    uuid organization_id FK
    text slug UK
    text name
    sample_status sample
    uuid created_by FK
    timestamptz created_at
    timestamptz updated_at
  }
  api_key {
    uuid id PK
    uuid project_id FK
    text name
    text prefix
    text key_hash UK
    uuid created_by FK
    timestamptz created_at
    timestamptz last_used_at
    timestamptz revoked_at
  }
  sampling_policy {
    uuid project_id PK, FK
    boolean keep_errors
    integer slow_ms
    double baseline_percent
    timestamptz updated_at
  }
  deployment {
    uuid id PK
    uuid project_id FK
    text service
    text environment
    text version
    deployment_source source
    text commit_sha
    text message
    text author
    text_array files_changed
    timestamptz deployed_at
    timestamptz created_at
  }
  issue {
    uuid id PK
    uuid project_id FK
    issue_kind kind
    text fingerprint
    text title
    issue_status status
    text service
    text route_id
    jsonb evidence
    uuid suspect_deployment_id FK
    timestamptz first_seen_at
    timestamptz last_seen_at
    timestamptz resolved_at
    uuid resolved_by FK
    timestamptz reopened_at
    timestamptz created_at
    timestamptz updated_at
  }
  issue_explanation {
    uuid id PK
    uuid issue_id FK
    explanation_status status
    text provider
    text model
    text evidence_hash
    jsonb content
    text error
    integer input_tokens
    integer output_tokens
    uuid requested_by FK
    timestamptz created_at
    timestamptz completed_at
  }
  alert_rule {
    uuid id PK
    uuid project_id FK
    text name
    alert_metric metric
    text route_id
    double threshold
    integer window_minutes
    alert_channel channel
    text target
    boolean enabled
    timestamptz watching_since
    uuid created_by FK
    timestamptz created_at
    timestamptz updated_at
  }
  alert_incident {
    uuid id PK
    uuid rule_id FK
    timestamptz started_at
    timestamptz ended_at
    double peak_value
  }
  notification_delivery {
    uuid id PK
    uuid incident_id FK
    notification_event event
    jsonb notice
    delivery_status status
    integer attempts
    timestamptz next_attempt_at
    text last_error
    timestamptz sent_at
    timestamptz created_at
  }
  instance_setting {
    text key PK
    text value
    timestamptz updated_at
  }
  job_state {
    text name PK
    timestamptz last_started_at
    timestamptz last_succeeded_at
    text last_error
  }
  user ||--o{ session : has
  user ||--o{ account : has
  user |o--o{ invitation : creates
  user |o--o{ project : creates
  user ||--o{ organization_member : joins
  organization ||--o{ organization_member : has
  organization ||--o{ invitation : has
  organization ||--o{ project : owns
  project ||--o{ api_key : has
  project ||--|| sampling_policy : has
  project ||--o{ deployment : has
  project ||--o{ issue : has
  project ||--o{ alert_rule : has
  deployment |o--o{ issue : suspected_in
  issue ||--o{ issue_explanation : has
  alert_rule ||--o{ alert_incident : opens
  alert_incident ||--o{ notification_delivery : sends
```

ข้อกำหนดที่ ER แสดงไม่ได้

- ทุกองค์กรมี `organization_member` ที่เป็น `owner` อย่างน้อยหนึ่งแถว ตรวจใน transaction ที่ล็อกแถวขององค์กรไว้
- `invitation` ไม่ซ้ำกันที่ `(organization_id, email)` มีเฉพาะคำเชิญที่ยังไม่มีคนใช้ ลิงก์คำนวณจาก `id` กับ secret ของระบบ จึงไม่อยู่ในฐานข้อมูล
- `user.is_admin` มีได้คนเดียว คือบัญชีแรกของระบบ
- `deployment` ไม่ซ้ำกันที่ `(project_id, service, environment, version)` การแจ้งจาก CI จึงเติมรายละเอียดให้แถวที่ระบบตรวจพบเองได้
- `issue` ไม่ซ้ำกันที่ `(project_id, fingerprint)`
- `alert_incident` เปิดค้างได้ครั้งละหนึ่งรายการต่อกฎ (partial unique index ที่ `ended_at IS NULL`)
- `notification_delivery.notice` คือข้อเท็จจริงตอนเกิดเหตุ ลองส่งใหม่กี่ครั้งจึงได้ข้อความเดิม แม้กฎหรือชื่อโปรเจกต์เปลี่ยนไปแล้ว
- ลบองค์กรแล้วโปรเจกต์ถูกลบตาม ลบโปรเจกต์แล้วข้อมูลใต้โปรเจกต์ถูกลบตาม ส่วน telemetry ใน ClickHouse ลบโดยงานเบื้องหลัง ลบผู้ใช้แล้วช่อง `created_by`, `resolved_by` เป็น `NULL`
- ค่าลับใน `instance_setting` เช่น API key ของ AI ถูกเข้ารหัสก่อนบันทึก

## ClickHouse

ClickHouse ไม่มี foreign key เส้นในแผนภาพคือความสัมพันธ์เชิงตรรกะ ทุกตารางขึ้นต้น `ORDER BY` ด้วย `project_id` และแบ่ง partition ตามวัน

```mermaid
erDiagram
  spans {
    UUID project_id
    String trace_id
    String span_id
    String parent_span_id
    DateTime64 start_time
    Float64 duration_ms
    Float64 self_ms
    String service
    String service_version
    String environment
    String framework
    String name
    String kind
    String layer
    String native
    Bool failed
    String status_message
    Map attributes
  }
  requests {
    UUID project_id
    String trace_id
    String span_id
    DateTime64 start_time
    Float64 duration_ms
    Bool is_root
    String service
    String service_version
    String environment
    String framework
    String route_id
    String method
    String route
    UInt16 status_code
    Bool failed
    Map layers
    Map service_layers
    String fingerprint
    Bool sampled
    String sample_reason
  }
  exceptions {
    UUID project_id
    String fingerprint
    DateTime64 time
    String trace_id
    String span_id
    String service
    String service_version
    String environment
    String framework
    String route_id
    String method
    String route
    String layer
    String native
    String span_name
    String type
    String message
    Array stack
  }
  error_groups {
    UUID project_id
    String fingerprint
    Tuple first
    Tuple latest
  }
  request_stats_1m {
    UUID project_id
    DateTime minute
    String route_id
    String service
    String service_version
    String environment
    String framework
    String method
    String route
    Bool is_root
    UInt64 requests
    UInt64 failures
    AggregateFunction duration
    Map layers
  }
  service_versions {
    UUID project_id
    String service
    String environment
    String service_version
    String framework
    Bool is_worker
    DateTime64 first_seen
    DateTime64 last_seen
  }
  requests ||--o{ spans : trace_id
  requests ||--o{ exceptions : trace_id
  exceptions }o--|| error_groups : rolls_up
  requests }o--|| request_stats_1m : rolls_up
  requests }o--|| service_versions : rolls_up
```

| ตาราง | หนึ่งแถวคือ | เก็บเมื่อไร | เรียงตาม | อายุเริ่มต้น |
| --- | --- | --- | --- | --- |
| `requests` | entry span หนึ่งตัว คือคำขอหรืองานหนึ่งครั้งที่บริการหนึ่งรับ | ทุกคำขอ | `project_id, start_time` | 30 วัน |
| `spans` | span หนึ่งตัว | เฉพาะ trace ที่ถูกเลือกเก็บ | `project_id, trace_id, start_time` | 30 วัน |
| `exceptions` | ข้อผิดพลาดหนึ่งครั้ง | ทุกครั้ง | `project_id, fingerprint, time` | 30 วัน |
| `error_groups` | ข้อผิดพลาดหนึ่งกลุ่ม พร้อมรายละเอียดของครั้งแรกและครั้งล่าสุด | materialized view จาก `exceptions` | `project_id, fingerprint` | 90 วันหลังเกิดครั้งล่าสุด |
| `request_stats_1m` | สถิติหนึ่งนาทีของ route หนึ่งในเวอร์ชันหนึ่ง | materialized view จาก `requests` | `project_id, route_id, minute` | 90 วัน |
| `service_versions` | เวอร์ชันหนึ่งของบริการ | materialized view จาก `requests` | `project_id, service, environment, service_version` | ไม่หมดอายุ |

`layers` คือเวลาของทุกอย่างใต้คำขอนั้นรวมบริการปลายทาง ส่วน `service_layers` นับเฉพาะงานในบริการของตัวเอง หน่วยเวลาเป็นมิลลิวินาทีเหมือนกันตั้งแต่ฐานข้อมูลถึงหน้าจอ
