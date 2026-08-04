import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ConfirmationService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { TableLazyLoadEvent, TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import {
  Observable,
  Subject,
  combineLatest,
  debounceTime,
  distinctUntilChanged,
  map,
  of,
  startWith,
  switchMap,
} from 'rxjs';

import {
  PAGE_SIZE_OPTIONS,
  PRIORITY_OPTIONS,
  STATUS_OPTIONS,
  SortDirection,
  Task,
  TaskDraft,
  TaskPriority,
  TaskSortField,
  TaskStatus,
} from '../../../core/models/task.model';
import { TaskStoreService } from '../../../core/services/task-store.service';
import { IsOverduePipe } from '../../../shared/pipes/is-overdue.pipe';
import { IconComponent } from '../../../shared/ui/icon.component';
import { TaskFormComponent } from '../task-form/task-form.component';

type FormMode = 'list' | 'create' | 'edit';

type EditTarget =
  | { state: 'closed' }
  | { state: 'create' }
  | { state: 'loading' }
  | { state: 'found'; task: Task }
  | { state: 'missing' };

@Component({
  selector: 'app-task-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    FormsModule,
    TableModule,
    TagModule,
    SelectModule,
    InputTextModule,
    IconFieldModule,
    InputIconModule,
    ButtonModule,
    SkeletonModule,
    ConfirmDialogModule,
    MessageModule,
    IsOverduePipe,
    IconComponent,
    TaskFormComponent,
  ],
  providers: [ConfirmationService],
  templateUrl: './task-list.component.html',
  styleUrl: './task-list.component.scss',
})
export class TaskListComponent {
  private readonly store = inject(TaskStoreService);
  private readonly confirmation = inject(ConfirmationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  private readonly searchInput = new Subject<string>();

  protected readonly skeletonRows = Array.from({ length: 4 });
  protected readonly statusOptions = STATUS_OPTIONS;
  protected readonly priorityOptions = PRIORITY_OPTIONS;
  protected readonly pageSizeOptions = PAGE_SIZE_OPTIONS;

  protected readonly tasks = this.store.tasks;
  protected readonly stats = this.store.stats;
  protected readonly loading = this.store.loading;
  protected readonly saving = this.store.saving;
  protected readonly error = this.store.error;
  protected readonly filter = this.store.filter;
  protected readonly sort = this.store.sort;
  protected readonly total = this.store.total;
  protected readonly pageSize = this.store.pageSize;
  protected readonly first = this.store.first;
  protected readonly hasActiveFilter = this.store.hasActiveFilter;

  protected readonly sortOrder = computed(() => (this.sort().direction === 'asc' ? 1 : -1));

  private readonly editTarget = toSignal(this.watchEditTarget(), {
    initialValue: { state: 'closed' } as EditTarget,
  });

  protected readonly drawerOpen = computed(() => this.editTarget().state !== 'closed');
  protected readonly editTargetMissing = computed(() => this.editTarget().state === 'missing');
  protected readonly editingTask = computed<Task | null>(() => {
    const target = this.editTarget();
    return target.state === 'found' ? target.task : null;
  });

  constructor() {
    this.searchInput
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((search) => this.store.setFilter({ search }));
  }

  private watchEditTarget(): Observable<EditTarget> {
    return combineLatest([this.route.data, this.route.paramMap]).pipe(
      switchMap(([data, params]): Observable<EditTarget> => {
        const mode = (data['mode'] ?? 'list') as FormMode;
        if (mode === 'list') {
          return of<EditTarget>({ state: 'closed' });
        }
        if (mode === 'create') {
          return of<EditTarget>({ state: 'create' });
        }
        const id = params.get('id');
        if (!id) {
          return of<EditTarget>({ state: 'missing' });
        }
        return this.store.getTask(id).pipe(
          map((task): EditTarget => (task ? { state: 'found', task } : { state: 'missing' })),
          startWith<EditTarget>({ state: 'loading' }),
        );
      }),
    );
  }

  protected onSearch(value: string): void {
    this.searchInput.next(value);
  }

  protected onStatusFilter(status: TaskStatus | null): void {
    this.store.setFilter({ status });
  }

  protected onPriorityFilter(priority: TaskPriority | null): void {
    this.store.setFilter({ priority });
  }

  protected onLazyLoad(event: TableLazyLoadEvent): void {
    const pageSize = event.rows ?? this.pageSize();
    const field = (Array.isArray(event.sortField) ? event.sortField[0] : event.sortField) as
      TaskSortField | undefined;
    const direction: SortDirection = event.sortOrder === -1 ? 'desc' : 'asc';
    const current = this.sort();

    if (field && (field !== current.field || direction !== current.direction)) {
      this.store.setSort({ field, direction });
      return;
    }
    this.store.setPage(Math.floor((event.first ?? 0) / pageSize) + 1, pageSize);
  }

  protected clearFilters(): void {
    this.store.resetFilter();
  }

  protected retry(): void {
    this.store.reload();
  }

  protected openCreate(): void {
    void this.router.navigate(['/tasks/new']);
  }

  protected openEdit(task: Task): void {
    void this.router.navigate(['/tasks', task.id, 'edit']);
  }

  protected closeDrawer(): void {
    void this.router.navigate(['/tasks']);
  }

  protected onSave(draft: TaskDraft): void {
    const editing = this.editingTask();
    const request$ = editing ? this.store.update(editing.id, draft) : this.store.create(draft);

    request$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => this.closeDrawer(),
      error: () => undefined,
    });
  }

  protected confirmDelete(task: Task): void {
    this.confirmation.confirm({
      header: 'Delete task',
      message: `Delete “${task.title}”? This cannot be undone.`,
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger',
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: () => {
        this.store
          .remove(task.id)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({ error: () => undefined });
      },
    });
  }

  protected statusSeverity(status: TaskStatus): 'success' | 'warn' | 'secondary' {
    switch (status) {
      case 'completed':
        return 'success';
      case 'in-progress':
        return 'warn';
      case 'todo':
        return 'secondary';
    }
  }

  protected prioritySeverity(priority: TaskPriority): 'danger' | 'warn' | 'info' {
    switch (priority) {
      case 'high':
        return 'danger';
      case 'medium':
        return 'warn';
      case 'low':
        return 'info';
    }
  }

  protected statusLabel(status: TaskStatus): string {
    return STATUS_OPTIONS.find((option) => option.value === status)?.label ?? status;
  }

  protected priorityLabel(priority: TaskPriority): string {
    return PRIORITY_OPTIONS.find((option) => option.value === priority)?.label ?? priority;
  }
}
