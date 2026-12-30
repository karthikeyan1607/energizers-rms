const STORAGE_KEY = 'energizers-rms-state-v1';
const DEFAULT_MAPPER_STORAGE_KEY = 'energizers-rms-default-mapper-v1';
const SNAPSHOT_PREFIX = 'snapshot_';
const DEFAULT_MONTH_INDEX = 4;
const DEFAULT_YEAR = 2026;

function makeId(prefix) {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function round4(value) {
  return Math.round((Number(value) || 0) * 10000) / 10000;
}

export function normalizeName(value) {
  return String(value || '').trim().replace(/\s+/g, ' ');
}

function normalizeMatch(value) {
  return normalizeName(value).toLowerCase();
}

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function parseExactDecimal(value) {
  const match = String(value ?? '').trim().match(/^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:e([+-]?\d+))?$/i);
  if (!match) return null;
  const integerPart = match[2] || '0';
  const fractionalPart = match[4] ?? match[3] ?? '';
  const exponent = Number(match[5] || 0);
  if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > 100) return null;
  let coefficient = BigInt(`${integerPart}${fractionalPart}` || '0');
  if (match[1] === '-') coefficient *= -1n;
  let scale = fractionalPart.length - exponent;
  if (scale < 0) {
    coefficient *= 10n ** BigInt(-scale);
    scale = 0;
  }
  while (scale > 0 && coefficient % 10n === 0n) {
    coefficient /= 10n;
    scale -= 1;
  }
  return { coefficient, scale };
}

function decimalUnits(decimal, scale) {
  if (!decimal || scale < decimal.scale) throw new Error('Unsupported decimal precision.');
  return decimal.coefficient * (10n ** BigInt(scale - decimal.scale));
}

function exactDecimalString(value) {
  const decimal = parseExactDecimal(value);
  if (!decimal) return '';
  const negative = decimal.coefficient < 0n;
  const digits = String(negative ? -decimal.coefficient : decimal.coefficient).padStart(decimal.scale + 1, '0');
  if (!decimal.scale) return `${negative ? '-' : ''}${digits}`;
  const split = digits.length - decimal.scale;
  return `${negative ? '-' : ''}${digits.slice(0, split)}.${digits.slice(split)}`;
}

function mapperVersion(mappings) {
  const value = JSON.stringify(mappings);
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `mapper-${(hash >>> 0).toString(16)}`;
}

function mergeStoryTitles(...values) {
  const titles = values
    .flatMap((value) => String(value || '').split(' | '))
    .map((value) => normalizeName(value))
    .filter(Boolean);
  return [...new Set(titles)].join(' | ');
}

function parseAssignedTo(value) {
  const raw = normalizeName(value);
  const emailMatch = raw.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const email = normalizeEmail(emailMatch?.[0] || '');
  const name = normalizeName(raw.replace(/[<\[\(]?[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}[>\]\)]?/gi, ''));
  return {
    raw,
    email,
    name,
  };
}

export function normalizeTenrox(value) {
  const normalized = normalizeName(value);
  return normalized || 'N/A';
}

export function normalizeRegion(value) {
  const normalized = normalizeMatch(value);
  if (normalized === 'india') return 'India';
  if (normalized === 'usa' || normalized === 'us' || normalized === 'united states') return 'USA';
  if (normalized === 'europe' || normalized === 'eu') return 'Europe';
  return 'Unknown';
}

function defaultState() {
  return {
    resources: [],
    programs: [],
    allocations: [],
    overtime_entries: [],
    previewRows: [],
    config: {
      id: 'config',
      total_resources: '',
      monthly_hours: '',
      selected_month: DEFAULT_MONTH_INDEX,
      selected_year: DEFAULT_YEAR,
    },
  };
}

export function readState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    return {
      ...defaultState(),
      ...parsed,
      config: { ...defaultState().config, ...(parsed.config || {}) },
      resources: Array.isArray(parsed.resources) ? parsed.resources : [],
      programs: Array.isArray(parsed.programs) ? parsed.programs : [],
      allocations: Array.isArray(parsed.allocations) ? parsed.allocations : [],
      overtime_entries: Array.isArray(parsed.overtime_entries) ? parsed.overtime_entries : [],
      previewRows: Array.isArray(parsed.previewRows) ? parsed.previewRows : [],
    };
  } catch {
    return defaultState();
  }
}

export function writeState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  return state;
}

export function getDefaultMapperConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem(DEFAULT_MAPPER_STORAGE_KEY) || 'null');
    return saved && Array.isArray(saved.mappings) ? saved : { version: '', mappings: [] };
  } catch {
    return { version: '', mappings: [] };
  }
}

function validateMapperEntries(state, entries, { skipUnknownResources = false } = {}) {
  if (!Array.isArray(entries) || entries.length === 0) throw new Error('Default Mapper CSV contains no mapping rows.');
  const errors = [];
  const mappings = [];
  const duplicateKeys = new Set();
  const groups = new Map();

  entries.forEach((entry, index) => {
    const rowNumber = Number(entry.csv_row_number) || index + 2;
    const suppliedName = normalizeName(entry.resource_name);
    const tenroxCode = normalizeName(entry.tenrox_code);
    const percentageText = String(entry.percentage ?? '').trim();
    if (!suppliedName) {
      errors.push(`Row ${rowNumber}: Resource Name is required.`);
      return;
    }
    const resource = findResourceByName(state, suppliedName);
    if (!resource && !skipUnknownResources) {
      errors.push(`Row ${rowNumber}: Resource "${suppliedName}" was not found in Resource Master.`);
      return;
    }
    if (!resource && skipUnknownResources) return;
    const parsedPercentage = parseExactDecimal(percentageText);
    const percentage = Number(percentageText);
    if (!tenroxCode) errors.push(`Row ${rowNumber}: Tenrox Code is required.`);
    if (!parsedPercentage || !Number.isFinite(percentage) || percentage <= 0) {
      errors.push(`Row ${rowNumber}: Percentage must be a positive finite number.`);
    }
    if (!tenroxCode || !parsedPercentage || !Number.isFinite(percentage) || percentage <= 0) return;

    const canonicalName = resource?.name || suppliedName;
    const resourceKey = resource?.id || normalizeMatch(canonicalName);
    const duplicateKey = `${resourceKey}::${normalizeMatch(tenroxCode)}`;
    if (duplicateKeys.has(duplicateKey)) {
      errors.push(`Row ${rowNumber}: Duplicate Resource Name + Tenrox Code combination for "${canonicalName}" and "${tenroxCode}".`);
      return;
    }
    duplicateKeys.add(duplicateKey);

    const mapping = { resource_name: canonicalName, tenrox_code: tenroxCode, percentage: exactDecimalString(percentageText) };
    mappings.push(mapping);
    const group = groups.get(resourceKey) || { resource, resource_name: canonicalName, mappings: [], percentage_rows: [] };
    group.mappings.push(mapping);
    group.percentage_rows.push({ parsed: parsedPercentage, rowNumber });
    groups.set(resourceKey, group);
  });

  groups.forEach((group) => {
    const scale = Math.max(...group.percentage_rows.map(({ parsed }) => parsed.scale));
    const total = group.percentage_rows.reduce((sum, { parsed }) => sum + decimalUnits(parsed, scale), 0n);
    if (total !== 100n * (10n ** BigInt(scale))) {
      const rowNumbers = group.percentage_rows.map(({ rowNumber }) => rowNumber).join(', ');
      errors.push(`Rows ${rowNumbers}: Percentages for "${group.resource_name}" must total exactly 100%.`);
    }
  });

  if (errors.length) throw new Error(errors.join('\n'));
  return { mappings, groups: [...groups.values()] };
}

