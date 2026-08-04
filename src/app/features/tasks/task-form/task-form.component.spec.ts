import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Task, TaskDraft } from '../../../core/models/task.model';
import { TaskFormComponent } from './task-form.component';

describe('TaskFormComponent', () => {
  let fixture: ComponentFixture<TaskFormComponent>;
  let component: TaskFormComponent;

  const form = () => (component as unknown as { form: TaskFormComponent['form'] }).form;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [TaskFormComponent] }).compileComponents();

    fixture = TestBed.createComponent(TaskFormComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();
  });

  it('starts invalid, because title and due date are empty', () => {
    expect(form().invalid).toBe(true);
    expect(form().controls.title.hasError('required')).toBe(true);
    expect(form().controls.dueDate.hasError('required')).toBe(true);
  });

  it('rejects a title of two characters and accepts three', () => {
    const title = form().controls.title;

    title.setValue('ab');
    expect(title.invalid).toBe(true);
    expect(title.hasError('minlength')).toBe(true);

    title.setValue('abc');
    expect(title.valid).toBe(true);
    expect(title.hasError('minlength')).toBe(false);
  });

  it('requires status, priority and due date', () => {
    const { status, priority, dueDate } = form().controls;

    status.setValue(null as never);
    priority.setValue(null as never);
    dueDate.setValue(null);

    expect(status.hasError('required')).toBe(true);
    expect(priority.hasError('required')).toBe(true);
    expect(dueDate.hasError('required')).toBe(true);
  });

  it('keeps the submit button disabled while the form is invalid', async () => {
    await fixture.whenStable();
    const submit = fixture.nativeElement.querySelector(
      'button[type="submit"]',
    ) as HTMLButtonElement;

    expect(submit).toBeTruthy();
    expect(submit.disabled).toBe(true);

    fillValidForm();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(submit.disabled).toBe(false);
  });

  it('does not emit save while invalid, and marks fields touched so errors show', () => {
    const emitted: TaskDraft[] = [];
    component.save.subscribe((draft) => emitted.push(draft));

    form().controls.title.setValue('ab');
    submitForm();

    expect(emitted).toHaveLength(0);
    expect(form().controls.title.touched).toBe(true);
    expect(form().controls.dueDate.touched).toBe(true);
  });

  it('emits a trimmed draft with an ISO date once valid', () => {
    const emitted: TaskDraft[] = [];
    component.save.subscribe((draft) => emitted.push(draft));

    fillValidForm();
    submitForm();

    expect(emitted).toEqual([
      {
        title: 'Write the report',
        description: 'With an appendix',
        status: 'in-progress',
        priority: 'high',
        dueDate: '2026-09-15',
      },
    ]);
  });

  it('omits an empty description rather than sending a blank string', () => {
    const emitted: TaskDraft[] = [];
    component.save.subscribe((draft) => emitted.push(draft));

    fillValidForm();
    form().controls.description.setValue('   ');
    submitForm();

    expect(emitted[0].description).toBeUndefined();
  });

  it('seeds the form from the task being edited', async () => {
    const task: Task = {
      id: '9',
      title: 'Existing task',
      description: 'Already saved',
      status: 'completed',
      priority: 'low',
      dueDate: '2026-03-04',
    };

    fixture.componentRef.setInput('task', task);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(form().getRawValue()).toMatchObject({
      title: 'Existing task',
      description: 'Already saved',
      status: 'completed',
      priority: 'low',
    });
    expect((form().controls.dueDate.value as Date).getFullYear()).toBe(2026);
    expect(form().valid).toBe(true);
  });

  function fillValidForm(): void {
    form().setValue({
      title: '  Write the report  ',
      description: '  With an appendix  ',
      status: 'in-progress',
      priority: 'high',
      dueDate: new Date(2026, 8, 15),
    });
  }

  function submitForm(): void {
    (component as unknown as { submit: () => void }).submit();
  }
});
