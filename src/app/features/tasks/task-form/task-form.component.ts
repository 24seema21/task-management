import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  model,
  output,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { DrawerModule } from 'primeng/drawer';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';

import {
  PRIORITY_OPTIONS,
  STATUS_OPTIONS,
  Task,
  TaskDraft,
  TaskPriority,
  TaskStatus,
} from '../../../core/models/task.model';

@Component({
  selector: 'app-task-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    DrawerModule,
    InputTextModule,
    TextareaModule,
    SelectModule,
    DatePickerModule,
    ButtonModule,
    MessageModule,
  ],
  templateUrl: './task-form.component.html',
  styleUrl: './task-form.component.scss',
})
export class TaskFormComponent {
  private readonly fb = inject(FormBuilder);

  readonly visible = model<boolean>(false);
  readonly task = input<Task | null>(null);
  readonly saving = input<boolean>(false);

  readonly save = output<TaskDraft>();

  protected readonly statusOptions = STATUS_OPTIONS;
  protected readonly priorityOptions = PRIORITY_OPTIONS;

  protected readonly form = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.minLength(3)]],
    description: [''],
    status: ['todo' as TaskStatus, Validators.required],
    priority: ['medium' as TaskPriority, Validators.required],
    dueDate: this.fb.nonNullable.control<Date | null>(null, Validators.required),
  });

  protected readonly minDate = computed(() => {
    const today = startOfToday();
    const existing = this.task();
    if (!existing) {
      return today;
    }
    const due = new Date(existing.dueDate);
    return !Number.isNaN(due.getTime()) && due < today ? due : today;
  });

  constructor() {
    effect(() => {
      const task = this.task();
      if (this.visible()) {
        this.resetForm(task);
      }
    });
  }

  protected get isEditing(): boolean {
    return this.task() !== null;
  }

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { title, description, status, priority, dueDate } = this.form.getRawValue();
    this.save.emit({
      title: title.trim(),
      description: description.trim() || undefined,
      status,
      priority,
      dueDate: toIsoDate(dueDate as Date),
    });
  }

  protected close(): void {
    this.visible.set(false);
  }

  protected showError(control: 'title' | 'status' | 'priority' | 'dueDate'): boolean {
    const field = this.form.controls[control];
    return field.invalid && (field.dirty || field.touched);
  }

  private resetForm(task: Task | null): void {
    this.form.reset({
      title: task?.title ?? '',
      description: task?.description ?? '',
      status: task?.status ?? 'todo',
      priority: task?.priority ?? 'medium',
      dueDate: task ? new Date(task.dueDate) : null,
    });
  }
}

function startOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function toIsoDate(date: Date): string {
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}
