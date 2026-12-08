import React, { useState, useEffect } from 'react';
import {
  Printer, CheckCircle2, AlertTriangle,
  Calendar, Save, Download, RefreshCw,
  Edit3, Lock, RotateCcw, Plus, Trash2
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, getToken } from '../api';

const SI_MONTHS = [
  'ජනවාරි', 'පෙබරවාරි', 'මාර්තු', 'අප්‍රේල්', 'මැයි', 'ජූනි',
  'ජූලි', 'අගෝස්තු', 'සැප්තැම්බර්', 'ඔක්තෝබර්', 'නොවැම්බර්', 'දෙසැම්බර්'
];

const round1 = (n) => Math.round((Number(n) || 0) * 10) / 10;

function buildDefaultMeta(report) {
  const settings = report?.settings || {};
  const batch = report?.batch || {};
  const period = report?.period || {};
  const [fy, fm, fd] = String(period.from || '').split('-');
  const [ty, tm, td] = String(period.to || '').split('-');
  const fMonth = SI_MONTHS[Number(fm) - 1] || '';
  const tMonth = SI_MONTHS[Number(tm) - 1] || '';
  const toPart = Number(fm) === Number(tm) ? `${td || ''}` : `${tMonth} ${td || ''}`;
  const defaultDeclaration = fy && fd && td
    ? `${fy} ${fMonth} මස ${fd} සිට ${toPart} දින දක්වා පසුගිය මස ප්‍රගතිය මෙයින් ඉදිරිපත් කරමි.`
    : '';

  return {
    course_name: settings.course_title || batch.name || '',
    teacher_name: settings.teacher_name || '',
    teacher_designation: settings.teacher_designation || '',
    service_no: settings.service_no || '',
    teacher_phone: settings.teacher_phone || '',
    centre_title: settings.form_centre_si || 'අකුරැස්ස පුහුණු මධ්‍යස්ථානය',
    centre_short: settings.centre_short_si || 'අකුරැස්ස',
    approver_name: settings.center_in_charge_name || settings.approver_name || 'යූ.එම්.ආර්. නිරෝෂා',
    approver_title: settings.center_in_charge_title || 'මධ්‍යස්ථාන භාර නිලධාරී',
    report_year: ty || fy || '',
    report_month: tMonth || '',
    declaration: defaultDeclaration,
    ...(report?.meta || {})
  };
}

function recalcReport(draft) {
  if (!draft) return draft;
  const p1Rows = (draft.page1?.rows || []).map((r) => {
    const total_hours = round1(r.total_hours);
    const prev_hours = round1(r.prev_hours);
    const this_month_hours = round1(r.this_month_hours);
    const to_date_hours = r._customToDate
      ? round1(r.to_date_hours)
      : round1(prev_hours + this_month_hours);
    const remaining_hours = Math.max(0, round1(total_hours - to_date_hours));
    return {
      ...r,
      total_hours,
      prev_hours,
      this_month_hours,
      to_date_hours,
      remaining_hours
    };
  });

  const totals = {
    totalCurriculumHours: round1(p1Rows.reduce((a, r) => a + r.total_hours, 0)),
    totalPrevHours: round1(p1Rows.reduce((a, r) => a + r.prev_hours, 0)),
    totalThisMonthHours: round1(p1Rows.reduce((a, r) => a + r.this_month_hours, 0)),
    totalToDateHours: round1(p1Rows.reduce((a, r) => a + r.to_date_hours, 0)),
    remainingHours: 0
  };
  totals.remainingHours = Math.max(0, round1(totals.totalCurriculumHours - totals.totalToDateHours));

  const p2Rows = draft.page2?.rows || [];
  const page2TotalHours = round1(p2Rows.reduce((a, r) => a + (Number(r.hours) || 0), 0));
  const hoursMatch = Math.abs(totals.totalThisMonthHours - page2TotalHours) < 0.1;

  const baseSalary = draft.salary || {};
  const targetHours = Number(baseSalary.targetHours) || 120;
  const isInitialPartialMonth = Boolean(baseSalary.isInitialPartialMonth);
  const isEligible = totals.totalThisMonthHours >= targetHours;
  const diff = round1(totals.totalThisMonthHours - targetHours);

  return {
    ...draft,
    page1: { rows: p1Rows, totals },
    page2: { rows: p2Rows, totalHours: page2TotalHours },
    hoursMatch,
    salary: {
      ...baseSalary,
      targetHours,
      achievedHours: totals.totalThisMonthHours,
      isEligible,
      diff,
      status: isEligible ? 'PASSED' : 'DEFICIT',
      teachingDays: p2Rows.length,
      explanation: isInitialPartialMonth
        ? `Initial Startup Period: ${totals.totalThisMonthHours} Hours taught across ${p2Rows.length} teaching days (Startup Target: ${targetHours}h ${isEligible ? 'Met ✓' : 'In Progress'}).`
        : isEligible
          ? `Target Met: ${totals.totalThisMonthHours} Hours taught across ${p2Rows.length} teaching days (Exceeds ${targetHours}h requirement by +${diff}h). Eligible for full monthly salary approval.`
          : `Deficit Alert: ${totals.totalThisMonthHours} Hours taught across ${p2Rows.length} teaching days (${Math.abs(diff)}h short of the ${targetHours}h monthly salary requirement).`
    }
  };
}

