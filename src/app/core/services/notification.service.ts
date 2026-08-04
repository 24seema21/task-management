import { Injectable, inject } from '@angular/core';
import { MessageService } from 'primeng/api';

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly messages = inject(MessageService);

  success(detail: string): void {
    this.messages.add({ severity: 'success', summary: 'Success', detail, life: 3000 });
  }

  error(detail: string): void {
    this.messages.add({ severity: 'error', summary: 'Something went wrong', detail, life: 5000 });
  }
}