export function importDefaultMapperRows(state, rows) {
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('Default Mapper CSV is empty or missing its header row.');
  const headers = Object.keys(rows[0]);
  const findHeader = (name) => headers.find((header) => normalizeMatch(header) === normalizeMatch(name));
  const resourceHeader = findHeader('Resource Name');
  const tenroxHeader = findHeader('Tenrox Code');
  const percentageHeader = findHeader('Percentage');
  const missing = [!resourceHeader && 'Resource Name', !tenroxHeader && 'Tenrox Code', !percentageHeader && 'Percentage'].filter(Boolean);
  if (missing.length) throw new Error(`Default Mapper CSV is missing required column(s): ${missing.join(', ')}.`);

  const entries = rows.map((row, index) => ({
    resource_name: row[resourceHeader],
    tenrox_code: row[tenroxHeader],
    percentage: row[percentageHeader],
    csv_row_number: index + 2,
  }));
  const knownEntries = [];
  const unknownRowsByResource = new Map();
  entries.forEach((entry) => {
    const resourceName = normalizeName(entry.resource_name);
    if (findResourceByName(state, resourceName)) {
      knownEntries.push(entry);
      return;
    }
    if (!resourceName) {
      knownEntries.push(entry);
      return;
    }
    const key = normalizeMatch(resourceName);
    const warning = unknownRowsByResource.get(key) || { resource_name: resourceName, row_numbers: [] };
    warning.row_numbers.push(entry.csv_row_number);
    unknownRowsByResource.set(key, warning);
  });

  const validated = knownEntries.length
    ? validateMapperEntries(state, knownEntries)
    : { mappings: [], groups: [] };
  const config = { version: mapperVersion(validated.mappings), mappings: validated.mappings };
  localStorage.setItem(DEFAULT_MAPPER_STORAGE_KEY, JSON.stringify(config));
  return {
    ...config,
    importReport: {
      loaded_rows: config.mappings.length,
      skipped_rows: [...unknownRowsByResource.values()].reduce((sum, item) => sum + item.row_numbers.length, 0),
      unknown_resources: [...unknownRowsByResource.values()],
    },
  };
}

function normalizeManualMapperEntry(state, entry) {
  const resourceName = normalizeName(entry.resource_name);
  const tenroxCode = normalizeName(entry.tenrox_code);
  const percentageText = String(entry.percentage ?? '').trim();
  const percentageDecimal = parseExactDecimal(percentageText);
  const percentage = Number(percentageText);
  if (!resourceName) throw new Error('Resource Name is required.');
  if (!tenroxCode) throw new Error('Tenrox Code is required.');
  if (!percentageDecimal || !Number.isFinite(percentage) || percentage <= 0) {
    throw new Error('Percentage must be a positive finite number.');
  }
  const resource = findResourceByName(state, resourceName);
  if (!resource) throw new Error(`Resource "${resourceName}" was not found in Resource Master.`);
  return {
    resource_name: resource.name,
    tenrox_code: tenroxCode,
    percentage: exactDecimalString(percentageText),
  };
}

function ensureManualMapperTotalsAtMost100(mappings) {
  const groups = new Map();
  mappings.forEach((mapping) => {
    const key = normalizeMatch(mapping.resource_name);
    const decimal = parseExactDecimal(mapping.percentage);
    const group = groups.get(key) || { name: mapping.resource_name, values: [] };
    group.values.push(decimal);
    groups.set(key, group);
  });
  groups.forEach((group) => {
    const scale = Math.max(...group.values.map((value) => value.scale));
    const total = group.values.reduce((sum, value) => sum + decimalUnits(value, scale), 0n);
    if (total > 100n * (10n ** BigInt(scale))) {
      throw new Error(`Percentages for "${group.name}" cannot exceed 100%.`);
    }
  });
}

export function saveDefaultMapperMapping(state, entry, editIndex = null) {
  const current = getDefaultMapperConfig();
  if (editIndex !== null && (!Number.isInteger(editIndex) || editIndex < 0 || editIndex >= current.mappings.length)) {
    throw new Error('The selected mapping no longer exists. Refresh the Default Mapper and try again.');
  }
  const mapping = normalizeManualMapperEntry(state, entry);
  const mappings = current.mappings.slice();
  if (editIndex === null) mappings.push(mapping);
  else mappings[editIndex] = mapping;

  const duplicateKeys = new Set();
  mappings.forEach((item) => {
    const key = `${normalizeMatch(item.resource_name)}::${normalizeMatch(item.tenrox_code)}`;
    if (duplicateKeys.has(key)) throw new Error(`Duplicate Resource Name + Tenrox Code combination: "${item.resource_name}" and "${item.tenrox_code}".`);
    duplicateKeys.add(key);
  });
  ensureManualMapperTotalsAtMost100(mappings);
  const config = { version: mapperVersion(mappings), mappings };
  localStorage.setItem(DEFAULT_MAPPER_STORAGE_KEY, JSON.stringify(config));
  return config;
}

export function deleteDefaultMapperMapping(index) {
  const current = getDefaultMapperConfig();
  if (!Number.isInteger(index) || index < 0 || index >= current.mappings.length) {
    throw new Error('The selected mapping no longer exists. Refresh the Default Mapper and try again.');
  }
  const mappings = current.mappings.filter((_, rowIndex) => rowIndex !== index);
  const config = { version: mapperVersion(mappings), mappings };
  localStorage.setItem(DEFAULT_MAPPER_STORAGE_KEY, JSON.stringify(config));
  return config;
}

