import { createBackup, restoreFromBackup, downloadBackup, listBackups, deleteBackup, setupAutoBackup } from '@/lib/backup';
import { getStorageAdapter } from '@/lib/storage-adapter';
import { requireAuth } from '@/lib/auth';
import { json } from '@/lib/http';
import type { BackupData } from '@/lib/backup';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function GET(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const action = searchParams.get('action');

  if (action === 'list') {
    const adapter = await getStorageAdapter();
    const backups = await listBackups(adapter);
    return json({ ok: true, backups });
  }

  if (action === 'download') {
    const id = searchParams.get('id');
    if (!id) return json({ ok: false, code: 'bad-request', message: 'id is required' }, 400);
    
    const adapter = await getStorageAdapter();
    const backups = await listBackups(adapter);
    const backupMeta = backups.find(b => b.key === id);
    if (!backupMeta) return json({ ok: false, code: 'not-found', message: 'Backup not found' }, 404);
    
    const adapter2 = await getStorageAdapter();
    const backup = await adapter2.load<BackupData>(id);
    if (!backup) return json({ ok: false, code: 'not-found', message: 'Backup not found' }, 404);
    
    return downloadBackup(backup, `hybrid-ai-backup-${new Date().toISOString().slice(0, 10)}.json`);
  }

  // Create a new backup
  try {
    const backup = await createBackup();
    const adapter = await getStorageAdapter();
    const key = `backup/manual-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.json`;
    await adapter.save(key, backup);
    return json({ ok: true, backup: { key, metadata: backup.metadata } });
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, 500);
  }
}

export async function POST(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const action = searchParams.get('action');

  if (action === 'restore') {
    const id = searchParams.get('id');
    if (!id) return json({ ok: false, code: 'bad-request', message: 'id is required' }, 400);
    
    const adapter = await getStorageAdapter();
    const backup = await adapter.load<BackupData>(id);
    if (!backup) return json({ ok: false, code: 'not-found', message: 'Backup not found' }, 404);
    
    try {
      await restoreFromBackup(backup);
      return json({ ok: true, message: 'Restore completed successfully' });
    } catch (e) {
      return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, 500);
    }
  }

  if (action === 'auto') {
    const { searchParams } = new URL(req.url);
    const enable = searchParams.get('enable') === 'true';
    
    if (enable) {
      const cleanup = setupAutoBackup();
      return json({ ok: true, message: 'Auto-backup enabled' });
    }
    return json({ ok: true, message: 'Auto-backup configuration received' });
  }

  return json({ ok: false, code: 'bad-request', message: 'Invalid action' }, 400);
}