import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';

import { Task, TaskDraft, TaskPage, TaskQuery, TaskStats } from '../../../core/models/task.model';
import { NotificationService } from '../../../core/services/notification.service';
import { TaskApiError, TaskApiService } from '../../../core/services/task-api.service';
import { TaskStoreService } from '../../../core/services/task-store.service';
import { TaskListComponent } from './task-list.component';

const TODAY = new Date(2026, 5, 15);

const ALL_TASKS: Task[] = [
  {
    id: '1',
    title: 'Overdue invoice chase',
    status: 'todo',
    priority: 'high',
    dueDate: '2026-06-01',
  },
  {
    id: '2',
    title: 'Quarterly report',
    status: 'in-progress',
    priority: 'medium',
    dueDate: '2026-07-20',
  },
  {
    id: '3',
    title: 'Archive old tickets',
    status: 'completed',
    priority: 'low',
    dueDate: '2026-05-01',
  },
  { id: '4', title: 'Renew certificates', status: 'todo', priority: 'high', dueDate: '2026-08-01' },
  { id: '5', title: 'Plan offsite', status: 'todo', priority: 'low', dueDate: '2026-09-01' },
  {
    id: '6',
    title: 'Update dependencies',
    status: 'completed',
    priority: 'medium',
    dueDate: '2026-10-01',
  },
];

const STATS: TaskStats = { total: 6, completed: 2, inProgress: 1, overdue: 1 };

class FakeTaskApiService {
  readonly queries: TaskQuery[] = [];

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
    return of(STATS);
  }
  createTask(draft: TaskDraft): Observable<Task> {
    return of({ ...draft, id: 'new' });
  }
  updateTask(id: string, draft: TaskDraft): Observable<Task> {
    return of({ ...draft, id });
  }
  deleteTask(): Observable<void> {
    return of(undefined);
  }
}

class FakeNotificationService {
  success(): void {}
  error(): void {}
}

