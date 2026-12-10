import type { User } from 'firebase/auth';
import {
  AgentRoleId,
  MeetingMessage,
  MeetingRoomResult,
  runAiAgentMeetingRoom,
} from './aiMeetingRoom';
import { IssueDomain, SupervisorIssueReport } from './supervisorAgent';

/**
 * Selects the best 3-agent quorum in the AI Meeting Room based on the incident domain.
 */
export function pickAgentsForDomain(domain: IssueDomain): AgentRoleId[] {
  switch (domain) {
    case 'coding_bug':
    case 'approvals':
      return ['supervisor', 'auto_coding', 'health_guard'];
    case 'secrets_maps':
      return ['supervisor', 'data_secrets', 'auto_coding'];
    case 'news':
      return ['supervisor', 'news_publish', 'health_guard'];
    case 'key_failure':
    default:
      return ['supervisor', 'health_guard', 'auto_coding'];
  }
}

/**
 * Escalates a Supervisor issue report directly into an AI Meeting Room session
 * so the specialist agents diagnose the root cause and produce an actionable fix.
 */
export async function escalateIncidentToMeetingRoom(params: {
  issue: SupervisorIssueReport;
  user?: User | null;
  onProgress?: (stageText: string, transcriptSoFar: MeetingMessage[]) => void;
}): Promise<MeetingRoomResult> {
  const { issue, user, onProgress } = params;
  const participants = pickAgentsForDomain(issue.domain);
  const codeContext = [
    `معرف البلاغ: ${issue.id}`,
    `المجال: ${issue.domain}`,
    `المصدر المتأثر: ${issue.sourceChannelOrKey}`,
    `القسم المعين حالياً: ${issue.assignedTargetChannel}`,
    `رسالة الخطأ: ${issue.errorMessage}`,
    `توجيه المشرف الأولي: ${issue.dispatchInstruction}`,
    issue.resolutionNote ? `ملاحظات سابقة: ${issue.resolutionNote}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return runAiAgentMeetingRoom({
    topic: `بلاغ عطل: ${issue.sourceChannelOrKey} — ${issue.errorMessage.slice(0, 120)}`,
    mode: 'problem',
    codeContext,
    participants,
    linkedIncidentId: issue.id,
    user,
    onProgress,
  });
}
