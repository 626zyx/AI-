import { RISK_LABEL } from './constants.js';

// Imported/generated metadata describes the scenario, not a user's tag selection.
export const environmentTagSeed = question => ({
  id: question.id, title: question.title,
  seeds: question.source === 'system' ? {
    business: question.business ? [question.business] : [],
    risk: (question.riskLabels || []).map(label => RISK_LABEL[label]?.label || label),
  } : {},
});