function mapperGeneratedId(resourceId, tenroxCode, sourceAllocationId = '') {
  return `mapper:${encodeURIComponent(resourceId)}:${encodeURIComponent(tenroxCode)}:${encodeURIComponent(sourceAllocationId || 'target')}`;
}

function decimalUnitValue(value, scale) {
  const decimal = parseExactDecimal(value);
  if (!decimal || decimal.coefficient <= 0n || decimal.scale > scale) throw new Error('Story Points must be positive valid decimal values.');
  return decimalUnits(decimal, scale);
}

function createMapperGeneratedRow({ state, resourceId, tenroxCode, points, version, sourceAllocation = null, scale }) {
  const sourceWorkItemId = normalizeName(sourceAllocation?.work_item_id);
  const resolvedProgram = resolveProgramForImport(state, '', tenroxCode);
  return {
    id: mapperGeneratedId(resourceId, tenroxCode, sourceAllocation?.id),
    resource_id: resourceId,
    program_id: resolvedProgram.program_id,
    matching_program_ids: resolvedProgram.matching_program_ids,
    story_points: Number(points) / Number(10n ** BigInt(scale)),
    user_story_title: `Default Mapper - ${tenroxCode}`,
    tenrox_code: tenroxCode,
    mapper_generated: true,
    mapper_resource_id: resourceId,
    mapper_tenrox_code: tenroxCode,
    mapper_source_work_item_id: sourceWorkItemId,
    mapper_source_allocation_id: sourceAllocation?.id || '',
    mapper_config_version: version,
  };
}

function distributeMapperResource(state, resource, originalRows, previousGeneratedIds, mappings, version) {
  const sourceRows = originalRows.slice().sort((left, right) => {
    const leftWorkId = normalizeName(left.work_item_id);
    const rightWorkId = normalizeName(right.work_item_id);
    if (leftWorkId && rightWorkId) return leftWorkId.localeCompare(rightWorkId, undefined, { numeric: true }) || String(left.id).localeCompare(String(right.id));
    if (leftWorkId || rightWorkId) return leftWorkId ? -1 : 1;
    return String(left.id).localeCompare(String(right.id));
  });
  const parsedTargets = mappings.map((mapping) => ({ mapping, percentage: parseExactDecimal(mapping.percentage) }));
  const parsedStories = sourceRows.map((row) => ({
    row,
    points: parseExactDecimal(row.default_mapper_managed ? row.default_mapper_source_points : row.story_points),
  }));
  if (parsedStories.some(({ points }) => !points || points.coefficient <= 0n)) {
    throw new Error(`Resource "${resource.name}" has an invalid or non-positive Story Points value.`);
  }
  const scale = Math.max(12, ...parsedTargets.map(({ percentage }) => percentage.scale + 1), ...parsedStories.map(({ points }) => points.scale));
  if (scale > 15) throw new Error(`Resource "${resource.name}" exceeds the supported safe decimal precision for Default Mapper.`);
  const stepUnits = 5n * (10n ** BigInt(scale - 1));
  const percentageScale = Math.max(...parsedTargets.map(({ percentage }) => percentage.scale));
  const targetBuckets = parsedTargets.map(({ mapping, percentage }, index) => {
    const denominator = 5n * (10n ** BigInt(percentage.scale));
    const numerator = percentage.coefficient;
    const targetUnits = numerator / denominator;
    const remainder = numerator % denominator;
    return {
      mapping,
      index,
      targetUnits,
      remainder: remainder * (10n ** BigInt(percentageScale - percentage.scale)),
    };
  });
  let unitsToDistribute = 20n - targetBuckets.reduce((sum, bucket) => sum + bucket.targetUnits, 0n);
  targetBuckets.slice().sort((left, right) => (
    left.remainder === right.remainder ? left.index - right.index : left.remainder > right.remainder ? -1 : 1
  )).forEach((bucket) => {
    if (unitsToDistribute > 0n) {
      bucket.targetUnits += 1n;
      unitsToDistribute -= 1n;
    }
  });
  if (unitsToDistribute !== 0n) throw new Error(`Resource "${resource.name}" could not be apportioned into half-point targets.`);

  const activeBuckets = targetBuckets.filter((bucket) => bucket.targetUnits > 0n);
  const storyUnits = parsedStories.map(({ row, points }) => {
    const rawUnits = decimalUnits(points, scale);
    const roundedHalfUnits = (rawUnits + (stepUnits / 2n)) / stepUnits;
    return { row, halfUnits: roundedHalfUnits > 0n ? roundedHalfUnits : 1n };
  });
  const assignedStories = targetBuckets.map(() => []);
  storyUnits.forEach((story, index) => {
    const bucket = activeBuckets[index % activeBuckets.length];
    assignedStories[bucket.index].push(story);
  });
  const resultRows = [];
  const createdMapperRows = [];

  const generatedRow = (mapping, halfUnits, sourceAllocation = null) => {
    const generated = createMapperGeneratedRow({ state, resourceId: resource.id, tenroxCode: mapping.tenrox_code, points: halfUnits * stepUnits, version, sourceAllocation, scale });
    createdMapperRows.push(generated);
    return generated;
  };

  targetBuckets.forEach(({ mapping, targetUnits }, index) => {
    const bucketStories = assignedStories[index];
    let existingHalfUnits = bucketStories.reduce((sum, story) => sum + story.halfUnits, 0n);
    if (existingHalfUnits > targetUnits) {
      let excess = existingHalfUnits - targetUnits;
      const reducibleStories = bucketStories.slice().sort((left, right) => (
        left.halfUnits === right.halfUnits ? String(left.row.id).localeCompare(String(right.row.id)) : left.halfUnits > right.halfUnits ? -1 : 1
      ));
      for (const story of reducibleStories) {
        const reduction = story.halfUnits - 1n < excess ? story.halfUnits - 1n : excess;
        story.halfUnits -= reduction;
        excess -= reduction;
        if (excess === 0n) break;
      }
      if (excess > 0n) {
        throw new Error(`Resource "${resource.name}" has too many existing stories to fit the 10-point half-step target without zero-point rows.`);
      }
      existingHalfUnits = targetUnits;
    }

    bucketStories.forEach(({ row, halfUnits }) => {
      const points = Number(halfUnits * stepUnits) / Number(10n ** BigInt(scale));
      resultRows.push({
        ...row,
        story_points: points,
        tenrox_code: mapping.tenrox_code,
        default_mapper_managed: true,
        default_mapper_source_points: row.default_mapper_managed ? row.default_mapper_source_points : row.story_points,
        default_mapper_version: version,
      });
    });
    const missingHalfUnits = targetUnits - existingHalfUnits;
    if (missingHalfUnits > 0n) {
      const source = bucketStories[0]?.row || (sourceRows.length ? sourceRows[index % sourceRows.length] : null);
      resultRows.push(generatedRow(mapping, missingHalfUnits, source));
    }
  });

  const actualByCode = new Map(targetBuckets.map(({ mapping }) => [mapping.tenrox_code, 0n]));
  resultRows.forEach((row) => {
    if (!actualByCode.has(row.tenrox_code)) throw new Error(`Resource "${resource.name}" received an unconfigured Tenrox code.`);
    actualByCode.set(row.tenrox_code, actualByCode.get(row.tenrox_code) + decimalUnitValue(row.story_points, scale));
  });
  targetBuckets.forEach(({ mapping, targetUnits }) => {
    if (actualByCode.get(mapping.tenrox_code) !== targetUnits * stepUnits) {
      throw new Error(`Resource "${resource.name}" failed Tenrox target validation for ${mapping.tenrox_code}.`);
    }
  });
  if (resultRows.reduce((total, row) => total + decimalUnitValue(row.story_points, scale), 0n) !== 20n * stepUnits) {
    throw new Error(`Resource "${resource.name}" failed the 10-point total validation.`);
  }

  const planningRowsCreated = createdMapperRows.filter((row) => !previousGeneratedIds.has(row.id)).length;
  const storiesAdjusted = resultRows.filter((row) => !row.mapper_generated).filter((row) => {
    const previous = originalRows.find((original) => original.id === row.id);
    return previous && (Number(previous.story_points) !== Number(row.story_points) || normalizeMatch(previous.tenrox_code) !== normalizeMatch(row.tenrox_code));
  }).length;
  return { rows: resultRows, planningRowsCreated, storiesAdjusted };
}

