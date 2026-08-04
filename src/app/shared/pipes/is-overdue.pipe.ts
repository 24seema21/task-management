import { Pipe, PipeTransform } from '@angular/core';

import { Task, isOverdue } from '../../core/models/task.model';

@Pipe({ name: 'isOverdue' })
export class IsOverduePipe implements PipeTransform {
  transform(task: Task): boolean {
    return isOverdue(task);
  }
}
