import {
  buildDashboard,
  applyDefaultMapper,
  clearCurrentPlanning,
  commitPreviewRows,
  addManagedProgramRecord,
  createAllocationRecord,
  createProgramRecord,
  createResourceRecord,
  createOvertimeEntryRecord,
  deleteAllocationRecord,
  deleteDefaultMapperMapping,
  deletePreviewRow,
  deleteOvertimeEntryRecord,
  getDefaultMapperConfig,
  importDefaultMapperRows,
  saveDefaultMapperMapping,
  importProgramsRows,
  importResourcesRows,
  listSnapshots,
  listPrograms,
  listResources,
  loadSnapshot,
  previewAzureImport,
  readState,
  removeManagedProgramRecord,
  saveSnapshot,
  updateAllocationRecord,
  updateConfigRecord,
  writeState,
} from './lib/rmsEngine.js';

async function parseCsv(text) {
  const { default: Papa } = await import('papaparse');
  const parsed = Papa.parse(text, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (header) => header.trim(),
  });

  if (parsed.errors?.length) {
    const firstError = parsed.errors[0];
    throw new Error(firstError.message || 'CSV parsing failed.');
  }

  return parsed.data;
}

async function parseCsvFile(file) {
  const text = await file.text();
  return parseCsv(text);
}

function withState(mutator) {
  const state = readState();
  const result = mutator(state);
  writeState(state);
  return result;
}

function styleHeader(row) {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF18202F' } };
  row.alignment = { vertical: 'middle' };
}

function applyBorders(sheet) {
  sheet.eachRow((row) => {
    row.eachCell((cell) => {
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFD9DEE8' } },
        left: { style: 'thin', color: { argb: 'FFD9DEE8' } },
        bottom: { style: 'thin', color: { argb: 'FFD9DEE8' } },
        right: { style: 'thin', color: { argb: 'FFD9DEE8' } },
      };
    });
  });
}

function autoWidth(sheet) {
  sheet.columns.forEach((column) => {
    let max = 12;
    column.eachCell({ includeEmpty: true }, (cell) => {
      max = Math.max(max, String(cell.value ?? '').length + 2);
    });
    column.width = Math.min(max, 40);
  });
}

function putKarthikeyanFirst(summary) {
  const entries = String(summary || '').split(/,\s*/).filter(Boolean);
  const karthikeyanIndex = entries.findIndex((entry) => /karthikeyan/i.test(entry));
  if (karthikeyanIndex > 0) entries.unshift(entries.splice(karthikeyanIndex, 1)[0]);
  return entries.join(', ');
}

