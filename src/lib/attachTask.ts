// A photo or a voice note for a task that is there already. Loaded with the opened task, not with the start of the page
// (tools/check-bundle-size.mjs). The file goes through the queue like every write: kept on the phone first, sent at once
// when the PC can be reached, later when it cannot. What came of it is said in the notice; what is left is under Waiting.

import type { App } from './app.svelte';
import { ownName, type NewAttachment } from './attach';
import type { Pending } from './queue';
import type { TaskBrief } from './types';

/** The files that wait for the task `id` (or were not taken), in their order. */
export function filesFor(app: App, id: string): Pending[] {
  return app.pending.filter((i) => i.op.op === 'upload' && i.op.id === id);
}

/** Put a file to `task` into the queue and try to send it. True when it is kept (sent, or waiting on the phone). */
export async function attachToTask(app: App, task: Pick<TaskBrief, 'id' | 'area' | 'title'>, file: NewAttachment): Promise<boolean> {
  if (app.fromFile || !app.may('change')) {
    app.notice = app.fromFile ? { key: 'file.read_only', tone: 'info' } : { key: 'task.not_allowed', tone: 'error' };
    return false;
  }
  if (app.checkFile(file, 0) !== null) return false;
  if (app.queue.full) {
    app.notice = { key: 'queue.full', tone: 'error' };
    return false;
  }
  app.busy = true;
  try {
    const ref = (await app.keepFiles([file]))?.[0];
    if (!ref) return false;
    let item: Pending;
    try {
      item = await app.queue.addUpload(task.id, task.area, task.title, { ...ref, name: ownName(ref.name, ref.key) });
    } catch {
      await app.queue.fileStore.delete(ref.key);
      app.notice = { key: 'queue.full', tone: 'error' };
      return false;
    }
    app.notice = { key: 'task.file_waits', params: { title: task.title }, tone: 'info', op: item.clientOpId };
    // The run that sends it lets the notice follow the file; the task is read again, as the file changed its version.
    if (app.connection !== 'offline') await app.refresh();
    if (app.opened?.id === task.id) await app.reopen();
    return true;
  } finally {
    app.busy = false;
  }
}
