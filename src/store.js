import { create } from 'zustand';
import { api } from './api.js';

export const useRmsStore = create((set, get) => ({
  dashboard: null,
  resources: [],
  programs: [],
  periods: [],
  config: null,
  previewRows: [],
  overtimeEntries: [],
  defaultMapperConfig: { version: '', mappings: [] },
  loading: true,
  error: '',
  notice: '',
  snapshots: [],

  load: async ({ silent = false } = {}) => {
    set((state) => ({ loading: silent ? state.loading : true, error: '' }));
    try {
      const [dashboard, resources, programs, periods, config, previewRows, snapshots, overtimeEntries, defaultMapperConfig] = await Promise.all([
        api.dashboard(),
        api.resources(),
        api.programs(),
        api.planningPeriods(),
        api.config(),
        api.preview(),
        api.listSnapshots(),
        api.overtimeEntries(),
        api.defaultMapper(),
      ]);
      set({ dashboard, resources, programs, periods, config, previewRows, snapshots, overtimeEntries, defaultMapperConfig, loading: false });
    } catch (error) {
      set({ error: error.message, loading: false });
    }
  },

  setNotice: (notice) => set({ notice }),
  clearError: () => set({ error: '' }),
  clearNotice: () => set({ notice: '' }),

  runAction: async (action, { notice } = {}) => {
    try {
      const result = await action();
      if (notice) set({ notice, error: '' });
      return result;
    } catch (error) {
      set({ error: error.message || 'Something went wrong.' });
      throw error;
    }
  },

  updateConfig: async (body) => {
    await get().runAction(() => api.updateConfig(body));
    await get().load({ silent: true });
  },

  createAllocation: async (body) => {
    await get().runAction(() => api.createAllocation(body));
    await get().load({ silent: true });
  },

  updateAllocation: async (id, body) => {
    await get().runAction(() => api.updateAllocation(id, body));
    await get().load({ silent: true });
  },

  deleteAllocation: async (id) => {
    await get().runAction(() => api.deleteAllocation(id));
    await get().load({ silent: true });
  },

  createResource: async (body) => {
    await get().runAction(() => api.createResource(body));
    await get().load({ silent: true });
  },

  createProgram: async (body) => {
    await get().runAction(() => api.createProgram(body));
    await get().load({ silent: true });
  },

  addProgram: async (body) => {
    const program = await get().runAction(() => api.addProgram(body));
    set({ notice: 'Program added successfully.', error: '' });
    await get().load({ silent: true });
    return program;
  },

  removeProgram: async (body) => {
    const program = await get().runAction(() => api.removeProgram(body));
    set({ notice: 'Program removed successfully.', error: '' });
    await get().load({ silent: true });
    return program;
  },

  importResources: async (file) => {
    const result = await get().runAction(() => api.importResources(file));
    set({ notice: `${result.imported} resources imported or updated.` });
    await get().load({ silent: true });
  },

  importPrograms: async (file) => {
    const result = await get().runAction(() => api.importPrograms(file));
    set({ notice: `${result.imported} programs imported or updated.` });
    await get().load({ silent: true });
  },

  importFile: async (file) => {
    const previewRows = await get().runAction(() => api.importCsv(file));
    set({ previewRows, notice: `${previewRows.length} imported rows ready for review.` });
  },

  deletePreviewRow: async (id) => {
    const previewRows = await get().runAction(() => api.deletePreviewRow(id));
    set({ previewRows, notice: `${previewRows.length} imported rows ready for review.` });
  },

  commitImport: async () => {
    const allocations = await get().runAction(() => api.commitImport());
    set({ previewRows: [], notice: `${allocations.length} preview row(s) moved to allocation.` });
    await get().load({ silent: true });
  },

  clearCurrentPlanning: async () => {
    await get().runAction(() => api.clearCurrentPlanning(), { notice: 'Current planning cleared.' });
    await get().load({ silent: true });
  },

  addOvertimeEntry: async (body) => {
    const entry = await get().runAction(() => api.addOvertimeEntry(body), { notice: 'OT entry added.' });
    await get().load({ silent: true });
    return entry;
  },

  deleteOvertimeEntry: async (id) => {
    await get().runAction(() => api.deleteOvertimeEntry(id), { notice: 'OT entry deleted.' });
    await get().load({ silent: true });
  },

  importDefaultMapper: async (file) => {
    const result = await get().runAction(() => api.importDefaultMapper(file));
    const { importReport, ...config } = result;
    const notice = importReport.skipped_rows
      ? `Default Mapper imported with warnings: ${importReport.loaded_rows} mapping row(s) loaded; ${importReport.skipped_rows} row(s) skipped.`
      : `Default Mapper saved: ${config.mappings.length} mapping row(s).`;
    set({ defaultMapperConfig: config, notice, error: '' });
    return result;
  },

  saveDefaultMapperMapping: async (entry, editIndex = null) => {
    const config = await get().runAction(() => api.saveDefaultMapperMapping(entry, editIndex));
    set({ defaultMapperConfig: config, notice: editIndex === null ? 'Default Mapper mapping added.' : 'Default Mapper mapping updated.', error: '' });
    return config;
  },

  deleteDefaultMapperMapping: async (index) => {
    const config = await get().runAction(() => api.deleteDefaultMapperMapping(index));
    set({ defaultMapperConfig: config, notice: 'Default Mapper mapping deleted.', error: '' });
    return config;
  },

  exportDefaultMapper: async () => get().runAction(() => api.exportDefaultMapper()),

  applyDefaultMapper: async () => {
    const summary = await get().runAction(() => api.applyDefaultMapper());
    set({
      notice: `Default Mapper applied successfully — Resources processed: ${summary.resources_processed}; Existing stories adjusted: ${summary.stories_adjusted}; Planning rows created: ${summary.planning_rows_created}; Resources skipped: ${summary.resources_skipped}.`,
      error: '',
    });
    await get().load({ silent: true });
    return summary;
  },

  saveSnapshot: async () => {
    const result = await get().runAction(() => api.saveSnapshot());
    set({ notice: `${result.key.replace('snapshot_', '').replace('_', ' ')} snapshot ${result.updated ? 'updated' : 'saved'}.` });
    await get().load({ silent: true });
  },

  loadSnapshot: async (key) => {
    await get().runAction(() => api.loadSnapshot(key), { notice: `${key.replace('snapshot_', '').replace('_', ' ')} snapshot loaded.` });
    await get().load({ silent: true });
  },
}));
