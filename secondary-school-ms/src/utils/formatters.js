export function formatNaira(amount) {
  const num = Number(amount || 0);
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    minimumFractionDigits: 2,
  }).format(num);
}

export function formatDate(dateInput) {
  if (!dateInput) return '—';
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-NG', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function getStudentFullName(student) {
  if (!student) return '';
  return [student.first_name, student.middle_name, student.last_name]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function sortStudentsAlphabetically(students = []) {
  return [...students].sort((a, b) => {
    const nameA = getStudentFullName(a);
    const nameB = getStudentFullName(b);
    return nameA.localeCompare(nameB, undefined, { sensitivity: 'base' });
  });
}
