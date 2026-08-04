# Task Management

A small Angular task manager: view, search, filter, create, edit and delete tasks, with a
dashboard summary that updates as the data changes.

Built with **Angular 22** (standalone, zoneless), **PrimeNG 22** (Aura theme), **Material Symbols**
icons, Angular **Signals** for state, **RxJS** for transport, and **json-server** as the mock
backend. **Angular Material** is installed and themed alongside PrimeNG — see the note under
Architecture.

Searching, filtering, sorting and pagination are all performed **server-side** — the client
never holds more than the page on screen.

---

## Setup and run

Requires **Node ≥ 22.22.3** (PrimeNG 22 and the Angular 22 CLI both enforce this).

```bash
npm install
npm start
```

`npm start` runs the mock API and the dev server together via `concurrently`:

| Process | URL | Script |
|---|---|---|
| Angular dev server | http://localhost:4200 | `npm run serve` |
| json-server mock API | http://localhost:3000/tasks | `npm run mock-api` |

Run them separately if a port is already taken. The app expects the API at
`http://localhost:3000`, configured through the `API_BASE_URL` injection token in
`src/app/app.config.ts`.

Seed data lives in `db.json`, and json-server persists creates, updates and deletes back to
that file — `git checkout db.json` resets the demo.

### Other commands

```bash
npm test        # Vitest, single run
npm run build   # production build
npm run format  # Prettier
```

## Test instructions

```bash
npm test
```

52 tests across 5 files. Angular 22 scaffolds **Vitest** (not Karma/Jasmine), so specs use
`vi.spyOn()` / `vi.useFakeTimers()` with Vitest globals.

| Requirement | File | What it proves |
|---|---|---|
| Service / state | `core/services/task-store.service.spec.ts` | Against a fake that applies the query like a server would: filters/sort/page reach the API as sent, a filter change resets to page 1, an unchanged query issues no request, loads replace the array reference rather than mutating it, mutations refetch, and deleting the last row on a trailing page steps back a page |
| Component | `features/tasks/task-list/task-list.component.spec.ts` | Only one page of rows renders while the summary shows the full-collection total, exactly 1 overdue badge appears, clicking a column header sends sort field + direction to the server and reverses on a second click, search is debounced before it reaches the server, empty and error states render |
| Reactive Form validation | `features/tasks/task-form/task-form.component.spec.ts` | Title invalid at 2 chars and valid at 3; submit disabled while invalid; no `save` emitted while invalid; a valid submit emits a trimmed draft with an ISO date |
| API error handling | `core/services/task-api.service.spec.ts` | Via `HttpTestingController`: query translation (`_page` / `_per_page` / `_sort` / `title:contains`, unset filters omitted), envelope unwrapping, and error mapping — a 500 becomes a typed `TaskApiError` with a user-safe message, a 404 and an unreachable server produce distinct messages, and the store's `error()` signal is set while `loading()` clears |

Store tests call `TestBed.tick()` after writing query state: the pipeline is fed by
`toObservable()`, which publishes through the effect scheduler, so a signal write only
reaches the API once effects flush.

Form tests drive the `FormGroup` directly rather than clicking through `p-select` /
`p-datepicker`. Those render their panels into an overlay near the document body rather
than inside the component, so DOM-driving them would test PrimeNG's overlay machinery
instead of our validation rules. One DOM assertion covers the plain submit button, which
needs no overlay.

---

## Architecture

```
src/app/
├── app.config.ts                    # providePrimeNG(Aura), HttpClient, API_BASE_URL
├── app.routes.ts                    # lazy-loaded routes
├── core/
│   ├── models/task.model.ts         # Task/query types + pure isOverdue / summarise helpers
│   └── services/
│       ├── task-api.service.ts      # the ONLY place HttpClient is injected; builds queries
│       ├── task-store.service.ts    # signals + RxJS request pipeline: single source of truth
│       └── notification.service.ts  # thin wrapper over PrimeNG MessageService
├── features/tasks/
│   ├── task-list/                   # lazy p-table, paginator, sort, filters, stats
│   ├── task-form/                   # p-drawer + Reactive Form
│   └── not-found/
└── shared/pipes/is-overdue.pipe.ts
```

