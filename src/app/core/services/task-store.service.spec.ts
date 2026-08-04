import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';

import { Task, TaskDraft, TaskPage, TaskQuery, TaskStats } from '../models/task.model';
import { NotificationService } from './notification.service';
import { TaskApiError, TaskApiService } from './task-api.service';
import { TaskStoreService } from './task-store.service';

const ALL_TASKS: Task[] = [
  { id: '1', title: 'Alpha', status: 'todo', priority: 'high', dueDate: '2026-01-10' },
  { id: '2', title: 'Bravo', status: 'completed', priority: 'low', dueDate: '2026-01-05' },
  { id: '3', title: 'Charlie', status: 'in-progress', priority: 'medium', dueDate: '2099-01-01' },
  { id: '4', title: 'Delta', status: 'todo', priority: 'low', dueDate: '2099-02-01' },
  { id: '5', title: 'Echo', status: 'todo', priority: 'high', dueDate: '2099-03-01' },
  { id: '6', title: 'Foxtrot', status: 'completed', priority: 'medium', dueDate: '2099-04-01' },
];

const STATS: TaskStats = { total: 6, completed: 2, inProgress: 1, overdue: 1 };

class FakeTaskApiService {
  readonly queries: TaskQuery[] = [];
  statsCalls = 0;

  getTasks(query: TaskQuery): Observable<TaskPage> {
    this.queries.push(query);

    let rows = [...ALL_TASKS];
    if (query.search) {
      const needle = query.search.toLowerCase();
      rows = rows.filter((task) => task.title.toLowerCase().includes(needle));
    }
    if (query.status) {
      rows = rows.filter((task) => task.status === query.status);
    }
    if (query.priority) {
      rows = rows.filter((task) => task.priority === query.priority);
    }
    rows.sort((a, b) => {
      const order = String(a[query.sort.field]).localeCompare(String(b[query.sort.field]));
      return query.sort.direction === 'desc' ? -order : order;
    });

    const start = (query.page - 1) * query.pageSize;
    return of({ items: rows.slice(start, start + query.pageSize), total: rows.length });
  }

  getTask(id: string): Observable<Task> {
    const found = ALL_TASKS.find((task) => task.id === id);
    return found ? of(found) : throwError(() => new TaskApiError('gone', 404));
  }

  getStats(): Observable<TaskStats> {
    this.statsCalls += 1;
    return of(STATS);
  }

  createTask(draft: TaskDraft): Observable<Task> {
    return of({ ...draft, id: 'generated' });
  }
  updateTask(id: string, draft: TaskDraft): Observable<Task> {
    return of({ ...draft, id });
  }
  deleteTask(): Observable<void> {
    return of(undefined);
  }
}

class FakeNotificationService {
  readonly successes: string[] = [];
  readonly errors: string[] = [];
  success(detail: string): void {
    this.successes.push(detail);
  }
  error(detail: string): void {
    this.errors.push(detail);
  }
}

