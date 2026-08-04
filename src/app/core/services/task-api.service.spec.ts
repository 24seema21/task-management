import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { DEFAULT_SORT, Task, TaskPage, TaskQuery } from '../models/task.model';
import { NotificationService } from './notification.service';
import { API_BASE_URL, TaskApiError, TaskApiService } from './task-api.service';
import { TaskStoreService } from './task-store.service';

const BASE_URL = 'http://test-api';

const QUERY: TaskQuery = {
  page: 2,
  pageSize: 10,
  search: '',
  status: null,
  priority: null,
  sort: DEFAULT_SORT,
};

const ROW: Task = {
  id: '1',
  title: 'A',
  status: 'todo',
  priority: 'low',
  dueDate: '2099-01-01',
};

class FakeNotificationService {
  readonly errors: string[] = [];
  success(): void {}
  error(detail: string): void {
    this.errors.push(detail);
  }
}

describe('TaskApiService (query building)', () => {
  let api: TaskApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: BASE_URL },
        { provide: NotificationService, useClass: FakeNotificationService },
      ],
    });
    api = TestBed.inject(TaskApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('translates paging and sorting into json-server parameters', () => {
    api.getTasks(QUERY).subscribe();

    const request = http.expectOne((req) => req.url === `${BASE_URL}/tasks`);
    expect(request.request.params.get('_page')).toBe('2');
    expect(request.request.params.get('_per_page')).toBe('10');
    expect(request.request.params.get('_sort')).toBe('dueDate');
    request.flush({ data: [], items: 0, pages: 0 });
  });

  it('prefixes the sort field with `-` for descending order', () => {
    api.getTasks({ ...QUERY, sort: { field: 'title', direction: 'desc' } }).subscribe();

    const request = http.expectOne((req) => req.url === `${BASE_URL}/tasks`);
    expect(request.request.params.get('_sort')).toBe('-title');
    request.flush({ data: [], items: 0, pages: 0 });
  });

  it('sends search as the case-insensitive `title:contains` operator, trimmed', () => {
    api.getTasks({ ...QUERY, search: '  report  ' }).subscribe();

    const request = http.expectOne((req) => req.url === `${BASE_URL}/tasks`);
    expect(request.request.params.get('title:contains')).toBe('report');
    request.flush({ data: [], items: 0, pages: 0 });
  });

  it('omits filter parameters that are not set, rather than sending empty values', () => {
    api.getTasks(QUERY).subscribe();

    const request = http.expectOne((req) => req.url === `${BASE_URL}/tasks`);
    expect(request.request.params.has('title:contains')).toBe(false);
    expect(request.request.params.has('status')).toBe(false);
    expect(request.request.params.has('priority')).toBe(false);
    request.flush({ data: [], items: 0, pages: 0 });
  });

  it('sends status and priority filters when they are set', () => {
    api.getTasks({ ...QUERY, status: 'completed', priority: 'high' }).subscribe();

    const request = http.expectOne((req) => req.url === `${BASE_URL}/tasks`);
    expect(request.request.params.get('status')).toBe('completed');
    expect(request.request.params.get('priority')).toBe('high');
    request.flush({ data: [], items: 0, pages: 0 });
  });

  it("unwraps json-server's envelope into rows plus a total", () => {
    let page: TaskPage | undefined;
    api.getTasks(QUERY).subscribe((result) => (page = result));

    http
      .expectOne((req) => req.url === `${BASE_URL}/tasks`)
      .flush({ data: [ROW], items: 42, pages: 5 });

    expect(page).toEqual({ items: [ROW], total: 42 });
  });

  it('aggregates stats over the whole collection, not one page', () => {
    let stats: unknown;
    api.getStats().subscribe((result) => (stats = result));

    http.expectOne(`${BASE_URL}/tasks`).flush([
      { ...ROW, id: '1', status: 'completed', dueDate: '2020-01-01' },
      { ...ROW, id: '2', status: 'in-progress', dueDate: '2020-01-01' },
      { ...ROW, id: '3', status: 'todo', dueDate: '2099-01-01' },
    ]);

    expect(stats).toEqual({ total: 3, completed: 1, inProgress: 1, overdue: 1 });
  });
});

