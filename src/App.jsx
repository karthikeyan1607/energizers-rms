import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, BarChart3, CalendarCog, ChartPie, Clock3, Database, Download, Gauge, Info, LayoutDashboard, Pencil, Plus, RefreshCcw, Save, TableProperties, Trash2, Upload, UsersRound, X } from 'lucide-react';
import { api } from './api.js';
import { useRmsStore } from './store.js';
import { num, pct } from './lib/format.js';

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const YEAR_OPTIONS = Array.from({ length: 11 }, (_, index) => 2026 + index);
const resourceSummaryPoints = (value) => Number((Math.min(1, Math.max(0, Number(value) || 0)) * 10).toFixed(3));
const resourceSummaryRemainingPoints = (allocation) => Number((10 - resourceSummaryPoints(allocation)).toFixed(3));
const preciseAllocation = (value) => {
  const [whole, fraction] = (Number(value) || 0).toFixed(4).split('.');
  const decimals = fraction.replace(/0+$/, '').padEnd(2, '0');
  return `${whole}.${decimals}`;
};

function Stat({ label, value, subtext, icon: Icon, tone = 'blue', percentage }) {
  const ringValue = percentage === undefined ? null : Math.min(100, Math.max(0, Number(percentage) || 0));
  const ringLabel = ringValue === null ? '' : `${Number(ringValue.toFixed(1))}%`;

  return (
    <div className={`metric-card metric-card-${tone}`}>
      <div className="metric-icon"><Icon size={22} /></div>
      <div className="metric-copy">
        <div className="metric-label">{label}</div>
        <div className="metric-value">{value}</div>
        {subtext && <div className="metric-subtext">{subtext}</div>}
      </div>
      {ringValue !== null && (
        <div className={`metric-ring metric-ring-${tone}`} style={{ '--ring-value': `${ringValue}%` }} role="img" aria-label={`${label}: ${ringLabel}`}>
          <span>{ringLabel}</span>
        </div>
      )}
    </div>
  );
}

function Toasts() {
  const { error, notice, clearError, clearNotice, setNotice } = useRmsStore();

  useEffect(() => {
    if (!error) return undefined;
    const timer = window.setTimeout(() => clearError(), 3000);
    return () => window.clearTimeout(timer);
  }, [error, clearError]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => clearNotice(), 3000);
    return () => window.clearTimeout(timer);
  }, [notice, clearNotice]);

  if (!error && !notice) return null;
  return (
    <div className="fixed right-4 top-4 z-20 grid max-w-md gap-2">
      {error && (
        <button onClick={clearError} className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-left text-sm font-medium text-rose-800 shadow-sm">
          {error}
        </button>
      )}
      {notice && (
        <button onClick={() => setNotice('')} className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-left text-sm font-medium text-teal-800 shadow-sm">
          {notice}
        </button>
      )}
    </div>
  );
}