describe('TaskListComponent', () => {
  let fixture: ComponentFixture<TaskListComponent>;
  let store: TaskStoreService;
  let api: FakeTaskApiService;

  const rows = () => fixture.nativeElement.querySelectorAll('[data-testid="task-row"]');
  const titles = () =>
    Array.from(fixture.nativeElement.querySelectorAll('[data-testid="task-row"] .task-title')).map(
      (el) => (el as HTMLElement).textContent?.trim(),
    );
  const lastQuery = () => api.queries[api.queries.length - 1];

  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(TODAY);

    await TestBed.configureTestingModule({
      imports: [TaskListComponent],
      providers: [
        provideRouter([]),
        { provide: TaskApiService, useClass: FakeTaskApiService },
        { provide: NotificationService, useClass: FakeNotificationService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TaskListComponent);
    store = TestBed.inject(TaskStoreService);
    api = TestBed.inject(TaskApiService) as unknown as FakeTaskApiService;
    await settle();
  });

  afterEach(() => vi.useRealTimers());

  it('renders one row per task on the first page, not the whole collection', () => {
    expect(rows()).toHaveLength(5);
    expect(store.total()).toBe(6);
  });

  it('flags exactly the overdue task, excluding the completed past-due one', () => {
    const badges = fixture.nativeElement.querySelectorAll('[data-testid="overdue-badge"]');

    expect(badges).toHaveLength(1);
    const overdueRow = badges[0].closest('[data-testid="task-row"]') as HTMLElement;
    expect(overdueRow.textContent).toContain('Overdue invoice chase');
  });

  it('shows server-side stats in the summary, covering rows beyond the current page', () => {
    const overdue = fixture.nativeElement.querySelector('.stat--overdue') as HTMLElement;
    expect(overdue.textContent).toContain('1');

    const total = fixture.nativeElement.querySelector('.stat .stat-value') as HTMLElement;
    expect(total.textContent?.trim()).toBe('6');
  });

  it('renders a paginator reflecting the server total', () => {
    const paginator = fixture.nativeElement.querySelector('.p-paginator');
    expect(paginator).toBeTruthy();
    expect(paginator.textContent).toContain('6');
  });

  it('asks the server for the next page when the paginator moves', async () => {
    store.setPage(2, 5);
    await settle();

    expect(lastQuery()).toMatchObject({ page: 2, pageSize: 5 });
    expect(rows()).toHaveLength(1);
  });

  it('sends a status filter to the server and resets to page 1', async () => {
    store.setPage(2, 5);
    await settle();

    store.setFilter({ status: 'completed' });
    await settle();

    expect(lastQuery()).toMatchObject({ status: 'completed', page: 1 });
    expect(titles()).toEqual(['Archive old tickets', 'Update dependencies']);
  });

  it('sends a priority filter to the server', async () => {
    store.setFilter({ priority: 'high' });
    await settle();

    expect(lastQuery()).toMatchObject({ priority: 'high' });
    expect(titles()).toEqual(['Overdue invoice chase', 'Renew certificates']);
  });

  it('debounces search input before it reaches the server', async () => {
    const input = fixture.nativeElement.querySelector('input[type="search"]') as HTMLInputElement;
    const before = api.queries.length;

    input.value = 'report';
    input.dispatchEvent(new Event('input'));

    expect(api.queries).toHaveLength(before);

    await vi.advanceTimersByTimeAsync(350);
    await settle();

    expect(lastQuery()).toMatchObject({ search: 'report' });
    expect(titles()).toEqual(['Quarterly report']);
  });

  it('sends sort field and direction to the server when a column header is clicked', async () => {
    const titleHeader = fixture.nativeElement.querySelector(
      'th[pSortableColumn="title"]',
    ) as HTMLElement;
    expect(titleHeader).toBeTruthy();

    titleHeader.click();
    await settle();

    expect(lastQuery().sort).toEqual({ field: 'title', direction: 'asc' });
    expect(titles()[0]).toBe('Archive old tickets');
  });

  it('reverses direction when the same column header is clicked twice', async () => {
    const titleHeader = fixture.nativeElement.querySelector(
      'th[pSortableColumn="title"]',
    ) as HTMLElement;

    titleHeader.click();
    await settle();
    titleHeader.click();
    await settle();

    expect(lastQuery().sort).toEqual({ field: 'title', direction: 'desc' });
    expect(titles()[0]).toBe('Update dependencies');
  });

  it('keeps the table header in sync with the store sort state', async () => {
    store.setSort({ field: 'title', direction: 'desc' });
    await settle();

    const header = fixture.nativeElement.querySelector(
      'th[pSortableColumn="title"]',
    ) as HTMLElement;
    expect(header.getAttribute('aria-sort')).toBe('descending');
    expect(lastQuery().sort).toEqual({ field: 'title', direction: 'desc' });
  });

  it('always renders the clear-filters button, disabled until a filter is applied', async () => {
    const clearButton = () =>
      Array.from(fixture.nativeElement.querySelectorAll('button')).find((button) =>
        (button as HTMLButtonElement).textContent?.includes('Clear filters'),
      ) as HTMLButtonElement | undefined;

    expect(clearButton()).toBeTruthy();
    expect(clearButton()!.disabled).toBe(true);

    store.setFilter({ status: 'completed' });
    await settle();

    expect(clearButton()!.disabled).toBe(false);

    clearButton()!.click();
    await settle();

    expect(store.hasActiveFilter()).toBe(false);
    expect(clearButton()!.disabled).toBe(true);
  });

  it('renders Material Symbols glyphs as ligature text, not as CSS classes', () => {
    const icons = Array.from(
      fixture.nativeElement.querySelectorAll('.material-symbols-outlined'),
    ).map((el) => (el as HTMLElement).textContent?.trim());

    expect(icons.length).toBeGreaterThan(0);
    expect(icons).toContain('add');
    expect(icons).toContain('search');
    expect(icons.every((name) => !!name)).toBe(true);
  });

  it('shows a filter-aware empty state when nothing matches', async () => {
    store.setFilter({ search: 'nothing matches this' });
    await settle();

    expect(rows()).toHaveLength(0);
    const empty = fixture.nativeElement.querySelector('[data-testid="empty-state"]') as HTMLElement;
    expect(empty).toBeTruthy();
    expect(empty.textContent).toContain('No tasks match your filters');
  });

  it('renders an error state with a retry action when loading fails', async () => {
    vi.spyOn(api, 'getTasks').mockReturnValue(
      throwError(() => new TaskApiError('Could not load tasks — the server had a problem.', 500)),
    );

    store.reload();
    await settle();

    const alert = fixture.nativeElement.querySelector('[role="alert"]') as HTMLElement;
    expect(alert).toBeTruthy();
    expect(alert.textContent).toContain('the server had a problem');
    expect(rows()).toHaveLength(0);
  });
});
