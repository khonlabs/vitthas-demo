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
- The timeline of a trace with more than 200 rows only renders the rows near the screen, with `useVisibleRows`. The selected row is always rendered, so the keyboard and screen readers never lose it. The search of the browser only finds rendered rows
- The zoom of the timeline is two CSS variables on the tree, `--from` and `--span`, so zooming renders no row again

## Look

Black, white and gray, after the dark mode of X and Threads. Dark is the default. Light and the system setting are in the account menu.

- Every color is a token in `apps/web/src/styles.css`, for both themes. Pages and charts only use the names, so a new look is a change in one file
- Red is the only hue and always means that something is broken. Success and warnings differ by icon and shade. To give them a hue again, change `--good-*` and `--warn-*`
- Text needs a contrast of 4.5 on its own background, and the borders of fields need 3
- Black hides shadows, so menus and dialogs have a soft glow (`--elevation`) and dim the page behind them (`--overlay`)
- Buttons, filters and menu items are pills. Lists are rows between thin lines, without a card around each row. Links in text are underlined, because color can't set them apart
- The main action of a page is the one solid button. The others are outlined
- `Segmented` has two looks: `tabs` chooses what the list below shows, and `pill` is for filters and settings
- Below 1024 px, the bar at the bottom has the four `pinned` pages of `components/shell/nav.ts`. The rest is behind Menu

The README shows three pages in `docs/images`. Take them again when these pages change: a new installation with the sample data, a window of 1280 by 800, at double scale.

### Layers without color

`apps/web/src/lib/layers.ts` gives each layer a shade, sometimes with stripes or dots, and an icon. Neighbors in a bar have shades far apart. Bars are never the only way to read a layer: names and times are next to them or in the tooltip. In the timeline, a hollow bar waits for the steps inside it, a filled bar is a step's own work, and a red outline is where an error was thrown.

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
- Numbers, counts and times go through `lib/format.ts`. Use `count(n, 'request')` for plurals. Times are in the time zone of the person looking. The browser keeps it in a cookie, so the server renders the same text. Alert messages reach many people, so they use the zone of the server and name it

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