describe('TaskApiService (error handling)', () => {
  let api: TaskApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: BASE_URL },
        { provide: NotificationService, useClass: FakeNotificationService },
      ],
    });
    api = TestBed.inject(TaskApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('converts a 500 into a typed TaskApiError with a user-facing message', () => {
    let error: unknown;
    api.getTasks(QUERY).subscribe({ error: (err: unknown) => (error = err) });

    http
      .expectOne((req) => req.url === `${BASE_URL}/tasks`)
      .flush('boom', { status: 500, statusText: 'Internal Server Error' });

    expect(error).toBeInstanceOf(TaskApiError);
    const apiError = error as TaskApiError;
    expect(apiError.status).toBe(500);
    expect(apiError.userMessage).toBe('Could not load tasks — the server had a problem.');
    expect(apiError.userMessage).not.toContain('boom');
  });

  it('explains an unreachable server rather than leaking a status of 0', () => {
    let error: TaskApiError | undefined;
    api
      .createTask({ title: 'X', status: 'todo', priority: 'low', dueDate: '2099-01-01' })
      .subscribe({ error: (err: TaskApiError) => (error = err) });

    http
      .expectOne(`${BASE_URL}/tasks`)
      .error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });

    expect(error?.status).toBe(0);
    expect(error?.userMessage).toContain('the server is unreachable');
  });

  it('reports a deleted-out-from-under-you task on 404', () => {
    let error: TaskApiError | undefined;
    api.deleteTask('missing').subscribe({ error: (err: TaskApiError) => (error = err) });

    http
      .expectOne(`${BASE_URL}/tasks/missing`)
      .flush(null, { status: 404, statusText: 'Not Found' });

    expect(error?.userMessage).toBe('Could not delete the task — it no longer exists.');
  });
});

describe('TaskStoreService + TaskApiService (error propagation)', () => {
  let store: TaskStoreService;
  let http: HttpTestingController;
  let notify: FakeNotificationService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: BASE_URL },
        { provide: NotificationService, useClass: FakeNotificationService },
      ],
    });
    store = TestBed.inject(TaskStoreService);
    http = TestBed.inject(HttpTestingController);
    notify = TestBed.inject(NotificationService) as unknown as FakeNotificationService;
  });

  afterEach(() => http.verify());

  it('surfaces an API failure on the store error signal and stops loading', () => {
    TestBed.tick();
    expect(store.loading()).toBe(true);

    http
      .match((req) => req.url === `${BASE_URL}/tasks` && req.params.has('_page'))
      .forEach((req) => req.flush('nope', { status: 503, statusText: 'Unavailable' }));
    http
      .match((req) => req.url === `${BASE_URL}/tasks` && !req.params.has('_page'))
      .forEach((req) => req.flush([]));

    expect(store.loading()).toBe(false);
    expect(store.error()).toBe('Could not load tasks — the server had a problem.');
    expect(store.tasks()).toEqual([]);
  });

  it('toasts a failed delete and leaves the page untouched', () => {
    TestBed.tick();
    http
      .match((req) => req.url === `${BASE_URL}/tasks` && req.params.has('_page'))
      .forEach((req) => req.flush({ data: [ROW], items: 1, pages: 1 }));
    http
      .match((req) => req.url === `${BASE_URL}/tasks` && !req.params.has('_page'))
      .forEach((req) => req.flush([ROW]));

    store.remove('1').subscribe({ error: () => undefined });
    http.expectOne(`${BASE_URL}/tasks/1`).flush(null, { status: 500, statusText: 'Server Error' });

    expect(store.tasks()).toEqual([ROW]);
    expect(notify.errors).toContain('Could not delete the task — the server had a problem.');
  });
});