export function applyDefaultMapper(state) {
  const config = getDefaultMapperConfig();
  if (!config.mappings.length) throw new Error('Import a valid Default Mapper CSV before applying the mapper.');
  const validated = validateMapperEntries(state, config.mappings, { skipUnknownResources: true });
  const version = config.version || mapperVersion(validated.mappings);
  const configuredResourceIds = new Set();
  const outcomes = [];
  let resourcesSkipped = new Set(config.mappings
    .filter((mapping) => !findResourceByName(state, mapping.resource_name))
    .map((mapping) => normalizeMatch(mapping.resource_name))).size;

  validated.groups.forEach((group) => {
    if (!group.resource) {
      resourcesSkipped += 1;
      return;
    }
    configuredResourceIds.add(group.resource.id);
    const resourceRows = state.allocations.filter((row) => row.resource_id === group.resource.id);
    const originalRows = resourceRows.filter((row) => !row.mapper_generated);
    const previousGeneratedIds = new Set(resourceRows.filter((row) => row.mapper_generated).map((row) => row.id));
    outcomes.push({ resourceId: group.resource.id, ...distributeMapperResource(state, group.resource, originalRows, previousGeneratedIds, group.mappings, version) });
  });

  const unconfiguredPlanningResourceIds = new Set(state.allocations
    .filter((row) => !configuredResourceIds.has(row.resource_id) && !row.mapper_generated)
    .map((row) => row.resource_id));
  resourcesSkipped += unconfiguredPlanningResourceIds.size;
  const nextAllocations = state.allocations.filter((row) => !configuredResourceIds.has(row.resource_id));
  outcomes.forEach((outcome) => nextAllocations.push(...outcome.rows));
  const summary = {
    resources_processed: outcomes.length,
    stories_adjusted: outcomes.reduce((sum, outcome) => sum + outcome.storiesAdjusted, 0),
    planning_rows_created: outcomes.reduce((sum, outcome) => sum + outcome.planningRowsCreated, 0),
    resources_skipped: resourcesSkipped,
  };
  state.allocations = nextAllocations;
  return summary;
}

function snapshotKey(monthIndex, year) {
  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return `${SNAPSHOT_PREFIX}${monthNames[Number(monthIndex) || 0]}_${year}`;
}

function findResourceByName(state, name) {
  const lookup = normalizeMatch(name);
  return state.resources.find((resource) => normalizeMatch(resource.name) === lookup) || null;
}

function findResourceByEmail(state, email) {
  const lookup = normalizeEmail(email);
  if (!lookup) return null;
  return state.resources.find((resource) => normalizeEmail(resource.email) === lookup) || null;
}

function findResourceForAssignedTo(state, assignedToValue) {
  const parsed = parseAssignedTo(assignedToValue);
  return findResourceByEmail(state, parsed.email) || findResourceByName(state, parsed.name || parsed.raw) || null;
}

function findProgramByName(state, name) {
  const lookup = normalizeMatch(name);
  return state.programs.find((program) => normalizeMatch(program.name) === lookup) || null;
}

function findProgramByTenrox(state, tenroxCode) {
  const lookup = normalizeTenrox(tenroxCode).toLowerCase();
  return findProgramsByTenrox(state, tenroxCode)[0] || null;
}

function findProgramsByTenrox(state, tenroxCode) {
  const lookup = normalizeTenrox(tenroxCode).toLowerCase();
  return state.programs.filter((program) => (
    normalizeTenrox(program.tenrox_code).toLowerCase() === lookup
    && !['unknown', 'select program'].includes(normalizeMatch(program.name))
  ));
}

function sortResources(resources) {
  return [...resources].sort((left, right) => left.name.localeCompare(right.name));
}

function sortPrograms(programs) {
  return [...programs].sort((left, right) => {
    const nameComparison = left.name.localeCompare(right.name);
    if (nameComparison !== 0) return nameComparison;
    return normalizeTenrox(left.tenrox_code).localeCompare(normalizeTenrox(right.tenrox_code));
  });
}

function computeAllocation(storyPoints) {
  return (Number(storyPoints) || 0) / 10;
}

function computeHours(storyPoints, monthlyHours) {
  return round2(computeAllocation(storyPoints) * (Number(monthlyHours) || 0));
}

function formatAllocationSummaryValue(value) {
  return Number(round4(value).toFixed(2)).toString();
}

