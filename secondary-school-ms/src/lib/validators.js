export function hasGradingOverlap(scales) {
  const sorted = [...scales].sort((a, b) => Number(a.min_score) - Number(b.min_score));
  for (let i = 0; i < sorted.length - 1; i++) {
    if (Number(sorted[i].max_score) >= Number(sorted[i + 1].min_score)) {
      return true;
    }
  }
  return false;
}

export function validateGradingCompleteness(scales) {
  if (!scales || scales.length === 0) {
    return { valid: false, message: 'At least one grading boundary is required.' };
  }
  if (hasGradingOverlap(scales)) {
    return { valid: false, message: 'Grading score ranges must not overlap.' };
  }
  const sorted = [...scales].sort((a, b) => Number(a.min_score) - Number(b.min_score));
  if (Number(sorted[0].min_score) > 0) {
    return { valid: false, message: 'Lowest grade boundary must start at 0.' };
  }
  if (Number(sorted[sorted.length - 1].max_score) < 100) {
    return { valid: false, message: 'Highest grade boundary must reach 100.' };
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const gap = Number(sorted[i + 1].min_score) - Number(sorted[i].max_score);
    if (gap > 1.01) {
      return {
        valid: false,
        message: `Gap detected between ${sorted[i].max_score} and ${sorted[i + 1].min_score}.`,
      };
    }
  }
  return { valid: true, message: 'Valid grading scale.' };
}

export function validateScore(score, max) {
  const num = Number(score);
  if (Number.isNaN(num) || num < 0 || num > Number(max)) {
    return false;
  }
  return true;
}

export function validateStudentCSVRow(row, existingAdmissionNumbers = new Set()) {
  const errors = [];
  const adm = String(row.admission_number || '').trim();
  // Admission numbers are assigned atomically by the database when omitted.
  if (adm && existingAdmissionNumbers.has(adm.toLowerCase())) {
    errors.push(`Duplicate admission number: ${adm}`);
  }
  if (!String(row.first_name || '').trim()) errors.push('First name is required');
  if (!String(row.last_name || '').trim()) errors.push('Last name is required');
  if (row.gender && !['Male', 'Female'].includes(String(row.gender).trim())) {
    errors.push('Gender must be Male or Female');
  }
  return {
    valid: errors.length === 0,
    errors,
  };
}
