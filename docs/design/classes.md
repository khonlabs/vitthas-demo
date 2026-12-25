# Class diagram

## Main domain

```mermaid
classDiagram
  class User {
    +uuid id
    +string name
    +string email
    +boolean isAdmin
  }
  class Organization {
    +uuid id
    +string name
  }
  class Membership {
    +OrganizationRole role
  }
  class Invitation {
    +string email
    +OrganizationRole role
    +Date expiresAt
    +token(secret) string
  }
  class Project {
    +uuid id
    +string slug
    +string name
    +SampleStatus sample
    +string[] healthCheckPaths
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
    +ExplanationStatus status
    +string model
    +Evidence[] evidence
    +Cited summary
    +Cited[] claims
    +Cited[] nextSteps
    +string[] unknowns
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
  User "1" --> "*" Membership
  Organization "1" *-- "1..*" Membership
  Organization "1" *-- "*" Invitation
  Organization "1" *-- "*" Project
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

## Framework adapters

Every adapter turns the steps of its framework into the same set of `Layer` values. The web app only reads `Layer`, so a new framework needs no UI change.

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
  class HonoAdapter {
    +vitthas(app, options) Hono
  }
  ElysiaAdapter ..> Runtime : starts
  NestAdapter ..> Runtime : starts
  HonoAdapter ..> Runtime : starts
  ElysiaAdapter ..> Step : creates
  NestAdapter ..> Step : creates
  HonoAdapter ..> Step : creates
  Step ..> StepOptions
  Runtime *-- CleaningProcessor
  CleaningProcessor --> ReportingExporter : batches spans
```

## Ingest pipeline

```mermaid
classDiagram
  class OtlpReceiver {
    -RecentMap receivedPayloads
    +receive(body, contentType, key) ReceiveResult
  }
  class KeyResolver {
    +resolve(key) KeyOwner
    +policyOf(projectId) SamplingPolicy
  }
  class Pipeline {
    -RecentMap settledTraces
    +accepting() boolean
    +accept(projectId, spans) void
    +stop() Promise
  }
  class TraceBuffer {
    -Map traces
    +int bytes
    +add(projectId, spans) void
    +flush(now) void
    +drain() void
  }
  class CompletenessCheck {
    +missingFrom(spans) Missing
  }
  class TraceAssembler {
    +assemble(spans, rootSeen) AssembledTrace
  }
  class SamplingDecider {
    +decide(trace, policy, earlier) SamplingDecision
    +samplingPosition(traceId) float
  }
  class BatchWriter {
    -Entry[] queue
    +int bytes
    +add(rows) void
    +flush() Promise
    +close(graceMs) Promise
  }
  OtlpReceiver --> KeyResolver : API key
  OtlpReceiver --> Pipeline : spans
  Pipeline *-- TraceBuffer
  Pipeline *-- BatchWriter
  Pipeline ..> KeyResolver : policy
  TraceBuffer ..> CompletenessCheck : how long to wait
  Pipeline ..> TraceAssembler : complete trace
  Pipeline ..> SamplingDecider : assembled trace
```

## Issue detectors and explanations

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
    +detect(context, window) Finding[]
  }
  class DeploymentDetection
  class ErrorGrouping
  class IssueDetection
  class AlertEvaluation
  class NotificationDelivery
  class RegressionDetector
  class RepeatedQueryDetector
  class SlowDependencyDetector
  class IssueExplanation
  class Explainer {
    +factsOf(issue) Facts
    +explain(model, issue) Explanation
  }
  class Reviewer {
    +review(explanation, facts) Review
    +inventedIn(text, facts) string[]
  }
  class LanguageModel {
    <<interface>>
    +doGenerate(options) Promise
  }
  class Anthropic
  class OpenAI
  class Google
  class OpenAICompatible
  Job <|.. DeploymentDetection
  Job <|.. ErrorGrouping
  Job <|.. IssueDetection
  Job <|.. AlertEvaluation
  Job <|.. NotificationDelivery
  Job <|.. IssueExplanation
  IssueDetection --> Detector : runs
  Detector <|.. RegressionDetector
  Detector <|.. RepeatedQueryDetector
  Detector <|.. SlowDependencyDetector
  class DeployComparison {
    +compareDeploy(project, deploy, window) RouteImpact[]
  }
  class IssueStore {
    +saveIssues(issues) void
  }
  RegressionDetector --> DeployComparison : uses
  IssueDetection --> IssueStore : writes
  ErrorGrouping --> IssueStore : writes
  class Settings {
    +read(setting) value
    +of(organizationId) Settings
  }
  IssueExplanation --> Settings : key of the issue's organization
  IssueExplanation --> Explainer : asks
  Explainer --> LanguageModel : evidence only
  Explainer --> Reviewer : checks every answer
  LanguageModel <|.. Anthropic
  LanguageModel <|.. OpenAI
  LanguageModel <|.. Google
  LanguageModel <|.. OpenAICompatible
```
