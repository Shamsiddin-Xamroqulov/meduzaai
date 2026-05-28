/**
 * Navbat ketma-ketligi va pozitsiya — workflow_payload.workflow.status + vaqt maydonlari.
 * Qayta check-in (upsert)da created_at eskirgan bo‘lishi mumkin; FIFO uchun updated_at ishlatiladi.
 */

export type WorkflowPublicStatus = 'queue' | 'in_progress' | 'completed' | 'history';

export function parseWorkflowStatusFromAiAnalysis(
  workflowPayload: string | null | undefined,
): WorkflowPublicStatus {
  if (!workflowPayload?.trim()) return 'queue';
  try {
    const parsed = JSON.parse(workflowPayload) as { workflow?: { status?: string } };
    const raw = parsed?.workflow?.status;
    if (raw === 'in_progress' || raw === 'completed' || raw === 'history') return raw;
    return 'queue';
  } catch {
    return 'queue';
  }
}

/** Navbatda kim oldinda: avvalo updated_at (yangi ro‘yxatdan o‘tish oxiriga), keyin created_at */
export function comparePatientResponseQueueFifo(
  a: { created_at: Date; updated_at: Date },
  b: { created_at: Date; updated_at: Date },
): number {
  const du = a.updated_at.getTime() - b.updated_at.getTime();
  if (du !== 0) return du;
  return a.created_at.getTime() - b.created_at.getTime();
}