function formatAllocationFte(value) {
  const formatted = round4(value).toFixed(4).replace(/0+$/, '');
  return formatted.endsWith('.') ? `${formatted}0` : formatted;
}

function ensureResourceCapacity(state, resourceId, nextAllocations, excludedAllocationId = null) {
  const resource = state.resources.find((item) => item.id === resourceId);
  const maxCapacity = Number.isFinite(Number(resource?.max_capacity)) ? Number(resource.max_capacity) : 1;
  const totalAllocation = nextAllocations
    .filter((allocation) => allocation.resource_id === resourceId && allocation.id !== excludedAllocationId)
    .reduce((sum, allocation) => sum + computeAllocation(allocation.story_points), 0);

  if (round4(totalAllocation) > round4(maxCapacity)) {
    throw new Error(`${resource?.name || 'Resource'} exceeds maximum capacity of ${formatAllocationSummaryValue(maxCapacity)}.`);
  }
}

function ensureNoOrphans(state, resourceId, programId) {
  if (!state.resources.some((resource) => resource.id === resourceId)) {
    throw new Error('Resource must exist before allocation.');
  }
  if (!state.programs.some((program) => program.id === programId)) {
    throw new Error('Program must exist before allocation.');
  }
}

function upsertResourceRecord(state, { name, email, region, max_capacity = 1 }, { updateExisting = true } = {}) {
  const normalizedName = normalizeName(name);
  if (!normalizedName) throw new Error('Resource name is required.');
  const normalizedEmail = normalizeEmail(email);
  const normalizedRegion = normalizeRegion(region);
  const existing = findResourceByEmail(state, normalizedEmail) || findResourceByName(state, normalizedName);

  if (existing) {
    if (updateExisting) {
      existing.name = normalizedName;
      existing.email = normalizedEmail;
      existing.region = normalizedRegion;
      existing.max_capacity = max_capacity;
    }
    return existing;
  }

  const resource = {
    id: makeId('resource'),
    name: normalizedName,
    email: normalizedEmail,
    region: normalizedRegion,
    max_capacity,
  };
  state.resources.push(resource);
  return resource;
}

function upsertProgramRecord(state, { name, tenrox_code }, { updateExisting = true, allowUnknownComposite = false } = {}) {
  const normalizedName = normalizeName(name);
  const normalizedTenrox = normalizeTenrox(tenrox_code);
  if (!normalizedName) throw new Error('Program name is required.');

  let existing = findProgramByName(state, normalizedName);
  if (
    allowUnknownComposite &&
    normalizedName === 'Unknown' &&
    normalizedTenrox !== 'N/A'
  ) {
    existing = state.programs.find((program) => program.name === 'Unknown' && normalizeTenrox(program.tenrox_code) === normalizedTenrox) || existing;
  }

  if (existing) {
    if (updateExisting) {
      existing.name = normalizedName;
      existing.tenrox_code = normalizedTenrox;
    }
    return existing;
  }

  const program = {
    id: makeId('program'),
    name: normalizedName,
    tenrox_code: normalizedTenrox,
  };
  state.programs.push(program);
  return program;
}

function resolveProgramForImport(state, rawProgram, rawTenroxCode) {
  const normalizedProgram = normalizeName(rawProgram);
  const normalizedTenrox = normalizeTenrox(rawTenroxCode);
  const byName = normalizedProgram && !['unknown', 'select program'].includes(normalizeMatch(normalizedProgram))
    ? findProgramByName(state, normalizedProgram)
    : null;
  if (byName) {
    return { name: byName.name, tenrox_code: normalizeTenrox(byName.tenrox_code || normalizedTenrox), program_id: byName.id, matching_program_ids: [] };
  }
  const byTenrox = normalizedTenrox !== 'N/A' ? findProgramsByTenrox(state, normalizedTenrox) : [];
  if (byTenrox.length === 1) {
    return {
      name: byTenrox[0].name,
      tenrox_code: normalizeTenrox(byTenrox[0].tenrox_code),
      program_id: byTenrox[0].id,
      matching_program_ids: [],
    };
  }
  if (byTenrox.length > 1) {
    return {
      name: 'Select Program',
      tenrox_code: normalizedTenrox,
      program_id: '',
      matching_program_ids: byTenrox.map((program) => program.id),
    };
  }
  return { name: 'Unknown', tenrox_code: normalizedTenrox, program_id: '', matching_program_ids: [] };
}

function createResolvedAllocation(state, allocation) {
  const resource = state.resources.find((item) => item.id === allocation.resource_id);
  const candidateProgram = state.programs.find((item) => item.id === allocation.program_id);
  const assignedProgram = candidateProgram && !['unknown', 'select program'].includes(normalizeMatch(candidateProgram.name))
    ? candidateProgram
    : null;
  const tenroxResolution = assignedProgram ? null : resolveProgramForImport(state, '', allocation.tenrox_code);
  const resolvedProgramId = assignedProgram?.id || tenroxResolution?.program_id || '';
  const program = assignedProgram || state.programs.find((item) => item.id === resolvedProgramId);
  const matchingProgramIds = assignedProgram
    ? (allocation.matching_program_ids || [])
    : (tenroxResolution?.program_id ? [] : (allocation.matching_program_ids?.length ? allocation.matching_program_ids : tenroxResolution?.matching_program_ids || []));
  const monthlyHours = Number(state.config.monthly_hours) || 0;
  const allocationPercentage = computeAllocation(allocation.story_points);

  return {
    ...allocation,
    program_id: resolvedProgramId,
    matching_program_ids: matchingProgramIds,
    resource_name: resource?.name || 'Unknown',
    region: resource?.region || 'Unknown',
    program_name: program?.name || tenroxResolution?.name || 'Unknown',
    tenrox_code: normalizeTenrox(allocation.tenrox_code) !== 'N/A' ? normalizeTenrox(allocation.tenrox_code) : normalizeTenrox(program?.tenrox_code),
    user_story_title: normalizeName(allocation.user_story_title),
    allocation_percentage: allocationPercentage,
    hours: round2(allocationPercentage * monthlyHours),
  };
}

