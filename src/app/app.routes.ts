import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'tasks' },
  {
    path: 'tasks',
    loadComponent: () =>
      import('./features/tasks/task-list/task-list.component').then((m) => m.TaskListComponent),
    data: { mode: 'list' },
  },
  {
    path: 'tasks/new',
    loadComponent: () =>
      import('./features/tasks/task-list/task-list.component').then((m) => m.TaskListComponent),
    data: { mode: 'create' },
  },
  {
    path: 'tasks/:id/edit',
    loadComponent: () =>
      import('./features/tasks/task-list/task-list.component').then((m) => m.TaskListComponent),
    data: { mode: 'edit' },
  },
  {
    path: '**',
    loadComponent: () =>
      import('./features/tasks/not-found/not-found.component').then((m) => m.NotFoundComponent),
  },
];
