# Sequence diagrams

## From install to the first trace

```mermaid
sequenceDiagram
  actor User as Installer
  participant Docker as Docker Compose
  participant Migrate as migrate
  participant Web as web
  participant DB as PostgreSQL
  participant Ingest as ingest
  participant App as User's app
  User->>Docker: docker compose up -d
  Docker->>Migrate: start when the databases are ready
  Migrate->>Migrate: create the secret if there is none
  Migrate->>DB: create tables
  Docker->>Web: start when migrate has succeeded
  User->>Web: open http://localhost:4319
  Web->>DB: is there an account yet
  DB-->>Web: no
  Web-->>User: setup page
  User->>Web: name, email, password and organization name
  Web->>DB: create the account and organization in one transaction
  Web-->>User: signed in, name a project
  User->>Web: project name and framework
  Web->>DB: create the project and API key
  Web-->>User: code with the key filled in, and start waiting for a trace
  User->>App: paste the code and run it
  App->>Ingest: POST /v1/traces
  Ingest-->>App: 200
  Web-->>User: your first trace is here, open it
```

## Inviting a friend to an organization

```mermaid
sequenceDiagram
  actor Owner as Organization owner
  actor Friend as Friend
  participant Web as web
  participant DB as PostgreSQL
  Owner->>Web: add the friend's email and pick a role
  Web->>DB: save the invitation, one row per email
  Web->>Web: sign the invitation ID with the secret to make a link
  Web-->>Owner: the friend's row with a copy link button
  Owner->>Friend: send the link in chat
  Friend->>Web: open the link
  Web->>DB: if the signature is right, find an invitation that has not expired
  alt this email has no account yet
    Friend->>Web: name and password
    Web->>DB: delete the invitation, create the account and join in one transaction
  else it has an account
    Friend->>Web: sign in and press join
    Web->>DB: delete the invitation and join in one transaction
  end
  Web-->>Friend: overview of the organization's projects
```

The invitation is deleted before joining, so two clicks at once only succeed once. An account whose email differs from the invitation can't use the link.

## Receiving traces and tail-based sampling

```mermaid
sequenceDiagram
  participant SDK as SDK in the app
  participant API as OTLP receiver
  participant Keys as API key cache
  participant Buffer as TraceBuffer
  participant Core as Trace assembler
  participant Writer as BatchWriter
  participant CH as ClickHouse
  SDK->>API: POST /v1/traces
  API->>Keys: find the project by key
  Keys-->>API: project and sampling policy
  alt held data has reached the memory ceiling
    API-->>SDK: 503, send again in 5 seconds
  else there is room
    API->>Buffer: add spans
    API-->>SDK: 200
  end
  loop every 500 ms
    Buffer->>Buffer: find traces that are complete or have waited long enough
    Buffer->>Core: the whole trace
    Core->>Core: self time, request summary, fingerprint
    Core->>Core: decide sampling
    Core->>Writer: every row of requests and exceptions
    Core->>Writer: spans only for traces that are kept
  end
  loop until it is written
    Writer->>CH: INSERT the whole batch with the same token
    CH-->>Writer: success, or no answer
  end
```

## Grouping errors and reopening them when they happen again

```mermaid
sequenceDiagram
  participant Ingest as ingest
  participant CH as ClickHouse
  participant Worker as worker
  participant PG as PostgreSQL
  participant Web as web
  actor Dev as Developer
  Ingest->>CH: exceptions with their fingerprint
  CH->>CH: a materialized view groups them into error_groups
  loop every 10 seconds
    Worker->>CH: read all groups
    Worker->>PG: read the saved issues
    Worker->>PG: find the suspected deploy of groups with something new
    Worker->>CH: were the first requests after that deploy still fine?
    alt this group has no issue yet
      Worker->>PG: create an issue with evidence
    else resolved, and it happened after that
      Worker->>PG: reopen it with the deploy that brought it back
    else still open or ignored
      Worker->>PG: update when it was last seen
    end
  end
  Dev->>Web: open the errors page
  Web->>CH: groups and counts of the last 24 hours
  Web->>PG: status and suspected deploy
  Web-->>Dev: open errors
  Dev->>Web: mark as resolved
  Web->>PG: status, who resolved it and when
```

## Comparing before and after a deploy, then raising an issue

```mermaid
sequenceDiagram
  participant Worker as worker
  participant CH as ClickHouse
  participant PG as PostgreSQL
  participant Web as web
  actor Dev as Developer
  loop every minute
    Worker->>PG: read deploys and issues still being watched
    loop each deploy of the last 24 hours
      Worker->>CH: requests on the old and new version, by route
      CH-->>Worker: counts, share of failures and distribution of time
      alt too few requests to compare
        Worker->>CH: look further, up to the neighboring deploys, and compare again
      else sure that it got worse
        Worker->>CH: requests in short slices, to see when the route suddenly changed
        Worker->>CH: compare again, only right before and right after the deploy
        Worker->>CH: find the step or error that grew, from traces
      end
    end
    Worker->>CH: find repeated queries and slow external services
    Worker->>PG: create, update or reopen issues with evidence
  end
  Dev->>Web: open the issues page
  Web->>PG: issues, evidence and suspected deploys
  Web-->>Dev: open issues, grouped by deploy
  Dev->>Web: open the suspected deploy
  Web->>CH: compare before and after with the worker's own logic
  Web-->>Dev: the routes that changed and the layer behind it
```

## Explaining an issue with evidence

```mermaid
sequenceDiagram
  actor Dev as Developer
  participant Web as web
  participant PG as PostgreSQL
  participant Worker as worker
  participant AI as AI provider
  Dev->>Web: open an issue and ask for an explanation
  Web->>PG: create a pending request with a copy of the evidence
  Worker->>PG: pick up the pending request
  Worker->>AI: send only evidence with IDs E1, E2, without personal values
  AI-->>Worker: statements that cite evidence IDs
  Worker->>Worker: check every number and name against the evidence each statement cites
  opt no statement with evidence is left
    Worker->>AI: say which statements failed and ask once more
    AI-->>Worker: new statements
  end
  Worker->>PG: save only the statements that passed
  Web-->>Dev: an explanation where every statement opens its evidence
```

## Alerts

```mermaid
sequenceDiagram
  participant Worker as worker
  participant CH as ClickHouse
  participant PG as PostgreSQL
  participant Out as Webhook or SMTP
  loop every 30 seconds
    Worker->>PG: read active rules and their latest incident
    Worker->>CH: the metric for every minute not evaluated yet
    alt above the limit and no open incident
      Worker->>PG: open an incident and queue a message in one transaction
    else below the limit for 5 minutes
      Worker->>PG: close the incident and queue a message in one transaction
    end
  end
  loop every 5 seconds
    Worker->>PG: reserve messages that are due for 30 seconds
    Worker->>Out: send the message with a fixed ID
    alt delivered
      Worker->>PG: save when it was sent
    else failed
      Worker->>PG: save why, and schedule another try with a longer wait
    end
    Note over Worker,PG: If the worker stops before saving the result, the reservation runs out and the message is sent again with the same ID
  end
```