async function exportExcelWorkbook() {
  const { default: ExcelJS } = await import('exceljs');
  const state = readState();
  const dashboard = buildDashboard(state);
  const overtimeEntries = Array.isArray(state.overtime_entries) ? state.overtime_entries : [];
  const exportRows = dashboard.program_summary
    .filter((program) => Number(program.total_program_resources) > 0)
    .sort((left, right) => Number(/karthikeyan/i.test(right.resource_allocation_summary || '')) - Number(/karthikeyan/i.test(left.resource_allocation_summary || '')));
  const usedResources = exportRows.reduce((sum, program) => sum + Number(program.total_program_resources || 0), 0);
  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const exportMonth = monthNames[Number(dashboard.config?.selected_month) || 0] || monthNames[0];
  const exportYear = Number(dashboard.config?.selected_year) || new Date().getFullYear();
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Energizers RMS';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Resource Plan', { views: [{ state: 'frozen', ySplit: 8 }] });
  sheet.addRows([
    ['Metric', 'Value'],
    ['Month', exportMonth],
    ['Year', exportYear],
    ['Total Resource', dashboard.totals.total_resources],
    ['No of Resources', usedResources],
    ['No of Hours/month Per Res', dashboard.totals.monthly_hours],
    ['Total No of hours', dashboard.totals.total_capacity_hours],
    [],
    ['Program Name', 'Tenrox Code', 'India', 'USA', 'Europe', 'No of Resources', 'Forecast Hours', '% of Resources', 'Resource Summary'],
  ]);

  styleHeader(sheet.getRow(1));
  styleHeader(sheet.getRow(9));

  exportRows.forEach((program) => {
    sheet.addRow([
      program.name,
      program.tenrox_code || 'N/A',
      program.india_resources,
      program.usa_resources,
      program.europe_resources,
      program.no_of_resources,
      program.forecast_hours,
      program.percent_of_total_resources,
      putKarthikeyanFirst(program.resource_allocation_summary),
    ]);
  });

  sheet.addRow([]);
  sheet.addRow([]);
  const overtimeTitle = sheet.addRow(['Overtime Summary']);
  overtimeTitle.font = { bold: true, color: { argb: 'FF17365D' }, size: 12 };

  const overtimeMetricsHeader = sheet.addRow(['Metric', 'Value']);
  styleHeader(overtimeMetricsHeader);
  const totalOvertimeHours = overtimeEntries.reduce((total, entry) => total + (Number(entry.ot_hours) || 0), 0);
  const totalOvertimeRow = sheet.addRow(['Total OT Hours', totalOvertimeHours]);
  totalOvertimeRow.getCell(2).numFmt = '0.00';
  sheet.addRow(['Number of OT Entries', overtimeEntries.length]);

  sheet.addRow([]);
  const overtimeTableHeader = sheet.addRow(['Resource Name', 'OT Hours', 'Tenrox Code']);
  styleHeader(overtimeTableHeader);
  overtimeEntries.forEach((entry) => {
    const row = sheet.addRow([entry.resource_name, Number(entry.ot_hours) || 0, entry.tenrox_code]);
    row.getCell(2).numFmt = '0.00';
  });

  const mapperRows = state.allocations.filter((allocation) => allocation.default_mapper_managed || allocation.mapper_generated);
  if (mapperRows.length) {
    sheet.addRow([]);
    const mapperTitle = sheet.addRow(['Default Mapper Planning Rows']);
    mapperTitle.font = { bold: true, color: { argb: 'FF17365D' }, size: 12 };
    styleHeader(sheet.addRow(['Resource Name', 'Story Points', 'Program Name', 'Tenrox Code', 'User Story Title', 'Work Item ID', 'Mapper Generated', 'Source Work Item ID']));
    mapperRows.forEach((allocation) => {
      const resource = state.resources.find((item) => item.id === allocation.resource_id);
      const resolvedAllocation = dashboard.allocations.find((item) => item.id === allocation.id);
      const program = state.programs.find((item) => item.id === resolvedAllocation?.program_id);
      const row = sheet.addRow([
        resource?.name || 'Unknown',
        Number(allocation.story_points) || 0,
        program?.name || (resolvedAllocation?.matching_program_ids?.length ? 'Select Program' : resolvedAllocation?.program_name || 'Unknown'),
        allocation.tenrox_code || program?.tenrox_code || 'N/A',
        allocation.user_story_title || '',
        allocation.work_item_id || '',
        allocation.mapper_generated ? 'Yes' : 'No',
        allocation.mapper_generated ? allocation.mapper_source_work_item_id || '' : '',
      ]);
      row.getCell(2).numFmt = '0.00##########';
    });
  }

  ['C', 'D', 'E', 'F'].forEach((column) => {
    sheet.getColumn(column).numFmt = '0.00##';
  });
  sheet.getColumn('G').numFmt = '0.00';
  sheet.getColumn('H').numFmt = '0.00%';
  sheet.getColumn('I').alignment = { wrapText: true, vertical: 'top' };
  sheet.getColumn('I').width = 64;

  applyBorders(sheet);
  autoWidth(sheet);
  sheet.getColumn('I').width = 64;

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Energizers RMS ${exportMonth} ${exportYear}.xlsx`;
  link.click();
  URL.revokeObjectURL(url);
}

export const api = {
  dashboard: async () => buildDashboard(readState()),
  resources: async () => listResources(readState()),
  programs: async () => listPrograms(readState()),
  planningPeriods: async () => [],
  config: async () => readState().config,
  updateConfig: async (body) => withState((state) => updateConfigRecord(state, body)),
  createResource: async (body) => withState((state) => createResourceRecord(state, body)),
  createProgram: async (body) => withState((state) => createProgramRecord(state, body)),
  addProgram: async (body) => withState((state) => addManagedProgramRecord(state, body)),
  removeProgram: async (body) => withState((state) => removeManagedProgramRecord(state, body)),
  createAllocation: async (body) => withState((state) => createAllocationRecord(state, {
    resource_id: body.resource_id,
    program_id: body.program_id,
    story_points: body.story_points,
  })),
  updateAllocation: async (id, body) => withState((state) => updateAllocationRecord(state, id, body)),
  deleteAllocation: async (id) => withState((state) => deleteAllocationRecord(state, id)),
  importResources: async (file) => {
    const rows = await parseCsvFile(file);
    return withState((state) => ({ imported: importResourcesRows(state, rows) }));
  },
  importPrograms: async (file) => {
    const rows = await parseCsvFile(file);
    return withState((state) => ({ imported: importProgramsRows(state, rows) }));
  },
  importCsv: async (file) => {
    const rows = await parseCsvFile(file);
    return withState((state) => previewAzureImport(state, rows));
  },
  preview: async () => readState().previewRows,
  deletePreviewRow: async (id) => withState((state) => deletePreviewRow(state, id)),
  commitImport: async () => withState((state) => commitPreviewRows(state)),
  clearCurrentPlanning: async () => withState((state) => clearCurrentPlanning(state)),
  defaultMapper: async () => getDefaultMapperConfig(),
  importDefaultMapper: async (file) => importDefaultMapperRows(readState(), await parseCsvFile(file)),
  saveDefaultMapperMapping: async (entry, editIndex = null) => saveDefaultMapperMapping(readState(), entry, editIndex),
  deleteDefaultMapperMapping: async (index) => deleteDefaultMapperMapping(index),
  exportDefaultMapper: async () => {
    const { default: Papa } = await import('papaparse');
    const config = getDefaultMapperConfig();
    const csv = Papa.unparse({
      fields: ['Resource Name', 'Tenrox Code', 'Percentage'],
      data: config.mappings.map(({ resource_name, tenrox_code, percentage }) => [resource_name, tenrox_code, percentage]),
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'SITRA Default Mapper.csv';
    link.click();
    URL.revokeObjectURL(url);
  },
  applyDefaultMapper: async () => withState((state) => applyDefaultMapper(state)),
  overtimeEntries: async () => readState().overtime_entries,
  addOvertimeEntry: async (body) => withState((state) => createOvertimeEntryRecord(state, body)),
  deleteOvertimeEntry: async (id) => withState((state) => deleteOvertimeEntryRecord(state, id)),
  exportExcel: async () => exportExcelWorkbook(),
  saveSnapshot: async () => withState((state) => ({ key: saveSnapshot(state) })),
  listSnapshots: async () => listSnapshots(),
  loadSnapshot: async (key) => withState((state) => loadSnapshot(state, key)),
};
