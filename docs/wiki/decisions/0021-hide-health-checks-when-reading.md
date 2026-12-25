# 0021 Hide health checks when reading, never drop them

Status: accepted (2026-12-26)

## Context

Docker, load balancers and uptime monitors call a health check every few seconds, all day. One check every 5 seconds is 17,280 requests a day, often more than the real traffic of a small team. They are fast and never fail, so they push p50 and the failure rate down, hide the requests of people in every list and chart, and keep an alert for all routes quiet while users see errors.

Other products leave this to app code, to a file of the Collector or Agent, or to a filter that drops requests as they arrive. Our users have no DevOps, and what is dropped can't come back when the filter was wrong. It would also break the promise to [count every request](0004-count-every-request.md).

## Decision

- Each project has a list of paths, `project.health_check_paths`, where `*` stands for any text. A new project starts with the usual ones, such as `*/health` and `*/healthz`, so nobody has to set anything up. Any member can change the list on the settings page of the project.
- The receiver knows nothing about it. Every request is stored and counted as before, and ClickHouse compares the route with the list each time a page, an alert or a detector reads.
- Health checks are left out of the numbers, lists and charts of a project, and of alerts for all routes. Every place that leaves them out says how many there were and how many failed, with a link to them.
- What a health check is for still works. Its errors are grouped like any other, a deploy that makes it fail becomes an issue, and an alert rule can be set on its route. Its speed is never judged, because nobody waits for it.

## Consequences

- A change applies to past requests at once, and can be taken back.
- Health checks still take space. A project that needs less keeps fewer normal requests with its [sampling policy](../sampling.md), because the counts are small and the steps of a trace are what takes space.
- Every new query that counts requests has to use `isCounted`, and pass the project instead of only its ID. `CountedProject` as a parameter is the reminder.
- The list belongs to the project, not to a service. The same path in two services is a health check in both.

## Alternatives not chosen

- **An option of the SDK** needs a deploy to change, and does nothing for apps that only send standard OpenTelemetry.
- **Marking the request when it arrives** makes reading a little cheaper, but a change would only apply to new requests, and old numbers would no longer compare with new ones.
- **Guessing from the traffic**, such as a steady rhythm or the `User-Agent`, would sometimes hide real requests, and nobody could tell why.
