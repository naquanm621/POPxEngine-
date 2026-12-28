// Simplified NYC pop-up event rules. These are a planning aid, not legal
// advice: thresholds change, and the city decides what an event needs.
// Keep every number here so they're easy to check and update in one place.
export const RULES = {
  specialEventAttendanceThreshold: 20, // more than this -> special event permit
  minimumLeadTimeDays: 21,
  recommendedLeadTimeDays: 30,
  insurance: {
    perOccurrenceMin: 1_000_000,
    aggregateMin: 2_000_000,
  },
};

export const OFFICIAL_LINKS = {
  parksPermits: 'https://www.nycgovparks.org/permits',
  cityEventPermits: 'https://www.nyc.gov/site/cecm/index.page',
};

const DAY_MS = 24 * 60 * 60 * 1000;

export function daysUntil(dateStr, now = new Date()) {
  const event = Date.parse(`${dateStr}T00:00:00Z`);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((event - today) / DAY_MS);
}

export function validateInsurance({ perOccurrence, aggregate, cityNamedAdditionalInsured }) {
  const errors = [];
  if (!(Number(perOccurrence) >= RULES.insurance.perOccurrenceMin)) {
    errors.push('General liability must be at least $1,000,000 per occurrence.');
  }
  if (!(Number(aggregate) >= RULES.insurance.aggregateMin)) {
    errors.push('Aggregate coverage must be at least $2,000,000.');
  }
  if (cityNamedAdditionalInsured !== true) {
    errors.push('The City of New York must be listed as an additional insured.');
  }
  return { isCompliant: errors.length === 0, errors };
}

/**
 * Checks an event against the rules. Returns { errors } for bad input,
 * otherwise { rules, insurance }.
 */
export function evaluateCompliance(input, now = new Date()) {
  const errors = [];
  const attendance = Number(input?.expectedAttendance);
  if (!Number.isInteger(attendance) || attendance < 1) {
    errors.push('expectedAttendance must be a whole number of at least 1.');
  }

  let leadTimeDays = null;
  if (input?.eventDate !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(input.eventDate)) || Number.isNaN(Date.parse(input.eventDate))) {
      errors.push('eventDate must be a date in YYYY-MM-DD format.');
    } else {
      leadTimeDays = daysUntil(input.eventDate, now);
    }
  } else if (input?.leadTimeDays !== undefined) {
    leadTimeDays = Number(input.leadTimeDays);
    if (!Number.isInteger(leadTimeDays)) errors.push('leadTimeDays must be a whole number.');
  } else {
    errors.push('Provide eventDate (YYYY-MM-DD) or leadTimeDays.');
  }
  if (leadTimeDays !== null && leadTimeDays < 0) errors.push('The event date is in the past.');
  if (errors.length) return { errors };

  return {
    rules: {
      requiresSpecialEventPermit: attendance > RULES.specialEventAttendanceThreshold,
      leadTimeDays,
      leadTimeCompliant: leadTimeDays >= RULES.minimumLeadTimeDays,
      leadTimeWarning:
        leadTimeDays < RULES.recommendedLeadTimeDays
          ? `NYC Parks recommends applying ${RULES.recommendedLeadTimeDays}+ days ahead.`
          : null,
    },
    insurance: input.insurance ? validateInsurance(input.insurance) : null,
  };
}