Two boundaries are enforced throughout:

- **No component injects `HttpClient`** — only `TaskApiService` does.
- **No component injects PrimeNG's `MessageService`** — only `NotificationService` does.

The second exists *because* a UI library is in the mix: it keeps the toast library an
implementation detail of one file, and it means tests stub our own two-method service
rather than PrimeNG internals.

### The decision worth calling out

`p-table` ships its own client-side filter, sort and pagination. **They are deliberately
not used.** The table runs in `[lazy]="true"` mode, which turns it into a pure renderer:
it displays the rows it is handed and reports paging/sorting *intent* through
`(onLazyLoad)`. Every query is issued by the store.

That keeps one query object as the single source of truth for what is on screen:

```ts
readonly query = computed<TaskQuery>(() => ({
  ...this._filter(), sort: this._sort(), page: this._page(), pageSize: this._pageSize(),
}));
```

Had paging or filtering lived in the table's internal state, the UI would look identical
but the store would no longer describe what the user is looking at, deep-linking or
persisting a query would be impossible, and none of it would be testable without a
fixture. As written, every one of those behaviours is asserted against the query the
store issues.

### Icons

Material Symbols is a **ligature** font: the glyph is selected by the element's text
content (`<span class="material-symbols-outlined">add</span>`), not by a CSS class. That is
incompatible with PrimeNG's `icon="..."` inputs, which only ever set classes — passing an
icon name there renders an empty box.

So icons are projected into the `#icon` templates PrimeNG exposes on `p-button`,
`p-inputicon` and `p-confirmdialog`, via a one-line `app-icon` component. Keeping the
markup in one component means the icon set is swappable from a single file, and a test
asserts the rendered glyphs are non-empty text rather than bare classes — the failure mode
this design exists to avoid.

### Two UI libraries

PrimeNG supplies every component the app currently renders. Angular Material is also
installed and themed (M3, azure/blue, Roboto).

They are kept from colliding by giving page chrome a single owner: `html`/`body`
background, colour and font come from PrimeNG's surface tokens in one rule, while
Material's `mat.theme()` mixin only emits the `--mat-sys-*` custom properties its own
components read. Both are configured light-only — Material via `color-scheme`, PrimeNG via
the `darkModeSelector` opt-out in `app.config.ts` — so neither follows the OS setting and
disagrees with the other.

The honest trade-off: shipping two component libraries costs roughly 87 kB of CSS for a
UI that presently uses one of them. It is justified only if Material components are
actually going to be used; otherwise removing `@angular/material` is the cheaper call.

### Signals for state, RxJS for the request

Query state is signals; the pipeline that reacts to it is RxJS:

```ts
merge(query$, this.reload$.pipe(map(() => this.query())))
  .pipe(switchMap((query) => this.fetchPage(query)))
```

`switchMap` is the load-bearing choice. With server-side search, a slow request for `"re"`
can otherwise resolve *after* a fast one for `"renew"` and overwrite the results with
stale rows. `switchMap` abandons the superseded request instead. `distinctUntilChanged`
on the query means an interaction that does not actually change it — the paginator
re-emitting the current page — costs nothing.

---

## README questions

### 1. Why this state-management approach?

