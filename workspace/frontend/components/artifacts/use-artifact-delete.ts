'use client';
/**
 * Deleting a file from the conversation — from the preview panel's header or
 * a card in the thread's artifact shelf. Both go through the trash, so the
 * file can be restored, and both tell the open threads to drop the message
 * cards that pointed at it.
 */
import { useState } from 'react';
import { toast } from 'sonner';
import { useConfirm } from '@/components/ui/dialogs-provider';
import { basename } from '@/components/files/file-utils';
import { useT } from '@/lib/i18n';
import { useWorkspace } from '@/lib/workspace-context';
import { ARTIFACT_DELETED_EVENT } from '@/lib/thread-artifacts';
import type { WorkspaceFile } from '@/lib/types';

export function useArtifactDelete(onDeleted?: (file: WorkspaceFile) => void) {
  const t = useT();
  const confirm = useConfirm();
  const { deleteFile } = useWorkspace();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  /** False when nothing went: declined, or not this viewer's to delete. */
  const remove = async (file: WorkspaceFile) => {
    if (!file.canManage || deletingId) return false;
    const name = basename(file.filename);
    const ok = await confirm({
      title: t('files.deleteTitle'),
      description: t('files.deleteDescription', { name }),
      confirmText: t('common.delete'),
      destructive: true,
    });
    if (!ok) return false;
    setDeletingId(file.id);
    try {
      await deleteFile(file.id);
      window.dispatchEvent(new CustomEvent(ARTIFACT_DELETED_EVENT, { detail: { fileId: file.id } }));
      onDeleted?.(file);
      toast.success(t('files.movedToTrash', { name }));
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('files.deleteFailed'));
      return false;
    } finally {
      setDeletingId(null);
    }
  };
  return { remove, deletingId };
}
