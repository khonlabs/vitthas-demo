# 0016 Organizations decide who sees what

Status: accepted (2026-12-25). Replaces the roles and invitations of [ADR 0007](0007-first-run-owner.md). The AI key moved from the instance to the organization in [ADR 0018](0018-organizations-bring-their-own-ai-key.md).

## Context

Everyone on an instance could see every project, and the owner role belonged to the account. The project owner asked for [organizations that invite members with a link](../../sources/2026-12-25-organizations.md). One instance now holds several teams that must not see each other's data.

## Decision

- A project belongs to one organization. Members see every project of their organization. Everyone else gets a 404, as if the project did not exist. The `project` and `organization` guards are the only place that checks this.
- The roles `owner` and `member` live on `organization_member`, so a person can own one organization and be a member of another. An organization always has at least one owner.
- The admin (`user.is_admin`) is the person who installed Vitthas. They manage the settings every organization shares, such as SMTP, but do not see organizations they are not in.
- An owner adds an email address first and then gets the link for that address. The link is the id of the invitation followed by an HMAC made with `VITTHAS_SECRET`. The owner can copy it again later, and the database stores neither the link nor a hash of it. It works once, for 7 days.
- Opening the link creates the account and joins the organization in one step. Someone who already has an account signs in and then joins. Other accounts cannot use the link.
- Only the admin, or a command on the server, can create a link that resets a password.

## Consequences

- An owner cannot take over the account of a member. That matters because one account opens every organization its person is in.
- Changing `VITTHAS_SECRET` breaks every unused invitation link. They have to be copied again.
- Whoever gets the link before the invited person can create an account with that address. Vitthas cannot verify the address, because SMTP is optional. Owners see who joined and can remove them.
- The `slug` of a project is still unique in the whole instance, so URLs do not need the organization.

## Alternatives

- **The organization plugin of Better Auth** stores the invitation id that works as the link as it is, and has the invited person create an account before accepting. That needs open sign-up. It would also be a second permission system next to our guards.
- **One link for the whole team** is easier to share, but nobody knows who joined when it leaks, and the project owner asked for an email address first.
- **A database for each organization** separates data completely, but every table already starts with `project_id`, and it is more work for the team that runs the server.