A **service-based signal store**. Signals give derived state as a first-class primitive:
the whole server query is one `computed()` over the filter, sort and page signals, so
there is no separate "current query" to keep in sync with the controls that set it — and
`first` (the paginator's row offset) derives from page and page size rather than being
stored twice. Writes go through `.set()` / `.update()` with fresh references, which is
what makes `OnPush` and zoneless change detection correct by construction.

Dashboard statistics are the one thing *not* derived on the client, and deliberately so:
with server-side paging the client no longer holds the rows needed to count them. See
question 5.

RxJS is still used where it is strongest: the request pipeline (`switchMap` for
cancellation, `merge` for retry), error handling, and `debounceTime` on search input. So
"RxJS **or** Signals" is answered as *both* — RxJS for event streams over time, signals
for synchronous derived state.

NgRx was considered and rejected: actions, reducers, effects and selectors for a single
entity list is ceremony this scope does not repay.

### 2. How is data passed between the API, state layer, and components?

```
Component → TaskStoreService (signals) → TaskApiService (HttpClient) → json-server
         ← readonly signals ←           ← typed Observable<Task> ←
```

Components read `store.tasks()`, `store.total()`, `store.stats()`, `store.loading()` and
`store.error()` — all exposed via `asReadonly()`, so nothing outside the store can write to
them. Interactions write query state (`store.setFilter()`, `store.setSort()`,
`store.setPage()`); the resulting fetch is the pipeline's job, not the caller's.

Mutations are method calls (`store.create(draft)`) returning an Observable the component
subscribes to only to know when to close the drawer. Because paging is server-side, a
successful mutation cannot patch the local array and stay correct — a new task may belong
on another page, and every row after a delete shifts — so the store re-reads the current
page and the stats instead. Subscriptions are torn down with
`takeUntilDestroyed(destroyRef)`.

Errors are translated once, at the API boundary, into a typed `TaskApiError` carrying a
message that is already safe to display — so neither the store nor any component ever
inspects an HTTP status code.

### 3. Trade-offs made because of the time limit

- **No optimistic updates.** Every mutation waits for the server: simpler and always
  consistent, at the cost of perceived latency. Optimistic writes need a rollback path,
  which is more error plumbing than the budget allowed.
- **Stats cost a full-collection read.** `getStats()` fetches every task and reduces it in
  the API layer, standing in for a `GET /tasks/stats` endpoint json-server does not have.
  It is deliberately in the API layer, not the store, so the store never holds more than
  one page — swapping in a real aggregate endpoint changes one method. At real scale the
  full read is exactly the wrong thing to do, which is why it is called out here.
- **Status and priority sort alphabetically.** The mock collates them as strings, so
  `priority` orders high → low → medium rather than by severity. A real backend would sort
  on an ordinal column; adding a rank field to the model would have meant deviating from
  the `Task` interface the brief specifies. Sorting those two columns is still genuinely
  server-side — only the collation is naive.
- **Query state is not in the URL.** Filters, sort and page live in the store, so they
  survive navigation to the form drawer and back but not a page reload or a shared link.
  Syncing the query to query parameters is the natural next step.
- **Create/edit opens in a drawer instead of routing to a full page.** Keeps list context
  visible and costs less code, but means all three task routes render the same component.
  A separate routed form component is equally defensible.
- **No unsaved-changes guard.** Navigating away from an open drawer discards input
  silently.
- **The initial-bundle budget was raised from 500 kB to 750 kB.** PrimeNG's baseline plus
  the Aura theme exceeds the default. The task feature *is* lazy-loaded, so this is library
  weight in the shell, not application code.
- **Two UI libraries are installed.** PrimeNG renders everything today; Angular Material is
  themed and ready but unused, which is dead weight in the bundle until it earns its place.
- **Styling is deliberately minimal** — the brief says visual polish should not come before
  architecture and correctness.

### 4. What I would improve before production

- Optimistic updates with rollback on failure.
- A real `GET /tasks/stats` aggregate endpoint, replacing the full-collection read.
- Ordinal sorting for status and priority.
- Query state mirrored into the URL so a filtered view is shareable and reload-safe.
- A route guard for navigating away from a dirty form.
- An HTTP interceptor for retry/backoff and correlation IDs, instead of per-call
  `catchError`.
- Real environment configuration for `API_BASE_URL` rather than a hardcoded provider.
- E2E coverage (Playwright) for the create → edit → delete path.
- Accessibility audit: the current pass covers labels, `aria-invalid`, `role="alert"` and a
  live region for loading, but it has not been tested with a screen reader.

### 5. How would you support thousands of tasks efficiently?

**This is implemented, not hypothetical.** Filtering a full in-memory array is fine at
hundreds of rows, wasteful at thousands, and impossible at hundreds of thousands — the
payload alone stops being reasonable. So:

1. **Filtering, sorting and pagination all run on the server.** `p-table` is in `lazy`
   mode; the store holds one page plus a total count, never the collection. Growing the
   dataset by three orders of magnitude does not change what the client holds.
2. **Search goes to the API**, which is why the `debounceTime(300)` on the input is
   load-bearing rather than cosmetic, and why the request pipeline uses `switchMap` — a
   stale response must never overwrite a newer one.
3. **Stats are aggregated outside the store.** The dashboard needs four aggregates over
   the whole dataset, which a paginated client cannot derive. Today the mock reduces the
   full collection in the API layer; in production that becomes `GET /tasks/stats` and a
   `GROUP BY`, with the client unchanged.
4. **Unchanged queries cost nothing** — `distinctUntilChanged` on the query object means
   re-emitting identical state issues no request.
5. Row identity is stable via `dataKey="id"`, so re-sorts do not re-create rows.

Still outstanding at that scale: a keyset (cursor) pagination scheme rather than
`_page`/`_per_page`, which degrades on deep offsets, and an index on every sortable column.

---

## Requirements checklist

| # | Requirement | Status |
|---|---|---|
| 1 | Task list: view, search by title, filter by status, filter by priority, identify overdue, empty state | ✅ |
| 2 | Reusable Reactive Form for create **and** edit, all five validators, clear messages | ✅ |
| 3 | Delete with confirmation dialog | ✅ PrimeNG `ConfirmDialog` |
| 4 | Dashboard summary (total / completed / in-progress / overdue) that updates with the data | ✅ server-aggregated, refetched after every mutation |
| 5 | Routing: `/tasks`, `/tasks/new`, `/tasks/:id/edit`, default redirect, not-found page | ✅ |
| 6 | Single source of truth, immutable updates, UI/logic separation, derived state, loading + error handling | ✅ |
| 7 | Mock API with get / create / update / delete; components never call `HttpClient` | ✅ json-server |
| 8 | Loading indicator, user-friendly errors, success feedback | ✅ skeletons, inline error + retry, toasts |
| 9 | Service test, component test, form validation test, API error test | ✅ 52 tests |

**Optional features completed:** server-side pagination, debounced search (300 ms), route
lazy loading, confirmation dialog, responsive layout, basic accessibility (labels,
`aria-invalid`, `aria-label`, `role="alert"`, live region). Sorting is also server-side, driven from
the sortable column headers.

**Not attempted:** optimistic updates, drag-and-drop status updates, end-to-end tests.

### Known gaps

- No unsaved-changes guard on the form drawer.
- Status and priority sort alphabetically, not by workflow or severity (see trade-off 2).
- Query state is not reflected in the URL, so a filtered view is not shareable.
- Deep-linking to `/tasks/:id/edit` for a row outside the loaded page issues a `GET
  /tasks/:id`; a genuinely missing id shows an inline message.

---

## Candidate declaration

> **AI coding assistants were used to build this project.** The build plan and the
> architectural decisions in `assesment.md` — the signal-store design, the decision not to
> use `p-table`'s built-in filtering, the component boundaries, the `NotificationService`
> wrapper rule, and what each of the four required tests must prove — were authored first,
> and the implementation was then written with Claude Code following that plan.
>
> Deviations from the plan were forced by the toolchain and are documented above: PrimeNG
> 22 with `@primeuix/themes` rather than the planned v19 with `@primeng/themes`, the
> renamed `DrawerPosition` values, no `provideAnimationsAsync()` (PrimeNG 22 dropped the
> `@angular/animations` peer dependency), `p-sorticon` rather than `p-sortIcon`, and
> Vitest rather than Karma/Jasmine. Material Symbols replaces PrimeIcons throughout,
> projected through PrimeNG's `#icon` templates because it is a ligature font.
>
> I am prepared to explain and modify any part of this code in the technical discussion.

*Edit this declaration so it accurately reflects your own process before submitting.*