function generateProgramResourceSummary(programId, allocations) {
  const groupedAllocations = allocations
    .filter((allocation) => allocation.program_id === programId)
    .reduce((groups, allocation) => {
      const key = `${allocation.program_id}::${allocation.resource_name}`;
      const current = groups.get(key) || {
        resource_name: allocation.resource_name,
        allocation_percentage: 0,
      };
      current.allocation_percentage += Number(allocation.allocation_percentage) || 0;
      groups.set(key, current);
      return groups;
    }, new Map());

  return [...groupedAllocations.values()]
    .sort((left, right) => {
      const leftIsKarthikeyan = normalizeMatch(left.resource_name).split(' ')[0] === 'karthikeyan';
      const rightIsKarthikeyan = normalizeMatch(right.resource_name).split(' ')[0] === 'karthikeyan';
      if (leftIsKarthikeyan !== rightIsKarthikeyan) return leftIsKarthikeyan ? -1 : 1;
      return right.allocation_percentage - left.allocation_percentage || left.resource_name.localeCompare(right.resource_name);
    })
    .map((allocation) => `${allocation.resource_name} (${formatAllocationFte(allocation.allocation_percentage)})`)
    .join(', ');
}

export function buildDashboard(state) {
  const monthlyHours = Number(state.config.monthly_hours) || 0;
  const totalResources = Number(state.config.total_resources) || 0;
  const allocations = state.allocations.map((allocation) => createResolvedAllocation(state, allocation));
  const usedCapacity = round4(allocations.reduce((sum, allocation) => sum + allocation.allocation_percentage, 0));
  const remainingCapacity = round4(totalResources - usedCapacity);

  const resourceUtilization = sortResources(state.resources).map((resource) => {
    const resourceAllocations = allocations.filter((allocation) => allocation.resource_id === resource.id);
    const totalAllocation = round4(resourceAllocations.reduce((sum, allocation) => sum + allocation.allocation_percentage, 0));
    const maxCapacity = Number.isFinite(Number(resource.max_capacity)) ? Number(resource.max_capacity) : 1;
    return {
      ...resource,
      allocation_percentage: totalAllocation,
      remaining_capacity: round4(Math.max(0, maxCapacity - totalAllocation)),
      allocated_hours: round2(totalAllocation * monthlyHours),
      allocations: resourceAllocations,
    };
  });

  const programSummary = sortPrograms(state.programs).map((program) => {
    const programAllocations = allocations.filter((allocation) => allocation.program_id === program.id);
    const regionTotal = (region) => round4(
      programAllocations
        .filter((allocation) => allocation.region === region)
        .reduce((sum, allocation) => sum + allocation.allocation_percentage, 0),
    );
    const totalProgramResources = round4(programAllocations.reduce((sum, allocation) => sum + allocation.allocation_percentage, 0));
    return {
      ...program,
      india_resources: regionTotal('India'),
      usa_resources: regionTotal('USA'),
      europe_resources: regionTotal('Europe'),
      total_program_resources: totalProgramResources,
      percent_of_total_resources: totalResources > 0 ? round4(totalProgramResources / totalResources) : 0,
      no_of_resources: totalProgramResources,
      forecast_hours: round2(totalProgramResources * monthlyHours),
      resource_allocation_summary: generateProgramResourceSummary(program.id, allocations),
    };
  });

  return {
    planning_period: {
      total_hours: monthlyHours,
    },
    config: state.config,
    totals: {
      total_resources: totalResources,
      monthly_hours: monthlyHours,
      total_capacity_hours: round2(totalResources * monthlyHours),
      used_capacity: usedCapacity,
      used_capacity_hours: round2(usedCapacity * monthlyHours),
      remaining_capacity: remainingCapacity,
      remaining_capacity_hours: round2(remainingCapacity * monthlyHours),
    },
    resource_utilization: resourceUtilization,
    program_summary: programSummary,
    allocations,
  };
}

export function importResourcesRows(state, rows) {
  const previousResources = state.resources;
  const nextResources = [];
  rows.forEach((row) => {
    const name = normalizeName(row['Resource Name'] ?? row.resource_name ?? row.ResourceName ?? row.name);
    if (!name) return;
    const email = normalizeEmail(row.Email ?? row.email);
    const region = normalizeRegion(row.Region ?? row.region);
    const existing = (email ? previousResources.find((resource) => normalizeEmail(resource.email) === email) : null)
      || previousResources.find((resource) => normalizeMatch(resource.name) === normalizeMatch(name));
    if (nextResources.some((resource) => normalizeEmail(resource.email) === email && email)) return;
    if (nextResources.some((resource) => normalizeMatch(resource.name) === normalizeMatch(name))) return;
    nextResources.push({
      id: existing?.id || makeId('resource'),
      name,
      email,
      region,
      max_capacity: Number.isFinite(Number(existing?.max_capacity)) ? Number(existing.max_capacity) : 1,
    });
  });
  state.resources = nextResources;
  const validIds = new Set(nextResources.map((resource) => resource.id));
  state.allocations = state.allocations.filter((allocation) => validIds.has(allocation.resource_id));
  return nextResources.length;
}

export function importProgramsRows(state, rows) {
  const previousPrograms = state.programs;
  const nextPrograms = [];
  const usedProgramIds = new Set();
  rows.forEach((row) => {
    const name = normalizeName(row['Program Name'] ?? row.program_name ?? row.ProgramName ?? row.name);
    if (!name) return;
    const tenrox_code = normalizeTenrox(row['Tenrox Code'] ?? row['Tenrox Project ID'] ?? row.tenrox_code);
    const existing = previousPrograms.find((program) => normalizeMatch(program.name) === normalizeMatch(name));
    if (nextPrograms.some((program) => normalizeMatch(program.name) === normalizeMatch(name))) return;
    const id = existing?.id && !usedProgramIds.has(existing.id) ? existing.id : makeId('program');
    usedProgramIds.add(id);
    nextPrograms.push({
      id,
      name,
      tenrox_code,
    });
  });
  state.programs = nextPrograms;
  const validIds = new Set(nextPrograms.map((program) => program.id));
  state.allocations = state.allocations.filter((allocation) => validIds.has(allocation.program_id));
  return nextPrograms.length;
}

function readAzureValue(row, aliases) {
  const keys = Object.keys(row);
  const key = keys.find((candidate) => aliases.includes(candidate.trim().toLowerCase()));
  return key ? row[key] : '';
}

