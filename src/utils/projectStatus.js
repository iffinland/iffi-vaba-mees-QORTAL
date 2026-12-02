// Project status, filtering, and sorting rules. Pure functions, so they run under node --test.

export const RELEASE_STATUSES = [
  { value: 'idea', label: 'Idea' },
  { value: 'not_released', label: 'Not Released' },
  { value: 'released', label: 'Released' },
];

export const DEVELOPMENT_STATUSES = [
  { value: 'active', label: 'Active Development' },
  { value: 'maintenance', label: 'Maintenance' },
  { value: 'paused', label: 'Paused' },
];

export const PROJECT_SORT_OPTIONS = [
  { value: 'newest', label: 'Start date: newest first' },
  { value: 'oldest', label: 'Start date: oldest first' },
  { value: 'created', label: 'Last published: newest first' },
];

const releaseValues = new Set(RELEASE_STATUSES.map((status) => status.value));
const developmentValues = new Set(DEVELOPMENT_STATUSES.map((status) => status.value));
const releaseLabels = Object.fromEntries(RELEASE_STATUSES.map((status) => [status.value, status.label]));
const developmentLabels = Object.fromEntries(DEVELOPMENT_STATUSES.map((status) => [status.value, status.label]));

// Mapping for the retired single `status` field. Unknown or missing values count as idea.
const LEGACY_STATUS_MAP = {
  idea: { releaseStatus: 'idea', developmentStatus: 'paused' },
  active: { releaseStatus: 'not_released', developmentStatus: 'active' },
  paused: { releaseStatus: 'not_released', developmentStatus: 'paused' },
  released: { releaseStatus: 'released', developmentStatus: 'maintenance' },
};

export const getReleaseStatusLabel = (value) => releaseLabels[value] || releaseLabels.idea;
export const getDevelopmentStatusLabel = (value) => developmentLabels[value] || developmentLabels.paused;

// Reads both status fields from a stored payload, migrating the legacy `status` field on read.
export const resolveProjectStatuses = (payload = {}) => {
  const legacy = LEGACY_STATUS_MAP[String(payload.status || '').trim().toLowerCase()] || LEGACY_STATUS_MAP.idea;
  // DEFAULT: when only one of the new fields is valid, the other one comes from the legacy mapping.
  return {
    releaseStatus: releaseValues.has(payload.releaseStatus) ? payload.releaseStatus : legacy.releaseStatus,
    developmentStatus: developmentValues.has(payload.developmentStatus)
      ? payload.developmentStatus
      : legacy.developmentStatus,
  };
};

export const matchesProjectFilters = (project, { releaseStatus = '', developmentStatus = '' } = {}) =>
  (!releaseStatus || project.releaseStatus === releaseStatus)
  && (!developmentStatus || project.developmentStatus === developmentStatus);

const startTime = (project) => {
  const time = project.startDate ? Date.parse(project.startDate) : Number.NaN;
  return Number.isNaN(time) ? null : time;
};

const byCreatedDesc = (a, b) => (Number(b.created) || 0) - (Number(a.created) || 0);

// newest/oldest sort by startDate; projects without a startDate always go last.
// created sorts by the publish time, newest first. Ties fall back to created, newest first.
export const sortProjects = (projects, sortOrder = 'newest') => {
  const sorted = [...projects];
  if (sortOrder === 'created') return sorted.sort(byCreatedDesc);

  const direction = sortOrder === 'oldest' ? 1 : -1;
  return sorted.sort((a, b) => {
    const aStart = startTime(a);
    const bStart = startTime(b);
    if (aStart === null || bStart === null) {
      if (aStart !== bStart) return aStart === null ? 1 : -1;
      return byCreatedDesc(a, b);
    }
    return (aStart - bStart) * direction || byCreatedDesc(a, b);
  });
};
