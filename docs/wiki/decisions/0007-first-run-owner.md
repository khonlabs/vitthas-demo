# 0007 The first person to open it is the owner

Status: accepted (2026-12-25), except for roles and invitations, which [ADR 0016](0016-organizations-own-projects.md) replaces

## Context

The first install has to be as easy as possible. A default password, or editing `.env` before the first start, is where people often go wrong.

## Decision

- While there is no account, the first page is a form to create the owner's account. It signs them in right away.
- After that nobody can sign up. New members only come in through an invite link, and email doesn't have to be set up.
- `migrate` creates the system's secret at random the first time and stores it in the `data` volume. `VITTHAS_SECRET` can set it instead.
- Accounts and sessions use Better Auth on our own PostgreSQL tables.

## Consequences

- If two people open it at once, only one becomes the owner, because of an advisory lock in the transaction.
- If the port is open to the internet before the account is created, someone else could become the owner first. The install guide therefore says to create the account right away.
- Without `PUBLIC_URL` it works from any address that reaches it, and only accepts requests whose Origin matches the Host. Behind HTTPS it has to be set, so cookies are Secure.
