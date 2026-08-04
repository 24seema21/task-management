import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';

import { IconComponent } from '../../../shared/ui/icon.component';

@Component({
  selector: 'app-not-found',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ButtonModule, IconComponent],
  template: `
    <section class="not-found">
      <p class="code">404</p>
      <h1>Page not found</h1>
      <p class="hint">The page you were looking for does not exist.</p>
      <p-button label="Back to tasks" routerLink="/tasks">
        <ng-template #icon><app-icon name="arrow_back" /></ng-template>
      </p-button>
    </section>
  `,
  styles: `
    .not-found {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 0.5rem;
      min-height: 60vh;
      text-align: center;
    }

    .code {
      margin: 0;
      font-size: 3.5rem;
      font-weight: 800;
      line-height: 1;
      color: var(--p-primary-color);
    }

    h1 {
      margin: 0;
      font-size: 1.5rem;
    }

    .hint {
      margin: 0 0 1rem;
      color: var(--p-text-muted-color);
    }
  `,
})
export class NotFoundComponent {}
