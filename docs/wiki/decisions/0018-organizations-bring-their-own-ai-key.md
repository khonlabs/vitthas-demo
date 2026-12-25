# 0018 Organizations bring their own AI key

Status: accepted (2026-12-26). Replaces the part of [ADR 0016](0016-organizations-own-projects.md) that made the AI key a setting of the whole instance.

## Context

One instance can host several teams that must not see each other's data. AI was connected once for the whole instance by its admin, so every team's evidence went to a provider that team did not choose, on a bill it did not see. The project owner asked for bring your own key.

## Decision

- An organization connects its own provider, model and key. Only its owners can see or change the connection. Members see which provider and model their evidence goes to before they ask for an explanation.
- There is no key for the whole instance to fall back to. A team without a connection sends nothing to any AI.
- The `setting` table holds settings of the instance and of organizations. A setting declares its `scope` in `packages/contracts`, and `createSettings` gives the wrong scope a type error. Every value is encrypted, and it is deleted together with its organization.
- The worker reads the key of the organization that owns the issue, at the moment it asks. It works on at most three requests per organization at a time, so a slow model only holds up its own organization.

## Consequences

- An admin who wants every organization to use one model connects it in each of them.
- An owner can make the server call any address it can reach, because Ollama usually runs on the same machine or network. Webhooks of alerts already allow the same. Vitthas never shows the body of an unexpected answer.
- A connection that existed before the migration moves to the organizations its admin owns.

## Alternatives

- **An instance key that organizations can override** needs less setup for one company with many teams, but then a team can send its evidence to a provider without anyone in the team having decided that. It can still be added without changing what is stored.
- **A key per person** is private to its owner, but the explanation is shared by the whole team, and it would stop working when that person leaves.
