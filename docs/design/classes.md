# Class diagram

## โดเมนหลัก

```mermaid
classDiagram
  class Project {
    +uuid id
    +string slug
    +string name
    +boolean isSample
  }
  class ApiKey {
    +string prefix
    +string keyHash
    +Date revokedAt
    +verify(key) boolean
  }
  class SamplingPolicy {
    +boolean keepErrors
    +int slowMs
    +float baselinePercent
  }
  class Span {
    +string traceId
    +string spanId
    +string parentSpanId
    +Layer layer
    +string native
    +float durationMs
    +float selfMs
  }
  class RequestSummary {
    +string routeId
    +int statusCode
    +boolean failed
    +float durationMs
    +LayerTimes layers
    +boolean sampled
  }
  class ExceptionRecord {
    +string type
    +string message
    +StackFrame[] stack
    +string fingerprint
  }
  class Deployment {
    +string service
    +string version
    +string commitSha
    +Date deployedAt
  }
  class Issue {
    +IssueKind kind
    +string fingerprint
    +IssueStatus status
    +Evidence[] evidence
    +resolve() void
    +reopen() void
  }
  class Explanation {
    +string summary
    +Claim[] claims
    +string[] nextSteps
  }
  class AlertRule {
    +AlertMetric metric
    +float threshold
    +int windowMinutes
    +boolean enabled
  }
  class AlertIncident {
    +Date startedAt
    +Date endedAt
    +float peakValue
  }
  Project "1" *-- "*" ApiKey
  Project "1" *-- "1" SamplingPolicy
  Project "1" *-- "*" Deployment
  Project "1" *-- "*" Issue
  Project "1" *-- "*" AlertRule
  Project "1" o-- "*" RequestSummary
  RequestSummary "1" o-- "*" Span
  RequestSummary "1" o-- "*" ExceptionRecord
  Issue "*" --> "0..1" Deployment : suspect
  Issue "1" *-- "*" Explanation
  AlertRule "1" *-- "*" AlertIncident
```

## Adapter ของเฟรมเวิร์ก

ทุก adapter แปลงขั้นตอนของเฟรมเวิร์กตัวเองเป็น `Layer` ชุดเดียวกัน หน้าเว็บอ่านแค่ `Layer` จึงเพิ่มเฟรมเวิร์กใหม่ได้โดยไม่ต้องแก้ UI

```mermaid
classDiagram
  class Runtime {
    +string framework
    +boolean ownsProvider
    +flush() Promise
  }
  class Step {
    +Context context
    +run(fn) T
    +exit(fn) T
    +end(error) void
  }
  class StepOptions {
    +string name
    +Layer layer
    +string native
    +number notableMs
  }
  class CleaningProcessor {
    +onStart(span) void
    +onEnding(span) void
  }
  class ReportingExporter {
    +boolean failing
    +export(spans) void
  }
  class ElysiaAdapter {
    +vitthas(options) Elysia
  }
  class NestAdapter {
    +forRoot(options) DynamicModule
  }
  ElysiaAdapter ..> Runtime : starts
  NestAdapter ..> Runtime : starts
  ElysiaAdapter ..> Step : creates
  NestAdapter ..> Step : creates
  Step ..> StepOptions
  Runtime *-- CleaningProcessor
  CleaningProcessor --> ReportingExporter : batches spans
```

## Pipeline รับข้อมูล

```mermaid
classDiagram
  class OtlpReceiver {
    +receive(body, contentType, key) ReceiveResult
  }
  class TraceBuffer {
    -Map traces
    +add(projectId, spans) void
    +flushIdle(now) void
    +drain() void
  }
  class TraceAssembler {
    +assemble(spans) AssembledTrace
  }
  class SamplingDecider {
    +decide(trace, policy) SamplingDecision
  }
  class BatchWriter {
    +write(rows) void
    +flush() Promise
  }
  OtlpReceiver --> TraceBuffer : spans
  TraceBuffer --> TraceAssembler : complete trace
  TraceAssembler --> SamplingDecider : trace
  SamplingDecider --> BatchWriter : rows
```

## ตัวตรวจจับปัญหาและคำอธิบาย

```mermaid
classDiagram
  class Job {
    <<interface>>
    +string name
    +int everyMs
    +run(context) Promise
  }
  class Detector {
    <<interface>>
    +IssueKind kind
    +detect(project, window) Finding[]
  }
  class DeploymentDetection
  class IssueDetection
  class AlertEvaluation
  class NotificationDelivery
  class ErrorDetector
  class RegressionDetector
  class RepeatedQueryDetector
  class SlowDependencyDetector
  class Explainer {
    +explain(issue) Explanation
    -verifyCitations(explanation, evidence) void
  }
  Job <|.. DeploymentDetection
  Job <|.. IssueDetection
  Job <|.. AlertEvaluation
  Job <|.. NotificationDelivery
  IssueDetection --> Detector : runs
  Detector <|.. ErrorDetector
  Detector <|.. RegressionDetector
  Detector <|.. RepeatedQueryDetector
  Detector <|.. SlowDependencyDetector
  Explainer ..> IssueDetection : reads evidence
```
