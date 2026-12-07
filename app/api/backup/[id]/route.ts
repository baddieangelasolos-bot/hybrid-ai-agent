import { downloadBackup, deleteBackup } from '@/lib/backup';
import { getStorageAdapter } from '@/lib/storage-adapter';
import { requireAuth } from '@/lib/auth';
import { json } from '@/lib/http';
import type { BackupData } from '@/lib/backup';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { id } = await params;
  const key = `backup/${id}`;
  
  const adapter = await getStorageAdapter();
  const backup = await adapter.load<BackupData>(key);
  if (!backup) return json({ ok: false, code: 'not-found', message: 'Backup not found' }, 404);
  
  return downloadBackup(backup, `hybrid-ai-backup-${new Date().toISOString().slice(0, 10)}.json`);
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { id } = await params;
  const key = `backup/${id}`;
  
  try {
    const adapter = await getStorageAdapter();
    await deleteBackup(key, adapter);
    return json({ ok: true, message: 'Backup deleted' });
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, 500);
  }
}