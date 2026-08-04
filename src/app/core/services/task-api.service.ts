import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, InjectionToken, inject } from '@angular/core';
import { Observable, catchError, map, throwError } from 'rxjs';

import { Task, TaskDraft, TaskPage, TaskQuery, TaskStats, summarise } from '../models/task.model';

export const API_BASE_URL = new InjectionToken<string>('API_BASE_URL');

interface JsonServerPage {
  data: Task[];
  items: number;
  pages: number;
}

export class TaskApiError extends Error {
  constructor(
    readonly userMessage: string,
    readonly status: number,
  ) {
    super(userMessage);
    this.name = 'TaskApiError';
  }
}

@Injectable({ providedIn: 'root' })
export class TaskApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  private get tasksUrl(): string {
    return `${this.baseUrl}/tasks`;
  }

  getTasks(query: TaskQuery): Observable<TaskPage> {
    return this.http.get<JsonServerPage>(this.tasksUrl, { params: this.toParams(query) }).pipe(
      map((page) => ({ items: page.data ?? [], total: page.items ?? 0 })),
      this.handleError('load tasks'),
    );
  }

  getTask(id: string): Observable<Task> {
    return this.http.get<Task>(`${this.tasksUrl}/${id}`).pipe(this.handleError('load the task'));
  }

  getStats(): Observable<TaskStats> {
    return this.http
      .get<Task[]>(this.tasksUrl)
      .pipe(map(summarise), this.handleError('load the summary'));
  }

  createTask(draft: TaskDraft): Observable<Task> {
    return this.http.post<Task>(this.tasksUrl, draft).pipe(this.handleError('create the task'));
  }

  updateTask(id: string, draft: TaskDraft): Observable<Task> {
    return this.http
      .put<Task>(`${this.tasksUrl}/${id}`, { ...draft, id })
      .pipe(this.handleError('update the task'));
  }

  deleteTask(id: string): Observable<void> {
    return this.http
      .delete<void>(`${this.tasksUrl}/${id}`)
      .pipe(this.handleError('delete the task'));
  }

  private toParams(query: TaskQuery): HttpParams {
    let params = new HttpParams()
      .set('_page', query.page)
      .set('_per_page', query.pageSize)
      .set('_sort', `${query.sort.direction === 'desc' ? '-' : ''}${query.sort.field}`);

    const search = query.search.trim();
    if (search) {
      params = params.set('title:contains', search);
    }
    if (query.status) {
      params = params.set('status', query.status);
    }
    if (query.priority) {
      params = params.set('priority', query.priority);
    }
    return params;
  }

  private handleError<T>(action: string) {
    return catchError<T, Observable<never>>((error: unknown) =>
      throwError(() => this.toTaskApiError(error, action)),
    );
  }

  private toTaskApiError(error: unknown, action: string): TaskApiError {
    if (!(error instanceof HttpErrorResponse)) {
      return new TaskApiError(`Could not ${action}. Please try again.`, 0);
    }
    if (error.status === 0) {
      return new TaskApiError(
        `Could not ${action} — the server is unreachable. Is the mock API running?`,
        0,
      );
    }
    if (error.status === 404) {
      return new TaskApiError(`Could not ${action} — it no longer exists.`, 404);
    }
    if (error.status >= 500) {
      return new TaskApiError(`Could not ${action} — the server had a problem.`, error.status);
    }
    return new TaskApiError(`Could not ${action}. Please try again.`, error.status);
  }
}
