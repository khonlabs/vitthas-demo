# Screens and writing

The pages grew out of the earlier demo and keep the patterns that passed its UX and accessibility review.

## Structure

- `apps/web/src/routes/_app`: every page that needs a sign-in. The project, time range and service are always in the URL, read with `useScope()`. The project tells which organization it is, read with `useOrganization()`. `organization` is only in the URL while an organization has no project
- `apps/web/src/routes/_focus`: pages that do one thing at a time without a menu: setup, signing in, accepting an invitation, creating an organization or a project
- `apps/web/src/features/<topic>`: the pages and parts of one topic. Shared parts are in `components`
- `apps/web/src/lib/queries.ts`: every TanStack Query query. Keys are `[kind, project slug or organization ID, ...]`
- React Compiler memoizes every component and hook, so don't write `useMemo`, `useCallback` or `memo`. It must not see the clock: show how long ago something happened with `<Ago>`, never with `Date.now()` in a component. See the [stack notes](stack-notes.md#react-compiler)
- Forms use `useAppForm` with the same schema as the API, and first complain on submit
- Tables use `useAppTable` and show themselves with `DataTable`, both in `components/data-table.tsx`. Columns are defined once, outside the component. `sortingInUrl` keeps the sorting in the URL. When the server has more rows than the page, set `manualSorting` and let the server sort, as in `TraceTable`. Lists whose rows are mostly text stay a `List`
- Charts are our own SVG and canvas in `components/charts`. They draw tens of thousands of dots without loading another library, so we don't use ECharts
- The timeline of a trace with more than 200 rows only renders the rows near the screen, with `useVisibleRows`. The selected row is always rendered, so the keyboard and screen readers never lose it. The search of the browser only finds rendered rows
- The timeline of a trace is as long as its last step, because a job from a queue can run long after the request. The share of a step is still a share of the request, or of the job it ran in
- The zoom of the timeline is two CSS variables on the tree, `--from` and `--span`, so zooming renders no row again

## Layout

The layout follows the dashboards of Railway and Vercel: one sidebar that stays, a thin bar on top, and the system drawn as a map.

- The sidebar holds everything that moves between pages: the project menu, search, the pages of the project and its services. A service there opens on the overview. The top bar only has breadcrumbs and the filters of the page
- A route's `staticData` tells the shell what it needs: `scope` for the filters, `crumb` for the name of a page below a menu item, and `wholeOrganization` for pages about every project, which leave the current project out of the menu and the breadcrumbs
- Breadcrumbs lead back up, so only `_focus` pages, which have no top bar, use `BackLink`
- The overview starts with the service map. Lines go from the caller to the service it calls, and the strip below a card names its data stores. `map-layout.ts` places the cards, so nobody arranges them by hand. Every caller has its own place to turn, so its lines never lie on top of those of another caller. Small screens show the same cards as a list
- Opening a service on the map shows a panel on the right and puts `open` in the URL, so the panel can be shared and the Back button closes it. The map stays usable next to it
- Below 1024 px, a floating bar at the bottom has the four `pinned` pages of `components/shell/nav.ts`. The rest is behind Menu

## Look

Black, white and gray, so the only colors are in the data. Dark is the default. Light and the system setting are in the account menu.

- Every color is a token in `apps/web/src/styles.css`, for both themes. Pages and charts only use the names, so a new look is a change in one file
- Only data has a hue. Red always means that something is broken, and three [layers](#layers) have a color of their own. Buttons, links, menus and selected things stay gray. Success and warnings differ by icon and shade. To give them a hue again, change `--good-*` and `--warn-*`
- Text needs a contrast of 4.5 on its own background, and the borders of fields need 3
- Nothing has a shadow. Menus, tooltips and panels have a clearer border (`--input`) than cards, and dialogs dim the page behind them (`--overlay`)
- The components are the Lyra style of shadcn/ui (`base-lyra` in `components.json`), and everything is square: no round corners, no dots that are circles, and lines on the map turn at right angles. The theme has no radius and no shadow, so `rounded-lg` and `shadow-md` do nothing. Leave out `rounded-full` and `rounded-[...]`, which still work. Lyra keeps its switch round, ours is square
- Text is JetBrains Mono, the font of Lyra, with Anuphan for Thai. It is wide, so there are two sizes for text: 13 px (`text-sm`, the default) and 12 px (`text-xs`) for notes, tables and controls. Titles are `text-xl` and `text-base`. Fields have 16 px on small screens, because Safari on iPhones zooms in on anything smaller
- Links in text are underlined, because color can't set them apart
- Content sits on cards (`--card`) with a thin border, a shade off the page. A list is one card with lines between its rows, made with `List`. Dots in the background (`dot-grid`) mean a map of services
- The main action of a page is the one solid button. The others are outlined
- `Segmented` has two looks: `tabs` chooses what the list below shows, and `buttons` is for filters and settings
- The logo is a V made of a trace: the spans on its left step down, each one inside the last. `BrandMark` takes the color of the text around it. The icons of the browser tab are in `apps/web/src/assets`. `favicon.svg` follows the theme of the browser, and the two PNG files are pictures of its light version, so make them again when it changes. Keep horizontal edges on even numbers of the 32 by 32 grid, so they stay sharp at 16 px

The README shows three pages in `docs/images`. Take them again when these pages change: a new installation with the sample data, a window of 1280 by 800, at double scale.

### Layers

`apps/web/src/lib/layers.ts` gives each layer a fill and an icon. The work of the app itself has a hue: blue for handlers, amber for providers and teal for the database. The layers around it are gray, and stripes or dots tell those apart. The three hues were checked for color blindness in both themes, so check them again before you change one. Bars are never the only way to read a layer: names and times are next to them or in the tooltip. In the timeline, a step that enters a service shows the name of the service in place of its layer, a hollow bar waits for the steps inside it, a filled bar is a step's own work, and a red outline is where an error was thrown.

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
