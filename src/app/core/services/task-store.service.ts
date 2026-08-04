import { Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  Observable,
  Subject,
  defer,
  merge,
  of,
  catchError,
  distinctUntilChanged,
  map,
  startWith,
  switchMap,
  tap,
} from 'rxjs';

import {
  DEFAULT_PAGE_SIZE,
  DEFAULT_SORT,
  EMPTY_FILTER,
  EMPTY_STATS,
  Task,
  TaskDraft,
  TaskFilter,
  TaskPage,
  TaskQuery,
  TaskSort,
} from '../models/task.model';
import { NotificationService } from './notification.service';
import { TaskApiError, TaskApiService } from './task-api.service';

type LoadResult = { page: TaskPage; error: null } | { page: null; error: string };

@Injectable({ providedIn: 'root' })
export class TaskStoreService {
  private readonly api = inject(TaskApiService);
  private readonly notify = inject(NotificationService);

  private readonly _tasks = signal<Task[]>([]);
  private readonly _total = signal(0);
  private readonly _page = signal(1);
  private readonly _pageSize = signal(DEFAULT_PAGE_SIZE);
  private readonly _filter = signal<TaskFilter>(EMPTY_FILTER);
  private readonly _sort = signal<TaskSort>(DEFAULT_SORT);
  private readonly _stats = signal(EMPTY_STATS);
  private readonly _loading = signal(false);
  private readonly _saving = signal(false);
  private readonly _error = signal<string | null>(null);

  private readonly reload$ = new Subject<void>();
  private readonly reloadStats$ = new Subject<void>();

  readonly tasks = this._tasks.asReadonly();
  readonly total = this._total.asReadonly();
  readonly page = this._page.asReadonly();
  readonly pageSize = this._pageSize.asReadonly();
  readonly filter = this._filter.asReadonly();
  readonly sort = this._sort.asReadonly();
  readonly stats = this._stats.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly saving = this._saving.asReadonly();
  readonly error = this._error.asReadonly();

  readonly query = computed<TaskQuery>(() => ({
    ...this._filter(),
    sort: this._sort(),
    page: this._page(),
    pageSize: this._pageSize(),
  }));

  readonly first = computed(() => (this._page() - 1) * this._pageSize());

  readonly hasActiveFilter = computed(() => {
    const filter = this._filter();
    return filter.search !== '' || filter.status !== null || filter.priority !== null;
  });

  constructor() {
    const query$ = toObservable(this.query).pipe(distinctUntilChanged(sameQuery));

    merge(query$, this.reload$.pipe(map(() => this.query())))
      .pipe(
        tap(() => {
          this._loading.set(true);
          this._error.set(null);
        }),
        switchMap((query) => this.fetchPage(query)),
        takeUntilDestroyed(),
      )
      .subscribe((result) => {
        this._loading.set(false);
        if (result.error !== null) {
          this._error.set(result.error);
          return;
        }
        this._tasks.set(result.page.items);
        this._total.set(result.page.total);
      });

    this.reloadStats$
      .pipe(
        startWith(undefined),
        switchMap(() => this.api.getStats().pipe(catchError(() => of(null)))),
        takeUntilDestroyed(),
      )
      .subscribe((stats) => {
        if (stats) {
          this._stats.set(stats);
        }
      });
  }

  reload(): void {
    this.reload$.next();
    this.reloadStats$.next();
  }

  setFilter(patch: Partial<TaskFilter>): void {
    this._filter.update((current) => ({ ...current, ...patch }));
    this._page.set(1);
  }

  resetFilter(): void {
    this._filter.set(EMPTY_FILTER);
    this._page.set(1);
  }

  setSort(sort: TaskSort): void {
    this._sort.set(sort);
    this._page.set(1);
  }

  setPage(page: number, pageSize: number): void {
    this._page.set(Math.max(1, page));
    this._pageSize.set(pageSize);
  }

  getTask(id: string): Observable<Task | null> {
    return defer(() => {
      const cached = this._tasks().find((task) => task.id === id);
      return cached ? of(cached) : this.api.getTask(id).pipe(catchError(() => of(null)));
    });
  }

  create(draft: TaskDraft): Observable<Task> {
    this._saving.set(true);
    return this.api.createTask(draft).pipe(
      tap({
        next: () => {
          this.notify.success('Task created.');
          this.afterMutation();
        },
        error: (error: TaskApiError) => this.notify.error(error.userMessage),
        finalize: () => this._saving.set(false),
      }),
    );
  }

  update(id: string, draft: TaskDraft): Observable<Task> {
    this._saving.set(true);
    return this.api.updateTask(id, draft).pipe(
      tap({
        next: () => {
          this.notify.success('Task updated.');
          this.afterMutation();
        },
        error: (error: TaskApiError) => this.notify.error(error.userMessage),
        finalize: () => this._saving.set(false),
      }),
    );
  }

  remove(id: string): Observable<void> {
    return this.api.deleteTask(id).pipe(
      tap({
        next: () => {
          this.notify.success('Task deleted.');
          if (this._tasks().length === 1 && this._page() > 1) {
            this._page.update((page) => page - 1);
            this.reloadStats$.next();
          } else {
            this.afterMutation();
          }
        },
        error: (error: TaskApiError) => this.notify.error(error.userMessage),
      }),
    );
  }

  private afterMutation(): void {
    this.reload$.next();
    this.reloadStats$.next();
  }

  private fetchPage(query: TaskQuery): Observable<LoadResult> {
    return this.api.getTasks(query).pipe(
      map((page): LoadResult => ({ page, error: null })),
      catchError((error: TaskApiError) => of<LoadResult>({ page: null, error: error.userMessage })),
    );
  }
}

function sameQuery(a: TaskQuery, b: TaskQuery): boolean {
  return (
    a.page === b.page &&
    a.pageSize === b.pageSize &&
    a.search === b.search &&
    a.status === b.status &&
    a.priority === b.priority &&
    a.sort.field === b.sort.field &&
    a.sort.direction === b.sort.direction
  );
}