export function previewAzureImport(state, rows) {
  const monthlyHours = Number(state.config.monthly_hours) || 0;
  const previewRows = rows.flatMap((row) => {
    const assignedTo = normalizeName(readAzureValue(row, ['assigned to', 'assigned_to', 'assignedto']));
    const rawStoryPoints = readAzureValue(row, ['story points', 'story_points', 'storypoints']);
    const storyPoints = Number(rawStoryPoints);
    const rawProgram = normalizeName(readAzureValue(row, ['program', 'program / area', 'area']));
    const tenroxCode = normalizeTenrox(readAzureValue(row, ['tenrox project id', 'tenrox code', 'tenroxcode', 'tenrox_project_id']));
    const userStoryTitle = normalizeName(readAzureValue(row, ['user story title', 'user_story_title', 'title']));
    const workItemId = normalizeName(readAzureValue(row, ['id', 'work item id', 'work_item_id', 'workitemid', 'azure work item id']));

    if (!assignedTo || String(rawStoryPoints).trim() === '' || !Number.isFinite(storyPoints) || storyPoints <= 0) return [];

    const resolvedProgram = resolveProgramForImport(state, rawProgram, tenroxCode);
    const allocationPercentage = computeAllocation(storyPoints);
    const matchedResource = findResourceForAssignedTo(state, assignedTo);
    const parsedAssignedTo = parseAssignedTo(assignedTo);

    return [{
      id: makeId('preview'),
      assigned_to: matchedResource?.name || parsedAssignedTo.name || parsedAssignedTo.raw,
      assigned_to_email: matchedResource?.email || parsedAssignedTo.email || '',
      raw_assigned_to: assignedTo,
      user_story_title: userStoryTitle,
      work_item_id: workItemId,
      story_points: storyPoints,
      program: resolvedProgram.name,
      program_id: resolvedProgram.program_id,
      matching_program_ids: resolvedProgram.matching_program_ids,
      tenrox_code: resolvedProgram.tenrox_code,
      allocation_percentage: allocationPercentage,
      hours: round2(allocationPercentage * monthlyHours),
    }];
  });

  state.previewRows = previewRows;
  return previewRows;
}

function mergeAllocation(state, payload, existingId = null) {
  const resourceId = payload.resource_id;
  const programId = payload.program_id;
  const storyPoints = Number(payload.story_points);

  if (!Number.isFinite(storyPoints) || storyPoints <= 0) {
    throw new Error('Story points must be greater than 0.');
  }

  ensureNoOrphans(state, resourceId, programId);

  let nextAllocations = state.allocations.map((allocation) => ({ ...allocation }));
  const savedId = existingId || makeId('allocation');

  if (existingId) {
    nextAllocations = nextAllocations.map((allocation) => (
      allocation.id === existingId
        ? {
            ...allocation,
            resource_id: resourceId,
            program_id: programId,
            story_points: storyPoints,
            user_story_title: normalizeName(payload.user_story_title),
            work_item_id: normalizeName(payload.work_item_id ?? allocation.work_item_id),
            default_mapper_source_points: payload.default_mapper_source_points ?? allocation.default_mapper_source_points,
            matching_program_ids: Array.isArray(payload.matching_program_ids) ? payload.matching_program_ids : [],
            tenrox_code: normalizeTenrox(payload.tenrox_code || allocation.tenrox_code),
          }
        : allocation
    ));
  } else {
    nextAllocations.push({
      id: savedId,
      resource_id: resourceId,
      program_id: programId,
      story_points: storyPoints,
      user_story_title: normalizeName(payload.user_story_title),
      work_item_id: normalizeName(payload.work_item_id),
      matching_program_ids: Array.isArray(payload.matching_program_ids) ? payload.matching_program_ids : [],
      tenrox_code: normalizeTenrox(payload.tenrox_code),
    });
  }

  ensureResourceCapacity(state, resourceId, nextAllocations);
  if (existingId) {
    const previous = state.allocations.find((allocation) => allocation.id === existingId);
    if (previous && previous.resource_id !== resourceId) {
      ensureResourceCapacity(state, previous.resource_id, nextAllocations);
    }
  }

  state.allocations = nextAllocations;
  return state.allocations.find((allocation) => allocation.id === savedId);
}

export function createAllocationRecord(state, payload) {
  return mergeAllocation(state, payload);
}

export function updateAllocationRecord(state, id, payload) {
  const existing = state.allocations.find((allocation) => allocation.id === id);
  if (!existing) throw new Error('Allocation not found.');
  if (!payload.program_id && !existing.program_id) {
    if (!state.resources.some((resource) => resource.id === payload.resource_id)) {
      throw new Error('Resource must exist before allocation.');
    }
    const nextAllocations = state.allocations.map((allocation) => (
      allocation.id === id
        ? {
            ...allocation,
            resource_id: payload.resource_id,
            story_points: Number(payload.story_points),
            user_story_title: payload.user_story_title ?? existing.user_story_title,
            work_item_id: payload.work_item_id ?? existing.work_item_id,
            default_mapper_source_points: existing.default_mapper_managed && Number(payload.story_points) !== Number(existing.story_points)
              ? Number(payload.story_points)
              : existing.default_mapper_source_points,
            matching_program_ids: payload.matching_program_ids ?? existing.matching_program_ids ?? [],
            tenrox_code: normalizeTenrox(payload.tenrox_code || existing.tenrox_code),
          }
        : allocation
    ));
    ensureResourceCapacity(state, payload.resource_id, nextAllocations);
    state.allocations = nextAllocations;
    return state.allocations.find((allocation) => allocation.id === id);
  }
  return mergeAllocation(state, {
    resource_id: payload.resource_id,
    program_id: payload.program_id,
    story_points: Number(payload.story_points),
    user_story_title: payload.user_story_title ?? existing.user_story_title,
    work_item_id: payload.work_item_id ?? existing.work_item_id,
    default_mapper_source_points: existing.default_mapper_managed && Number(payload.story_points) !== Number(existing.story_points)
      ? Number(payload.story_points)
      : existing.default_mapper_source_points,
    matching_program_ids: payload.matching_program_ids ?? existing.matching_program_ids ?? [],
    tenrox_code: payload.tenrox_code ?? existing.tenrox_code,
  }, id);
}

export function deleteAllocationRecord(state, id) {
  state.allocations = state.allocations.filter((allocation) => allocation.id !== id);
}

