# Screens and writing

The pages grew out of the earlier demo and keep the patterns that passed its UX and accessibility review.

## Structure

- `apps/web/src/routes/_app`: every page that needs a sign-in. The project, time range and service are always in the URL, read with `useScope()`. The project tells which organization it is, read with `useOrganization()`. `organization` is only in the URL while an organization has no project
- `apps/web/src/routes/_focus`: pages that do one thing at a time without a menu: setup, signing in, accepting an invitation, creating an organization or a project
- `apps/web/src/features/<topic>`: the pages and parts of one topic. Shared parts are in `components`
- `apps/web/src/lib/queries.ts`: every TanStack Query query. Keys are `[kind, project slug or organization ID, ...]`
- React Compiler memoizes every component and hook, so don't write `useMemo`, `useCallback` or `memo`. It must not see the clock: show how long ago something happened with `<Ago>`, never with `Date.now()` in a component. See the [stack notes](stack-notes.md#react-compiler)
- Forms use `useAppForm` with the same schema as the API, and first complain on submit
- Charts are our own SVG and canvas in `components/charts`. They draw tens of thousands of dots without loading another library, so we don't use ECharts

## States every part needs

| State | What to do |
| --- | --- |
| Loading for the first time | The loader waits for the main data. After 300 ms it shows `PageSkeleton` |
| Changing a filter | Keep showing the old data, faded with `Stale` |
| Empty | `EmptyState` says why it is empty and what to do next |
| The whole page failed to load | `PageError` shows the `detail` from the API |
| One part failed to load | `SectionError`, and the rest keeps working. Use `throwOnError: false` |
| No trace yet | `_app.tsx` shows the connection steps, except on routes with `worksWithoutData` |

## Writing

The whole system is in English. There is no language switch.

- Plain words and short sentences. Start with the result the reader cares about, and leave out internal terms
- Sentence case for titles, buttons and labels. American spelling
- Titles, labels and buttons have no period. Full sentences in notes and messages do
- Buttons name what happens: "Delete project", never "OK"
- An error says what happened and what to do next. It is written once, in `apps/web/src/server/errors.ts`, and the page shows it as is
- No long dashes or arrows in place of words
- Numbers, counts and times go through `lib/format.ts`. Use `count(n, 'request')` for plurals. Times are in Thailand time (UTC+7) on both the server and the browser

The words for things are in the [glossary](overview.md#glossary). Use these for everything else, so the same thing always has the same name:

| Say | Not |
| --- | --- |
| Open, Resolved, Ignored | Active, Closed, Muted |
| Mark as resolved, Reopen, Ignore | Close, Restore |
| failed request, failure rate | error request, error rate |
| limit (of an alert rule) | threshold |
| firing, back to normal | triggered, recovered |
| evidence | proof, facts |
| sign in, sign out | log in, log out |
| sample data | demo data, example data |
| Connect (the page that connects an app) | Connection, Integration |
