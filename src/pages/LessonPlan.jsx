import React, { useState, useEffect, useRef } from 'react';
import { 
  BookOpen, Calendar, Clock, CheckCircle2, AlertTriangle, 
  RotateCw, Filter, ChevronDown, ChevronRight, RefreshCw, 
  Printer, Download, Search, Edit3, X, Save, Layers, 
  Award, CheckCircle, FileText, BarChart3, ExternalLink,
  FolderDown, Loader2
} from 'lucide-react';
import { api, getToken } from '../api';

export default function LessonPlan({ batchId }) {
  const [activeTab, setActiveTab] = useState('modules'); // 'modules' | 'workplan' | 'schedule' | 'monthly'
  const [workPlanPaper, setWorkPlanPaper] = useState('a4'); // 'a4' | 'legal' | 'legal4' | 'a2' | 'a1'
  const [workPlanMode, setWorkPlanMode] = useState('progress'); // 'progress' | 'complete'
  const [ganttExpanded, setGanttExpanded] = useState({});
  const [ganttSubMode, setGanttSubMode] = useState('tasks'); // 'tasks' | 'sessions'
  const [loading, setLoading] = useState(true);
  const [planData, setPlanData] = useState(null);
  const [summaryData, setSummaryData] = useState(null);
  const [selectedModuleId, setSelectedModuleId] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedModules, setExpandedModules] = useState({});

  // Edit module modal state
  const [editingModule, setEditingModule] = useState(null);
  const [editForm, setEditForm] = useState({
    unit_title: '',
    goal: '',
    resources: '',
    assessment: '',
    sessions: []
  });
  const [savingEdit, setSavingEdit] = useState(false);

  // Re-plan modal state
  const [replanOpen, setReplanOpen] = useState(false);
  const [replanForm, setReplanForm] = useState({
    disruptedDate: new Date().toISOString().slice(0, 10),
    hoursDelivered: 0,
    strategy: 'shift',
    reason: ''
  });
  const [replanPreview, setReplanPreview] = useState(null);
  const [generating, setGenerating] = useState(false);

  // ── Batch Monthly Timetables Download & Print States ──
  const [batchTimetableModalOpen, setBatchTimetableModalOpen] = useState(false);
  const [batchTtLoading, setBatchTtLoading] = useState(false);
  const [batchTtMonths, setBatchTtMonths] = useState([]);
  const [batchTtMode, setBatchTtMode] = useState('all'); // 'all' | 'taught' | 'selected'
  const [selectedTtMonths, setSelectedTtMonths] = useState(new Set());
  const [batchTtLayout, setBatchTtLayout] = useState('grid'); // 'grid' | 'list'
  const [batchTtDownloading, setBatchTtDownloading] = useState(false);
  const [batchTtProgress, setBatchTtProgress] = useState({ current: 0, total: 0, currentName: '' });
  const cancelTtBatchRef = useRef(false);

  // ── TVEC Accreditation Format T-1 & T-2 (Core Modules M01-M12) Modal States ──
  const [tvecModalOpen, setTvecModalOpen] = useState(false);
  const [tvecLoading, setTvecLoading] = useState(false);
  const [tvecModules, setTvecModules] = useState([]);
  const [selectedTvecCodes, setSelectedTvecCodes] = useState(new Set());
  const [tvecPart, setTvecPart] = useState('both'); // 'both' | 't1' | 't2'
  const [tvecDownloading, setTvecDownloading] = useState(false);
  const [tvecProgress, setTvecProgress] = useState({ current: 0, total: 0, currentName: '' });
  const cancelTvecBatchRef = useRef(false);

  const openTvecModal = async () => {
    setTvecModalOpen(true);
    if (tvecModules.length > 0) return;
    setTvecLoading(true);
    try {
      const data = await api.get(`/print/tvec-t1-t2-modules?batchId=${batchId || ''}`);
      const list = data.modules || [];
      setTvecModules(list);
      setSelectedTvecCodes(new Set(list.map(m => m.code)));
    } catch (e) {
      console.error('Failed to load TVEC T-1 & T-2 modules:', e);
    } finally {
      setTvecLoading(false);
    }
  };

  const toggleTvecCode = (code) => {
    setSelectedTvecCodes(prev => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  };

  const getFilteredTvecModules = () => {
    return tvecModules.filter(m => selectedTvecCodes.has(m.code));
  };

  const triggerSingleTvecDownload = async (mObj, format = 'xlsx') => {
    const tok = getToken() || '';
    const url = `/api/print/tvec-t1-t2?batchId=${batchId || ''}&modules=${mObj.code}&part=${tvecPart}&format=${format}&download=1${tok ? `&token=${encodeURIComponent(tok)}` : ''}`;
    const filename = format === 'xlsx'
      ? (mObj.xlsxFilename || `T1 T2 - ${mObj.code} ${mObj.title}.xlsx`)
      : (mObj.pdfFilename || `T1 T2 - ${mObj.code} ${mObj.title}.pdf`);
    const response = await fetch(url, {
      headers: tok ? { Authorization: `Bearer ${tok}` } : {}
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const blob = await response.blob();
    const blobUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => window.URL.revokeObjectURL(blobUrl), 4000);
  };

  const handleBatchDownloadTvecFiles = async (format = 'xlsx') => {
    const modsToDownload = getFilteredTvecModules();
    if (modsToDownload.length === 0) return;

    cancelTvecBatchRef.current = false;
    setTvecDownloading(true);
    setTvecProgress({ current: 0, total: modsToDownload.length, currentName: '' });

    try {
      for (let i = 0; i < modsToDownload.length; i++) {
        if (cancelTvecBatchRef.current) break;
        const m = modsToDownload[i];
        const cleanName = format === 'xlsx'
          ? (m.xlsxFilename || `T1 T2 - ${m.code} ${m.title}.xlsx`)
          : (m.pdfFilename || `T1 T2 - ${m.code} ${m.title}.pdf`);
        setTvecProgress({ current: i + 1, total: modsToDownload.length, currentName: cleanName });
        await triggerSingleTvecDownload(m, format);
        if (i < modsToDownload.length - 1 && !cancelTvecBatchRef.current) {
          await new Promise(r => setTimeout(r, 400));
        }
      }
    } catch (e) {
      alert('Batch TVEC T-1/T-2 download error: ' + (e.message || 'Failed'));
    } finally {
      setTvecDownloading(false);
    }
  };

  const handleCombinedTvecView = (format = 'html', download = false) => {
    const modsToInclude = getFilteredTvecModules();
    if (modsToInclude.length === 0) return;
    const tok = getToken() || '';
    const params = new URLSearchParams({
      batchId: String(batchId || ''),
      modules: modsToInclude.map(m => m.code).join(','),
      part: tvecPart,
      format
    });
    if (download) params.set('download', '1');
    if (tok) params.set('token', tok);
    window.open(`/api/print/tvec-t1-t2?${params.toString()}`, '_blank');
  };

  const openBatchTimetablesModal = async () => {
    if (!batchId) return;
    setBatchTimetableModalOpen(true);
    setBatchTtLoading(true);
    try {
      const data = await api.get(`/print/timetables-months?batchId=${batchId}`);
      const mList = data.months || [];
      setBatchTtMonths(mList);
      setSelectedTtMonths(new Set(mList.map(m => m.month)));
    } catch (e) {
      console.error('Failed to load timetable months:', e);
    } finally {
      setBatchTtLoading(false);
    }
  };

  const toggleTtMonth = (ym) => {
    setSelectedTtMonths(prev => {
      const next = new Set(prev);
      if (next.has(ym)) next.delete(ym);
      else next.add(ym);
      return next;
    });
  };

  const getFilteredTtMonths = () => {
    if (batchTtMode === 'taught') {
      return batchTtMonths.filter(m => m.is_taught);
    }
    if (batchTtMode === 'selected') {
      return batchTtMonths.filter(m => selectedTtMonths.has(m.month));
    }
    return batchTtMonths;
  };

  const triggerSingleTimetablePdfDownload = async (mObj) => {
    const tok = getToken() || '';
    const url = `/api/print/timetable?batchId=${batchId}&month=${mObj.month}&from=${mObj.from}&to=${mObj.to}&layout=${batchTtLayout}&format=pdf&download=1${tok ? `&token=${encodeURIComponent(tok)}` : ''}`;
    const filename = batchTtLayout === 'list'
      ? `Timetable List - ${mObj.month} ${mObj.label}.pdf`
      : (mObj.filename || `Timetable - ${mObj.month} ${mObj.label}.pdf`);
    const response = await fetch(url, {
      headers: tok ? { Authorization: `Bearer ${tok}` } : {}
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const blob = await response.blob();
    const blobUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => window.URL.revokeObjectURL(blobUrl), 4000);
  };

  const handleBatchDownloadIndividualTimetables = async () => {
    const monthsToDownload = getFilteredTtMonths();
    if (monthsToDownload.length === 0) return;

    cancelTtBatchRef.current = false;
    setBatchTtDownloading(true);
    setBatchTtProgress({ current: 0, total: monthsToDownload.length, currentName: '' });

    try {
      for (let i = 0; i < monthsToDownload.length; i++) {
        if (cancelTtBatchRef.current) break;
        const m = monthsToDownload[i];
        const cleanFilename = batchTtLayout === 'list'
          ? `Timetable List - ${m.month} ${m.label}.pdf`
          : (m.filename || `Timetable - ${m.month} ${m.label}.pdf`);
        setBatchTtProgress({ current: i + 1, total: monthsToDownload.length, currentName: cleanFilename });
        await triggerSingleTimetablePdfDownload(m);
        if (i < monthsToDownload.length - 1 && !cancelTtBatchRef.current) {
          await new Promise(r => setTimeout(r, 450));
        }
      }
    } catch (e) {
      alert('Batch timetable download encountered an error: ' + (e.message || 'Failed'));
    } finally {
      setBatchTtDownloading(false);
    }
  };

  const handleBatchCombinedTimetables = (format = 'html', download = false) => {
    const monthsToInclude = getFilteredTtMonths();
    if (monthsToInclude.length === 0) return;
    const tok = getToken() || '';
    const params = new URLSearchParams({
      batchId: String(batchId),
      months: monthsToInclude.map(m => m.month).join(','),
      format
    });
    if (download) params.set('download', '1');
    if (tok) params.set('token', tok);
    window.open(`/api/print/timetables-batch?${params.toString()}`, '_blank');
  };

  const fetchLessonPlan = async () => {
    if (!batchId) return;
    setLoading(true);
    try {
      const [lessonsRes, sumRes] = await Promise.all([
        api.get(`/batches/${batchId}/plan/lessons`),
        api.get(`/batches/${batchId}/plan/summary`).catch(() => null)
      ]);
      setPlanData(lessonsRes);
      setSummaryData(sumRes);

      // Expand the first 2 modules by default
      if (lessonsRes?.modules?.length) {
        setExpandedModules({
          [lessonsRes.modules[0].module_id]: true,
          [lessonsRes.modules[1]?.module_id]: true
        });
      }
    } catch (err) {
      console.error('Lesson plan fetch error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLessonPlan();
  }, [batchId]);

  const toggleModule = (id) => {
    setExpandedModules(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const expandAll = () => {
    if (!planData?.modules) return;
    const all = {};
    planData.modules.forEach(m => { all[m.module_id] = true; });
    setExpandedModules(all);
  };

  const collapseAll = () => {
    setExpandedModules({});
  };

  const handleGeneratePlan = async () => {
    if (!confirm('Generate/Regenerate initial lesson plan based on NVQ Level 4 schedule?')) return;
    setGenerating(true);
    try {
      await api.post(`/batches/${batchId}/plan/generate`, { preview: false });
      await fetchLessonPlan();
    } catch (err) {
      alert(err.message || 'Failed to generate plan');
    } finally {
      setGenerating(false);
    }
  };

  const handleOpenEdit = (mod) => {
    setEditingModule(mod);
    setEditForm({
      unit_title: mod.unit_title || mod.title,
      goal: mod.goal || '',
      resources: (mod.resources || []).join('\n'),
      assessment: (mod.assessment || []).join('\n'),
      sessions: (mod.sessions || []).map(s => ({
        session_no: s.session_no,
        title: s.title,
        focus: s.focus || '',
        topics: (s.topics || []).join('\n'),
        activity: s.activity || '',
        hours: s.hours
      }))
    });
  };

  const handleSaveModuleEdit = async () => {
    if (!editingModule) return;
    setSavingEdit(true);
    try {
      const payload = {
        unit_title: editForm.unit_title,
        goal: editForm.goal,
        resources: editForm.resources.split('\n').map(s => s.trim()).filter(Boolean),
        assessment: editForm.assessment.split('\n').map(s => s.trim()).filter(Boolean),
        sessions: editForm.sessions.map((s, idx) => ({
          session_no: idx + 1,
          title: s.title,
          focus: s.focus,
          topics: s.topics.split('\n').map(t => t.trim()).filter(Boolean),
          activity: s.activity,
          hours: Number(s.hours) || 0
        }))
      };
      await api.put(`/batches/${batchId}/plan/lessons/${editingModule.module_id}`, payload);
      setEditingModule(null);
      await fetchLessonPlan();
    } catch (err) {
      alert(err.message || 'Failed to save lesson content');
    } finally {
      setSavingEdit(false);
    }
  };

  const handlePreviewReplan = async () => {
    try {
      const res = await api.post(`/batches/${batchId}/plan/replan/preview`, {
        disruptedDate: replanForm.disruptedDate,
        hoursDelivered: Number(replanForm.hoursDelivered) || 0,
        strategy: replanForm.strategy
      });
      setReplanPreview(res);
    } catch (err) {
      alert(err.message);
    }
  };

  const handleConfirmReplan = async () => {
    try {
      await api.post(`/batches/${batchId}/plan/replan/confirm`, {
        disruptedDate: replanForm.disruptedDate,
        hoursDelivered: Number(replanForm.hoursDelivered) || 0,
        strategy: replanForm.strategy,
        reason: replanForm.reason || 'Schedule adjustment'
      });
      setReplanOpen(false);
      setReplanPreview(null);
      await fetchLessonPlan();
    } catch (err) {
      alert(err.message);
    }
  };

  const token = getToken() || '';
  const totals = planData?.totals || {};
  const modules = planData?.modules || [];
  const days = planData?.days || [];
  const ganttMonths = planData?.gantt?.months || [];
  const ganttWeeks = planData?.gantt?.weeks || [];
  const months = summaryData?.summary?.months || [];
  const todayYmd = new Date().toISOString().slice(0, 10);

  const toggleGanttModule = (id) => {
    setGanttExpanded(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const getWeekSpanLabel = (item) => {
    const wkNums = Object.keys(item?.weeklyHours || {})
      .filter(k => item.weeklyHours[k] && item.weeklyHours[k].planned > 0)
      .map(Number)
      .sort((a, b) => a - b);
    if (!wkNums.length) return '-';
    const first = wkNums[0];
    const last = wkNums[wkNums.length - 1];
    return first === last ? `W${first}` : `W${first} → W${last}`;
  };

  // Filter modules
  const filteredModules = modules.filter(m => {
    if (selectedModuleId && m.module_id !== Number(selectedModuleId)) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const matchCode = m.code.toLowerCase().includes(q);
      const matchTitle = (m.unit_title || m.title).toLowerCase().includes(q);
      const matchGoal = (m.goal || '').toLowerCase().includes(q);
      const matchSession = (m.sessions || []).some(s => 
        s.title.toLowerCase().includes(q) || 
        (s.topics || []).some(t => t.toLowerCase().includes(q))
      );
      return matchCode || matchTitle || matchGoal || matchSession;
    }
    return true;
  });

  // Filter days
  const filteredDays = days.filter(d => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return d.date.includes(q) || d.rows.some(r => 
      r.module_code.toLowerCase().includes(q) ||
      r.module_title.toLowerCase().includes(q) ||
      (r.task_title || '').toLowerCase().includes(q)
    );
  });

  const completionPct = totals.planned > 0 
    ? Math.min(100, Math.round(((totals.delivered || 0) / totals.planned) * 100))
    : 0;

  return (
    <div className="space-y-6 pb-24 md:pb-12">
      {/* Top Header & Global Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-lg font-bold text-slate-900 tracking-tight">Master Lesson Plan &amp; Work Schedule</h2>
            <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-200/80 text-slate-700">
              NVQ Level 4
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            National Competency Standard K72S004 · ICT Technician · {totals.curriculumHours || 720} Curriculum Hours
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Document Export / Print Group */}
          <div className="inline-flex flex-wrap items-center rounded-lg border border-slate-300 bg-white shadow-2xs divide-x divide-slate-200 overflow-hidden">
            <a
              href={`/api/print/lesson-plan?batchId=${batchId}&format=html&token=${token}`}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors flex items-center gap-1.5"
              title="Print Master Lesson Plan"
            >
              <Printer className="w-3.5 h-3.5 text-slate-500" /> Lesson Plan
            </a>
            <a
              href={`/api/print/lesson-plan?batchId=${batchId}&format=pdf&token=${token}`}
              target="_blank"
              rel="noreferrer"
              className="px-2.5 py-1.5 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors flex items-center gap-1"
              title="Download Lesson Plan PDF"
            >
              <Download className="w-3.5 h-3.5 text-slate-500" /> PDF
            </a>
            <a
              href={`/api/print/work-plan?batchId=${batchId}&paperSize=${workPlanPaper}&mode=progress&format=html&token=${token}`}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors flex items-center gap-1.5"
              title="Open Ongoing Progress Work Plan (Gantt Chart) Print Preview"
            >
              <BarChart3 className="w-3.5 h-3.5 text-slate-500" /> Work Plan (Progress)
            </a>
            <a
              href={`/api/print/work-plan?batchId=${batchId}&paperSize=${workPlanPaper === 'a4' ? 'a1' : workPlanPaper}&mode=complete&format=html&token=${token}`}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 bg-purple-50 hover:bg-purple-100 text-purple-800 text-xs font-bold transition-colors flex items-center gap-1.5"
              title="Open Complete Classroom Master Work Plan (Weeks Only — No Year or Month, A1/A2/A4/Legal)"
            >
              <BarChart3 className="w-3.5 h-3.5 text-purple-600" /> Complete Plan (Weeks Only)
            </a>
            <a
              href={`/api/print/work-plan?batchId=${batchId}&paperSize=${workPlanPaper}&mode=${workPlanMode}&format=pdf&token=${token}`}
              target="_blank"
              rel="noreferrer"
              className="px-2.5 py-1.5 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors flex items-center gap-1"
              title="Download Official Work Plan (Gantt Chart) as PDF"
            >
              <Download className="w-3.5 h-3.5 text-slate-500" /> PDF
            </a>
            <a
              href={`/api/print/timetable?batchId=${batchId}&format=html&token=${token}`}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors flex items-center gap-1.5"
              title="Print Monthly Timetable"
            >
              <Calendar className="w-3.5 h-3.5 text-slate-500" /> Timetable
            </a>
            <button
              type="button"
              onClick={openBatchTimetablesModal}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold transition-colors flex items-center gap-1.5"
              title="1-Click Batch Download or Print all monthly timetables"
            >
              <FolderDown className="w-3.5 h-3.5 text-emerald-400" /> Batch Timetables
            </button>
            <button
              type="button"
              onClick={openTvecModal}
              className="px-3 py-1.5 bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold transition-colors flex items-center gap-1.5"
              title="TVEC Accreditation Format T-1 (Scheme of Training) & T-2 (Presentation) for M01–M12 (Reusable, No Fixed Dates)"
            >
              <Award className="w-3.5 h-3.5 text-amber-300" /> TVEC T-1 &amp; T-2
            </button>
          </div>

          {/* Schedule Adjustment Actions */}
          <button
            onClick={() => {
              setReplanOpen(true);
              handlePreviewReplan();
            }}
            className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 shadow-2xs"
          >
            <RotateCw className="w-3.5 h-3.5 text-slate-500" /> Adjust / Re-plan
          </button>

          <button
            onClick={handleGeneratePlan}
            disabled={generating}
            className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 shadow-2xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} /> 
            {generating ? 'Generating...' : 'Regenerate'}
          </button>
        </div>
      </div>

      {/* KPI Status Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200/90 rounded-lg p-3.5">
          <div className="text-[11px] font-medium text-slate-500">
            Curriculum Total
          </div>
          <div className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
            {totals.curriculumHours || 720} <span className="text-xs font-medium text-slate-400">hrs</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            16 Modules (Theory + Practical)
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-lg p-3.5">
          <div className="text-[11px] font-medium text-slate-500">
            Planned Schedule
          </div>
          <div className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
            {totals.planned || 0} <span className="text-xs font-medium text-slate-400">hrs</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {totals.teachingDays || 0} Teaching Days
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-lg p-3.5">
          <div className="text-[11px] font-medium text-slate-500">
            Delivered to Date
          </div>
          <div className="text-xl font-bold text-emerald-700 mt-1 tabular-nums">
            {totals.delivered || 0} <span className="text-xs font-medium text-slate-400">hrs</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Synced with Daily Log
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-lg p-3.5">
          <div className="text-[11px] font-medium text-slate-500">
            Course Completion
          </div>
          <div className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
            {completionPct}%
          </div>
          <div className="w-full bg-slate-100 rounded-full h-1.5 mt-2 overflow-hidden">
            <div 
              className="bg-brand-600 h-full rounded-full transition-all duration-500" 
              style={{ width: `${completionPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Segmented Tabs & Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="inline-flex flex-wrap items-center gap-1 bg-slate-200/70 p-1 rounded-lg border border-slate-200">
          <button
            onClick={() => setActiveTab('modules')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 ${
              activeTab === 'modules'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" /> Modules &amp; Content
          </button>

          <button
            onClick={() => setActiveTab('workplan')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 ${
              activeTab === 'workplan'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" /> Work Plan (Gantt)
          </button>

          <button
            onClick={() => setActiveTab('schedule')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 ${
              activeTab === 'schedule'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" /> Daily Schedule
          </button>

          <button
            onClick={() => setActiveTab('monthly')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 ${
              activeTab === 'monthly'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Clock className="w-3.5 h-3.5" /> Monthly Targets (120h)
          </button>
        </div>

        {/* Search & Filter tools */}
        <div className="flex items-center gap-2">
          {activeTab === 'modules' && (
            <div className="flex items-center gap-1.5">
              <select
                value={selectedModuleId}
                onChange={(e) => setSelectedModuleId(e.target.value)}
                className="text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 font-semibold text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                <option value="">All 16 Modules</option>
                {modules.map(m => (
                  <option key={m.module_id} value={m.module_id}>
                    {m.code} - {m.unit_title || m.title}
                  </option>
                ))}
              </select>

              <button
                onClick={expandAll}
                className="px-2 py-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900"
              >
                Expand All
              </button>
              <button
                onClick={collapseAll}
                className="px-2 py-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900"
              >
                Collapse All
              </button>
            </div>
          )}

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search topics, modules..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="text-xs border border-slate-300 rounded-lg pl-8 pr-2.5 py-1.5 w-48 focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white"
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-600 mx-auto"></div>
          <p className="text-sm text-slate-500 mt-3 font-medium">Loading lesson plan &amp; session hours...</p>
        </div>
      ) : activeTab === 'modules' ? (
        /* ═══════════════════════════════════════════════════════════════
           TAB 1: NVQ-4 LESSON MODULES & DETAILED SESSIONS
           ═══════════════════════════════════════════════════════════════ */
        <div className="space-y-4">
          {filteredModules.map(mod => {
            const isExpanded = !!expandedModules[mod.module_id];
            const modPct = mod.plannedHours > 0 
              ? Math.min(100, Math.round(((mod.deliveredHours / mod.plannedHours) * 100))) 
              : 0;

            return (
              <div 
                key={mod.module_id}
                className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden transition-all"
              >
                {/* Module Header Bar */}
                <div 
                  onClick={() => toggleModule(mod.module_id)}
                  className="p-4 bg-slate-50/70 hover:bg-slate-100/70 cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 transition-colors"
                >
                  <div className="flex items-start sm:items-center gap-3">
                    <span className="px-2.5 py-1 rounded-md font-extrabold text-xs bg-slate-900 text-white shrink-0">
                      {mod.code}
                    </span>
                    <div>
                      <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                        {mod.unit_title || mod.title}
                      </h3>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Duration: <strong>{mod.total_hours} Hours</strong> (Theory: {mod.theory_hours}h · Practical: {mod.practical_hours}h)
                        {mod.sessions.length > 0 && ` · ${mod.sessions.length} Structured Sessions`}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 self-end sm:self-center shrink-0">
                    <div className="text-right">
                      <div className="text-xs font-bold text-slate-800">
                        {mod.deliveredHours} / {mod.plannedHours} h <span className="text-[10px] text-slate-400">taught</span>
                      </div>
                      <div className="w-24 bg-slate-200 rounded-full h-1.5 mt-1 overflow-hidden">
                        <div 
                          className="bg-emerald-600 h-full rounded-full" 
                          style={{ width: `${modPct}%` }}
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenEdit(mod);
                      }}
                      title="Edit Goal, Resources or Session Content"
                      className="p-1.5 text-slate-400 hover:text-brand-600 hover:bg-brand-50 rounded-lg transition-colors"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>

                    {!String(mod.code || '').toUpperCase().startsWith('BM') && (
                      <>
                        <a
                          href={`/api/print/tvec-t1-t2?batchId=${batchId}&modules=${mod.code}&format=html&token=${token}`}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          title={`Open TVEC Accreditation Format T-1 & T-2 for ${mod.code} (Reusable without exact dates)`}
                          className="px-2 py-1 text-[11px] font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-md transition-colors"
                        >
                          T1 &amp; T2
                        </a>
                        <a
                          href={`/api/print/tvec-t1-t2?batchId=${batchId}&modules=${mod.code}&format=xlsx&download=1&token=${token}`}
                          onClick={(e) => e.stopPropagation()}
                          title={`Download TVEC Format T-1 & T-2 Excel (.xlsx) for ${mod.code}`}
                          className="px-2 py-1 text-[11px] font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-md transition-colors"
                        >
                          .XLSX
                        </a>
                      </>
                    )}

                    <a
                      href={`/api/print/lesson-plan?batchId=${batchId}&moduleId=${mod.module_id}&format=html&token=${token}`}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      title="Print this Module's Lesson Plan"
                      className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-200 rounded-lg transition-colors"
                    >
                      <Printer className="w-4 h-4" />
                    </a>

                    <div className="text-slate-400">
                      {isExpanded ? <ChevronDown className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />}
                    </div>
                  </div>
                </div>

                {/* Module Expanded Content */}
                {isExpanded && (
                  <div className="p-4 sm:p-5 space-y-4">
                    {/* Goal Banner */}
                    <div className="bg-blue-50/70 border-l-4 border-blue-500 rounded-r-lg p-3 text-xs text-blue-900 leading-relaxed">
                      <strong>Goal / Target Competency: </strong>
                      {mod.goal || 'To equip learners with standard competencies and practical workplace skills.'}
                    </div>

                    {/* Sessions Breakdown Table */}
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                            <th className="p-3 w-48">Session &amp; Focus</th>
                            <th className="p-3">Topics Covered &amp; Practical Activity</th>
                            <th className="p-3 text-center w-28">Planned Hrs</th>
                            <th className="p-3 text-center w-28">Taught Hrs</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {mod.sessions.length === 0 ? (
                            <tr>
                              <td colSpan={4} className="p-4 text-center text-slate-400">
                                Standard curriculum topics scheduled for this module.
                              </td>
                            </tr>
                          ) : mod.sessions.map((s, sIdx) => {
                            const isDone = s.deliveredHours >= s.hours && s.hours > 0;
                            return (
                              <tr key={s.id || sIdx} className="hover:bg-slate-50/60">
                                <td className="p-3 align-top">
                                  <div className="font-bold text-slate-900">
                                    Session {s.session_no}: {s.title}
                                  </div>
                                  {s.focus && (
                                    <div className="text-[11px] font-semibold text-indigo-600 mt-1">
                                      {s.focus}
                                    </div>
                                  )}
                                  {s.firstDate && (
                                    <div className="text-[10px] text-slate-400 mt-1">
                                      📅 {s.firstDate} {s.lastDate !== s.firstDate ? `– ${s.lastDate}` : ''}
                                    </div>
                                  )}
                                </td>

                                <td className="p-3 align-top">
                                  {s.topics && s.topics.length > 0 && (
                                    <ul className="list-disc list-inside space-y-0.5 text-slate-700 leading-normal">
                                      {s.topics.map((t, tIdx) => (
                                        <li key={tIdx}>{t}</li>
                                      ))}
                                    </ul>
                                  )}
                                  {s.activity && (
                                    <div className="mt-2 p-2 bg-emerald-50 border border-emerald-200 rounded text-emerald-900 text-[11px] font-medium leading-relaxed">
                                      <strong>Practical Activity: </strong>{s.activity}
                                    </div>
                                  )}
                                </td>

                                <td className="p-3 text-center align-top font-bold text-slate-800">
                                  {s.hours} h
                                </td>

                                <td className="p-3 text-center align-top">
                                  <span className={`inline-flex items-center gap-1 font-bold ${
                                    isDone ? 'text-emerald-700' : s.deliveredHours > 0 ? 'text-amber-700' : 'text-slate-400'
                                  }`}>
                                    {s.deliveredHours} h
                                    {isDone && <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Resources & Assessment Checklist */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                        <h4 className="font-bold text-slate-800 mb-1.5 flex items-center gap-1.5">
                          <Layers className="w-3.5 h-3.5 text-slate-500" /> Resource Checklist
                        </h4>
                        {mod.resources && mod.resources.length > 0 ? (
                          <ul className="list-disc list-inside space-y-0.5 text-slate-600">
                            {mod.resources.map((r, i) => <li key={i}>{r}</li>)}
                          </ul>
                        ) : (
                          <span className="text-slate-400 italic">Standard computer lab facilities</span>
                        )}
                      </div>

                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                        <h4 className="font-bold text-slate-800 mb-1.5 flex items-center gap-1.5">
                          <Award className="w-3.5 h-3.5 text-slate-500" /> Assessment Methods
                        </h4>
                        {mod.assessment && mod.assessment.length > 0 ? (
                          <ul className="list-disc list-inside space-y-0.5 text-slate-600">
                            {mod.assessment.map((a, i) => <li key={i}>{a}</li>)}
                          </ul>
                        ) : (
                          <span className="text-slate-400 italic">Practical demonstration &amp; competency checklists</span>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {filteredModules.length === 0 && (
            <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-500">
              No modules match your filter.
            </div>
          )}
        </div>
      ) : activeTab === 'workplan' ? (
        /* ═══════════════════════════════════════════════════════════════
           TAB 2: SYNCHRONIZED MASTER WORK PLAN (GANTT CHART)
           ═══════════════════════════════════════════════════════════════ */
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden space-y-0">
          {/* Gantt Header & Print/PDF Controls */}
          <div className="p-4 border-b border-slate-200 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-bold text-slate-900 text-sm">
                  {workPlanMode === 'complete'
                    ? 'Complete Course Master Work Plan (Classroom Wall Display — Weeks Only)'
                    : 'Master Training Work Plan (Gantt Chart) — පුහුණු ක්‍රියාකාරී සැලැස්ම'}
                </h3>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                  workPlanMode === 'complete'
                    ? 'bg-purple-50 text-purple-700 border-purple-200'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}>
                  {workPlanMode === 'complete'
                    ? 'Reusable Classroom Poster · Weeks W1–W' + ganttWeeks.length + ' Only (No Year/Month)'
                    : '100% Synced with Lesson Plan & Timetable'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {workPlanMode === 'complete'
                  ? `${modules.length} Modules · ${ganttWeeks.length} Training Weeks (W1 to W${ganttWeeks.length}) · ${totals.curriculumHours || 720} Total Hours · Ready for A1, A2, 4×Legal, Legal or A4 Classroom Display`
                  : `${modules.length} Modules · ${ganttWeeks.length} Weeks (${totals.startDate || '-'} to ${totals.endDate || '-'}) · Click any module row to expand its Tasks or Lesson Sessions`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Mode Selector: Ongoing Progress vs Complete Classroom Plan (Weeks Only) */}
              <div className="inline-flex items-center bg-white border border-slate-300 rounded-lg p-0.5 text-[11px] font-bold shadow-2xs">
                <button
                  type="button"
                  onClick={() => setWorkPlanMode('progress')}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    workPlanMode === 'progress' ? 'bg-blue-600 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="Ongoing Batch Progression (Shows Calendar Months, Dates & Taught Progress)"
                >
                  📊 Ongoing Progress
                </button>
                <button
                  type="button"
                  onClick={() => setWorkPlanMode('complete')}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    workPlanMode === 'complete' ? 'bg-purple-700 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="Complete Classroom Master Chart (Shows Weeks W1..W24 Only — No Year or Month)"
                >
                  🏛️ Complete Plan (Weeks Only)
                </button>
              </div>

              {/* Sub-row drilldown mode */}
              <div className="inline-flex items-center bg-white border border-slate-200 rounded-lg p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setGanttSubMode('tasks')}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    ganttSubMode === 'tasks' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Sub-rows: Tasks
                </button>
                <button
                  type="button"
                  onClick={() => setGanttSubMode('sessions')}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    ganttSubMode === 'sessions' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Sub-rows: Sessions
                </button>
              </div>

              {/* Expand / Collapse all Gantt rows */}
              <button
                type="button"
                onClick={() => {
                  const all = {};
                  modules.forEach(m => { all[m.module_id] = true; });
                  setGanttExpanded(all);
                }}
                className="px-2.5 py-1.5 text-[11px] font-bold bg-white border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50"
              >
                Expand All
              </button>
              <button
                type="button"
                onClick={() => setGanttExpanded({})}
                className="px-2.5 py-1.5 text-[11px] font-bold bg-white border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50"
              >
                Collapse All
              </button>

              {/* Paper size selector for Print & PDF */}
              <div className="inline-flex items-center bg-white border border-slate-300 rounded-lg p-0.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setWorkPlanPaper('a4')}
                  className={`px-2 py-1 rounded-md transition-colors ${
                    workPlanPaper === 'a4' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="A4 Landscape (1 Page)"
                >
                  📄 A4
                </button>
                <button
                  type="button"
                  onClick={() => setWorkPlanPaper('legal')}
                  className={`px-2 py-1 rounded-md transition-colors ${
                    workPlanPaper === 'legal' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="Legal Landscape (1 Page)"
                >
                  📏 Legal
                </button>
                <button
                  type="button"
                  onClick={() => setWorkPlanPaper('legal4')}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    workPlanPaper === 'legal4' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="2×2 Poster Puzzle (4 Legal Pages to tape together)"
                >
                  🧩 4 × Legal (2×2)
                </button>
                <button
                  type="button"
                  onClick={() => setWorkPlanPaper('a2')}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    workPlanPaper === 'a2' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="A2 Landscape Wall Poster (594 × 420mm) — Single Large Sheet for Classroom Display"
                >
                  🖼️ A2 Poster
                </button>
                <button
                  type="button"
                  onClick={() => setWorkPlanPaper('a1')}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    workPlanPaper === 'a1' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="A1 Landscape Giant Wall Poster (841 × 594mm) — Ultra-Crisp Official Classroom Noticeboard Display"
                >
                  🏛️ A1 Poster
                </button>
              </div>

              <a
                href={`/api/print/work-plan?batchId=${batchId}&paperSize=${workPlanPaper}&mode=${workPlanMode}&format=html&token=${token}`}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 transition-colors"
              >
                <Printer className="w-3.5 h-3.5" /> Print {workPlanMode === 'complete' ? 'Complete ' : ''}{workPlanPaper === 'legal4' ? '(4 × Legal)' : `(${workPlanPaper.toUpperCase()})`}
              </a>

              <a
                href={`/api/print/work-plan?batchId=${batchId}&paperSize=${workPlanPaper}&mode=${workPlanMode}&format=pdf&token=${token}`}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5" /> PDF {workPlanMode === 'complete' ? 'Complete ' : ''}{workPlanPaper === 'legal4' ? '(4 × Legal)' : `(${workPlanPaper.toUpperCase()})`}
              </a>
            </div>
          </div>

          {/* Interactive Gantt Chart Grid */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                {/* Top Timeline Header Row */}
                <tr className="bg-slate-900 text-white text-[11px] font-bold">
                  <th rowSpan={2} className="p-2.5 border border-slate-700 text-center w-10 sticky left-0 z-20 bg-slate-900">#</th>
                  <th rowSpan={2} className="p-2.5 border border-slate-700 min-w-[230px] sticky left-10 z-20 bg-slate-900">
                    Module / Unit &amp; Competency Timeline
                  </th>
                  <th rowSpan={2} className="p-2 border border-slate-700 text-center w-20">
                    Hours<br /><span className="text-[9px] font-normal text-slate-300">(T+P=Tot)</span>
                  </th>
                  {workPlanMode !== 'complete' && (
                    <th rowSpan={2} className="p-2 border border-slate-700 text-center w-16">
                      Taught
                    </th>
                  )}
                  <th rowSpan={2} className="p-2 border border-slate-700 text-center w-36">
                    {workPlanMode === 'complete' ? 'Scheduled Weeks' : 'Start – End Date'}
                  </th>
                  <th rowSpan={2} className="p-2 border border-slate-700 text-center w-12">
                    Days
                  </th>
                  {workPlanMode === 'complete' ? (
                    <th
                      colSpan={ganttWeeks.length || 1}
                      className="p-2 border border-slate-700 text-center bg-slate-800 text-purple-200 tracking-wider uppercase"
                    >
                      WEEKLY TRAINING SCHEDULE — WEEKS W1 TO W{ganttWeeks.length} ({totals.curriculumHours || 720} HOURS)
                    </th>
                  ) : (
                    ganttMonths.map((gm) => (
                      <th
                        key={gm.monthKey}
                        colSpan={gm.weeksCount}
                        className="p-2 border border-slate-700 text-center bg-slate-800 text-indigo-200 tracking-wide"
                      >
                        {gm.label} <span className="text-[10px] text-slate-400 font-normal">({gm.plannedHours}h)</span>
                      </th>
                    ))
                  )}
                </tr>

                {/* Week Row */}
                <tr className="bg-slate-100 text-slate-700 text-[10px] font-bold">
                  {ganttWeeks.map((w) => {
                    const isCurrentWeek = workPlanMode !== 'complete' && todayYmd >= w.monday && todayYmd <= w.friday;
                    return (
                      <th
                        key={w.weekNo}
                        title={
                          workPlanMode === 'complete'
                            ? `Week W${w.weekNo} (${w.plannedHours}h allocated)`
                            : `Week ${w.weekNo}: ${w.monday} to ${w.friday} (${w.plannedHours}h planned)`
                        }
                        className={`p-1.5 border border-slate-300 text-center min-w-[44px] ${
                          isCurrentWeek ? 'bg-amber-100 text-amber-900 ring-1 ring-amber-400' : ''
                        }`}
                      >
                        <div>W{workPlanMode === 'complete' ? w.weekNo : w.weekInMonth}</div>
                        {workPlanMode !== 'complete' && (
                          <div className="text-[9px] font-normal text-slate-500 whitespace-nowrap">
                            {w.monday.slice(8, 10)}–{w.friday.slice(8, 10)}
                          </div>
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200">
                {filteredModules.map((mod, mIdx) => {
                  const isExp = !!ganttExpanded[mod.module_id];
                  const subItems = ganttSubMode === 'tasks' ? (mod.tasks || []) : (mod.sessions || []);
                  const modPct = mod.plannedHours > 0
                    ? Math.min(100, Math.round((mod.deliveredHours / mod.plannedHours) * 100))
                    : 0;

                  return (
                    <React.Fragment key={mod.module_id}>
                      {/* Module Gantt Row */}
                      <tr
                        onClick={() => toggleGanttModule(mod.module_id)}
                        className="hover:bg-slate-50/90 cursor-pointer transition-colors group"
                      >
                        <td className="p-2 border border-slate-200 text-center font-bold text-slate-600 sticky left-0 z-10 bg-white group-hover:bg-slate-50">
                          {mIdx + 1}
                        </td>
                        <td className="p-2 border border-slate-200 sticky left-10 z-10 bg-white group-hover:bg-slate-50">
                          <div className="flex items-center gap-2">
                            <span className="text-slate-400 shrink-0">
                              {isExp ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                            </span>
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-slate-900 text-white shrink-0">
                              {mod.code}
                            </span>
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 truncate max-w-[180px]" title={mod.unit_title || mod.title}>
                                {mod.unit_title || mod.title}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {(mod.tasks || []).length} Tasks · {(mod.sessions || []).length} Sessions{workPlanMode !== 'complete' ? ` · ${modPct}% Done` : ''}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="p-2 border border-slate-200 text-center whitespace-nowrap">
                          <span className="text-[10px] text-slate-500">{mod.theory_hours}+{mod.practical_hours}=</span>
                          <strong className="text-slate-900">{mod.total_hours}h</strong>
                        </td>
                        {workPlanMode !== 'complete' && (
                          <td className="p-2 border border-slate-200 text-center font-bold">
                            <span className={
                              mod.deliveredHours >= mod.plannedHours && mod.plannedHours > 0
                                ? 'text-emerald-700'
                                : mod.deliveredHours > 0
                                ? 'text-amber-700'
                                : 'text-slate-400'
                            }>
                              {mod.deliveredHours}h
                            </span>
                          </td>
                        )}
                        <td className="p-2 border border-slate-200 text-center text-[11px] font-mono text-slate-600 whitespace-nowrap">
                          {workPlanMode === 'complete'
                            ? getWeekSpanLabel(mod)
                            : (mod.firstDate ? `${mod.firstDate.slice(5)} → ${mod.lastDate?.slice(5)}` : '-')}
                        </td>
                        <td className="p-2 border border-slate-200 text-center font-bold text-slate-700">
                          {mod.days || 0}
                        </td>

                        {/* Weekly Gantt Cells */}
                        {ganttWeeks.map((w, wIdx) => {
                          const cell = mod.weeklyHours && mod.weeklyHours[w.weekNo];
                          const isDivider = workPlanMode === 'complete'
                            ? (wIdx === 0 || (w.weekNo - 1) % 4 === 0)
                            : (w.weekInMonth === 1);
                          if (!cell || !cell.planned) {
                            return (
                              <td
                                key={w.weekNo}
                                className={`p-1 border border-slate-200 ${isDivider ? 'border-l-2 border-l-slate-400' : ''}`}
                              />
                            );
                          }
                          const isDone = workPlanMode === 'complete' ? true : (cell.delivered >= cell.planned && cell.planned > 0);
                          const isPartial = workPlanMode !== 'complete' && !isDone && cell.delivered > 0;
                          return (
                            <td
                              key={w.weekNo}
                              className={`p-1 border border-slate-200 ${isDivider ? 'border-l-2 border-l-slate-400' : ''}`}
                              title={
                                workPlanMode === 'complete'
                                  ? `${mod.code} (${mod.unit_title || mod.title})\nWeek W${w.weekNo}: ${cell.planned}h allocated`
                                  : `${mod.code} (${mod.unit_title || mod.title})\nWeek ${w.weekNo} (${w.monday} to ${w.friday})\nPlanned: ${cell.planned}h | Taught: ${cell.delivered}h`
                              }
                            >
                              <div
                                className={`w-full h-7 rounded flex items-center justify-center text-[10px] font-extrabold shadow-2xs ${
                                  isDone
                                    ? 'bg-emerald-600 text-white border border-emerald-700'
                                    : isPartial
                                    ? 'bg-amber-500 text-white border border-amber-600'
                                    : 'bg-indigo-100 text-indigo-800 border border-indigo-300'
                                }`}
                              >
                                {cell.planned}h
                              </div>
                            </td>
                          );
                        })}
                      </tr>

                      {/* Expanded Sub-rows (Tasks or Sessions) */}
                      {isExp && subItems.map((sub, sIdx) => {
                        const subLabel = ganttSubMode === 'tasks'
                          ? `${sub.code}: ${sub.title}`
                          : `Session ${sub.session_no}: ${sub.title}`;
                        const subHrs = ganttSubMode === 'tasks' ? sub.plannedHours : sub.hours;
                        return (
                          <tr key={`${mod.module_id}-sub-${sIdx}`} className="bg-slate-50/70 text-[11px]">
                            <td className="p-1.5 border border-slate-200 text-center text-[10px] text-slate-400 sticky left-0 z-10 bg-slate-50">
                              {mIdx + 1}.{sIdx + 1}
                            </td>
                            <td className="p-1.5 pl-7 border border-slate-200 sticky left-10 z-10 bg-slate-50">
                              <div className="font-semibold text-slate-700 truncate max-w-[200px]" title={subLabel}>
                                ↳ {subLabel}
                              </div>
                            </td>
                            <td className="p-1.5 border border-slate-200 text-center font-semibold text-slate-600">
                              {subHrs}h
                            </td>
                            {workPlanMode !== 'complete' && (
                              <td className="p-1.5 border border-slate-200 text-center text-emerald-700 font-semibold">
                                {sub.deliveredHours || 0}h
                              </td>
                            )}
                            <td className="p-1.5 border border-slate-200 text-center text-[10px] font-mono text-slate-500 whitespace-nowrap">
                              {workPlanMode === 'complete'
                                ? getWeekSpanLabel(sub)
                                : (sub.firstDate ? `${sub.firstDate.slice(5)} → ${sub.lastDate?.slice(5)}` : '-')}
                            </td>
                            <td className="p-1.5 border border-slate-200 text-center text-slate-500">
                              {sub.days || 0}
                            </td>
                            {ganttWeeks.map((w, wIdx) => {
                              const sc = sub.weeklyHours && sub.weeklyHours[w.weekNo];
                              const isDivider = workPlanMode === 'complete'
                                ? (wIdx === 0 || (w.weekNo - 1) % 4 === 0)
                                : (w.weekInMonth === 1);
                              if (!sc || !sc.planned) {
                                return (
                                  <td
                                    key={w.weekNo}
                                    className={`p-0.5 border border-slate-200 ${isDivider ? 'border-l-2 border-l-slate-300' : ''}`}
                                  />
                                );
                              }
                              const isSubDone = workPlanMode === 'complete' ? true : (sc.delivered >= sc.planned && sc.planned > 0);
                              return (
                                <td
                                  key={w.weekNo}
                                  className={`p-0.5 border border-slate-200 ${isDivider ? 'border-l-2 border-l-slate-300' : ''}`}
                                  title={`${subLabel} · Week W${w.weekNo}: ${sc.planned}h`}
                                >
                                  <div
                                    className={`w-full h-5 rounded-sm flex items-center justify-center text-[9px] font-bold ${
                                      isSubDone
                                        ? 'bg-emerald-500/90 text-white'
                                        : sc.delivered > 0
                                        ? 'bg-amber-400 text-slate-900'
                                        : 'bg-sky-200 text-sky-900'
                                    }`}
                                  >
                                    {sc.planned}h
                                  </div>
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  );
                })}

                {/* Bottom Weekly Total Row */}
                <tr className="bg-slate-100 font-extrabold text-slate-800 text-[11px]">
                  <td colSpan={2} className="p-2.5 border border-slate-300 text-right sticky left-0 z-10 bg-slate-100">
                    TOTAL WEEKLY &amp; COURSE HOURS:
                  </td>
                  <td className="p-2 border border-slate-300 text-center text-brand-700">
                    {totals.curriculumHours || 720}h
                  </td>
                  {workPlanMode !== 'complete' && (
                    <td className="p-2 border border-slate-300 text-center text-emerald-700">
                      {totals.delivered || 0}h
                    </td>
                  )}
                  <td className="p-2 border border-slate-300 text-center text-[10px] font-mono">
                    {workPlanMode === 'complete'
                      ? `W1 → W${ganttWeeks.length}`
                      : `${totals.startDate || '-'} → ${totals.endDate || '-'}`}
                  </td>
                  <td className="p-2 border border-slate-300 text-center">
                    {totals.teachingDays || 0}
                  </td>
                  {ganttWeeks.map((w) => (
                    <td key={w.weekNo} className="p-1.5 border border-slate-300 text-center text-[10px]">
                      {w.plannedHours || '-'}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>

          {/* Gantt Legend Footer */}
          <div className="p-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            {workPlanMode === 'complete' ? (
              <div className="flex flex-wrap items-center gap-4 font-semibold">
                <span className="flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded bg-emerald-600 inline-block" /> Allocated Weekly Training Hours (Complete Master Classroom Chart — Weeks Only, No Year/Month)
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-4 font-semibold">
                <span className="flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded bg-emerald-600 inline-block" /> Completed / Taught Week
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded bg-amber-500 inline-block" /> In Progress (Partial)
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded bg-indigo-100 border border-indigo-300 inline-block" /> Planned Schedule (Synced with Timetable)
                </span>
              </div>
            )}
            <div className="text-[11px] text-slate-500">
              Available in <strong>A1 Poster</strong>, <strong>A2 Poster</strong>, <strong>4 × Legal (2×2)</strong>, <strong>Legal</strong>, and <strong>A4</strong> with a 20mm binding gutter.
            </div>
          </div>
        </div>
      ) : activeTab === 'schedule' ? (
        /* ═══════════════════════════════════════════════════════════════
           TAB 2: DAY-BY-DAY TEACHING SCHEDULE
           ═══════════════════════════════════════════════════════════════ */
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-slate-900 text-sm">Chronological Teaching Schedule</h3>
              <p className="text-xs text-slate-500">
                {days.length} Total Teaching Days · {totals.planned || 720} Planned Hours · {totals.delivered || 0} Hours Delivered
              </p>
            </div>
            <div className="text-xs font-semibold text-slate-600">
              Showing {filteredDays.length} of {days.length} Days
            </div>
          </div>

          <div className="overflow-x-auto max-h-[700px] overflow-y-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="sticky top-0 bg-slate-50 z-10">
                <tr className="border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[11px]">
                  <th className="p-3 w-28">Date</th>
                  <th className="p-3 w-24">Day</th>
                  <th className="p-3 w-28">Time</th>
                  <th className="p-3 w-40">Module</th>
                  <th className="p-3">Lesson &amp; Topics Covered</th>
                  <th className="p-3 text-center w-24">Planned</th>
                  <th className="p-3 text-center w-24">Delivered</th>
                  <th className="p-3 text-center w-28">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDays.map((d, idx) => (
                  <tr key={d.date || idx} className="hover:bg-slate-50/70">
                    <td className="p-3 font-bold text-slate-900 whitespace-nowrap">
                      {d.date}
                    </td>
                    <td className="p-3 text-slate-600">{d.day}</td>
                    <td className="p-3 text-slate-500 font-mono text-[11px]">{d.time || '09:00 – 16:00'}</td>
                    <td className="p-3">
                      {d.rows.map((r, ri) => (
                        <div key={ri} className="font-bold text-slate-800">
                          <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-100 border text-slate-700 mr-1">
                            {r.module_code}
                          </span>
                          {r.task_code && <span className="text-[11px] text-slate-500">[{r.task_code}]</span>}
                        </div>
                      ))}
                    </td>
                    <td className="p-3">
                      {d.rows.map((r, ri) => (
                        <div key={ri} className="text-slate-700">
                          {r.lessons && r.lessons.length > 0 ? (
                            r.lessons.map((ls, lsi) => (
                              <div key={lsi} className="text-[11px]">
                                <strong>Session {ls.session_no}: {ls.title}</strong>
                                {ls.focus && <span className="text-slate-500"> ({ls.focus})</span>}
                              </div>
                            ))
                          ) : (
                            <div className="text-[11px] text-slate-600">
                              {r.task_title || r.module_title}
                            </div>
                          )}
                        </div>
                      ))}
                    </td>
                    <td className="p-3 text-center font-bold text-slate-800">
                      {d.hours} h
                    </td>
                    <td className="p-3 text-center font-bold text-emerald-700">
                      {d.delivered} h
                    </td>
                    <td className="p-3 text-center">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        d.status === 'taught' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                        d.status === 'teacher_absent' ? 'bg-rose-50 text-rose-700 border border-rose-200' :
                        d.status ? 'bg-amber-50 text-amber-700 border border-amber-200' :
                        'bg-slate-100 text-slate-600'
                      }`}>
                        {d.status ? d.status.replace('_', ' ') : 'Scheduled'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* ═══════════════════════════════════════════════════════════════
           TAB 3: MONTHLY TARGET PROGRESS (120H BREAKDOWN)
           ═══════════════════════════════════════════════════════════════ */
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="font-bold text-slate-900 text-sm">Monthly Hours Breakdown</h3>
              <p className="text-xs text-slate-500">120 Hours Target per Month Evaluation</p>
            </div>
            <div className="flex items-center gap-3">
              <div className="text-xs font-bold text-slate-700">
                Total: {totals.planned || 720}h · End: {totals.endDate || '-'}
              </div>
              <button
                type="button"
                onClick={openBatchTimetablesModal}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold rounded-lg shadow-xs transition-colors flex items-center gap-1.5"
              >
                <FolderDown className="w-3.5 h-3.5 text-emerald-400" />
                Batch Download All Months
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider">
                  <th className="p-3">Month</th>
                  <th className="p-3">Period</th>
                  <th className="p-3 text-center">Planned Hours</th>
                  <th className="p-3 text-center">Target</th>
                  <th className="p-3 text-center">Cumulative</th>
                  <th className="p-3 text-center">Status</th>
                  <th className="p-3 text-right">Timetable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {months.map((m, i) => (
                  <tr key={i} className="hover:bg-slate-50/60">
                    <td className="p-3 font-bold text-slate-900">{m.key}</td>
                    <td className="p-3 text-slate-600">{m.from} to {m.to}</td>
                    <td className="p-3 text-center font-bold text-brand-700">{m.hours} h</td>
                    <td className="p-3 text-center text-slate-500">{m.target} h</td>
                    <td className="p-3 text-center font-semibold text-slate-800">{m.cumulative} / {m.cumulativeTarget} h</td>
                    <td className="p-3 text-center">
                      {m.behindBy > 0 ? (
                        <span className="px-2 py-0.5 rounded font-bold bg-rose-50 text-rose-700">
                          -{m.behindBy}h Behind
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded font-bold bg-emerald-50 text-emerald-700">
                          ✓ On Track
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <a
                          href={`/api/print/monthly-plan?batchId=${batchId}&from=${m.from}&to=${m.to}&format=pdf&token=${token}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-md font-bold text-[11px] transition-colors"
                          title="Download 5-Column Monthly Plan Calendar Grid PDF"
                        >
                          <Download className="w-3 h-3" /> PDF
                        </a>
                        <a
                          href={`/api/print/monthly-plan?batchId=${batchId}&from=${m.from}&to=${m.to}&format=html&token=${token}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md font-bold text-[11px] transition-colors"
                          title="Print 5-Column Monthly Plan Calendar Grid"
                        >
                          <Printer className="w-3 h-3 text-slate-500" /> Print
                        </a>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit Module Lesson Content Modal */}
      {editingModule && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="font-bold text-slate-900 text-base">
                  Edit Lesson Plan — {editingModule.code} {editingModule.title}
                </h3>
                <p className="text-xs text-slate-500">Customize unit goals, resource lists, and structured sessions</p>
              </div>
              <button onClick={() => setEditingModule(null)} className="text-slate-400 hover:text-slate-600">✕</button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Unit Title:</label>
                <input
                  type="text"
                  value={editForm.unit_title}
                  onChange={(e) => setEditForm({ ...editForm, unit_title: e.target.value })}
                  className="w-full border rounded-lg p-2 text-xs font-semibold"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Goal / Competency:</label>
                <textarea
                  rows={2}
                  value={editForm.goal}
                  onChange={(e) => setEditForm({ ...editForm, goal: e.target.value })}
                  className="w-full border rounded-lg p-2 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Resource Checklist (1 per line):</label>
                  <textarea
                    rows={3}
                    value={editForm.resources}
                    onChange={(e) => setEditForm({ ...editForm, resources: e.target.value })}
                    className="w-full border rounded-lg p-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Assessment Methods (1 per line):</label>
                  <textarea
                    rows={3}
                    value={editForm.assessment}
                    onChange={(e) => setEditForm({ ...editForm, assessment: e.target.value })}
                    className="w-full border rounded-lg p-2 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="border-t pt-3">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="font-bold text-slate-800">Sessions ({editForm.sessions.length})</h4>
                  <button
                    type="button"
                    onClick={() => {
                      setEditForm({
                        ...editForm,
                        sessions: [
                          ...editForm.sessions,
                          { session_no: editForm.sessions.length + 1, title: '', focus: '', topics: '', activity: '', hours: 6 }
                        ]
                      });
                    }}
                    className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded font-bold text-[11px]"
                  >
                    + Add Session
                  </button>
                </div>

                <div className="space-y-3">
                  {editForm.sessions.map((sess, idx) => (
                    <div key={idx} className="p-3 border rounded-lg bg-slate-50/60 space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-600">#{idx + 1}</span>
                        <input
                          type="text"
                          placeholder="Session Title"
                          value={sess.title}
                          onChange={(e) => {
                            const copy = [...editForm.sessions];
                            copy[idx].title = e.target.value;
                            setEditForm({ ...editForm, sessions: copy });
                          }}
                          className="flex-1 border rounded px-2 py-1 font-semibold text-xs bg-white"
                        />
                        <input
                          type="text"
                          placeholder="Focus (Elements)"
                          value={sess.focus}
                          onChange={(e) => {
                            const copy = [...editForm.sessions];
                            copy[idx].focus = e.target.value;
                            setEditForm({ ...editForm, sessions: copy });
                          }}
                          className="w-36 border rounded px-2 py-1 text-xs bg-white"
                        />
                        <input
                          type="number"
                          step="0.5"
                          placeholder="Hours"
                          value={sess.hours}
                          onChange={(e) => {
                            const copy = [...editForm.sessions];
                            copy[idx].hours = Number(e.target.value) || 0;
                            setEditForm({ ...editForm, sessions: copy });
                          }}
                          className="w-16 border rounded px-2 py-1 text-xs text-center font-bold bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const copy = editForm.sessions.filter((_, i) => i !== idx);
                            setEditForm({ ...editForm, sessions: copy });
                          }}
                          className="text-rose-500 hover:text-rose-700 p-1"
                        >
                          ✕
                        </button>
                      </div>

                      <div>
                        <label className="text-[10px] font-semibold text-slate-500">Topics Covered (1 per line):</label>
                        <textarea
                          rows={2}
                          value={sess.topics}
                          onChange={(e) => {
                            const copy = [...editForm.sessions];
                            copy[idx].topics = e.target.value;
                            setEditForm({ ...editForm, sessions: copy });
                          }}
                          className="w-full border rounded p-1.5 text-xs bg-white"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-semibold text-slate-500">Practical Activity:</label>
                        <input
                          type="text"
                          value={sess.activity}
                          onChange={(e) => {
                            const copy = [...editForm.sessions];
                            copy[idx].activity = e.target.value;
                            setEditForm({ ...editForm, sessions: copy });
                          }}
                          className="w-full border rounded px-2 py-1 text-xs bg-white"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-3 border-t flex justify-end gap-2">
              <button
                onClick={() => setEditingModule(null)}
                className="px-4 py-2 border rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveModuleEdit}
                disabled={savingEdit}
                className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 btn-press"
              >
                <Save className="w-3.5 h-3.5" /> {savingEdit ? 'Saving...' : 'Save Lesson Plan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Re-plan Disruption Modal */}
      {replanOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-bold text-slate-900 text-base">Re-plan Calendar Disruption</h3>
              <button onClick={() => setReplanOpen(false)} className="text-slate-400 hover:text-slate-600">✕</button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Disrupted Date:</label>
                <input
                  type="date"
                  value={replanForm.disruptedDate}
                  onChange={(e) => setReplanForm({ ...replanForm, disruptedDate: e.target.value })}
                  className="w-full border rounded-lg p-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Hours delivered on that date:</label>
                <input
                  type="number"
                  step="0.5"
                  value={replanForm.hoursDelivered}
                  onChange={(e) => setReplanForm({ ...replanForm, hoursDelivered: Number(e.target.value) })}
                  className="w-full border rounded-lg p-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Reason for Re-plan:</label>
                <input
                  type="text"
                  placeholder="e.g. Teacher sick leave / Center closure"
                  value={replanForm.reason}
                  onChange={(e) => setReplanForm({ ...replanForm, reason: e.target.value })}
                  className="w-full border rounded-lg p-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Strategy:</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setReplanForm({ ...replanForm, strategy: 'shift' })}
                    className={`p-2.5 rounded-lg border text-xs font-semibold text-left ${
                      replanForm.strategy === 'shift' ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-slate-200'
                    }`}
                  >
                    Shift Forward (Default)
                  </button>
                  <button
                    type="button"
                    onClick={() => setReplanForm({ ...replanForm, strategy: 'makeup' })}
                    className={`p-2.5 rounded-lg border text-xs font-semibold text-left ${
                      replanForm.strategy === 'makeup' ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-slate-200'
                    }`}
                  >
                    Make-up Extra Hours
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={handlePreviewReplan}
                className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-lg border"
              >
                Calculate Impact Preview
              </button>

              {replanPreview && (
                <div className="bg-slate-50 border rounded-xl p-3 text-xs space-y-1">
                  <div className="font-semibold text-slate-800">Impact Summary:</div>
                  <div className="text-slate-600">Hours Lost: <strong>{replanPreview.hoursLost} h</strong></div>
                  <div className="text-slate-600">Old End Date: {replanPreview.oldEndDate}</div>
                  <div className="text-brand-700 font-bold">New End Date: {replanPreview.newEndDate}</div>
                </div>
              )}
            </div>

            <div className="pt-3 border-t flex justify-end gap-2">
              <button
                onClick={() => setReplanOpen(false)}
                className="px-4 py-2 border rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmReplan}
                className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-xs font-semibold"
              >
                Confirm &amp; Apply New Plan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════
         BATCH DOWNLOAD & PRINT MONTHLY TIMETABLES MODAL
         ════════════════════════════════════════════════════════════════ */}
      {batchTimetableModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px] z-50 flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-2xl overflow-hidden flex flex-col max-h-[88vh]">
            {/* Header */}
            <div className="px-5 py-4 bg-slate-800 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-slate-700">
                  <FolderDown className="w-5 h-5 text-emerald-400" />
                </div>
                <div>
                  <h3 className="text-sm font-bold">Batch Download &amp; Print Monthly Timetables</h3>
                  <p className="text-[11px] text-slate-300 mt-0.5">
                    Download every month's timetable as individual PDFs or 1 combined multi-month schedule (20mm left punch gutter)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (batchTtDownloading) {
                    cancelTtBatchRef.current = true;
                  }
                  setBatchTimetableModalOpen(false);
                }}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-700 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              {batchTtLoading ? (
                <div className="py-10 flex flex-col items-center justify-center gap-2 text-slate-500">
                  <Loader2 className="w-6 h-6 animate-spin text-brand-600" />
                  <span className="text-xs font-medium">Loading monthly timetables...</span>
                </div>
              ) : (
                <>
                  {/* Step 1 & 2 */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                        1. Select Months to Include
                      </label>
                      <div className="space-y-1.5">
                        <button
                          type="button"
                          onClick={() => setBatchTtMode('all')}
                          className={`w-full p-2.5 rounded-lg border text-left transition-all flex items-center justify-between ${
                            batchTtMode === 'all'
                              ? 'border-brand-600 bg-brand-50/70 ring-1 ring-brand-600'
                              : 'border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <div>
                            <div className="text-xs font-bold text-slate-800">All Course Months (1-Click All)</div>
                            <div className="text-[11px] text-slate-500">Complete 6-month training timetable</div>
                          </div>
                          <span className="text-xs font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                            {batchTtMonths.length} Months
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setBatchTtMode('taught')}
                          className={`w-full p-2.5 rounded-lg border text-left transition-all flex items-center justify-between ${
                            batchTtMode === 'taught'
                              ? 'border-brand-600 bg-brand-50/70 ring-1 ring-brand-600'
                              : 'border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <div>
                            <div className="text-xs font-bold text-slate-800">Active / Taught Months Only</div>
                            <div className="text-[11px] text-slate-500">Months with recorded attendance so far</div>
                          </div>
                          <span className="text-xs font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-800">
                            {batchTtMonths.filter(m => m.is_taught).length} Months
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setBatchTtMode('selected')}
                          className={`w-full p-2.5 rounded-lg border text-left transition-all flex items-center justify-between ${
                            batchTtMode === 'selected'
                              ? 'border-brand-600 bg-brand-50/70 ring-1 ring-brand-600'
                              : 'border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <div>
                            <div className="text-xs font-bold text-slate-800">Selected Month(s)</div>
                            <div className="text-[11px] text-slate-500">Pick specific months below</div>
                          </div>
                          <span className="text-xs font-bold px-2 py-0.5 rounded bg-brand-100 text-brand-800">
                            {selectedTtMonths.size} Selected
                          </span>
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                        2. Timetable Layout Format
                      </label>
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={() => setBatchTtLayout('grid')}
                          className={`w-full p-3 rounded-lg border text-left transition-all ${
                            batchTtLayout === 'grid'
                              ? 'border-brand-600 bg-brand-50/70 ring-1 ring-brand-600'
                              : 'border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-800">5-Column Monthly Calendar Grid</span>
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700">Official NYSC</span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-1">
                            Monday–Friday calendar grid showing daily topics, hours, and public holidays (1 page per month).
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={() => setBatchTtLayout('list')}
                          className={`w-full p-3 rounded-lg border text-left transition-all ${
                            batchTtLayout === 'list'
                              ? 'border-brand-600 bg-brand-50/70 ring-1 ring-brand-600'
                              : 'border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-800">Detailed Daily Schedule Table</span>
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700">List View</span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-1">
                            Row-by-row chronological table of dates, modules, topics, and teaching modes.
                          </p>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Checkboxes if 'selected' mode */}
                  {batchTtMode === 'selected' && (
                    <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/60 space-y-2">
                      <div className="flex items-center justify-between pb-1.5 border-b border-slate-200">
                        <span className="text-xs font-bold text-slate-700">Choose Months ({selectedTtMonths.size} selected)</span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedTtMonths(new Set(batchTtMonths.filter(m => m.is_taught).map(m => m.month)))}
                            className="text-[11px] font-semibold text-emerald-700 hover:underline"
                          >
                            Taught Only
                          </button>
                          <span className="text-slate-300">·</span>
                          <button
                            type="button"
                            onClick={() => setSelectedTtMonths(new Set(batchTtMonths.map(m => m.month)))}
                            className="text-[11px] font-semibold text-brand-700 hover:underline"
                          >
                            Select All
                          </button>
                          <span className="text-slate-300">·</span>
                          <button
                            type="button"
                            onClick={() => setSelectedTtMonths(new Set())}
                            className="text-[11px] font-semibold text-slate-500 hover:underline"
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {batchTtMonths.map(m => {
                          const checked = selectedTtMonths.has(m.month);
                          return (
                            <label
                              key={m.month}
                              className={`flex items-center justify-between p-2 rounded-md border cursor-pointer text-xs transition-colors ${
                                checked ? 'bg-white border-brand-500 text-slate-900 font-semibold' : 'bg-white/60 border-slate-200 text-slate-600'
                              }`}
                            >
                              <div className="flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleTtMonth(m.month)}
                                  className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                                />
                                <span>{m.label}</span>
                              </div>
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-bold">
                                {m.planned_hours}h
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Preview of monthly timetable files */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                        3. Monthly Timetable Files ({getFilteredTtMonths().length} Months)
                      </label>
                      <span className="text-[11px] text-slate-500">
                        A4 Landscape · 20mm Left Binding Gutter
                      </span>
                    </div>
                    <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-48 overflow-y-auto bg-white">
                      {getFilteredTtMonths().length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-400">
                          No timetable months match the current selection.
                        </div>
                      ) : (
                        getFilteredTtMonths().map((m, idx) => {
                          const displayFilename = batchTtLayout === 'list'
                            ? `Timetable List - ${m.month} ${m.label}.pdf`
                            : m.filename;
                          return (
                            <div key={m.month} className="px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-slate-50">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-[10px] font-mono text-slate-400 w-5">{idx + 1}.</span>
                                <FileText className="w-3.5 h-3.5 text-brand-700 shrink-0" />
                                <span className="font-semibold text-slate-800 truncate">{displayFilename}</span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold">
                                  {m.teaching_days} Days · {m.planned_hours}h
                                </span>
                                <button
                                  type="button"
                                  onClick={() => triggerSingleTimetablePdfDownload(m)}
                                  className="px-2 py-0.5 text-[11px] font-semibold rounded bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
                                  title="Download this month's timetable PDF"
                                >
                                  PDF
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Progress bar during sequential download */}
                  {batchTtDownloading && (
                    <div className="p-3 rounded-lg bg-brand-50 border border-brand-200 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-brand-900 flex items-center gap-1.5">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-brand-700" />
                          Downloading {batchTtProgress.current} of {batchTtProgress.total}...
                        </span>
                        <button
                          type="button"
                          onClick={() => { cancelTtBatchRef.current = true; }}
                          className="text-[11px] font-bold text-rose-700 hover:underline"
                        >
                          Stop
                        </button>
                      </div>
                      <div className="text-[11px] text-brand-800 truncate font-mono">
                        {batchTtProgress.currentName}
                      </div>
                      <div className="w-full h-1.5 bg-brand-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-brand-600 transition-all duration-300"
                          style={{ width: `${batchTtProgress.total ? Math.round((batchTtProgress.current / batchTtProgress.total) * 100) : 0}%` }}
                        />
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Footer Actions */}
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => handleBatchCombinedTimetables('html', false)}
                disabled={batchTtDownloading || getFilteredTtMonths().length === 0}
                className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 transition-colors"
                title="Open all selected monthly timetables in one print-ready view"
              >
                <Printer className="w-3.5 h-3.5" />
                Print All Timetables
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleBatchCombinedTimetables('pdf', true)}
                  disabled={batchTtDownloading || getFilteredTtMonths().length === 0}
                  className="px-3.5 py-2 rounded-lg border border-brand-300 bg-brand-50 hover:bg-brand-100 text-brand-800 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 transition-colors"
                  title="Download a single combined PDF containing all selected monthly timetables"
                >
                  <Layers className="w-3.5 h-3.5" />
                  Combined PDF (1 File)
                </button>

                <button
                  type="button"
                  onClick={handleBatchDownloadIndividualTimetables}
                  disabled={batchTtDownloading || getFilteredTtMonths().length === 0}
                  className="px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs disabled:opacity-50 transition-colors"
                  title="Download each month's timetable as its own separate PDF file"
                >
                  {batchTtDownloading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  1-Click Download {getFilteredTtMonths().length} Monthly PDFs
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════
          MODAL: TVEC ACCREDITATION FORMAT T-1 & T-2 (CORE MODULES M01–M12)
          ═══════════════════════════════════════════════════════════════ */}
      {tvecModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[90vh]">
            {/* Modal Header */}
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Award className="w-5 h-5 text-amber-400" />
                <div>
                  <h3 className="text-sm font-bold">
                    TVEC Accreditation Inspection Formats — T-1 &amp; T-2 (M01 – M12)
                  </h3>
                  <p className="text-[11px] text-slate-300">
                    Reusable Scheme of Training (T-1) &amp; Lesson Presentation (T-2) · Relative Months &amp; Weeks (No Exact Dates) · Basic Modules Excluded
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !tvecDownloading && setTvecModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              {tvecLoading ? (
                <div className="py-12 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
                  <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
                  Loading 12 Core Modules (M01–M12)...
                </div>
              ) : (
                <>
                  {/* Format Selection */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                      1. Select TVEC Format Sheets to Include (Print / PDF)
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {[
                        { id: 'both', title: 'Both T-1 & T-2', sub: 'Scheme of Training + All Task Presentations' },
                        { id: 't1', title: 'Only Format T-1', sub: 'Scheme of Training (1 Page per Module)' },
                        { id: 't2', title: 'Only Format T-2', sub: 'B. Presentation (7-Step Lesson Plans)' }
                      ].map(opt => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setTvecPart(opt.id)}
                          className={`p-2.5 rounded-lg border text-left transition-all ${
                            tvecPart === opt.id
                              ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600'
                              : 'border-slate-200 hover:border-slate-300 bg-white'
                          }`}
                        >
                          <div className="text-xs font-bold text-slate-900">{opt.title}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">{opt.sub}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Module Selection */}
                  <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/60 space-y-2">
                    <div className="flex items-center justify-between pb-1.5 border-b border-slate-200">
                      <span className="text-xs font-bold text-slate-700">
                        2. Core Technical Subjects ({selectedTvecCodes.size} of {tvecModules.length} selected · Basic Modules BM01–BM04 excluded)
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedTvecCodes(new Set(tvecModules.map(m => m.code)))}
                          className="text-[11px] font-semibold text-indigo-700 hover:underline"
                        >
                          Select All 12
                        </button>
                        <span className="text-slate-300">·</span>
                        <button
                          type="button"
                          onClick={() => setSelectedTvecCodes(new Set())}
                          className="text-[11px] font-semibold text-slate-500 hover:underline"
                        >
                          Clear
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
                      {tvecModules.map(m => {
                        const checked = selectedTvecCodes.has(m.code);
                        return (
                          <div
                            key={m.code}
                            className={`flex items-center justify-between p-2 rounded-md border text-xs transition-colors ${
                              checked ? 'bg-white border-indigo-500 text-slate-900' : 'bg-white/60 border-slate-200 text-slate-500'
                            }`}
                          >
                            <label className="flex items-center gap-2 cursor-pointer min-w-0 flex-1">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleTvecCode(m.code)}
                                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                              />
                              <span className="font-bold text-indigo-900 shrink-0">{m.code}</span>
                              <span className="truncate font-medium" title={m.title}>{m.title}</span>
                            </label>
                            <div className="flex items-center gap-1 shrink-0 ml-2">
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold">
                                {m.tasksCount} Tasks · {m.totalHours}h
                              </span>
                              <button
                                type="button"
                                onClick={() => triggerSingleTvecDownload(m, 'xlsx')}
                                className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-emerald-100 hover:bg-emerald-200 text-emerald-800"
                                title={`Download ${m.xlsxFilename}`}
                              >
                                XLSX
                              </button>
                              <button
                                type="button"
                                onClick={() => triggerSingleTvecDownload(m, 'pdf')}
                                className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-slate-100 hover:bg-slate-200 text-slate-700"
                                title={`Download ${m.pdfFilename}`}
                              >
                                PDF
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Progress bar during sequential download */}
                  {tvecDownloading && (
                    <div className="p-3 rounded-lg bg-indigo-50 border border-indigo-200 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-indigo-900 flex items-center gap-1.5">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-700" />
                          Downloading {tvecProgress.current} of {tvecProgress.total}...
                        </span>
                        <button
                          type="button"
                          onClick={() => { cancelTvecBatchRef.current = true; }}
                          className="text-[11px] font-bold text-rose-700 hover:underline"
                        >
                          Stop
                        </button>
                      </div>
                      <div className="text-[11px] text-indigo-800 truncate font-mono">
                        {tvecProgress.currentName}
                      </div>
                      <div className="w-full h-1.5 bg-indigo-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-indigo-600 transition-all duration-300"
                          style={{ width: `${tvecProgress.total ? Math.round((tvecProgress.current / tvecProgress.total) * 100) : 0}%` }}
                        />
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => handleCombinedTvecView('html', false)}
                disabled={tvecDownloading || getFilteredTvecModules().length === 0}
                className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 transition-colors"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Selected ({getFilteredTvecModules().length})
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCombinedTvecView('pdf', true)}
                  disabled={tvecDownloading || getFilteredTvecModules().length === 0}
                  className="px-3 py-2 rounded-lg border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 transition-colors"
                >
                  <Layers className="w-3.5 h-3.5" />
                  Combined PDF (1 File)
                </button>

                <button
                  type="button"
                  onClick={() => handleBatchDownloadTvecFiles('pdf')}
                  disabled={tvecDownloading || getFilteredTvecModules().length === 0}
                  className="px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  1-Click {getFilteredTvecModules().length} PDFs
                </button>

                <button
                  type="button"
                  onClick={() => handleBatchDownloadTvecFiles('xlsx')}
                  disabled={tvecDownloading || getFilteredTvecModules().length === 0}
                  className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs disabled:opacity-50 transition-colors"
                >
                  <FolderDown className="w-3.5 h-3.5" />
                  1-Click {getFilteredTvecModules().length} Excel (.xlsx)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