describe('TaskStoreService', () => {
  let store: TaskStoreService;
  let api: FakeTaskApiService;
  let notify: FakeNotificationService;

  const draft: TaskDraft = {
    title: 'New task',
    status: 'todo',
    priority: 'medium',
    dueDate: '2099-06-01',
  };

  const lastQuery = () => api.queries[api.queries.length - 1];
  const ids = () => store.tasks().map((task) => task.id);

  const flush = () => TestBed.tick();

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        TaskStoreService,
        { provide: TaskApiService, useClass: FakeTaskApiService },
        { provide: NotificationService, useClass: FakeNotificationService },
      ],
    });
    store = TestBed.inject(TaskStoreService);
    api = TestBed.inject(TaskApiService) as unknown as FakeTaskApiService;
    notify = TestBed.inject(NotificationService) as unknown as FakeNotificationService;
    flush();
  });

  it('loads the first page on construction and exposes the total, not the page size', () => {
    expect(api.queries).toHaveLength(1);
    expect(lastQuery()).toMatchObject({ page: 1, pageSize: 5 });
    expect(store.tasks()).toHaveLength(5);
    expect(store.total()).toBe(6);
    expect(store.loading()).toBe(false);
  });

  it('takes dashboard stats from the server rather than the loaded page', () => {
    expect(store.tasks()).toHaveLength(5);
    expect(store.stats()).toEqual(STATS);
    expect(api.statsCalls).toBe(1);
  });

  it('requests the next page without refetching stats', () => {
    store.setPage(2, 5);
    flush();

    expect(lastQuery()).toMatchObject({ page: 2, pageSize: 5 });
    expect(ids()).toEqual(['6']);
    expect(store.first()).toBe(5);
    expect(api.statsCalls).toBe(1);
  });

  it('sends filters to the server and resets to page 1', () => {
    store.setPage(2, 5);
    flush();
    store.setFilter({ status: 'todo' });
    flush();

    expect(lastQuery()).toMatchObject({ page: 1, status: 'todo' });
    expect(ids()).toEqual(['1', '4', '5']);
    expect(store.total()).toBe(3);
    expect(store.hasActiveFilter()).toBe(true);
  });

  it('sends search to the server as part of the query', () => {
    store.setFilter({ search: 'char' });
    flush();

    expect(lastQuery()).toMatchObject({ search: 'char', page: 1 });
    expect(ids()).toEqual(['3']);
  });

  it('sends sort field and direction to the server and resets to page 1', () => {
    store.setPage(2, 5);
    flush();
    store.setSort({ field: 'title', direction: 'desc' });
    flush();

    expect(lastQuery()).toMatchObject({ page: 1, sort: { field: 'title', direction: 'desc' } });
    expect(ids()).toEqual(['6', '5', '4', '3', '2']);
  });

  it('does not re-issue a request when the query has not actually changed', () => {
    const before = api.queries.length;

    store.setPage(1, 5);
    flush();

    expect(api.queries).toHaveLength(before);
  });

  it('replaces the array reference on every load rather than mutating in place', () => {
    const before = store.tasks();

    store.setPage(2, 5);
    flush();

    expect(store.tasks()).not.toBe(before);
    expect(before.map((task) => task.id)).toEqual(['2', '1', '3', '4', '5']);
  });

  it('refetches the current page and the stats after a create', () => {
    const queriesBefore = api.queries.length;

    store.create(draft).subscribe();
    flush();

    expect(api.queries.length).toBe(queriesBefore + 1);
    expect(api.statsCalls).toBe(2);
    expect(notify.successes).toContain('Task created.');
    expect(store.saving()).toBe(false);
  });

  it('refetches after an update', () => {
    const queriesBefore = api.queries.length;

    store.update('1', { ...draft, title: 'Renamed' }).subscribe();
    flush();

    expect(api.queries.length).toBe(queriesBefore + 1);
    expect(api.statsCalls).toBe(2);
    expect(notify.successes).toContain('Task updated.');
  });

  it('steps back a page when the last row on a trailing page is deleted', () => {
    store.setPage(2, 5);
    flush();
    expect(store.tasks()).toHaveLength(1);

    store.remove('6').subscribe();
    flush();

    expect(store.page()).toBe(1);
    expect(lastQuery()).toMatchObject({ page: 1 });
  });

  it('resolves an edit target from the loaded page without hitting the API', () => {
    let resolved: Task | null = null;
    store.getTask('1').subscribe((task) => (resolved = resolved ?? task));

    expect(resolved).toMatchObject({ id: '1', title: 'Alpha' });
  });

  it('falls back to fetching by id for a task outside the loaded page', () => {
    const spy = vi.spyOn(api, 'getTask');
    let resolved: Task | null = null;

    store.getTask('6').subscribe((task) => (resolved = task));

    expect(spy).toHaveBeenCalledWith('6');
    expect(resolved).toMatchObject({ id: '6' });
  });

  it('resolves to null when the id does not exist', () => {
    let resolved: Task | null | undefined;
    store.getTask('nope').subscribe((task) => (resolved = task));

    expect(resolved).toBeNull();
  });

  it('sets the error signal and clears loading when a page request fails', () => {
    vi.spyOn(api, 'getTasks').mockReturnValue(
      throwError(() => new TaskApiError('Could not load tasks — the server had a problem.', 500)),
    );

    store.reload();
    flush();

    expect(store.error()).toBe('Could not load tasks — the server had a problem.');
    expect(store.loading()).toBe(false);
  });

  it('notifies the user and does not refetch when a create fails', () => {
    const queriesBefore = api.queries.length;
    vi.spyOn(api, 'createTask').mockReturnValue(
      throwError(() => new TaskApiError('Could not create the task. Please try again.', 400)),
    );

    store.create(draft).subscribe({ error: () => undefined });
    flush();

    expect(api.queries).toHaveLength(queriesBefore);
    expect(store.saving()).toBe(false);
    expect(notify.errors).toContain('Could not create the task. Please try again.');
  });
});