function cloneForEdit(sourceReport) {
  const copy = JSON.parse(JSON.stringify(sourceReport));
  delete copy.editedReport;
  delete copy.editedUpdatedAt;
  copy.meta = buildDefaultMeta(copy);
  return recalcReport(copy);
}

export default function MonthlyReport({ batchId }) {
  const [periods, setPeriods] = useState([]);
  const [selectedPeriodIdx, setSelectedPeriodIdx] = useState(0);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [loading, setLoading] = useState(false);

  const [systemReport, setSystemReport] = useState(null);
  const [editedDraft, setEditedDraft] = useState(null);
  const [hasSavedEdit, setHasSavedEdit] = useState(false);
  const [mode, setMode] = useState('system'); // 'system' | 'edited'
  const [dirtyEdit, setDirtyEdit] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  const [confirming, setConfirming] = useState(false);
  const [banner, setBanner] = useState(null);

  const showBanner = (type, text) => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 3500);
  };

  // 1. Fetch standard monthly periods for batch
  useEffect(() => {
    if (!batchId) return;
    api.get(`/reports/periods?batchId=${batchId}`)
      .then(p => {
        if (Array.isArray(p) && p.length > 0) {
          setPeriods(p);
          setFrom(p[0].from);
          setTo(p[0].to);
          setSelectedPeriodIdx(0);
        } else {
          api.get(`/batches/${batchId}`).then(b => {
            if (b && b.start_date) {
              setFrom(b.start_date);
              const d = new Date(b.start_date + 'T00:00:00');
              d.setDate(d.getDate() + 30);
              setTo(d.toISOString().slice(0, 10));
            }
          });
        }
      })
      .catch(err => console.warn('Periods fetch error:', err));
  }, [batchId]);

  // 2. Fetch report data when from & to dates change
  const fetchReport = async () => {
    if (!batchId || !from || !to) return;
    setLoading(true);
    try {
      const data = await api.get(`/reports/monthly?batchId=${batchId}&from=${from}&to=${to}`);
      setSystemReport(data);
      if (data.editedReport) {
        setEditedDraft(cloneForEdit(data.editedReport));
        setHasSavedEdit(true);
      } else {
        setEditedDraft(cloneForEdit(data));
        setHasSavedEdit(false);
      }
      setDirtyEdit(false);
    } catch (err) {
      console.error('Report fetch error:', err);
      showBanner('error', err.message || 'Failed to load monthly report');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (from && to) {
      fetchReport();
    }
  }, [batchId, from, to]);

  const handlePeriodSelect = (p, idx) => {
    setSelectedPeriodIdx(idx);
    setFrom(p.from);
    setTo(p.to);
  };

  const handleSaveEdit = async () => {
    if (!editedDraft) return;
    setSavingEdit(true);
    try {
      const cleanPayload = {
        ...editedDraft,
        page1: {
          ...editedDraft.page1,
          rows: editedDraft.page1.rows.map(({ _customToDate, ...rest }) => rest)
        }
      };
      const res = await api.put('/reports/monthly/editable', {
        batchId,
        from,
        to,
        reportData: cleanPayload
      });
      setEditedDraft(cloneForEdit(res.report));
      setHasSavedEdit(true);
      setDirtyEdit(false);
      showBanner('ok', 'Editable monthly report saved! Report Form & PDF will now include your edits.');
    } catch (err) {
      showBanner('error', err.message || 'Failed to save editable report');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleResetToSystem = async () => {
    if (!systemReport) return;
    if (!window.confirm('Reset the editable report back to the latest system-generated data? Any saved custom edits for this period will be cleared.')) {
      return;
    }
    setSavingEdit(true);
    try {
      if (hasSavedEdit) {
        await api.delete(`/reports/monthly/editable?batchId=${batchId}&from=${from}&to=${to}`);
      }
      setEditedDraft(cloneForEdit(systemReport));
      setHasSavedEdit(false);
      setDirtyEdit(false);
      showBanner('ok', 'Editable report reset to system-generated values.');
    } catch (err) {
      showBanner('error', err.message || 'Failed to reset editable report');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirm = async () => {
    setConfirming(true);
    try {
      if (mode === 'edited' && dirtyEdit) {
        await handleSaveEdit();
      }
      await api.post('/reports/monthly/confirm', {
        batchId,
        from,
        to,
        source: mode === 'edited' ? 'edited' : 'system'
      });
      showBanner('ok', `Monthly report (${mode === 'edited' ? 'Edited' : 'System'}) confirmed and archived!`);
    } catch (err) {
      showBanner('error', err.message || 'Failed to confirm report snapshot');
    } finally {
      setConfirming(false);
    }
  };

  // --- Draft mutation helpers ---
  const updateMeta = (field, value) => {
    setEditedDraft(prev => ({
      ...prev,
      meta: { ...(prev?.meta || {}), [field]: value }
    }));
    setDirtyEdit(true);
  };

  const updateP1Row = (idx, field, value) => {
    setEditedDraft(prev => {
      const rows = prev.page1.rows.map((r, i) => {
        if (i !== idx) return r;
        const next = { ...r, [field]: value };
        if (field === 'to_date_hours') next._customToDate = true;
        if (field === 'prev_hours' || field === 'this_month_hours') next._customToDate = false;
        return next;
      });
      return recalcReport({ ...prev, page1: { ...prev.page1, rows } });
    });
    setDirtyEdit(true);
  };

  const addP1Row = () => {
    setEditedDraft(prev => {
      const rows = [
        ...prev.page1.rows,
        {
          module_id: Date.now(),
          code: 'MOD',
          title: 'Custom Module',
          total_hours: 0,
          prev_hours: 0,
          this_month_hours: 0,
          to_date_hours: 0,
          remaining_hours: 0
        }
      ];
      return recalcReport({ ...prev, page1: { ...prev.page1, rows } });
    });
    setDirtyEdit(true);
  };

  const removeP1Row = (idx) => {
    setEditedDraft(prev => {
      const rows = prev.page1.rows.filter((_, i) => i !== idx);
      return recalcReport({ ...prev, page1: { ...prev.page1, rows } });
    });
    setDirtyEdit(true);
  };

  const updateP2Row = (idx, field, value) => {
    setEditedDraft(prev => {
      const rows = prev.page2.rows.map((r, i) => (i === idx ? { ...r, [field]: value } : r));
      return recalcReport({ ...prev, page2: { ...prev.page2, rows } });
    });
    setDirtyEdit(true);
  };

  const addP2Row = () => {
    setEditedDraft(prev => {
      const rows = [
        ...prev.page2.rows,
        {
          date: to || from || '',
          course_name: prev.meta?.course_name || prev.settings?.course_title || prev.batch?.name || '',
          summary: '',
          activities: 'න්‍යායාත්මක හා ප්‍රායෝගික ක්‍රියාකාරකම්',
          time_text: '09:00 - 15:30',
          hours: 6.5,
          diary_hours: 6.5,
          has_attendance: false,
          status: 'confirmed'
        }
      ];
      return recalcReport({ ...prev, page2: { ...prev.page2, rows } });
    });
    setDirtyEdit(true);
  };

  const removeP2Row = (idx) => {
    setEditedDraft(prev => {
      const rows = prev.page2.rows.filter((_, i) => i !== idx);
      return recalcReport({ ...prev, page2: { ...prev.page2, rows } });
    });
    setDirtyEdit(true);
  };

  const token = getToken() || '';
  const activeReport = mode === 'edited' ? editedDraft : systemReport;
  const salary = activeReport?.salary;
  const printSource = mode === 'edited' && hasSavedEdit ? 'edited' : 'system';

  return (
    <div className="space-y-6 pb-24 md:pb-12">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-slate-900">Official NYSC Monthly Progress Report</h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200">
              උපදේශක සටහන්
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Two-page Sinhala government form — view the system-generated report or edit a custom copy as needed
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Unified Document Export Group */}
          <div className="inline-flex rounded-lg border border-slate-300 bg-white shadow-2xs overflow-hidden divide-x divide-slate-200">
            <a
              href={`/api/print/monthly-report?batchId=${batchId}&from=${from}&to=${to}&format=html&source=${printSource}&token=${token}`}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors flex items-center gap-1.5"
              title={`Print ${printSource === 'edited' ? 'Edited' : 'System'} 2-Page Progress Report Form`}
            >
              <Printer className="w-3.5 h-3.5 text-slate-500" />
              {printSource === 'edited' ? 'Edited Form' : 'System Form'}
            </a>
            <a
              href={`/api/print/monthly-report?batchId=${batchId}&from=${from}&to=${to}&format=pdf&source=${printSource}&token=${token}`}
              target="_blank"
              rel="noreferrer"
              className="px-2.5 py-1.5 hover:bg-slate-50 text-slate-600 text-xs font-semibold transition-colors flex items-center gap-1"
              title={`Download ${printSource === 'edited' ? 'Edited' : 'System'} 2-Page Progress Report PDF`}
            >
              <Download className="w-3.5 h-3.5 text-slate-500" /> PDF
            </a>
            <a
              href={`/api/print/monthly-plan?batchId=${batchId}&from=${from}&to=${to}&format=html&token=${token}`}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors flex items-center gap-1.5"
              title="Print 5-Column Monthly Plan Calendar Grid"
            >
              <Printer className="w-3.5 h-3.5 text-slate-500" /> Plan Grid
            </a>
            <a
              href={`/api/print/monthly-plan?batchId=${batchId}&from=${from}&to=${to}&format=pdf&token=${token}`}
              target="_blank"
              rel="noreferrer"
              className="px-2.5 py-1.5 hover:bg-slate-50 text-slate-600 text-xs font-semibold transition-colors flex items-center gap-1"
              title="Download 5-Column Monthly Plan Calendar Grid PDF"
            >
              <Download className="w-3.5 h-3.5 text-slate-500" /> PDF
            </a>
            <a
              href={`/api/print/timetables-batch?batchId=${batchId}&format=pdf&download=1&token=${token}`}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold transition-colors flex items-center gap-1.5"
              title="1-Click Batch Download All 6 Months Timetables PDF"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" /> All Months Timetables
            </a>
          </div>

          {/* Save / Confirm Snapshot */}
          <button
            onClick={handleConfirm}
            disabled={confirming}
            className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold rounded-lg shadow-2xs transition-colors flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" /> {confirming ? 'Saving...' : 'Confirm & Archive'}
          </button>
        </div>
      </div>

      {/* Mode Switcher: System Generated vs Editable */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setMode('system')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 border transition-colors ${
              mode === 'system'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Lock className="w-3.5 h-3.5" /> System-Generated Report
          </button>
          <button
            onClick={() => setMode('edited')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 border transition-colors ${
              mode === 'edited'
                ? 'bg-brand-600 text-white border-brand-600'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Edit3 className="w-3.5 h-3.5" /> Editable Report
            {hasSavedEdit && (
              <span className={`ml-1 px-1.5 py-0.5 rounded text-[10px] font-extrabold ${
                mode === 'edited' ? 'bg-white/20 text-white' : 'bg-emerald-100 text-emerald-800'
              }`}>
                Saved
              </span>
            )}
          </button>
        </div>

        {mode === 'edited' ? (
          <div className="flex flex-wrap items-center gap-2">
            {dirtyEdit && (
              <span className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md">
                Unsaved edits — save before printing PDF
              </span>
            )}
            <button
              onClick={handleResetToSystem}
              disabled={savingEdit}
              className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5"
              title="Discard edits and copy latest system-generated data"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset to System
            </button>
            <button
              onClick={handleSaveEdit}
              disabled={savingEdit}
              className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-2xs"
            >
              <Save className="w-3.5 h-3.5" /> {savingEdit ? 'Saving...' : 'Save Edited Report'}
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span>Auto-calculated from Day Log, Work Diary &amp; My Attendance.</span>
            {hasSavedEdit && (
              <a
                href={`/api/print/monthly-report?batchId=${batchId}&from=${from}&to=${to}&format=pdf&source=edited&token=${token}`}
                target="_blank"
                rel="noreferrer"
                className="text-brand-600 font-bold hover:underline"
              >
                Download Saved Edited PDF →
              </a>
            )}
          </div>
        )}
      </div>

      {/* Salary & 120 Hours Qualification Card */}
      {salary && (
        <div className={`p-5 rounded-xl bg-white border border-slate-200 border-l-4 shadow-xs transition-all ${
          salary.isEligible
            ? 'border-l-emerald-600'
            : 'border-l-amber-600'
        }`}>
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold flex items-center gap-1.5 ${
                  salary.isEligible
                    ? 'bg-emerald-600 text-white'
                    : 'bg-amber-600 text-white'
                }`}>
                  {salary.isEligible ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                  {salary.isEligible
                    ? (salary.isInitialPartialMonth ? 'Initial Startup Target Met (ආරම්භක ඉලක්කය සම්පූර්ණයි)' : 'Salary Target Met (පැය 120 සම්පූර්ණයි)')
                    : 'Target Deficit / In Progress (පැය 120 සම්පූර්ණ වී නොමැත)'}
                </span>
                <span className="text-xs font-semibold text-slate-500">
                  {salary.teachingDays} Teaching Days Recorded
                </span>
              </div>

              <h3 className="text-lg font-bold text-slate-900">
                {salary.achievedHours} <span className="text-xs font-bold text-slate-500">Hours Taught</span> / {salary.targetHours} <span className="text-xs font-bold text-slate-500">Hours Target</span>
                {salary.diff !== 0 && (
                  <span className={`ml-2 text-xs font-extrabold ${salary.diff > 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                    ({salary.diff > 0 ? `+${salary.diff}h Surplus` : `${salary.diff}h Deficit`})
                  </span>
                )}
              </h3>

              <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
                {salary.explanation}
              </p>
            </div>

            <div className="min-w-[200px] bg-white/80 p-3 rounded-xl border border-slate-200/80 shadow-2xs text-center">
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Salary Requirement</div>
              <div className="text-2xl font-black mt-0.5 text-slate-900">
                {Math.round((salary.achievedHours / salary.targetHours) * 100)}%
              </div>
              <div className="w-full bg-slate-200 rounded-full h-2 mt-1.5 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    salary.isEligible ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                  style={{ width: `${Math.min(100, Math.round((salary.achievedHours / salary.targetHours) * 100))}%` }}
                />
              </div>
              <div className="text-[10px] text-slate-400 mt-1 font-semibold">
                {salary.isInitialPartialMonth ? 'Initial Startup Period: 26 Hours (4 Teaching Days)' : 'Official Head Office Standard: 120 Hours/Month'}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Month Selector Tabs & Period Filter */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-brand-600" /> Select Monthly Salary Cycle:
          </span>
          <button
            onClick={fetchReport}
            className="text-xs font-bold text-brand-600 hover:text-brand-700 flex items-center gap-1"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh from Day Log
          </button>
        </div>

        {periods.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {periods.map((p, idx) => {
              const isSelected = selectedPeriodIdx === idx && from === p.from && to === p.to;
              return (
                <button
                  key={idx}
                  onClick={() => handlePeriodSelect(p, idx)}
                  className={`p-2.5 rounded-lg border text-left transition-all ${
                    isSelected
                      ? 'border-brand-600 bg-brand-50/80 ring-2 ring-brand-500/20'
                      : 'border-slate-200 bg-slate-50/50 hover:bg-slate-100/70'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-slate-900">{p.title}</span>
                    <span className={`text-[10px] font-extrabold px-1.5 py-0.2 rounded ${
                      p.isEligible
                        ? 'bg-emerald-100 text-emerald-800'
                        : p.taughtHours > 0
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-slate-200 text-slate-600'
                    }`}>
                      {p.taughtHours}h
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-1 whitespace-nowrap">
                    {p.from.slice(5)} to {p.to.slice(5)}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-slate-600">Custom Dates:</span>
            <input
              type="date"
              value={from}
              onChange={(e) => {
                setSelectedPeriodIdx(-1);
                setFrom(e.target.value);
              }}
              className="border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-semibold bg-white"
            />
            <span className="text-slate-400">to</span>
            <input
              type="date"
              value={to}
              onChange={(e) => {
                setSelectedPeriodIdx(-1);
                setTo(e.target.value);
              }}
              className="border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-semibold bg-white"
            />
          </div>

          {activeReport && (
            <div className="flex items-center gap-2">
              {activeReport.hoursMatch ? (
                <span className="px-3 py-1 rounded-full font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Sum Check Passed (Page 1: {activeReport.page1.totals.totalThisMonthHours}h = Page 2: {activeReport.page2.totalHours}h)
                </span>
              ) : (
                <span className="px-3 py-1 rounded-full font-bold bg-rose-50 text-rose-700 border border-rose-200 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" /> Sum Mismatch (P1: {activeReport.page1.totals.totalThisMonthHours}h vs P2: {activeReport.page2.totalHours}h)
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {banner && (
        <div className={`p-3 rounded-lg text-xs font-semibold text-center border ${
          banner.type === 'ok'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
            : 'bg-rose-50 border-rose-200 text-rose-700'
        }`}>
          {banner.text}
        </div>
      )}

      {/* Warnings (System mode) */}
      {mode === 'system' && systemReport?.warnings?.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs space-y-1">
          <div className="flex items-center gap-2 font-bold text-amber-800">
            <AlertTriangle className="w-4 h-4" /> Attention Required:
          </div>
          {systemReport.warnings.map((w, i) => (
            <div key={i} className="text-amber-700 pl-6">• {w.message}</div>
          ))}
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-600 mx-auto"></div>
          <p className="text-sm text-slate-500 mt-3 font-medium">Generating official monthly progress report...</p>
        </div>
      ) : activeReport && (
        <div className="space-y-6">
          {/* Editable Header & Signatory Fields */}
          {mode === 'edited' && activeReport.meta && (
            <div className="bg-white rounded-xl border border-brand-200 shadow-xs p-5 space-y-4">
              <div className="border-b pb-2 flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-brand-600 uppercase">Editable Form Details</span>
                  <h3 className="text-sm font-bold text-slate-900">Header, Instructor &amp; Declaration Text</h3>
                </div>
                <span className="text-[11px] text-slate-500">Printed directly on both pages of the NYSC PDF</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Course Name (පාඨමාලාවේ නම)</label>
                  <input
                    type="text"
                    value={activeReport.meta.course_name}
                    onChange={(e) => updateMeta('course_name', e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Instructor Name (උපදේශකගේ නම)</label>
                  <input
                    type="text"
                    value={activeReport.meta.teacher_name}
                    onChange={(e) => updateMeta('teacher_name', e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Designation (තනතුර)</label>
                  <input
                    type="text"
                    value={activeReport.meta.teacher_designation}
                    onChange={(e) => updateMeta('teacher_designation', e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Service No (සේවා අංකය)</label>
                  <input
                    type="text"
                    value={activeReport.meta.service_no}
                    onChange={(e) => updateMeta('service_no', e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Phone (දු.ක.අංකය)</label>
                  <input
                    type="text"
                    value={activeReport.meta.teacher_phone}
                    onChange={(e) => updateMeta('teacher_phone', e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Centre Title (Page 1)</label>
                  <input
                    type="text"
                    value={activeReport.meta.centre_title}
                    onChange={(e) => updateMeta('centre_title', e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Approver Name (අනුමත කළේ)</label>
                  <input
                    type="text"
                    value={activeReport.meta.approver_name}
                    onChange={(e) => updateMeta('approver_name', e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Report Month Label</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={activeReport.meta.report_year}
                      onChange={(e) => updateMeta('report_year', e.target.value)}
                      className="w-20 border border-slate-300 rounded-lg px-2 py-1.5"
                      placeholder="Year"
                    />
                    <input
                      type="text"
                      value={activeReport.meta.report_month}
                      onChange={(e) => updateMeta('report_month', e.target.value)}
                      className="flex-1 border border-slate-300 rounded-lg px-2 py-1.5"
                      placeholder="Month"
                    />
                  </div>
                </div>
                <div className="sm:col-span-2 lg:col-span-4">
                  <label className="block font-semibold text-slate-600 mb-1">Declaration Line (Page 2 Footer)</label>
                  <input
                    type="text"
                    value={activeReport.meta.declaration}
                    onChange={(e) => updateMeta('declaration', e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Page 1 Preview / Editor (Landscape Table) */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5">
            <div className="border-b pb-3 mb-4 flex items-center justify-between gap-3">
              <div>
                <span className="text-xs font-bold text-brand-600 uppercase">Page 1 (Landscape)</span>
                <h3 className="text-base font-bold text-slate-900">මාසික ප්‍රගති වාර්තාව (මොඩියුලර් සාරාංශය)</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  විෂය නිර්දේශයට අදාළ පැය ගණන හා මාසික ඉගැන්වීම් ප්‍රගතිය
                </p>
              </div>
              <div className="flex items-center gap-2">
                {mode === 'edited' && (
                  <button
                    onClick={addP1Row}
                    className="px-2.5 py-1 bg-brand-50 hover:bg-brand-100 text-brand-700 border border-brand-200 rounded-md text-xs font-bold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Module
                  </button>
                )}
                <span className="text-xs font-bold px-2.5 py-1 bg-slate-100 text-slate-700 rounded-md">
                  {mode === 'edited' ? 'Editable Copy' : 'Official Sinhala NYSC Form'}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                    <th className="p-2 w-8 text-center">#</th>
                    <th className="p-2">මොඩියුලය (Module)</th>
                    <th className="p-2 text-right">මුළු පැය (Total)</th>
                    <th className="p-2 text-right">පෙර මස (Prev)</th>
                    <th className="p-2 text-right">අදාළ මස (This Month)</th>
                    <th className="p-2 text-right">මෙතෙක් එකතුව (To Date)</th>
                    <th className="p-2 text-right">ඉතිරි (Remaining)</th>
                    {mode === 'edited' && <th className="p-2 w-10"></th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeReport.page1.rows.map((r, i) => (
                    <tr key={`${r.module_id}-${i}`} className="hover:bg-slate-50/50">
                      <td className="p-2 text-center text-slate-400">{i + 1}</td>
                      <td className="p-2 font-semibold text-slate-900">
                        {mode === 'edited' ? (
                          <div className="flex gap-1.5">
                            <input
                              type="text"
                              value={r.code}
                              onChange={(e) => updateP1Row(i, 'code', e.target.value)}
                              className="w-24 border border-slate-300 rounded px-1.5 py-1 text-xs font-mono"
                              placeholder="Code"
                            />
                            <input
                              type="text"
                              value={r.title}
                              onChange={(e) => updateP1Row(i, 'title', e.target.value)}
                              className="flex-1 min-w-[160px] border border-slate-300 rounded px-1.5 py-1 text-xs"
                              placeholder="Module Title"
                            />
                          </div>
                        ) : (
                          `${r.code} - ${r.title}`
                        )}
                      </td>
                      <td className="p-2 text-right font-medium">
                        {mode === 'edited' ? (
                          <input
                            type="number"
                            step="0.5"
                            value={r.total_hours}
                            onChange={(e) => updateP1Row(i, 'total_hours', e.target.value)}
                            className="w-20 text-right border border-slate-300 rounded px-1.5 py-1 text-xs"
                          />
                        ) : `${r.total_hours} h`}
                      </td>
                      <td className="p-2 text-right text-slate-500">
                        {mode === 'edited' ? (
                          <input
                            type="number"
                            step="0.5"
                            value={r.prev_hours}
                            onChange={(e) => updateP1Row(i, 'prev_hours', e.target.value)}
                            className="w-20 text-right border border-slate-300 rounded px-1.5 py-1 text-xs"
                          />
                        ) : (r.prev_hours > 0 ? `${r.prev_hours} h` : '-')}
                      </td>
                      <td className="p-2 text-right font-bold text-brand-700">
                        {mode === 'edited' ? (
                          <input
                            type="number"
                            step="0.5"
                            value={r.this_month_hours}
                            onChange={(e) => updateP1Row(i, 'this_month_hours', e.target.value)}
                            className="w-20 text-right border border-brand-300 rounded px-1.5 py-1 text-xs font-bold text-brand-700"
                          />
                        ) : (r.this_month_hours > 0 ? `${r.this_month_hours} h` : '-')}
                      </td>
                      <td className="p-2 text-right font-semibold text-slate-800">
                        {mode === 'edited' ? (
                          <input
                            type="number"
                            step="0.5"
                            value={r.to_date_hours}
                            onChange={(e) => updateP1Row(i, 'to_date_hours', e.target.value)}
                            className="w-20 text-right border border-slate-300 rounded px-1.5 py-1 text-xs"
                          />
                        ) : (r.to_date_hours > 0 ? `${r.to_date_hours} h` : '-')}
                      </td>
                      <td className="p-2 text-right text-slate-400">{r.remaining_hours} h</td>
                      {mode === 'edited' && (
                        <td className="p-2 text-center">
                          <button
                            onClick={() => removeP1Row(i)}
                            className="p-1 text-rose-500 hover:bg-rose-50 rounded"
                            title="Remove row"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                  <tr className="bg-slate-100/80 font-bold border-t-2 border-slate-300">
                    <td colSpan={2} className="p-2 text-right">එකතුව (Total Hours):</td>
                    <td className="p-2 text-right">{activeReport.page1.totals.totalCurriculumHours} h</td>
                    <td className="p-2 text-right">{activeReport.page1.totals.totalPrevHours} h</td>
                    <td className="p-2 text-right text-brand-700 font-extrabold">{activeReport.page1.totals.totalThisMonthHours} h</td>
                    <td className="p-2 text-right">{activeReport.page1.totals.totalToDateHours} h</td>
                    <td className="p-2 text-right">{activeReport.page1.totals.remainingHours} h</td>
                    {mode === 'edited' && <td></td>}
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="mt-3 p-3 bg-slate-50 rounded-lg flex items-center justify-between text-xs font-semibold text-slate-600">
              <span>අදාළ මස සම්පූර්ණ කළ මුළු පැය ගණන: <strong className="text-brand-700">{activeReport.page1.totals.totalThisMonthHours} Hours</strong></span>
              <span>ඉලක්කය: <strong>{salary?.targetHours || 120} Hours</strong> ({salary?.isEligible ? 'සම්පූර්ණයි ✓' : 'අඩුයි ⚠️'})</span>
            </div>
          </div>

          {/* Page 2 Preview / Editor (Portrait Daily Diary Rows) */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5">
            <div className="border-b pb-3 mb-4 flex items-center justify-between gap-3">
              <div>
                <span className="text-xs font-bold text-brand-600 uppercase">Page 2 (Portrait)</span>
                <h3 className="text-base font-bold text-slate-900">දෛනික දිනසටහන් වගුව (Daily Work Diary Rows)</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  දිනපතා ඉගැන්වූ මාතෘකා, ප්‍රායෝගික ක්‍රියාකාරකම් හා පැය විස්තරය
                </p>
              </div>
              <div className="flex items-center gap-3">
                {mode === 'edited' && (
                  <button
                    onClick={addP2Row}
                    className="px-2.5 py-1 bg-brand-50 hover:bg-brand-100 text-brand-700 border border-brand-200 rounded-md text-xs font-bold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Day Row
                  </button>
                )}
                <span className="text-xs font-bold text-slate-700">
                  {activeReport.page2.rows.length} Teaching Days · {activeReport.page2.totalHours} Total Hours
                </span>
              </div>
            </div>

            <div className="overflow-x-auto max-h-[650px] overflow-y-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 bg-slate-50 z-10">
                  <tr className="border-b border-slate-200 text-slate-700 font-bold">
                    <th className="p-2.5 w-32">දිනය (Date)</th>
                    <th className="p-2.5">දිනකෘත්‍යය / විස්තරය (Summary)</th>
                    <th className="p-2.5">ක්‍රියාකාරකම් (Activities)</th>
                    <th className="p-2.5 text-center w-36">කාලය (Time)</th>
                    <th className="p-2.5 text-right w-24">පැය (Hours)</th>
                    {mode === 'edited' && <th className="p-2.5 w-10"></th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeReport.page2.rows.length === 0 ? (
                    <tr>
                      <td colSpan={mode === 'edited' ? 6 : 5} className="p-4 text-center text-slate-400">
                        මෙම කාලසීමාව සඳහා දිනසටහන් නොමැත
                      </td>
                    </tr>
                  ) : (
                    activeReport.page2.rows.map((r, i) => (
                      <tr key={i} className="hover:bg-slate-50/50">
                        <td className="p-2 font-bold text-slate-900 whitespace-nowrap">
                          {mode === 'edited' ? (
                            <input
                              type="date"
                              value={r.date}
                              onChange={(e) => updateP2Row(i, 'date', e.target.value)}
                              className="border border-slate-300 rounded px-1.5 py-1 text-xs font-semibold"
                            />
                          ) : r.date}
                        </td>
                        <td className="p-2 text-slate-800">
                          {mode === 'edited' ? (
                            <textarea
                              rows={2}
                              value={r.summary}
                              onChange={(e) => updateP2Row(i, 'summary', e.target.value)}
                              className="w-full min-w-[200px] border border-slate-300 rounded px-2 py-1 text-xs"
                            />
                          ) : r.summary}
                        </td>
                        <td className="p-2 text-slate-600">
                          {mode === 'edited' ? (
                            <textarea
                              rows={2}
                              value={r.activities}
                              onChange={(e) => updateP2Row(i, 'activities', e.target.value)}
                              className="w-full min-w-[180px] border border-slate-300 rounded px-2 py-1 text-xs"
                            />
                          ) : r.activities}
                        </td>
                        <td className="p-2 text-center text-slate-500 font-mono text-[11px]">
                          {mode === 'edited' ? (
                            <input
                              type="text"
                              value={r.time_text}
                              onChange={(e) => updateP2Row(i, 'time_text', e.target.value)}
                              placeholder="09:00 - 15:30"
                              className="w-32 text-center border border-slate-300 rounded px-1.5 py-1 text-xs font-mono"
                            />
                          ) : (
                            r.time_text || <Link to="/my-attendance" className="text-amber-600 font-sans font-semibold hover:underline">+ add In/Out</Link>
                          )}
                        </td>
                        <td className="p-2 text-right font-bold text-slate-900">
                          {mode === 'edited' ? (
                            <input
                              type="number"
                              step="0.5"
                              value={r.hours}
                              onChange={(e) => updateP2Row(i, 'hours', e.target.value)}
                              className="w-20 text-right border border-slate-300 rounded px-1.5 py-1 text-xs font-bold"
                            />
                          ) : (
                            <>
                              {r.hours} h
                              {r.has_attendance && r.hours !== r.diary_hours && (
                                <div className="text-[10px] font-normal text-slate-400">diary {r.diary_hours}h</div>
                              )}
                            </>
                          )}
                        </td>
                        {mode === 'edited' && (
                          <td className="p-2 text-center">
                            <button
                              onClick={() => removeP2Row(i)}
                              className="p-1 text-rose-500 hover:bg-rose-50 rounded"
                              title="Remove row"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                  <tr className="bg-slate-100/80 font-bold border-t-2 border-slate-300">
                    <td colSpan={4} className="p-2.5 text-right">මුළු එකතුව (Total Hours on Page 2):</td>
                    <td className="p-2.5 text-right text-brand-700 font-extrabold">{activeReport.page2.totalHours} h</td>
                    {mode === 'edited' && <td></td>}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
