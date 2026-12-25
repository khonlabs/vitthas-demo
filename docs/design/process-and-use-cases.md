# Process and use cases

## Business process

When a backend has a problem, a small team usually reads the logs of one service after another. With Vitthas they open an issue that was already detected and has its evidence attached.

```mermaid
flowchart TD
  A([The team releases a new version]) --> B[The app receives requests]
  B --> C[The adapter records framework steps as spans]
  C --> D[Traces are sent over OTLP]
  D --> E[Vitthas assembles traces and counts every request]
  E --> F{Keep the full trace?}
  F -->|Failed, slow or sampled| G[Store all spans]
  F -->|Ordinary| H[Store the request summary only]
  G --> I[Look for issues]
  H --> I
  I --> J{Found an issue?}
  J -->|No| B
  J -->|Yes| K[Group into one issue with evidence]
  K --> L[Alert the team]
  L --> M[A developer opens the trace and the suspect deploy]
  M --> N[AI explains it and cites the evidence]
  N --> O[Fix the code and mark it resolved]
  O --> A
```

## Actors

| Actor | Role |
| --- | --- |
| Admin | The person who installed Vitthas and created the first account. Manages the settings every organization shares and helps people who forgot their password |
| Owner | Invites and removes members, connects the organization's AI key, deletes projects and the organization. Whoever creates an organization owns it |
| Member | A developer in the organization. Reads the data, handles issues, creates projects and alert rules |
| Invitee | Someone with an invitation link, with or without an account |
| App with adapter | Sends traces with the API key of a project |
| CI/CD | Reports deploys with their commit and author |
| AI provider | Gets evidence and returns an explanation. Used only by organizations whose owner connected one. It can be a model the team runs itself |

## Use case

```mermaid
flowchart LR
  Admin[Admin]
  Owner[Owner]
  Invitee[Invitee]
  Member[Member]
  App[App with adapter]
  CI[CI/CD]
  AI[AI provider]
  UC1([UC1 Install and create the first account])
  UC2([UC2 Invite members])
  UC3([UC3 Create a project and API keys])
  UC4([UC4 Connect an app])
  UC5([UC5 Send traces])
  UC6([UC6 See the overview and requests])
  UC7([UC7 Open a trace waterfall])
  UC8([UC8 Compare before and after a deploy])
  UC9([UC9 Handle detected issues])
  UC10([UC10 Ask AI for an explanation])
  UC11([UC11 Set alert rules])
  UC12([UC12 Tune tail-based sampling])
  UC13([UC13 Report a deploy])
  UC14([UC14 Create an organization])
  UC15([UC15 Join with an invitation link])
  UC16([UC16 Set up SMTP])
  UC17([UC17 Connect an AI key])
  Admin --> UC1
  Admin --> UC16
  Owner --> UC2
  Owner --> UC17
  Invitee --> UC15
  Member --> UC14
  Member --> UC3
  Member --> UC4
  Member --> UC6
  Member --> UC7
  Member --> UC8
  Member --> UC9
  Member --> UC10
  Member --> UC11
  Member --> UC12
  App --> UC5
  CI --> UC13
  UC10 --> AI
  UC17 --> AI
```

An owner can do everything a member can in their organization. An admin, like everyone else, only sees the organizations they are in.

| Id | Use case | Before | Result |
| --- | --- | --- | --- |
| UC1 | Install and create the first account | `docker compose up -d` has run and there is no account yet | An admin account, signed in, and a first organization that it owns |
| UC2 | Invite members | Owner of the organization, and the email address of the person has been added | A link for that address. It works once, for 7 days, without SMTP |
| UC3 | Create a project and API keys | Member of an organization | A project and a key that is shown once. The database only stores its hash |
| UC4 | Connect an app | An API key | The page changes by itself when the first trace arrives |
| UC5 | Send traces | An API key that has not been revoked | The trace is stored and counted as a request |
| UC6 | See the overview and requests | Data in the chosen time range | Traffic, latency and failure rate of all requests, not just the sampled ones |
| UC7 | Open a trace waterfall | The full trace was kept | Time per framework layer, across services |
| UC8 | Compare before and after a deploy | Enough requests on both sides | Which routes got worse, and which layer is the cause |
| UC9 | Handle detected issues | An issue was detected | The issue is resolved or ignored. A resolved one opens again when it comes back |
| UC10 | Ask AI for an explanation | An owner connected an AI key for the organization | Every statement cites evidence that the user can open. Statements without evidence are not shown |
| UC11 | Set alert rules | A project | A webhook or an email when a value crosses its limit |
| UC12 | Tune sampling | A project | The effect on past traffic is shown before saving |
| UC13 | Report a deploy | An API key | Traces are linked to a commit. Without a report, Vitthas detects the deploy from `service.version` |
| UC14 | Create an organization | Signed in | A new organization that its creator owns and nobody else sees |
| UC15 | Join with an invitation link | A link that has not expired, and the invited email address | New people get an account and join in one step. People with an account press join |
| UC16 | Set up SMTP | Admin | Every organization can send alerts by email. The password is encrypted |
| UC17 | Connect an AI key | Owner of the organization | A real call was made before saving. Only this organization uses the key, which is encrypted and never shown again |

## Status of an issue

```mermaid
stateDiagram-v2
  [*] --> open: detected for the first time
  open --> resolved: a user marks it resolved
  open --> ignored: a user ignores it
  resolved --> open: happens again
  ignored --> open: a user opens it again
  resolved --> [*]
```
