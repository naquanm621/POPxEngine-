import { evaluateCompliance, OFFICIAL_LINKS, RULES } from './permitRules.js';

/**
 * Builds a "permit packet": everything an organizer needs before they file
 * on the city's own portal. PopEngine never files on the user's behalf and
 * never asks for their city account password.
 *
 * Returns { errors } for bad input, otherwise the packet.
 */
export function buildPermitPacket(event, now = new Date()) {
  if (typeof event?.eventName !== 'string' || !event.eventName.trim()) {
    return { errors: ['eventName is required.'] };
  }
  const result = evaluateCompliance(event, now);
  if (result.errors) return result;
  const { rules, insurance } = result;

  const item = (id, label, status, detail) => ({ id, label, status, detail });
  const checklist = [
    item(
      'special-event-permit',
      'Special event permit',
      rules.requiresSpecialEventPermit ? 'required' : 'not-required',
      rules.requiresSpecialEventPermit
        ? `More than ${RULES.specialEventAttendanceThreshold} expected guests.`
        : `${RULES.specialEventAttendanceThreshold} guests or fewer.`,
    ),
    item(
      'lead-time',
      'Application lead time',
      !rules.leadTimeCompliant ? 'blocked' : rules.leadTimeWarning ? 'warning' : 'ok',
      `${rules.leadTimeDays} days until the event. Minimum ${RULES.minimumLeadTimeDays}, recommended ${RULES.recommendedLeadTimeDays}.`,
    ),
    item(
      'insurance',
      'Certificate of insurance',
      !insurance ? 'missing' : insurance.isCompliant ? 'ok' : 'blocked',
      !insurance ? 'Add your policy details.' : insurance.isCompliant ? 'Meets the minimums.' : insurance.errors.join(' '),
    ),
  ];
  if (event.hasAmplifiedSound) {
    checklist.push(item('sound', 'Sound device permit', 'required', 'Amplified sound usually needs a separate permit.'));
  }
  if (event.hasTemporaryStructures) {
    checklist.push(item('structures', 'Tents, stages or generators', 'required', 'May need fire department approval.'));
  }
  if (event.hasVending) {
    checklist.push(item('vending', 'Vending or food service', 'required', 'Vendors need their own permits.'));
  }

  const blocked = checklist.some((c) => c.status === 'blocked' || c.status === 'missing');

  return {
    status: blocked ? 'NEEDS_ATTENTION' : 'READY_TO_FILE',
    generatedAt: now.toISOString(),
    summary: {
      eventName: event.eventName.trim(),
      eventDate: event.eventDate ?? null,
      park: event.parkName ?? null,
      expectedAttendance: Number(event.expectedAttendance),
    },
    checklist,
    nextStep: {
      text: 'File on the official NYC portal. PopEngine prepares the packet; it does not submit applications.',
      links: OFFICIAL_LINKS,
    },
  };
}
