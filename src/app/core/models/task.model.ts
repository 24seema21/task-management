export type TaskStatus = 'todo' | 'in-progress' | 'completed';
export type TaskPriority = 'low' | 'medium' | 'high';

export interface Task {
  id: string;
  title: string;
  description?: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string;
}

export type TaskDraft = Omit<Task, 'id'>;

export interface TaskFilter {
  search: string;
  status: TaskStatus | null;
  priority: TaskPriority | null;
}

export type TaskSortField = 'title' | 'dueDate' | 'status' | 'priority';
export type SortDirection = 'asc' | 'desc';

export interface TaskSort {
  field: TaskSortField;
  direction: SortDirection;
}

export interface TaskQuery extends TaskFilter {
  page: number;
  pageSize: number;
  sort: TaskSort;
}

export interface TaskPage {
  items: Task[];
  total: number;
}

export interface TaskStats {
  total: number;
  completed: number;
  inProgress: number;
  overdue: number;
}

export const EMPTY_FILTER: TaskFilter = {
  search: '',
  status: null,
  priority: null,
};

export const DEFAULT_SORT: TaskSort = { field: 'dueDate', direction: 'asc' };

export const DEFAULT_PAGE_SIZE = 5;

export const PAGE_SIZE_OPTIONS = [5, 10, 20];

export const EMPTY_STATS: TaskStats = { total: 0, completed: 0, inProgress: 0, overdue: 0 };

export interface SelectOption<T> {
  label: string;
  value: T;
}

export const STATUS_OPTIONS: SelectOption<TaskStatus>[] = [
  { label: 'To do', value: 'todo' },
  { label: 'In progress', value: 'in-progress' },
  { label: 'Completed', value: 'completed' },
];

export const PRIORITY_OPTIONS: SelectOption<TaskPriority>[] = [
  { label: 'Low', value: 'low' },
  { label: 'Medium', value: 'medium' },
  { label: 'High', value: 'high' },
];

export function isOverdue(task: Task, now: Date = new Date()): boolean {
  if (task.status === 'completed') {
    return false;
  }
  const due = new Date(task.dueDate);
  if (Number.isNaN(due.getTime())) {
    return false;
  }
  const dueDay = Date.UTC(due.getFullYear(), due.getMonth(), due.getDate());
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return dueDay < today;
}

export function summarise(tasks: readonly Task[]): TaskStats {
  return {
    total: tasks.length,
    completed: tasks.filter((task) => task.status === 'completed').length,
    inProgress: tasks.filter((task) => task.status === 'in-progress').length,
    overdue: tasks.filter((task) => isOverdue(task)).length,
  };
}