export function commitPreviewRows(state) {
  const committed = [];

  state.previewRows.forEach((preview) => {
    let resource = findResourceByEmail(state, preview.assigned_to_email) || findResourceByName(state, preview.assigned_to);
    if (!resource) {
      resource = upsertResourceRecord(state, {
        name: preview.assigned_to,
        email: preview.assigned_to_email,
        region: 'Unknown',
        max_capacity: 1,
      }, { updateExisting: false });
    }

    if (preview.program_id) {
      committed.push(createAllocationRecord(state, {
        resource_id: resource.id,
        program_id: preview.program_id,
        story_points: Number(preview.story_points),
        user_story_title: preview.user_story_title,
        work_item_id: preview.work_item_id,
        matching_program_ids: preview.matching_program_ids,
        tenrox_code: preview.tenrox_code,
      }));
      return;
    }

    if (preview.program === 'Select Program' && preview.matching_program_ids?.length > 1) {
      const nextAllocations = [
        ...state.allocations,
        {
          id: makeId('allocation'),
          resource_id: resource.id,
          program_id: '',
          story_points: Number(preview.story_points),
          user_story_title: preview.user_story_title,
          work_item_id: preview.work_item_id,
          matching_program_ids: preview.matching_program_ids,
          tenrox_code: preview.tenrox_code,
        },
      ];
      ensureResourceCapacity(state, resource.id, nextAllocations);
      const pendingAllocation = nextAllocations[nextAllocations.length - 1];
      state.allocations = nextAllocations;
      committed.push(pendingAllocation);
      return;
    }

    const program = upsertProgramRecord(
      state,
      { name: preview.program || 'Unknown', tenrox_code: preview.tenrox_code || 'N/A' },
      { updateExisting: preview.program !== 'Unknown', allowUnknownComposite: true },
    );

    committed.push(createAllocationRecord(state, {
      resource_id: resource.id,
      program_id: program.id,
      story_points: Number(preview.story_points),
      user_story_title: preview.user_story_title,
      work_item_id: preview.work_item_id,
      matching_program_ids: preview.matching_program_ids,
      tenrox_code: preview.tenrox_code,
    }));
  });

  state.previewRows = [];
  return committed;
}

export function updateConfigRecord(state, payload) {
  state.config = {
    ...state.config,
    total_resources: payload.total_resources === '' || payload.total_resources === undefined ? state.config.total_resources : round4(payload.total_resources),
    monthly_hours: payload.monthly_hours === '' || payload.monthly_hours === undefined ? state.config.monthly_hours : round2(payload.monthly_hours),
    selected_month: payload.selected_month === undefined ? state.config.selected_month : Number(payload.selected_month),
    selected_year: payload.selected_year === undefined ? state.config.selected_year : Number(payload.selected_year),
  };
  return state.config;
}

export function createResourceRecord(state, payload) {
  return upsertResourceRecord(state, payload, { updateExisting: true });
}

export function createProgramRecord(state, payload) {
  return upsertProgramRecord(state, payload, { updateExisting: true });
}

export function addManagedProgramRecord(state, payload) {
  const name = normalizeName(payload.name);
  const tenroxCode = normalizeName(payload.tenrox_code);
  if (!name || !tenroxCode) {
    throw new Error('Program Name and Tenrox Code are required.');
  }

  const duplicate = state.programs.some((program) => (
    normalizeMatch(program.name) === normalizeMatch(name)
    && normalizeMatch(program.tenrox_code) === normalizeMatch(tenroxCode)
  ));
  if (duplicate) throw new Error('Program already exists.');

  const program = { id: makeId('program'), name, tenrox_code: tenroxCode };
  state.programs.push(program);
  return program;
}

export function removeManagedProgramRecord(state, payload) {
  const name = normalizeName(payload.name);
  const tenroxCode = normalizeName(payload.tenrox_code);
  if (!name || !tenroxCode) {
    throw new Error('Program Name and Tenrox Code are required.');
  }

  const programIndex = state.programs.findIndex((program) => (
    normalizeMatch(program.name) === normalizeMatch(name)
    && normalizeMatch(program.tenrox_code) === normalizeMatch(tenroxCode)
  ));
  if (programIndex === -1) {
    throw new Error('Program Name and Tenrox Code do not match an existing program. Nothing was removed.');
  }

  const [removedProgram] = state.programs.splice(programIndex, 1);
  return removedProgram;
}

export function clearCurrentPlanning(state) {
  state.allocations = [];
  state.previewRows = [];
}

export function createOvertimeEntryRecord(state, payload) {
  const resourceName = normalizeName(payload.resource_name);
  const tenroxCode = normalizeName(payload.tenrox_code);
  const otHours = Number(payload.ot_hours);
  if (!resourceName) throw new Error('Resource name is required for an OT entry.');
  if (!Number.isFinite(otHours) || otHours <= 0) throw new Error('OT hours must be a positive number.');
  if (!tenroxCode) throw new Error('Tenrox Code is required for an OT entry.');

  if (!Array.isArray(state.overtime_entries)) state.overtime_entries = [];
  const entry = {
    id: makeId('overtime'),
    resource_name: resourceName,
    ot_hours: otHours,
    tenrox_code: tenroxCode,
  };
  state.overtime_entries.push(entry);
  return entry;
}

export function deleteOvertimeEntryRecord(state, id) {
  state.overtime_entries = (state.overtime_entries || []).filter((entry) => entry.id !== id);
  return state.overtime_entries;
}

export function deletePreviewRow(state, previewRowId) {
  state.previewRows = state.previewRows.filter((row) => row.id !== previewRowId);
  return state.previewRows;
}

export function listResources(state) {
  return sortResources(state.resources);
}

export function listPrograms(state) {
  return sortPrograms(state.programs);
}

export function saveSnapshot(state) {
  const key = snapshotKey(state.config.selected_month, state.config.selected_year);
  const updated = localStorage.getItem(key) !== null;
  localStorage.setItem(key, JSON.stringify({
    resources: state.resources,
    programs: state.programs,
    allocations: state.allocations,
    config: state.config,
  }));
  return { key, updated };
}

export function listSnapshots() {
  const snapshots = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (!key?.startsWith(SNAPSHOT_PREFIX)) continue;
    snapshots.push({
      key,
      label: key.replace(SNAPSHOT_PREFIX, '').replace('_', ' '),
    });
  }
  return snapshots.sort((left, right) => left.key.localeCompare(right.key));
}

export function loadSnapshot(state, key) {
  const raw = localStorage.getItem(key);
  if (!raw) throw new Error('Snapshot not found.');
  const snapshot = JSON.parse(raw);
  state.resources = Array.isArray(snapshot.resources) ? snapshot.resources : [];
  state.programs = Array.isArray(snapshot.programs) ? snapshot.programs : [];
  state.allocations = Array.isArray(snapshot.allocations) ? snapshot.allocations : [];
  state.config = { ...state.config, ...(snapshot.config || {}) };
  state.previewRows = [];
}