function SearchableResourceDropdown({ resources, selectedId, onChange, className = 'h-9 w-56 rounded-md border border-line px-2', placeholder = 'Search resource' }) {
  const wrapperRef = useRef(null);
  const sortedResources = useMemo(() => [...resources].sort((a, b) => a.name.localeCompare(b.name)), [resources]);
  const selectedResource = sortedResources.find((resource) => resource.id === selectedId);
  const [query, setQuery] = useState(selectedResource?.name || '');
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    setQuery(selectedResource?.name || '');
  }, [selectedResource?.name]);

  useEffect(() => {
    function handlePointer(event) {
      if (!wrapperRef.current?.contains(event.target)) {
        setIsOpen(false);
      }
    }

    document.addEventListener('mousedown', handlePointer);
    return () => document.removeEventListener('mousedown', handlePointer);
  }, []);

  const filteredResources = sortedResources.filter((resource) => resource.name.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <div ref={wrapperRef} className="relative">
      <input
        className={className}
        value={query}
        placeholder={placeholder}
        onFocus={() => setIsOpen(true)}
        onChange={(event) => {
          setQuery(event.target.value);
          setIsOpen(true);
        }}
      />
      {isOpen && (
        <div className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-md border border-line bg-white shadow-lg">
          {filteredResources.length === 0 && (
            <div className="px-3 py-2 text-sm text-graphite">No matching resources</div>
          )}
          {filteredResources.map((resource) => (
            <button
              key={resource.id}
              type="button"
              className="block w-full px-3 py-2 text-left text-sm hover:bg-frost"
              onClick={() => {
                setQuery(resource.name);
                onChange(resource.id);
                setIsOpen(false);
              }}
            >
              {resource.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function SearchableProgramDropdown({ programs, selectedId, onChange, className = 'h-9 w-56 rounded-md border border-line px-2', placeholder = 'Search program', allowEmpty = false, emptyLabel = 'Select Program' }) {
  const wrapperRef = useRef(null);
  const sortedPrograms = useMemo(() => [...programs].sort((a, b) => a.name.localeCompare(b.name)), [programs]);
  const selectedProgram = sortedPrograms.find((program) => program.id === selectedId);
  const [query, setQuery] = useState(selectedProgram?.name || '');
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    setQuery(selectedProgram?.name || '');
  }, [selectedProgram?.name]);

  useEffect(() => {
    function handlePointer(event) {
      if (!wrapperRef.current?.contains(event.target)) {
        setIsOpen(false);
      }
    }

    document.addEventListener('mousedown', handlePointer);
    return () => document.removeEventListener('mousedown', handlePointer);
  }, []);

  const filteredPrograms = sortedPrograms.filter((program) => program.name.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <div ref={wrapperRef} className="relative">
      <input
        className={className}
        value={query}
        placeholder={placeholder}
        onFocus={() => setIsOpen(true)}
        onChange={(event) => {
          setQuery(event.target.value);
          setIsOpen(true);
          if (allowEmpty && event.target.value === '') {
            onChange('');
          }
        }}
      />
      {isOpen && (
        <div className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-md border border-line bg-white shadow-lg">
          {allowEmpty && (
            <button
              type="button"
              className="block w-full px-3 py-2 text-left text-sm text-graphite hover:bg-frost"
              onClick={() => {
                setQuery('');
                onChange('');
                setIsOpen(false);
              }}
            >
              {emptyLabel}
            </button>
          )}
          {filteredPrograms.length === 0 && (
            <div className="px-3 py-2 text-sm text-graphite">No matching programs</div>
          )}
          {filteredPrograms.map((program) => (
            <button
              key={program.id}
              type="button"
              className="block w-full px-3 py-2 text-left text-sm hover:bg-frost"
              onClick={() => {
                setQuery(program.name);
                onChange(program.id);
                setIsOpen(false);
              }}
            >
              {program.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ConfigBar() {
  const { config, updateConfig, dashboard } = useRmsStore();
  const [totalResources, setTotalResources] = useState('');
  const [monthlyHours, setMonthlyHours] = useState('');
  const [selectedMonth, setSelectedMonth] = useState(4);
  const [selectedYear, setSelectedYear] = useState(2026);
  const [showDefaultMapper, setShowDefaultMapper] = useState(false);

  useEffect(() => {
    setTotalResources(config?.total_resources ?? '');
    setMonthlyHours(config?.monthly_hours ?? '');
    setSelectedMonth(config?.selected_month ?? 4);
    setSelectedYear(config?.selected_year ?? 2026);
  }, [config]);

  if (!config) return null;

  return (
    <section className="section-card config-card">
      <div className="section-heading compact-heading"><div className="section-icon"><CalendarCog size={20} /></div><div><h2>Planning Configuration</h2><p>Set your planning period and capacity details.</p></div></div>
      <div className="config-controls">
        <label className="field-label"><span>Total Resources</span><input className="form-control w-32" type="number" step="0.25" value={totalResources} onChange={(event) => setTotalResources(event.target.value)} /></label>
        <label className="field-label"><span>Monthly Hours</span><select className="form-control w-32" value={monthlyHours} onChange={(event) => setMonthlyHours(event.target.value)}><option value="">Select</option>{[168, 176, 184].map((hours) => <option key={hours} value={hours}>{hours}</option>)}</select></label>
        <label className="field-label"><span>Month</span><select className="form-control w-36" value={selectedMonth} onChange={(event) => setSelectedMonth(Number(event.target.value))}>{MONTH_NAMES.map((month, index) => <option key={month} value={index}>{month}</option>)}</select></label>
        <label className="field-label"><span>Year</span><select className="form-control w-28" value={selectedYear} onChange={(event) => setSelectedYear(Number(event.target.value))}>{YEAR_OPTIONS.map((year) => <option key={year} value={year}>{year}</option>)}</select></label>
        <button title="Save configuration" className="button-primary h-10" onClick={() => updateConfig({ total_resources: totalResources === '' ? '' : Number(totalResources), monthly_hours: monthlyHours === '' ? '' : Number(monthlyHours), selected_month: selectedMonth, selected_year: selectedYear })}><Save size={16} /> Save</button>
        <button type="button" className="button-secondary h-10" onClick={() => setShowDefaultMapper(true)}><TableProperties size={16} /> Default Mapper</button>
        {dashboard && <div className="capacity-callout"><Database size={21} /><span>Total capacity = <strong>{num((Number(totalResources) || 0) * (Number(monthlyHours) || 0))} hrs</strong></span></div>}
      </div>
      {showDefaultMapper && <DefaultMapperModal onClose={() => setShowDefaultMapper(false)} />}
    </section>
  );
}

function DefaultMapperModal({ onClose }) {
  const { defaultMapperConfig, resources, importDefaultMapper, saveDefaultMapperMapping, deleteDefaultMapperMapping, exportDefaultMapper, applyDefaultMapper } = useRmsStore();
  const [modalError, setModalError] = useState('');
  const [importWarning, setImportWarning] = useState(null);
  const [editorIndex, setEditorIndex] = useState(null);
  const [draft, setDraft] = useState({ resource_id: '', tenrox_code: '', percentage: '' });
  const mappings = defaultMapperConfig?.mappings || [];
  const fileInput = useRef(null);
  const startAdd = () => {
    setModalError('');
    setImportWarning(null);
    setEditorIndex(-1);
    setDraft({ resource_id: '', tenrox_code: '', percentage: '' });
  };
  const startEdit = (mapping, index) => {
    setModalError('');
    setImportWarning(null);
    setEditorIndex(index);
    setDraft({
      resource_id: resources.find((resource) => resource.name.trim().toLowerCase() === mapping.resource_name.trim().toLowerCase())?.id || '',
      tenrox_code: mapping.tenrox_code,
      percentage: String(mapping.percentage),
    });
  };
  const saveMapping = async (event) => {
    event.preventDefault();
    setModalError('');
    const resource = resources.find((item) => item.id === draft.resource_id);
    try {
      await saveDefaultMapperMapping({ resource_name: resource?.name || '', tenrox_code: draft.tenrox_code, percentage: draft.percentage }, editorIndex === -1 ? null : editorIndex);
      setEditorIndex(null);
    } catch (error) {
      setModalError(error.message || 'The mapping could not be saved.');
    }
  };
  const removeMapping = async (index) => {
    setModalError('');
    setImportWarning(null);
    try {
      await deleteDefaultMapperMapping(index);
      if (editorIndex === index) setEditorIndex(null);
      else if (editorIndex !== null && editorIndex > index) setEditorIndex(editorIndex - 1);
    } catch (error) {
      setModalError(error.message || 'The mapping could not be deleted.');
    }
  };
  const importFile = async (file) => {
    if (!file) return;
    setModalError('');
    setImportWarning(null);
    try {
      const result = await importDefaultMapper(file);
      if (result.importReport?.skipped_rows) setImportWarning(result.importReport);
    } catch (error) {
      setModalError(error.message || 'The Default Mapper CSV could not be imported.');
    } finally {
      if (fileInput.current) fileInput.current.value = '';
    }
  };
  const applyMappings = async () => {
    setModalError('');
    try {
      await applyDefaultMapper();
      onClose();
    } catch (error) {
      setModalError(error.message || 'Default Mapper could not be applied.');
    }
  };

  return (
    <div className="mapper-modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="mapper-modal" role="dialog" aria-modal="true" aria-labelledby="default-mapper-title">
        <div className="mapper-modal-header">
          <div><h2 id="default-mapper-title">Default Mapper</h2><p>Set each resource's Tenrox code distribution across 10 Story Points.</p></div>
          <button type="button" className="icon-button" aria-label="Close Default Mapper" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="mapper-modal-actions">
          <label className="button-secondary mapper-file-button"><Upload size={15} /> Import CSV<input ref={fileInput} type="file" accept=".csv,text/csv" onChange={(event) => importFile(event.target.files?.[0])} /></label>
          <button type="button" className="button-secondary" onClick={() => exportDefaultMapper()}><Download size={15} /> Export CSV</button>
          <button type="button" className="button-secondary" onClick={startAdd}><Plus size={15} /> Add Mapping</button>
          <span className="mapper-modal-count">{mappings.length} saved mapping row(s)</span>
        </div>
        {modalError && <div className="mapper-modal-error" role="alert">{modalError}</div>}
        {importWarning && <div className="mapper-import-warning" role="status">
          <strong>CSV imported with warnings. {importWarning.loaded_rows} mapping rows loaded. {importWarning.skipped_rows} row(s) skipped.</strong>
          {importWarning.unknown_resources.map((item) => <div key={item.resource_name.toLowerCase()}>Row{item.row_numbers.length === 1 ? '' : 's'} {item.row_numbers.join(', ')}: Resource '{item.resource_name}' was not found in Resource Master.</div>)}
        </div>}
        {editorIndex !== null && <form className="mapper-editor" onSubmit={saveMapping}>
          <label className="mapper-editor-field"><span>Resource Name</span><SearchableResourceDropdown resources={resources} selectedId={draft.resource_id} onChange={(resource_id) => setDraft((current) => ({ ...current, resource_id }))} className="form-control mapper-editor-input" placeholder="Search resource" /></label>
          <label className="mapper-editor-field"><span>Tenrox Code</span><input className="form-control mapper-editor-input" value={draft.tenrox_code} onChange={(event) => setDraft((current) => ({ ...current, tenrox_code: event.target.value }))} /></label>
          <label className="mapper-editor-field mapper-percentage-field"><span>Percentage</span><input className="form-control mapper-editor-input" type="number" step="any" min="0" value={draft.percentage} onChange={(event) => setDraft((current) => ({ ...current, percentage: event.target.value }))} /></label>
          <div className="mapper-editor-actions"><button type="submit" className="button-primary">Save Mapping</button><button type="button" className="button-secondary" onClick={() => { setEditorIndex(null); setModalError(''); }}>Cancel</button></div>
        </form>}
        <div className="grid-shell mapper-mappings-list">
          <table className="data-table compact-table">
            <thead><tr><th>Resource Name</th><th>Tenrox Code</th><th>Percentage</th><th>Actions</th></tr></thead>
            <tbody>
              {mappings.length === 0 && <tr><td colSpan="4" className="text-center text-graphite">No saved mappings. Import a Default Mapper CSV or add one.</td></tr>}
              {mappings.map((mapping, index) => <tr key={`${mapping.resource_name}-${mapping.tenrox_code}-${index}`}><td>{mapping.resource_name}</td><td>{mapping.tenrox_code}</td><td>{mapping.percentage}</td><td><span className="mapper-row-actions"><button type="button" className="icon-button mapper-row-action" title="Edit mapping" aria-label={`Edit ${mapping.resource_name} ${mapping.tenrox_code}`} onClick={() => startEdit(mapping, index)}><Pencil size={14} /></button><button type="button" className="icon-button mapper-row-action mapper-delete-action" title="Delete mapping" aria-label={`Delete ${mapping.resource_name} ${mapping.tenrox_code}`} onClick={() => removeMapping(index)}><Trash2 size={14} /></button></span></td></tr>)}
            </tbody>
          </table>
        </div>
        <div className="mapper-modal-footer">
          <span>CSV columns: Resource Name, Tenrox Code, Percentage. Each resource must total 100% to apply.</span>
          <button type="button" className="button-primary" disabled={mappings.length === 0} onClick={applyMappings}>Apply Default Mapper</button>
        </div>
      </section>
    </div>
  );
}

function MasterDataImportPanel() {
  const { importResources, importPrograms, addProgram, removeProgram } = useRmsStore();
  const [addName, setAddName] = useState('');
  const [addTenrox, setAddTenrox] = useState('');
  const [removeName, setRemoveName] = useState('');
  const [removeTenrox, setRemoveTenrox] = useState('');

  const handleAddProgram = async (event) => {
    event.preventDefault();
    try {
      await addProgram({ name: addName, tenrox_code: addTenrox });
      setAddName('');
      setAddTenrox('');
    } catch {
      // The store surfaces validation and duplicate errors through the existing toast.
    }
  };

  const handleRemoveProgram = async (event) => {
    event.preventDefault();
    try {
      await removeProgram({ name: removeName, tenrox_code: removeTenrox });
      setRemoveName('');
      setRemoveTenrox('');
    } catch {
      // The store surfaces validation and mismatch errors through the existing toast.
    }
  };

  return (
    <section className="section-card">
      <div className="section-heading"><div className="section-icon"><Database size={20} /></div><div><h2>Master Data Import</h2><p>Load resources and programs before importing Azure stories.</p></div></div>
      <div className="upload-grid">
        <label className="upload-card upload-card-blue"><div className="upload-card-icon"><UsersRound size={24} /></div><div className="upload-card-copy"><strong>Resources File</strong><span>Resource Name, Email, Region</span></div><span className="upload-action"><Upload size={16} /> Upload File</span><input className="hidden" type="file" accept=".csv" onChange={(e) => e.target.files?.[0] && importResources(e.target.files[0])} /></label>
        <label className="upload-card upload-card-teal"><div className="upload-card-icon"><TableProperties size={24} /></div><div className="upload-card-copy"><strong>Programs File</strong><span>Program Name, Tenrox Code</span></div><span className="upload-action"><Upload size={16} /> Upload File</span><input className="hidden" type="file" accept=".csv" onChange={(e) => e.target.files?.[0] && importPrograms(e.target.files[0])} /></label>
      </div>
      <div className="program-management">
        <h3>Program Management</h3>
        <div className="program-management-forms">
          <form className="program-management-form" onSubmit={handleAddProgram}>
            <label className="field-label"><span>Program Name</span><input className="form-control" value={addName} onChange={(event) => setAddName(event.target.value)} /></label>
            <label className="field-label"><span>Tenrox Code</span><input className="form-control" value={addTenrox} onChange={(event) => setAddTenrox(event.target.value)} /></label>
            <button className="program-action-add" type="submit"><Plus size={16} /> Add</button>
          </form>
          <form className="program-management-form" onSubmit={handleRemoveProgram}>
            <label className="field-label"><span>Program Name</span><input className="form-control" value={removeName} onChange={(event) => setRemoveName(event.target.value)} /></label>
            <label className="field-label"><span>Tenrox Code</span><input className="form-control" value={removeTenrox} onChange={(event) => setRemoveTenrox(event.target.value)} /></label>
            <button className="program-action-remove" type="submit"><Trash2 size={15} /> Remove</button>
          </form>
        </div>
      </div>
    </section>
  );
}

function Dashboard() {
  const { dashboard } = useRmsStore();
  if (!dashboard) return null;
  const { totals } = dashboard;
  return (
    <section className="grid gap-4">
      <div className="grid gap-3 md:grid-cols-4">
        <Stat icon={UsersRound} tone="blue" label="Total Capacity" value={`${num(totals.total_capacity_hours)} hrs`} subtext={`${num(totals.total_resources)} resources`} />
        <Stat icon={ChartPie} tone="teal" label="Used Capacity" value={`${num(totals.used_capacity_hours)} hrs`} subtext={`${num(totals.used_capacity)} resource FTE`} percentage={totals.total_capacity_hours > 0 ? (totals.used_capacity_hours / totals.total_capacity_hours) * 100 : 0} />
        <Stat icon={Gauge} tone="amber" label="Remaining Capacity" value={`${num(totals.remaining_capacity_hours)} hrs`} subtext={`${num(totals.remaining_capacity)} resource FTE`} percentage={totals.total_capacity_hours > 0 ? (totals.remaining_capacity_hours / totals.total_capacity_hours) * 100 : 0} />
        <Stat icon={BarChart3} tone="purple" label="Monthly Hours" value={`${num(totals.monthly_hours)} hrs`} subtext="Configured monthly hours" />
      </div>
      <div className="summary-layout grid gap-4 lg:grid-cols-2">
        <div className="table-card"><div className="table-card-heading"><UsersRound size={16} /> Resource Summary</div>
          <table className="data-table compact-table summary-table resource-summary-table">
            <colgroup><col style={{ width: '32%' }} /><col style={{ width: '20%' }} /><col style={{ width: '16%' }} /><col style={{ width: '16%' }} /><col style={{ width: '16%' }} /></colgroup>
            <thead><tr><th>Resource</th><th>Region</th><th>Allocation</th><th>Remaining</th><th>Hours</th></tr></thead>
            <tbody>
              {dashboard.resource_utilization.length === 0 && <tr><td colSpan="5" className="empty-state"><Database size={22} /><strong>No data available</strong><span>Upload resource and program files to view summary.</span></td></tr>}
              {dashboard.resource_utilization.map((resource) => (
                <tr key={resource.id}>
                  <td className="font-medium">{resource.name}</td>
                  <td>{resource.region}</td>
                  <td>{resourceSummaryPoints(resource.allocation_percentage)}</td>
                  <td>{resourceSummaryRemainingPoints(resource.allocation_percentage)}</td>
                  <td>{num(resource.allocated_hours)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="table-card"><div className="table-card-heading"><LayoutDashboard size={16} /> Program Summary</div>
          <table className="data-table compact-table summary-table program-summary-table">
            <colgroup><col style={{ width: '18%' }} /><col style={{ width: '11%' }} /><col style={{ width: '7%' }} /><col style={{ width: '7%' }} /><col style={{ width: '8%' }} /><col style={{ width: '11%' }} /><col style={{ width: '11%' }} /><col style={{ width: '10%' }} /><col style={{ width: '17%' }} /></colgroup>
            <thead><tr><th>Program</th><th>Tenrox</th><th>India</th><th>USA</th><th>Europe</th><th>No of Resources</th><th>Forecast Hours</th><th>% of Resources</th><th>Resource Summary</th></tr></thead>
            <tbody>
              {dashboard.program_summary.filter((program) => Number(program.total_program_resources) > 0).length === 0 && <tr><td colSpan="9" className="empty-state"><Database size={22} /><strong>No data available</strong><span>Upload data to view program summary.</span></td></tr>}
              {dashboard.program_summary.map((program) => (
                <tr key={program.id}>
                  <td className="font-medium">{program.name}</td>
                  <td>{program.tenrox_code || 'N/A'}</td>
                  <td>{num(program.india_resources)}</td>
                  <td>{num(program.usa_resources)}</td>
                  <td>{num(program.europe_resources)}</td>
                  <td>{num(program.no_of_resources)}</td>
                  <td>{num(program.forecast_hours)}</td>
                  <td>{pct(program.percent_of_total_resources)}</td>
                  <td className="max-w-lg text-sm text-graphite">{program.resource_allocation_summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function AllocationGrid({ overtimeMode, onOvertimeModeChange }) {
  const { dashboard, resources, programs, updateAllocation, createAllocation, deleteAllocation, clearCurrentPlanning } = useRmsStore();
  const [newRow, setNewRow] = useState({ resource_id: '', program_id: '', story_points: 1 });
  const [resourceSort, setResourceSort] = useState('asc');
  const [resourceNameSearch, setResourceNameSearch] = useState('');

  const allocations = dashboard?.allocations || [];
  const resourceNameById = useMemo(
    () => Object.fromEntries(resources.map((resource) => [resource.id, resource.name])),
    [resources],
  );
  const sortedAllocations = [...allocations].sort((left, right) => {
    const leftName = resourceNameById[left.resource_id] || left.resource_name || '';
    const rightName = resourceNameById[right.resource_id] || right.resource_name || '';
    const comparison = leftName.localeCompare(rightName);
    return resourceSort === 'asc' ? comparison : -comparison;
  });
  const visibleAllocations = sortedAllocations.filter((allocation) => {
    const resourceName = resourceNameById[allocation.resource_id] || allocation.resource_name || '';
    return resourceName.toLowerCase().includes(resourceNameSearch.trim().toLowerCase());
  });

  const saveAllocationPatch = (allocation, patch) => updateAllocation(allocation.id, {
    ...allocation,
    ...patch,
    user_story_title: allocation.user_story_title,
    tenrox_code: allocation.tenrox_code,
  });

  const handleProgramChange = (allocation, programId) => {
    const selectedProgram = programs.find((program) => program.id === programId);
    updateAllocation(allocation.id, {
      ...allocation,
      program_id: programId,
      tenrox_code: selectedProgram?.tenrox_code || allocation.tenrox_code,
      matching_program_ids: programId ? [] : allocation.matching_program_ids,
      user_story_title: allocation.user_story_title,
    });
  };

  return (
    <section className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="section-heading section-heading-inline"><div className="section-icon section-icon-violet"><TableProperties size={20} /></div><div><h2>Editable Allocation Grid</h2><p>Manage resource allocations and story points.</p></div></div>
        <div className="flex flex-wrap gap-2">
          <label className="inline-flex h-9 items-center gap-2 rounded-md border border-line bg-white px-3 text-sm font-semibold text-ink">
            <input type="checkbox" checked={overtimeMode} onChange={(event) => onOvertimeModeChange(event.target.checked)} />
            Overtime Mode
          </label>
          <SearchableResourceDropdown resources={resources} selectedId={newRow.resource_id} onChange={(id) => setNewRow({ ...newRow, resource_id: id })} />
          <SearchableProgramDropdown programs={programs} selectedId={newRow.program_id} onChange={(id) => setNewRow({ ...newRow, program_id: id })} allowEmpty emptyLabel="Program" />
          <input className="h-9 w-28 rounded-md border border-line px-2" type="number" step="any" min="0" value={newRow.story_points} onChange={(e) => setNewRow({ ...newRow, story_points: Number(e.target.value) })} aria-label="Story Points" />
          <button title="Add allocation" className="inline-flex h-9 items-center gap-2 rounded-md bg-teal px-3 text-sm font-semibold text-white" onClick={() => createAllocation(newRow)}>
            <Plus size={16} /> Add
          </button>
          <button title="Clear Current Planning" className="inline-flex h-9 items-center rounded-md border border-line bg-white px-3 text-sm font-semibold" onClick={() => clearCurrentPlanning()}>
            Clear Current Planning
          </button>
        </div>
      </div>
      <div className="grid-shell">
        <table className="data-table">
          <colgroup>
            <col style={{ width: '15%' }} />
            <col style={{ width: '15%' }} />
            <col style={{ width: '9%' }} />
            <col style={{ width: '35%' }} />
            <col style={{ width: '10%' }} />
            <col style={{ width: '7%' }} />
            <col style={{ width: '7%' }} />
            <col style={{ width: '2%' }} />
          </colgroup>
          <thead>
            <tr>
              <th>
                <div className="allocation-resource-heading">
                  <div className="allocation-resource-heading-top"><span>Resource</span><span className="sort-toggle">
                    <button type="button" data-active={resourceSort === 'asc'} onClick={() => setResourceSort('asc')}>A-Z</button>
                    <button type="button" data-active={resourceSort === 'desc'} onClick={() => setResourceSort('desc')}>Z-A</button>
                  </span></div>
                  <input className="allocation-resource-search" type="search" value={resourceNameSearch} onChange={(event) => setResourceNameSearch(event.target.value)} placeholder="Search name" aria-label="Search allocation rows by resource name" />
                </div>
              </th>
              <th>Program</th>
              <th>Tenrox</th>
              <th>User Story Title</th>
              <th>Story Points</th>
              <th>Allocation</th>
              <th>Hours</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {visibleAllocations.length === 0 && <tr><td colSpan="8" className="empty-state"><TableProperties size={22} /><strong>{sortedAllocations.length === 0 ? 'No data available' : 'No matching resource names'}</strong><span>{sortedAllocations.length === 0 ? 'Add resources to start planning allocations.' : 'Try another resource name.'}</span></td></tr>}
            {visibleAllocations.map((allocation) => {
              const draftAllocation = Number(allocation.story_points || 0) * 0.1;
              const matchingPrograms = !allocation.program_id && allocation.matching_program_ids?.length
                ? programs.filter((program) => allocation.matching_program_ids.includes(program.id))
                : programs;
              const requiresProgramSelection = !allocation.program_id && allocation.matching_program_ids?.length > 1;
              return (
                <tr key={allocation.id}>
                  <td>
                    <select className="cell-input" value={allocation.resource_id} onChange={(e) => saveAllocationPatch(allocation, { resource_id: e.target.value })}>
                      {resources
                        .slice()
                        .sort((a, b) => a.name.localeCompare(b.name))
                        .map((resource) => <option key={resource.id} value={resource.id}>{resource.name}</option>)}
                    </select>
                  </td>
                  <td>
                    <SearchableProgramDropdown
                      programs={matchingPrograms}
                      selectedId={allocation.program_id}
                      onChange={(programId) => handleProgramChange(allocation, programId)}
                      className={`cell-input ${requiresProgramSelection ? 'border-amber-300 bg-amber-50' : ''}`}
                      allowEmpty={requiresProgramSelection}
                      placeholder={allocation.program_id ? 'Search program' : requiresProgramSelection ? 'Select Program' : allocation.program_name === 'Unknown' ? 'Unknown · search program' : 'Search program'}
                    />
                  </td>
                  <td className="whitespace-nowrap text-sm text-graphite">{allocation.tenrox_code || 'N/A'}</td>
                  <td className="min-w-[320px] max-w-xl text-sm text-graphite">{allocation.user_story_title || ''}</td>
                  <td><input className="cell-input min-w-[88px]" type="number" step="any" min="0" value={allocation.story_points} onChange={(e) => saveAllocationPatch(allocation, { story_points: Number(e.target.value) })} /></td>
                  <td className="whitespace-nowrap">{preciseAllocation(draftAllocation)}</td>
                  <td className="whitespace-nowrap">{num(draftAllocation * (dashboard?.totals.monthly_hours || 0))}</td>
                  <td>
                    <button title="Delete allocation" className="inline-flex h-8 items-center rounded-md border border-rose-200 bg-rose-50 px-2 text-sm font-semibold text-rose-800" onClick={() => deleteAllocation(allocation.id)}>
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function OvertimeManagement() {
  const { resources, programs, overtimeEntries, addOvertimeEntry, deleteOvertimeEntry } = useRmsStore();
  const [entry, setEntry] = useState({ resource_name: '', ot_hours: '', tenrox_code: '' });
  const [formError, setFormError] = useState('');
  const resourceOptionsId = 'overtime-resource-options';
  const tenroxOptionsId = 'overtime-tenrox-options';
  const resourceNames = [...new Set(resources.map((resource) => resource.name).filter(Boolean))];
  const tenroxCodes = [...new Set(programs.map((program) => program.tenrox_code).filter((code) => code && code !== 'N/A'))];
  const entries = overtimeEntries || [];
  const totalHours = entries.reduce((sum, row) => sum + (Number(row.ot_hours) || 0), 0);
  const grouped = [...entries.reduce((groups, row) => {
    const key = `${row.resource_name.trim().toLowerCase()}::${row.tenrox_code.trim().toLowerCase()}`;
    const group = groups.get(key) || { resource_name: row.resource_name, tenrox_code: row.tenrox_code, ot_hours: 0, entry_count: 0 };
    group.ot_hours += Number(row.ot_hours) || 0;
    group.entry_count += 1;
    groups.set(key, group);
    return groups;
  }, new Map()).values()];

  const submitEntry = async (event) => {
    event.preventDefault();
    setFormError('');
    try {
      await addOvertimeEntry(entry);
      setEntry({ resource_name: '', ot_hours: '', tenrox_code: '' });
    } catch (error) {
      setFormError(error.message || 'Check the OT entry fields and try again.');
    }
  };

  return (
    <section className="section-card">
      <div className="section-heading section-heading-inline">
        <div className="section-icon section-icon-amber"><Clock3 size={20} /></div>
        <div><h2>Overtime Management</h2><p>Manage overtime separately from normal sprint allocations.</p></div>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="ot-summary-stat"><span>Total OT Hours</span><strong>{num(totalHours)}</strong></div>
        <div className="ot-summary-stat"><span>Number of OT Entries</span><strong>{entries.length}</strong></div>
      </div>

      <form className="ot-entry-form" onSubmit={submitEntry}>
        <label className="field-label">Resource Name
          <input className="form-control" list={resourceOptionsId} value={entry.resource_name} onChange={(event) => setEntry({ ...entry, resource_name: event.target.value })} placeholder="Select or enter resource" />
          <datalist id={resourceOptionsId}>{resourceNames.map((name) => <option key={name} value={name} />)}</datalist>
        </label>
        <label className="field-label">OT Hours
          <input className="form-control" type="number" min="0" step="any" value={entry.ot_hours} onChange={(event) => setEntry({ ...entry, ot_hours: event.target.value })} placeholder="Hours" />
        </label>
        <label className="field-label">Tenrox Code
          <input className="form-control" list={tenroxOptionsId} value={entry.tenrox_code} onChange={(event) => setEntry({ ...entry, tenrox_code: event.target.value })} placeholder="Enter Tenrox Code" />
          <datalist id={tenroxOptionsId}>{tenroxCodes.map((code) => <option key={code} value={code} />)}</datalist>
        </label>
        <button className="inline-flex h-9 items-center justify-center gap-2 rounded-md bg-teal px-3 text-sm font-semibold text-white" type="submit"><Plus size={16} /> Add OT Entry</button>
      </form>
      {formError && <p className="text-sm font-semibold text-rose-700" role="alert">{formError}</p>}

      <div className="grid-shell">
        <table className="data-table compact-table">
          <thead><tr><th>Resource Name</th><th>OT Hours</th><th>Tenrox Code</th><th>Action</th></tr></thead>
          <tbody>
            {entries.length === 0 && <tr><td colSpan="4" className="text-center text-graphite">No overtime entries.</td></tr>}
            {entries.map((row) => <tr key={row.id}>
              <td>{row.resource_name}</td><td>{num(row.ot_hours)}</td><td>{row.tenrox_code}</td>
              <td><button type="button" title="Delete OT entry" className="inline-flex h-8 items-center rounded-md border border-rose-200 bg-rose-50 px-2 text-sm font-semibold text-rose-800" onClick={() => deleteOvertimeEntry(row.id)}><Trash2 size={15} /></button></td>
            </tr>)}
          </tbody>
        </table>
      </div>

      <div className="grid-shell">
        <table className="data-table compact-table">
          <thead><tr><th>Resource</th><th>Tenrox Code</th><th>Total OT Hours</th><th>Entries</th></tr></thead>
          <tbody>
            {grouped.length === 0 && <tr><td colSpan="4" className="text-center text-graphite">OT totals will appear here.</td></tr>}
            {grouped.map((row) => <tr key={`${row.resource_name}-${row.tenrox_code}`}><td>{row.resource_name}</td><td>{row.tenrox_code}</td><td>{num(row.ot_hours)}</td><td>{row.entry_count}</td></tr>)}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ImportPanel() {
  const { importFile, commitImport, deletePreviewRow, previewRows, dashboard } = useRmsStore();
  const rows = useMemo(() => previewRows, [previewRows]);

  return (
    <section className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="section-heading section-heading-inline"><div className="section-icon section-icon-amber"><Database size={20} /></div><div><h2>Azure Boards Import</h2><p>Review stories before moving them into allocation planning.</p></div></div>
        <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md border border-line bg-white px-3 text-sm font-semibold">
          <Upload size={16} /> Upload CSV
          <input className="hidden" type="file" accept=".csv" onChange={(e) => e.target.files?.[0] && importFile(e.target.files[0])} />
        </label>
      </div>
      <div className="grid-shell">
        <table className="data-table">
          <thead><tr><th>Assigned To</th><th>User Story Title</th><th>Story Points</th><th>Program</th><th>Tenrox</th><th>Allocation</th><th>Hours</th><th>Action</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan="8" className="text-center text-graphite">No preview rows. Upload an Azure Boards CSV.</td></tr>}
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.assigned_to}</td>
                <td className="max-w-xs text-sm text-graphite">{row.user_story_title || ''}</td>
                <td>{num(row.story_points)}</td>
                <td>{row.program}</td>
                <td>{row.tenrox_code || 'N/A'}</td>
                <td>{preciseAllocation(row.allocation_percentage ?? row.story_points * 0.1)}</td>
                <td>{num((row.allocation_percentage ?? row.story_points * 0.1) * dashboard.totals.monthly_hours)}</td>
                <td>
                  <button title="Delete preview row" className="inline-flex h-8 items-center rounded-md border border-rose-200 bg-rose-50 px-2 text-sm font-semibold text-rose-800" onClick={() => deletePreviewRow(row.id)}>
                    <Trash2 size={15} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button disabled={rows.length === 0} className="inline-flex h-10 w-fit items-center gap-2 rounded-md bg-ink px-4 text-sm font-semibold text-white disabled:opacity-50" onClick={() => commitImport()}>
        <Database size={16} /> Accept & Move to Allocation
      </button>
    </section>
  );
}

function App() {
  const { load, loading, dashboard, error, snapshots, saveSnapshot, loadSnapshot } = useRmsStore();
  const [showSnapshots, setShowSnapshots] = useState(false);
  const [overtimeMode, setOvertimeMode] = useState(false);

  useEffect(() => { load(); }, [load]);

  return (
    <main className="min-h-screen">
      <Toasts />
      <div className="app-shell">
        <header className="app-header">
          <div className="brand-lockup">
            <img className="cat-logo" src={`${import.meta.env.BASE_URL}cat-logo.png`} alt="CAT" />
            <div className="brand-divider" />
            <div><img className="sitra-wordmark" src={`${import.meta.env.BASE_URL}sitra-wordmark.png`} alt="SITRA" /><p>SIT Resource Allocation Platform</p></div>
          </div>
          <div className="header-actions">
            <button title="Refresh data" className="button-secondary" onClick={load}><RefreshCcw size={16} /> Refresh</button>
            <button title="Export Excel" className="button-primary" onClick={() => api.exportExcel()}><Download size={16} /> Export</button>
            <button title="Save Snapshot" className="button-secondary" onClick={() => saveSnapshot()}><Save size={16} /> Save Snapshot</button>
            <button title="Load Snapshot" className="button-secondary" onClick={() => setShowSnapshots((current) => !current)}><Database size={16} /> Load Snapshot</button>
            {showSnapshots && (
              <select className="h-10 rounded-md border border-line bg-white px-3 text-sm" defaultValue="" onChange={(e) => e.target.value && loadSnapshot(e.target.value)}>
                <option value="">Select Snapshot</option>
                {snapshots.map((snapshot) => <option key={snapshot.key} value={snapshot.key}>{snapshot.label}</option>)}
              </select>
            )}
          </div>
        </header>

        <MasterDataImportPanel />
        <ConfigBar />
        {loading && <div className="rounded-lg border border-line bg-white p-6 text-sm text-graphite">Loading browser workspace...</div>}
        {!loading && dashboard && (
          <>
            {dashboard.totals.remaining_capacity < 0 && (
              <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm font-semibold text-rose-800">
                <AlertTriangle size={18} /> Global plan exceeds configured total resources.
              </div>
            )}
            <Dashboard />
            <AllocationGrid overtimeMode={overtimeMode} onOvertimeModeChange={setOvertimeMode} />
            {overtimeMode && <OvertimeManagement />}
            <ImportPanel />
          </>
        )}
        {!loading && error && !dashboard && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-6 text-rose-800">{error}</div>
        )}
        <footer className="sitra-footer flex items-center gap-2 pb-4 text-xs text-graphite">
          <span>© 2027 Caterpillar Inc. All rights reserved. | SIT Nexus | Made by SIT Energizers</span>
          <details className="footer-about">
            <summary aria-label="About SIT Nexus" title="About SIT Nexus"><Info size={14} /></summary>
            <div className="footer-popover" role="region" aria-label="About SIT Nexus">
              <strong>About SIT Nexus</strong>
              <p>SIT Nexus is an internal SIT Energizers platform designed to simplify resource allocation, sprint planning and team coordination.</p>
              <span>For queries or support:</span>
              <strong>Karthikeyan R</strong>
              <a href="mailto:Karthikeyan.r@cat.com">Karthikeyan.r@cat.com</a>
            </div>
          </details>
        </footer>
      </div>
    </main>
  );
}

export default App;
