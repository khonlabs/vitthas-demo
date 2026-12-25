# 0015 Deliver alerts at least once with a fixed ID

Status: accepted (2026-12-25)

## Context

The worker can stop at any moment. An alert must never be lost and shouldn't be sent twice. But if the worker is killed after sending and before the answer arrives, we can't know whether it got there. We have to choose between risking a loss and risking a duplicate.

## Decision

- Save the incident and its message in one PostgreSQL transaction (a transactional outbox), and let another job send it.
- Store the facts of the message at the moment it happened, so a retry sends exactly the same text.
- Reserve a message before sending by moving `next_attempt_at` 30 seconds ahead, without a separate status, so a worker that stops leaves nothing stuck.
- When it isn't certain that a message arrived, send it again with the same ID in `webhook-id` or `Message-ID`.
- On a normal stop, wait for the result of the send in progress first. That is why the worker's `stop_grace_period` is 30 seconds.

## Consequences

- No alert is lost because the worker stopped, and none is sent twice on a normal stop or update.
- A duplicate can only happen when the worker is killed while waiting for an answer. Destinations people write themselves can use the ID to drop it. Slack, Discord and Google Chat don't look at it, so the team sees the message twice.
- If a destination is down for more than about 2 hours, the message isn't sent again, but the rule page says that it didn't arrive.

## Alternatives

- **Sending first and saving later, or saving "sent" before sending** is simpler. But the first often sends twice, and the second loses messages, which is worse than a duplicate for an alert.
- **A job queue such as pg-boss** brings retries, but we would still have to put the incident and the message in one transaction ourselves, and look after another set of tables, all for a single worker.
