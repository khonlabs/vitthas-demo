# ER diagram

PostgreSQL holds what people edit and the state of background work. ClickHouse holds telemetry, which is only ever added. `project_id`, `route_id` and `fingerprint` connect the two sides without foreign keys between the databases.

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
    text_array health_check_paths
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
    jsonb evidence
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
  setting {
    uuid organization_id FK
    text key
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
  organization |o--o{ setting : has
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

Rules the diagram cannot show

- Every organization has at least one `organization_member` who is an `owner`. The check runs in a transaction that locks the organization.
- `invitation` is unique on `(organization_id, email)` and only has invitations nobody used yet. The link is calculated from `id` and the secret of the instance, so it is not in the database.
- Only one person has `user.is_admin`: the first account of the instance.
- `deployment` is unique on `(project_id, service, environment, version)`, so a report from CI fills in the row that Vitthas detected by itself.
- `issue` is unique on `(project_id, fingerprint)`.
- An alert rule has at most one open `alert_incident` (a partial unique index where `ended_at IS NULL`).
- `notification_delivery.notice` has the facts of the moment. Every retry sends the same message, even after the rule or the project was renamed.
- `setting` is unique on `(organization_id, key)`, where two `NULL`s count as equal. `organization_id` is `NULL` for a setting of the whole instance, such as SMTP, and set for a setting of one organization, such as its AI key. Every value is encrypted before it is saved.
- Deleting an organization deletes its projects and settings. Deleting a project deletes everything under it. A background job deletes the telemetry in ClickHouse. Deleting a user sets `created_by` and `resolved_by` to `NULL`.

## ClickHouse

ClickHouse has no foreign keys, so the lines are logical relations. The `ORDER BY` of every table starts with `project_id`. `requests`, `spans` and `exceptions` are partitioned by day, and `request_stats_1m` by week.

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

| Table | One row is | Stored | Ordered by | Default retention |
| --- | --- | --- | --- | --- |
| `requests` | One entry span: a request or a job that one service received | For every request | `project_id, start_time` | 30 days |
| `spans` | One span | Only for traces chosen to be kept | `project_id, trace_id, start_time` | 30 days |
| `exceptions` | One error | Every time | `project_id, fingerprint, time` | 30 days |
| `error_groups` | One group of errors, with the details of the first and the latest one | Materialized view of `exceptions` | `project_id, fingerprint` | 90 days after the latest one |
| `request_stats_1m` | One minute of one route in one version | Materialized view of `requests` | `project_id, route_id, minute` | 90 days |
| `service_versions` | One version of a service | Materialized view of `requests` | `project_id, service, environment, service_version` | Never deleted |

`layers` is the time of everything under the request, including the services it calls. `service_layers` only counts work inside its own service. Time is in milliseconds everywhere, from the database to the screen.
