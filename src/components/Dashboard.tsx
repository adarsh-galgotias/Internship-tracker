import React, { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Input, Select } from './ui';
import { useAuth, authFetch } from '../contexts/AuthContext';
import { addDays, format, differenceInDays } from 'date-fns';
import { jsPDF } from 'jspdf';

// Helper function to safely parse dates regardless of YYYY-MM-DD or DD-MM-YYYY format
function parseSafeDate(dateStr: any): Date {
  if (!dateStr) return new Date();
  
  if (dateStr instanceof Date) {
    return isNaN(dateStr.getTime()) ? new Date() : dateStr;
  }
  
  const str = String(dateStr).trim();
  
  // Try native parsing first
  let parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    return parsed;
  }
  
  // Handle Indian format DD-MM-YYYY or DD/MM/YYYY
  const parts = str.split(/[-/]/);
  if (parts.length === 3) {
    // If the year is the last component (DD-MM-YYYY)
    if (parts[2].length === 4) {
      const day = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1; // 0-indexed month
      const year = parseInt(parts[2], 10);
      parsed = new Date(year, month, day);
      if (!isNaN(parsed.getTime())) {
        return parsed;
      }
    } 
    // If the year is the first component (YYYY-MM-DD)
    else if (parts[0].length === 4) {
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
      parsed = new Date(year, month, day);
      if (!isNaN(parsed.getTime())) {
        return parsed;
      }
    }
  }
  
  return new Date();
}

// Cohesive Types
interface StudentDetails {
  studentId: string;
  name: string;
  rollNo: string;
  email: string;
  mobile: string;
  program: string;
  admissionYear: string;
  section: string;
  specialisation: string;
  company: string;
  designation: string;
  offerLetterUrl: string;
  startDate: string;
  endDate: string;
  reportingFrequency: 'Weekly' | 'Bi-Weekly';
  registrationStatus: 'Pending' | 'Review_Pending' | 'Approved' | 'Rejected';
  assignedFacultyId?: string;
  submittedAfterDeadline?: boolean;
  createdAt: string;
  updatedAt?: string;
}

interface ManagerDetails {
  studentId: string;
  managerName: string;
  managerDesignation: string;
  managerEmail: string;
  managerPhone: string;
  detailsProvided: boolean;
  updatedBy: string;
  updatedAt: string;
}

interface HRDetails {
  studentId: string;
  hrName: string;
  hrEmail: string;
  hrPhone: string;
  createdAt: string;
}

interface VerificationStatus {
  verificationId: string;
  studentId: string;
  facultyId: string;
  status: 'Pending' | 'Review_Pending' | 'Approved' | 'Rejected';
  rejectedFields?: string[];
  rejectionComments?: string;
  reviewedAt?: string;
  resubmittedAt?: string;
}

interface TaskLog {
  logId: string;
  studentId: string;
  reportNumber: number;
  dateRange: string;
  taskDetails: string;
  managerName: string;
  managerEmail: string;
  companyName: string;
  submittedAt: string;
}

interface ReviewLog {
  reviewId: string;
  studentId: string;
  reportNumber: number;
  dateRange: string;
  reviewDetails: string;
  q1OverallPerformance?: number;
  q2LikelyToHire?: number;
  q3AreasOfImprovement?: string;
  managerName: string;
  managerEmail: string;
  submittedAt: string;
}

interface StudentReports {
  taskLogs: TaskLog[];
  reviews: ReviewLog[];
}

interface StudentJoinedData {
  student: StudentDetails;
  manager: ManagerDetails | null;
  hr: HRDetails | null;
  verification: VerificationStatus | null;
  reports?: StudentReports;
}

interface Specialisation {
  name: string;
  description: string;
  createdAt: string;
}

interface AuditLog {
  logId: string;
  recordId: string;
  userRole: string;
  userName: string;
  userEmail: string;
  actionType: string;
  fieldChanged?: string;
  previousValue?: string;
  newValue?: string;
  reasonComment?: string;
  ipAddress?: string;
  userAgent?: string;
  timestamp: string;
}
// ──────────────────────────────────────────────────────────────────────────────
// REUSABLE: My Activity Log Component (for Student, Faculty, Manager dashboards)
// ──────────────────────────────────────────────────────────────────────────────
function MyActivityLog() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);

  const fetchLogs = async (p: number) => {
    setIsLoading(true);
    try {
      const res = await authFetch(`/api/activity/my-logs?page=${p}&limit=15`);
      const result = await res.json();
      if (result.success) {
        setLogs(result.data);
        setTotalPages(result.totalPages);
        setTotal(result.total);
        setPage(p);
      }
    } catch (err) {
      console.error('Failed to fetch activity logs:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isExpanded) {
      fetchLogs(1);
    }
  }, [isExpanded]);

  return (
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm mt-8">
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full px-6 py-4 border-b border-gray-200 bg-gray-50 flex justify-between items-center text-left hover:bg-gray-100 transition-colors"
      >
        <div className="flex items-center gap-3">
          <svg className="w-5 h-5 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>
          <h2 className="text-sm font-bold text-gray-900 uppercase">My Activity Log</h2>
          {total > 0 && <span className="text-[10px] font-bold text-gray-400 bg-gray-200 px-2 py-0.5 rounded-full">{total} entries</span>}
        </div>
        <svg className={`w-5 h-5 text-gray-400 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" /></svg>
      </button>

      {isExpanded && (
        <div className="p-0">
          {isLoading ? (
            <div className="py-12 text-center text-gray-400 text-sm font-semibold">Loading activity logs...</div>
          ) : logs.length === 0 ? (
            <div className="py-12 text-center text-gray-400 text-sm font-semibold italic">No activity recorded yet.</div>
          ) : (
            <>
              <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-200 font-bold text-gray-400 uppercase tracking-wider">
                      <th className="py-3 px-5">Timestamp</th>
                      <th className="py-3 px-5">Action / Event</th>
                      <th className="py-3 px-5">Changes / Context</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 text-gray-700 leading-relaxed">
                    {logs.map((log) => (
                      <tr key={log.logId} className="hover:bg-gray-50/50">
                        <td className="py-3 px-5 font-semibold whitespace-nowrap text-gray-500">{log.timestamp}</td>
                        <td className="py-3 px-5 font-bold text-gray-900">{log.actionType}</td>
                        <td className="py-3 px-5 font-semibold">
                          {log.reasonComment && log.reasonComment !== 'N/A' ? (
                            <div className="text-gray-600">{log.reasonComment}</div>
                          ) : (
                            <div>
                              {log.fieldChanged && log.fieldChanged !== 'N/A' && <div>Field: <strong className="text-gray-800">{log.fieldChanged}</strong></div>}
                              {log.previousValue && log.previousValue !== 'N/A' && <div>Prev: <span className="line-through text-gray-400">{log.previousValue}</span></div>}
                              {log.newValue && log.newValue !== 'N/A' && <div>New: <span className="text-green-700">{log.newValue}</span></div>}
                              {(!log.fieldChanged || log.fieldChanged === 'N/A') && (!log.reasonComment || log.reasonComment === 'N/A') && <span className="text-gray-300">—</span>}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div className="px-6 py-3 bg-gray-50 border-t border-gray-200 flex justify-between items-center text-xs font-bold shrink-0">
                  <button
                    disabled={page === 1}
                    onClick={() => fetchLogs(page - 1)}
                    className="px-3 py-1.5 bg-white border border-gray-300 rounded text-gray-600 disabled:opacity-50"
                  >Previous</button>
                  <span className="text-gray-500">Page {page} of {totalPages}</span>
                  <button
                    disabled={page === totalPages}
                    onClick={() => fetchLogs(page + 1)}
                    className="px-3 py-1.5 bg-white border border-gray-300 rounded text-gray-600 disabled:opacity-50"
                  >Next</button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  
  if (!user) return null;

  // Render dashboard based on role
  switch (user.role) {
    case 'student':
      return <StudentDashboard />;
    case 'faculty':
      return <FacultyDashboard />;
    case 'manager':
      return <ManagerDashboard />;
    case 'admin':
    case 'master_admin':
      return <AdminDashboard />;
    default:
      return (
        <div className="p-8 text-center text-red-500 font-bold">
          Unknown role or unauthorized session. Please sign in again.
        </div>
      );
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// 1. STUDENT DASHBOARD VIEW
// ──────────────────────────────────────────────────────────────────────────────
function StudentDashboard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  
  const [profile, setProfile] = useState<StudentJoinedData | null>(null);
  const [reports, setReports] = useState<StudentReports>({ taskLogs: [], reviews: [] });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  // Manager Deferred Assignment
  const [showManagerUpdate, setShowManagerUpdate] = useState(false);
  const [isUpdatingManager, setIsUpdatingManager] = useState(false);
  const [updatedManager, setUpdatedManager] = useState({ name: '', desig: '', email: '', phone: '' });
  
  // Resubmission (If Rejected)
  const [isResubmitting, setIsResubmitting] = useState(false);
  const [resubmittingFields, setResubmittingFields] = useState<Record<string, string>>({});
  const [availableSpecialisations, setAvailableSpecialisations] = useState<string[]>([]);
  const [isExportingPDF, setIsExportingPDF] = useState(false);

  // Final Report State
  const [finalReportUrl, setFinalReportUrl] = useState('');
  const [isSubmittingFinalReport, setIsSubmittingFinalReport] = useState(false);
  const [finalReportError, setFinalReportError] = useState<string | null>(null);

  const handleFinalReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!finalReportUrl.trim()) {
      setFinalReportError('Please provide a valid URL for your final report.');
      return;
    }
    
    setIsSubmittingFinalReport(true);
    setFinalReportError(null);
    try {
      const res = await authFetch('/api/student/final-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileUrl: finalReportUrl })
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.message || 'Submission failed');
      
      // Refresh profile to see attempts
      await fetchStudentProfile();
      setFinalReportUrl('');
    } catch (err: any) {
      setFinalReportError(err.message);
    } finally {
      setIsSubmittingFinalReport(false);
    }
  };

  const fetchStudentProfile = async () => {
    try {
      setIsLoading(true);
      setError(null);
      
      const res = await authFetch('/api/student/profile');
      if (!res.ok) {
        throw new Error(`Profile fetch failed: ${res.statusText}`);
      }
      
      const result = await res.json();
      if (result.success && result.data) {
        setProfile(result.data);
        
        // Initialize resubmission fields if status is Rejected
        if (result.data.student.registrationStatus === 'Rejected' && result.data.verification) {
          const init: Record<string, string> = {};
          result.data.verification.rejectedFields?.forEach((field: string) => {
            init[field] = result.data.student[field] || result.data.manager?.[field] || '';
          });
          setResubmittingFields(init);
        }
      } else {
        throw new Error(result.message || 'Failed to retrieve profile data.');
      }
      
      const repRes = await authFetch('/api/student/reports');
      if (repRes.ok) {
        const repResult = await repRes.json();
        if (repResult.success && repResult.data) {
          setReports(repResult.data);
        }
      }
    } catch (err: any) {
      console.error('Failed to load profile:', err);
      setError(err?.message || 'Failed to connect to the server.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchStudentProfile();
    // Load specialisations for potential resubmissions
    fetch('/api/auth/specialisations')
      .then(r => r.json())
      .then(res => {
        if (res.success && Array.isArray(res.data)) {
          setAvailableSpecialisations(res.data.map((s: any) => s.name));
        }
      })
      .catch(err => console.error('Failed to fetch specs:', err));
  }, []);

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center p-20 space-y-4">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-[#B21B1C]" />
        <p className="text-sm font-semibold text-gray-500">Loading student workspace...</p>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="flex flex-col items-center justify-center p-12 max-w-md mx-auto text-center space-y-6 min-h-[60vh]">
        <div className="flex justify-center items-center h-16 w-16 rounded-full bg-red-50 border-2 border-red-500 animate-pulse">
          <svg className="h-8 w-8 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
        </div>
        <h3 className="text-2xl font-bold text-gray-900">Failed to Load Profile</h3>
        <p className="text-sm text-gray-500 leading-relaxed font-semibold">
          {error || "An unexpected error occurred while loading your profile details."}
        </p>
        <Button onClick={fetchStudentProfile} className="w-full">
          Retry Loading Profile
        </Button>
      </div>
    );
  }

  const { student, manager, hr, verification } = profile;

  // Check if manager update is mandatory (deferred details + >=4 days since start date)
  const daysSinceStart = differenceInDays(new Date(), parseSafeDate(student.startDate));
  const isManagerMandatory = (!manager || !manager.detailsProvided) && daysSinceStart >= 4;

  const handleUpdateManager = async () => {
    if (!updatedManager.name || !updatedManager.desig || !updatedManager.email || !updatedManager.phone) {
      alert("Please fill all manager details.");
      return;
    }
    // Simple email check
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(updatedManager.email)) {
      alert("Please enter a valid email address.");
      return;
    }
    // Indian mobile phone number check (10 digits)
    if (!/^[6-9]\d{9}$/.test(updatedManager.phone)) {
      alert("Please enter a valid 10-digit Indian mobile number.");
      return;
    }

    setIsUpdatingManager(true);
    try {
      const res = await authFetch('/api/student/manager', {
        method: 'POST',
        body: JSON.stringify({
          managerName: updatedManager.name,
          managerDesignation: updatedManager.desig,
          managerEmail: updatedManager.email,
          managerPhone: updatedManager.phone
        })
      });
      const result = await res.json();
      if (result.success) {
        alert("Manager details updated and invitation email sent!");
        setShowManagerUpdate(false);
        fetchStudentProfile();
      } else {
        alert(result.message || "Failed to update manager details.");
      }
    } catch (err) {
      console.error(err);
      alert("Error saving manager details.");
    } finally {
      setIsUpdatingManager(false);
    }
  };

  const handleResubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (verification?.rejectedFields?.includes('selfDeclaration')) {
      const isAccepted = resubmittingFields.selfDeclaration === 'true' || resubmittingFields.selfDeclaration === true;
      if (!isAccepted) {
        alert("You must accept the self-declaration to proceed.");
        return;
      }
    }
    setIsResubmitting(true);
    try {
      const res = await authFetch('/api/student/resubmit', {
        method: 'PUT',
        body: JSON.stringify({ updatedFields: resubmittingFields })
      });
      const result = await res.json();
      if (result.success) {
        alert("Profile details updated successfully for Review Pending!");
        fetchStudentProfile();
      } else {
        alert(result.message || "Resubmission failed.");
      }
    } catch (err) {
      console.error(err);
      alert("Error during resubmission.");
    } finally {
      setIsResubmitting(false);
    }
  };

  const generateReportSlots = () => {
    const slots = [];
    try {
      if (!student) return slots;
      const step = student.reportingFrequency === 'Weekly' ? 7 : 14;
      const end = parseSafeDate(student.endDate);
      let currentStart = parseSafeDate(student.startDate);
      
      // If either date is invalid, or start is after end, return empty slots to avoid errors
      if (isNaN(currentStart.getTime()) || isNaN(end.getTime()) || currentStart > end) {
        return slots;
      }
      
      let i = 1;
      let iterations = 0;
      const maxIterations = 150; // Safety guard: max 150 cycles (about 3 years)

      while (currentStart < end && iterations < maxIterations) {
        iterations++;
        const currentEnd = addDays(currentStart, step - 1);
        const slotEnd = currentEnd > end ? end : currentEnd;
        
        let dateRangeStr = '';
        try {
          dateRangeStr = `${format(currentStart, 'MMM dd, yyyy')} - ${format(slotEnd, 'MMM dd, yyyy')}`;
        } catch (fmtErr) {
          console.error("Date formatting error in generateReportSlots:", fmtErr);
          dateRangeStr = `${currentStart.toLocaleDateString()} - ${slotEnd.toLocaleDateString()}`;
        }
        
        const task = reports?.taskLogs?.find(t => Number(t.reportNumber) === i);
        const review = reports?.reviews?.find(r => Number(r.reportNumber) === i);
        slots.push({ number: i, dateRange: dateRangeStr, task, review });

        const nextStart = addDays(currentStart, step);
        // If the date math did not progress, force break to prevent infinite loop
        if (nextStart.getTime() <= currentStart.getTime() || isNaN(nextStart.getTime())) {
          console.warn("Date addition stalled or became invalid. Halting slot generation.");
          break;
        }
        currentStart = nextStart;
        i++;
      }
    } catch (err) {
      console.error("Critical error in generateReportSlots:", err);
    }
    return slots;
  };

  const handleExportPDF = () => {
    if (!student) return;
    setIsExportingPDF(true);
    try {
      const pdf = new jsPDF('p', 'mm', 'a4');
      const maxPageHeight = 275;
      let y = 20;

      const checkPageBreak = (neededHeight: number) => {
        if (y + neededHeight > maxPageHeight) {
          pdf.addPage();
          y = 20;
          return true;
        }
        return false;
      };

      // Header Brand
      pdf.setFont("Helvetica", "bold");
      pdf.setFontSize(22);
      pdf.setTextColor(178, 27, 28); // #B21B1C
      pdf.text("GALGOTIAS UNIVERSITY", 14, y);
      y += 8;

      pdf.setFontSize(13);
      pdf.setTextColor(32, 32, 32);
      pdf.text("School of Business - Internship Progress Report", 14, y);
      y += 4;

      pdf.setLineWidth(0.6);
      pdf.setDrawColor(178, 27, 28);
      pdf.line(14, y, 196, y);
      y += 10;

      // Student and Internship Info
      pdf.setFont("Helvetica", "bold");
      pdf.setFontSize(11);
      pdf.setTextColor(100, 100, 100);
      pdf.text("STUDENT & INTERNSHIP INFORMATION", 14, y);
      y += 6;

      pdf.setFont("Helvetica", "normal");
      pdf.setFontSize(10);
      pdf.setTextColor(60, 60, 60);

      const leftCol = 14;
      const rightCol = 110;

      // Row 1
      pdf.setFont("Helvetica", "bold");
      pdf.text("Student Name:", leftCol, y);
      pdf.setFont("Helvetica", "normal");
      pdf.text(student.name || "N/A", leftCol + 30, y);

      pdf.setFont("Helvetica", "bold");
      pdf.text("Company Name:", rightCol, y);
      pdf.setFont("Helvetica", "normal");
      pdf.text(student.company || "N/A", rightCol + 32, y);
      y += 6;

      // Row 2
      pdf.setFont("Helvetica", "bold");
      pdf.text("Roll Number:", leftCol, y);
      pdf.setFont("Helvetica", "normal");
      pdf.text(student.rollNo || "N/A", leftCol + 30, y);

      pdf.setFont("Helvetica", "bold");
      pdf.text("Designation:", rightCol, y);
      pdf.setFont("Helvetica", "normal");
      pdf.text(student.designation || "N/A", rightCol + 32, y);
      y += 6;

      // Row 3
      pdf.setFont("Helvetica", "bold");
      pdf.text("Student Email:", leftCol, y);
      pdf.setFont("Helvetica", "normal");
      pdf.text(student.email || "N/A", leftCol + 30, y);

      pdf.setFont("Helvetica", "bold");
      pdf.text("Duration:", rightCol, y);
      pdf.setFont("Helvetica", "normal");
      pdf.text(`${student.startDate || "N/A"} to ${student.endDate || "N/A"}`, rightCol + 32, y);
      y += 6;

      // Row 4
      pdf.setFont("Helvetica", "bold");
      pdf.text("Academic Prog:", leftCol, y);
      pdf.setFont("Helvetica", "normal");
      pdf.text(`${student.program || "N/A"} (${student.admissionYear || "N/A"})`, leftCol + 30, y);

      if (student.sourceOfInternship !== 'Self Sourced') {
        pdf.setFont("Helvetica", "bold");
        pdf.text("Frequency:", rightCol, y);
        pdf.setFont("Helvetica", "normal");
        pdf.text(student.reportingFrequency || "N/A", rightCol + 32, y);
      }
      y += 6;

      // Row 5: Faculty Sign-off Status
      pdf.setFont("Helvetica", "bold");
      pdf.text("Faculty Sign-off:", leftCol, y);
      
      const isSignOffCompleted = student.finalSignOff === 'completed';
      if (isSignOffCompleted) {
        pdf.setTextColor(16, 124, 65); // Green color #107C41
      } else {
        pdf.setTextColor(178, 27, 28); // Red color #B21B1C
      }
      pdf.setFont("Helvetica", "bold");
      pdf.text(isSignOffCompleted ? "Completed" : "Pending", leftCol + 30, y);
      
      // Reset color
      pdf.setTextColor(60, 60, 60);
      y += 10;

      if (student.sourceOfInternship !== 'Self Sourced') {
        // Manager Info
        pdf.setFont("Helvetica", "bold");
        pdf.setFontSize(11);
        pdf.setTextColor(100, 100, 100);
        pdf.text("REPORTING MANAGER DETAILS", 14, y);
        y += 6;

        pdf.setFont("Helvetica", "normal");
        pdf.setFontSize(10);
        pdf.setTextColor(60, 60, 60);

        if (!manager || !manager.detailsProvided) {
          pdf.text("Manager Details: Deferred (Pending Assignment)", 14, y);
          y += 8;
        } else {
          pdf.setFont("Helvetica", "bold");
          pdf.text("Manager Name:", leftCol, y);
          pdf.setFont("Helvetica", "normal");
          pdf.text(manager?.managerName || "N/A", leftCol + 30, y);

          pdf.setFont("Helvetica", "bold");
          pdf.text("Manager Email:", rightCol, y);
          pdf.setFont("Helvetica", "normal");
          pdf.text(manager?.managerEmail || "N/A", rightCol + 32, y);
          y += 6;

          pdf.setFont("Helvetica", "bold");
          pdf.text("Designation:", leftCol, y);
          pdf.setFont("Helvetica", "normal");
          pdf.text(manager?.managerDesignation || "N/A", leftCol + 30, y);

          pdf.setFont("Helvetica", "bold");
          pdf.text("Contact:", rightCol, y);
          pdf.setFont("Helvetica", "normal");
          pdf.text(manager?.managerPhone || "N/A", rightCol + 32, y);
          y += 10;
        }

        pdf.setLineWidth(0.4);
        pdf.setDrawColor(200, 200, 200);
        pdf.line(14, y, 196, y);
        y += 10;
      } else {
        // Self-Declaration Section
        checkPageBreak(35);
        pdf.setFont("Helvetica", "bold");
        pdf.setFontSize(11);
        pdf.setTextColor(100, 100, 100);
        pdf.text("STUDENT SELF-DECLARATION", 14, y);
        y += 6;

        pdf.setFont("Helvetica", "bold");
        pdf.setFontSize(10);
        pdf.setTextColor(60, 60, 60);
        pdf.text("Self-Declaration Status:", leftCol, y);
        pdf.setFont("Helvetica", "bold");
        pdf.setTextColor(16, 124, 65); // Green color #107C41
        pdf.text("Accepted / Verified", leftCol + 45, y);
        y += 8;

        pdf.setFont("Helvetica", "italic");
        pdf.setFontSize(10);
        pdf.setTextColor(80, 80, 80);
        const declarationText = "I declare that the details provided are accurate and the internship has been self-sourced by me without the university's placement cell assistance. I take full responsibility for its authenticity.";
        const textLines = pdf.splitTextToSize(declarationText, 182);
        textLines.forEach((line: string) => {
          checkPageBreak(5);
          pdf.text(line, 14, y);
          y += 5;
        });
        y += 6;

        pdf.setLineWidth(0.4);
        pdf.setDrawColor(200, 200, 200);
        pdf.line(14, y, 196, y);
        y += 10;
      }

      // Periodic logs
      if (student.sourceOfInternship !== 'Self Sourced') {
        pdf.setFont("Helvetica", "bold");
        pdf.setFontSize(12);
        pdf.setTextColor(100, 100, 100);
        pdf.text(`WEEKLY/BI-WEEKLY REPORTS LOGS (${reports.taskLogs.length} SUBMITTED)`, 14, y);
        y += 8;

        if (reports.taskLogs.length === 0) {
          pdf.setFont("Helvetica", "italic");
          pdf.setFontSize(10);
          pdf.setTextColor(120, 120, 120);
          pdf.text("No internship reports have been submitted by your manager yet.", 14, y);
        } else {
          const slots = generateReportSlots();
          slots.forEach((slot) => {
            if (!slot.task) return;
            checkPageBreak(35);

            // Report header
            pdf.setFont("Helvetica", "bold");
            pdf.setFontSize(11);
            pdf.setTextColor(178, 27, 28);
            pdf.text(`Report #${slot.number} (${slot.dateRange})`, 14, y);
            y += 6;

            pdf.setFontSize(10);
            pdf.setTextColor(50, 50, 50);

            // Tasks completed
            pdf.setFont("Helvetica", "bold");
            pdf.text("Core Tasks Completed:", 14, y);
            y += 5;

            pdf.setFont("Helvetica", "normal");
            const taskLines = pdf.splitTextToSize(slot.task.taskDetails || "No tasks logged.", 182);
            taskLines.forEach((line: string) => {
              checkPageBreak(5);
              pdf.text(line, 14, y);
              y += 5;
            });
            y += 2;

            // Review Details
            checkPageBreak(15);
            pdf.setFont("Helvetica", "bold");
            pdf.text("Manager's Performance Review & Feedback:", 14, y);
            y += 5;

            pdf.setFont("Helvetica", "normal");
            const reviewLines = pdf.splitTextToSize(slot.review?.reviewDetails || "No feedback logged.", 182);
            reviewLines.forEach((line: string) => {
              checkPageBreak(5);
              pdf.text(line, 14, y);
              y += 5;
            });

            // Final evaluations if any
            if (slot.review && (slot.review.q1OverallPerformance || slot.review.q2LikelyToHire)) {
              y += 2;
              checkPageBreak(15);
              pdf.setFont("Helvetica", "bold");
              pdf.text(`Overall performance: ${slot.review.q1OverallPerformance}/5   |   Hiring likelihood: ${slot.review.q2LikelyToHire}/5`, 14, y);
              y += 5;
              if (slot.review.q3AreasOfImprovement) {
                pdf.text("Areas of improvement:", 14, y);
                y += 5;
                pdf.setFont("Helvetica", "normal");
                const improveLines = pdf.splitTextToSize(slot.review.q3AreasOfImprovement, 182);
                improveLines.forEach((line: string) => {
                  checkPageBreak(5);
                  pdf.text(line, 14, y);
                  y += 5;
                });
              }
            }

            y += 4;
            if (y < maxPageHeight - 15) {
              pdf.setLineWidth(0.15);
              pdf.setDrawColor(225, 225, 225);
              pdf.line(14, y, 196, y);
              y += 8;
            } else {
              y += 4;
            }
          });
        }
      }

      pdf.save(`Internship_Report_${student.name}.pdf`);
    } catch (error) {
      console.error("PDF generation failed:", error);
      alert("Failed to export PDF programmatically. Falling back to print.");
      window.print();
    } finally {
      setIsExportingPDF(false);
    }
  };

  const totalReports = generateReportSlots().length;
  const completedReports = reports.taskLogs.length;
  let progressPercent = 0;
  if (student.sourceOfInternship === 'Self Sourced') {
    if (reports.finalEvaluations && reports.finalEvaluations.length > 0) {
      progressPercent = 100;
    } else {
      const start = parseSafeDate(student.startDate).getTime();
      const end = parseSafeDate(student.endDate).getTime();
      const now = Date.now();
      if (isNaN(start) || isNaN(end) || start >= end) {
        progressPercent = 0;
      } else if (now >= end) {
        progressPercent = 100;
      } else if (now <= start) {
        progressPercent = 0;
      } else {
        progressPercent = Math.round(((now - start) / (end - start)) * 100);
      }
    }
  } else {
    progressPercent = totalReports > 0 ? Math.round((completedReports / totalReports) * 100) : 0;
  }

  // Map database properties to legible frontend values
  const mapFieldToLabel = (f: string) => {
    const keys: Record<string, string> = {
      name: 'Name',
      rollNo: 'Roll Number',
      mobile: 'Mobile Number',
      program: 'Academic Program',
      admissionYear: 'Admission Year',
      section: 'Section',
      specialisation: 'Specialisation',
      company: 'Company',
      designation: 'Designation',
      offerLetterUrl: 'Offer Letter Drive Link',
      startDate: 'Joining Date',
      endDate: 'Completion Date',
      frequency: 'Reporting Frequency',
      managerName: 'Manager Name',
      managerDesignation: 'Manager Designation',
      managerEmail: 'Manager Email',
      managerPhone: 'Manager Phone'
    };
    return keys[f] || f;
  };

  return (
    <div className="w-full relative p-4 sm:p-10 lg:p-12 print:p-0 bg-white">
      
      {/* Mandatory Manager Details Request Modal */}
      {(isManagerMandatory || showManagerUpdate) && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-md flex items-center justify-center z-50 p-4 print:hidden">
          <div className="bg-white p-8 sm:p-10 max-w-md max-h-[90vh] overflow-y-auto border border-gray-200 shadow-2xl rounded-xl w-full animate-in fade-in zoom-in duration-200">
            <h3 className="text-xl font-bold mb-2 text-gray-900 flex items-center gap-2">
              <svg className="w-6 h-6 text-[#B21B1C]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              Manager Details Required
            </h3>
            <p className="text-sm text-gray-600 mb-6 leading-relaxed">
              {isManagerMandatory 
                ? "It has been 4 or more days since your start date. To maintain logs, you must configure your reporting manager details."
                : "Enter manager details below to proceed. An invitation will be sent automatically."}
            </p>
            
            <div className="space-y-4">
              <Input label="Manager Name" value={updatedManager.name} onChange={e => setUpdatedManager({...updatedManager, name: e.target.value})} placeholder="e.g. Dr. John Doe" />
              <Input label="Manager Designation" value={updatedManager.desig} onChange={e => setUpdatedManager({...updatedManager, desig: e.target.value})} placeholder="e.g. Principal Lead Architect" />
              <Input label="Manager Email" type="email" value={updatedManager.email} onChange={e => setUpdatedManager({...updatedManager, email: e.target.value})} placeholder="e.g. manager@company.com" />
              <Input label="Manager Indian Phone" value={updatedManager.phone} onChange={e => setUpdatedManager({...updatedManager, phone: e.target.value})} placeholder="e.g. 9876543210 (10-digits)" />
              
              <div className="flex gap-4 pt-4">
                {!isManagerMandatory && (
                  <Button variant="secondary" className="flex-1" onClick={() => setShowManagerUpdate(false)}>Cancel</Button>
                )}
                <Button className="flex-1" onClick={handleUpdateManager} isLoading={isUpdatingManager}>
                  Save Details
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Student Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end mb-8 border-b border-gray-200 pb-6 gap-4 print:hidden">
        <div>
          <h2 className="text-2xl font-black text-gray-900 border-l-4 border-[#B21B1C] pl-3">Student Portal</h2>
          <p className="text-sm font-semibold text-gray-500 mt-1 ml-4">Monitor evaluations and manage details</p>
        </div>
        <div className="flex gap-3 w-full sm:w-auto">
          <Button variant="outline" onClick={handleExportPDF} isLoading={isExportingPDF} className="flex items-center gap-2 w-full sm:w-auto">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
            Export Report (PDF)
          </Button>
        </div>
      </div>

      {/* Status Badges Section */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-8 print:hidden">
        {/* Verification Status Card */}
        <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm relative overflow-hidden flex flex-col justify-between">
          <div>
            <h3 className="text-xs uppercase font-bold text-gray-400 tracking-wider mb-2">Registration Verification</h3>
            <div className="flex items-center gap-2">
              {student.registrationStatus === 'Approved' && (
                <span className="px-3 py-1 bg-green-50 text-green-700 rounded-full font-bold text-xs border border-green-200">Approved</span>
              )}
              {student.registrationStatus === 'Rejected' && (
                <span className="px-3 py-1 bg-red-50 text-red-700 rounded-full font-bold text-xs border border-red-200">Action Required</span>
              )}
              {(student.registrationStatus === 'Pending' || student.registrationStatus === 'Review_Pending') && (
                <span className="px-3 py-1 bg-yellow-50 text-yellow-700 rounded-full font-bold text-xs border border-yellow-200">Under Review</span>
              )}
            </div>
            {student.registrationStatus === 'Rejected' && verification?.rejectionComments && (
              <p className="text-xs font-semibold text-red-600 bg-red-50 p-3 rounded-lg border border-red-100 mt-4 leading-relaxed">
                Feedback: {verification.rejectionComments}
              </p>
            )}
          </div>
          {student.registrationStatus === 'Approved' && (
            <p className="text-xs text-gray-500 mt-4 font-semibold">Your details are verified. Logs can be recorded by your manager.</p>
          )}
        </div>

        {/* Faculty Sign-off Card */}
        <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm relative overflow-hidden flex flex-col justify-between">
          <div>
            <h3 className="text-xs uppercase font-bold text-gray-400 tracking-wider mb-2">Faculty Final Sign-off</h3>
            <div className="flex items-center gap-2">
              {student.finalSignOff === 'completed' ? (
                <span className="px-3 py-1 bg-green-50 text-green-700 rounded-full font-bold text-xs border border-green-200 uppercase">Faculty Sign-off: Completed</span>
              ) : (
                <span className="px-3 py-1 bg-red-50 text-red-700 rounded-full font-bold text-xs border border-red-200 uppercase">Faculty Sign-off: Pending</span>
              )}
            </div>
            {student.assignedFacultyName && (
              <div className="mt-3 text-xs">
                <div className="font-bold text-gray-900">{student.assignedFacultyName}</div>
                <div className="font-semibold text-gray-500">{student.assignedFacultyEmail}</div>
              </div>
            )}
          </div>
          <p className="text-xs text-gray-500 mt-4 font-semibold leading-relaxed">
            {student.finalSignOff === 'completed'
              ? "Verified: Your assigned faculty reviewer has verified and signed off your internship portfolio."
              : "Pending: Your internship is not fully signed off until the faculty completes this verification."}
          </p>
        </div>

        {/* Info Grid Card 2 */}
        <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm flex flex-col justify-between">
          <div className="space-y-3 text-sm">
            <h3 className="text-xs uppercase font-bold text-gray-400 tracking-wider">Placement Details</h3>
            <div>
              <div className="text-[10px] font-bold text-gray-400 uppercase">Company & Role</div>
              <div className="font-semibold text-gray-900 truncate">{student.company} — {student.designation}</div>
            </div>
            <div>
              <div className="text-[10px] font-bold text-gray-400 uppercase">Duration & Section</div>
              <div className="font-semibold text-gray-900">{student.startDate} to {student.endDate} ({student.section})</div>
            </div>
            <div>
              <div className="text-[10px] font-bold text-gray-400 uppercase">Internship Source</div>
              <div className="font-semibold text-gray-900">{student.sourceOfInternship || 'N/A'}</div>
            </div>
            <div>
              <div className="text-[10px] font-bold text-gray-400 uppercase">Assigned Faculty</div>
              <div className="font-semibold text-gray-900 truncate">
                {student.assignedFacultyName ? `${student.assignedFacultyName} (${student.assignedFacultyEmail})` : 'Pending Assignment'}
              </div>
            </div>
          </div>
        </div>

        {/* Manager Details Card */}
        <div className="bg-red-50/30 border border-red-100 rounded-xl p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex justify-between items-start mb-2">
              <h3 className="text-xs uppercase font-bold text-[#B21B1C] tracking-wider">Manager Details</h3>
              {(!manager || !manager.detailsProvided) && (
                <button
                  onClick={() => {
                    setUpdatedManager({ name: '', desig: '', email: '', phone: '' });
                    setShowManagerUpdate(true);
                  }}
                  className="text-xs font-bold text-[#B21B1C] hover:underline underline-offset-2 flex items-center gap-1"
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                  </svg>
                  Add Details
                </button>
              )}
            </div>
            
            {!manager || !manager.detailsProvided ? (
              <div className="mt-2 space-y-3">
                <p className="text-xs text-red-600 font-semibold leading-relaxed bg-red-50/50 p-3 rounded-lg border border-red-100/50">
                  Manager details are missing. Please configure them within 3 days of your joining.
                </p>
                <button
                  onClick={() => {
                    setUpdatedManager({ name: '', desig: '', email: '', phone: '' });
                    setShowManagerUpdate(true);
                  }}
                  className="w-full py-2 px-4 bg-[#B21B1C] text-white rounded-lg text-xs font-bold hover:bg-[#901516] transition-colors flex items-center justify-center gap-2"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
                  </svg>
                  Add Manager Details
                </button>
              </div>
            ) : (
              <div className="space-y-2 text-sm mt-2">
                <div>
                  <div className="text-[10px] font-bold text-red-700/60">NAME</div>
                  <div className="font-bold text-gray-900 truncate">{manager?.managerName}</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-red-700/60">CONTACT</div>
                  <div className="font-semibold text-gray-900 truncate">{manager?.managerEmail}</div>
                  <div className="font-semibold text-gray-900 truncate">{manager?.managerPhone}</div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Inline Resubmission Form for Rejected Students */}
      {student.registrationStatus === 'Rejected' && verification && (
        <div className="bg-white border-2 border-red-200 rounded-xl p-6 sm:p-8 mb-8 shadow-md">
          <h3 className="text-lg font-bold text-red-800 mb-2 flex items-center gap-2">
            <svg className="w-5 h-6 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
            Correction Required: Fix Invalid Fields
          </h3>
          <p className="text-sm text-gray-600 mb-6 font-semibold">
            Your assigned faculty reviewer has flagged the following fields as incorrect. Please edit and submit.
          </p>

          <form onSubmit={handleResubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            {verification.rejectedFields?.map((field: string) => {
              if (field === 'specialisation') {
                return (
                  <div key={field} className="col-span-1">
                    <Select
                      label={mapFieldToLabel(field)}
                      value={resubmittingFields[field] || ''}
                      onChange={e => setResubmittingFields({ ...resubmittingFields, [field]: e.target.value })}
                      options={availableSpecialisations.map(s => ({ value: s, label: s }))}
                      required
                    />
                  </div>
                );
              }
              if (field === 'program') {
                return (
                  <div key={field} className="col-span-1">
                    <Select
                      label={mapFieldToLabel(field)}
                      value={resubmittingFields[field] || ''}
                      onChange={e => setResubmittingFields({ ...resubmittingFields, [field]: e.target.value })}
                      options={[
                        { value: 'BBA', label: 'BBA' },
                        { value: 'MBA', label: 'MBA' }
                      ]}
                      required
                    />
                  </div>
                );
              }
              if (field === 'frequency') {
                return (
                  <div key={field} className="col-span-1">
                    <Select
                      label={mapFieldToLabel(field)}
                      value={resubmittingFields[field] || ''}
                      onChange={e => setResubmittingFields({ ...resubmittingFields, [field]: e.target.value })}
                      options={[
                        { value: 'Bi-Weekly', label: 'Bi-Weekly' }
                      ]}
                      required
                    />
                  </div>
                );
              }
              if (field === 'selfDeclaration') {
                return (
                  <div key={field} className="col-span-1 sm:col-span-2 flex items-start gap-3 bg-red-50/50 p-4 border border-red-100 rounded-md">
                    <input
                      type="checkbox"
                      id="selfDeclaration"
                      className="mt-1 w-5 h-5 accent-[#B21B1C] rounded-sm cursor-pointer"
                      checked={resubmittingFields[field] === 'true' || resubmittingFields[field] === true}
                      onChange={e => setResubmittingFields({ ...resubmittingFields, [field]: e.target.checked ? 'true' : 'false' })}
                    />
                    <label htmlFor="selfDeclaration" className="text-sm font-semibold text-gray-800 cursor-pointer select-none leading-relaxed">
                      I declare that the details provided are accurate and the internship has been self-sourced by me without the university's placement cell assistance. I take full responsibility for its authenticity.
                    </label>
                  </div>
                );
              }
              return (
                <div key={field} className="col-span-1">
                  <Input
                    label={mapFieldToLabel(field)}
                    type={field.includes('Date') ? 'date' : 'text'}
                    value={resubmittingFields[field] || ''}
                    onChange={e => setResubmittingFields({ ...resubmittingFields, [field]: e.target.value })}
                    required
                  />
                </div>
              );
            })}

            <div className="col-span-1 sm:col-span-2 flex justify-end">
              <Button type="submit" isLoading={isResubmitting}>
                Resubmit Profile for Verification
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Activity Log Moved Up */}
      <div className="mb-8">
        <MyActivityLog />
      </div>

      {student.sourceOfInternship !== 'Self Sourced' && (
        <>
          {/* Progress & Log Cycles */}
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
            <div className="px-6 py-4 border-b border-gray-200 bg-gray-50 flex justify-between items-center">
              <h2 className="text-sm font-bold text-gray-900 uppercase">Internship Progress Logs ({student.reportingFrequency})</h2>
              <span className="text-xs font-bold text-gray-500">{completedReports} of {totalReports} Evaluated</span>
            </div>

            <div className="flex flex-col p-6 sm:p-8 space-y-6">
              {generateReportSlots().map((slot, idx) => (
                <div key={idx} className={`border-l-4 pl-4 py-2 ${slot.task ? 'border-green-600 bg-green-50/10' : 'border-gray-200'}`}>
                  <div className="flex flex-col md:flex-row md:items-start justify-between mb-2 gap-4">
                    <div>
                      <div className="flex items-center gap-3">
                        <h3 className="text-sm font-black text-gray-900">{student.reportingFrequency} Report 0{slot.number}</h3>
                        {slot.task ? (
                          <span className="text-[10px] px-2 py-0.5 bg-green-50 text-green-700 border border-green-200 rounded font-bold uppercase">Locked</span>
                        ) : (
                          <span className="text-[10px] px-2 py-0.5 bg-gray-100 text-gray-500 rounded font-bold uppercase tracking-wide">Awaiting Manager Input</span>
                        )}
                      </div>
                      <p className="text-xs font-bold text-gray-400 mt-1">{slot.dateRange}</p>
                    </div>
                  </div>

                  {slot.task ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-4">
                      <div className="space-y-1">
                        <h5 className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Core Task Log</h5>
                        <p className="text-sm text-gray-700 whitespace-pre-wrap leading-relaxed">{slot.task.taskDetails}</p>
                      </div>
                      <div className="space-y-1">
                        <h5 className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Performance Evaluation</h5>
                        <p className="text-sm text-gray-700 whitespace-pre-wrap leading-relaxed">{slot.review?.reviewDetails}</p>
                        {slot.review && (slot.review.q1OverallPerformance || slot.review.q2LikelyToHire) && (
                          <div className="mt-4 pt-2 border-t border-gray-100 flex flex-wrap gap-4 text-xs font-semibold text-gray-600">
                            <div>★ Performance Rating: {slot.review.q1OverallPerformance}/5</div>
                            <div>★ Likelihood to Hire: {slot.review.q2LikelyToHire}/5</div>
                          </div>
                        )}
                        {slot.review?.q3AreasOfImprovement && (
                          <div className="mt-2 text-xs text-gray-500 font-semibold">
                            Improvement areas: {slot.review.q3AreasOfImprovement}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="mt-2 p-3 bg-gray-50/50 rounded-lg border border-dashed border-gray-200">
                      <p className="text-xs text-gray-400 italic">This reporting cycle is pending review by your manager.</p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

        </>
      )}

      {/* Moved out of Self Sourced condition so it shows for both */}
      <div className="mt-8 print:hidden">
        <div className="flex justify-between text-xs font-bold text-gray-500 mb-2">
          <span>Overall Progression</span>
          <span>{progressPercent}% Complete</span>
        </div>
        <div className="h-2.5 w-full bg-gray-100 rounded-full overflow-hidden border border-gray-200">
          <div className="h-full bg-green-600 transition-all duration-500" style={{ width: `${progressPercent}%` }}></div>
        </div>
      </div>

      {/* Final Internship Report Section */}
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm mt-8">
        <div className="px-6 py-4 border-b border-gray-200 bg-gray-50 flex justify-between items-center">
          <h2 className="text-sm font-bold text-gray-900 uppercase">Final Internship Report</h2>
          <span className="text-xs font-bold text-gray-500">{reports.finalEvaluations?.length || 0} / 3 Attempts</span>
        </div>
        <div className="p-6 sm:p-8 space-y-6">
          <p className="text-sm text-gray-600 leading-relaxed">Submit your comprehensive final internship report in PDF format for faculty evaluation. You are allowed up to 3 attempts.</p>
          
          {reports.finalEvaluations && reports.finalEvaluations.length > 0 && (() => {
            const approvedIdx = reports.finalEvaluations.findIndex((e: any) => e.status === 'Approved' || e.status === 'completed');
            const featuredIdx = approvedIdx !== -1 ? approvedIdx : reports.finalEvaluations.length - 1;
            const featuredRecord = reports.finalEvaluations[featuredIdx];
            const olderRecords = reports.finalEvaluations.filter((_: any, idx: number) => idx !== featuredIdx);
            
            return (
              <div className="space-y-4">
                <div className="space-y-2">
                  <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                    {approvedIdx !== -1 ? "Approved Submission" : "Active Submission (Pending Review)"}
                  </h3>
                  <div className="p-4 bg-gray-50 border border-gray-200 rounded-lg flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                    <div>
                      <div className="font-semibold text-sm text-gray-900 font-sans">
                        Attempt {featuredRecord.attemptNumber}
                        <span className={`ml-2 text-[10px] px-2 py-0.5 rounded uppercase font-bold tracking-wider ${
                          featuredRecord.status === 'Approved' || featuredRecord.status === 'completed'
                            ? 'bg-green-100 text-green-800 border border-green-200'
                            : featuredRecord.status === 'Rejected'
                              ? 'bg-red-100 text-red-800 border border-red-200'
                              : 'bg-yellow-100 text-yellow-800 border border-yellow-200'
                        }`}>
                          {featuredRecord.status}
                        </span>
                        {approvedIdx === -1 && (
                          <span className="ml-2 text-[10px] px-2 py-0.5 rounded uppercase font-bold tracking-wider bg-blue-100 text-blue-800 border border-blue-200">
                            Active
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-gray-500 mt-1">Submitted on: {featuredRecord.submittedAt}</div>
                      {featuredRecord.feedback && (
                        <div className="mt-2 text-sm text-gray-700 bg-white p-3 rounded border border-gray-100 shadow-sm">
                          <span className="font-bold block text-xs text-gray-500 mb-1 uppercase tracking-wider">Faculty Feedback</span>
                          {featuredRecord.feedback}
                        </div>
                      )}
                      {featuredRecord.marks && (
                        <div className="mt-2 text-sm text-gray-700 bg-white inline-block px-3 py-1.5 rounded border border-gray-100 shadow-sm">
                          <span className="font-bold text-gray-500 uppercase tracking-wider text-xs mr-2">Marks Awarded</span>
                          <span className="font-black text-[#B21B1C]">{featuredRecord.marks} / 100</span>
                        </div>
                      )}
                    </div>
                    <a href={featuredRecord.fileUrl} target="_blank" rel="noreferrer" className="text-sm font-semibold flex items-center gap-1 px-4 py-2 bg-white border border-gray-200 shadow-sm rounded-lg hover:bg-gray-50 transition-colors">
                      View Report
                      <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"></path>
                      </svg>
                    </a>
                  </div>
                </div>

                {olderRecords.length > 0 && (
                  <details className="group border border-gray-200 rounded-lg bg-white overflow-hidden mt-4">
                    <summary className="flex justify-between items-center p-4 font-bold text-xs uppercase text-gray-500 cursor-pointer hover:bg-gray-50 select-none">
                      <span>Previous Submissions ({olderRecords.length})</span>
                      <span className="transition group-open:rotate-180">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" /></svg>
                      </span>
                    </summary>
                    <div className="p-4 border-t border-gray-200 bg-gray-50/50 space-y-4">
                      {olderRecords.map((evalRecord: any, oIdx: number) => (
                        <div key={oIdx} className="p-4 bg-white border border-gray-100 rounded-lg flex flex-col md:flex-row justify-between items-start md:items-center gap-4 shadow-sm">
                          <div>
                            <div className="font-semibold text-sm text-gray-900">
                              Attempt {evalRecord.attemptNumber}
                              <span className={`ml-2 text-[10px] px-2 py-0.5 rounded uppercase font-bold tracking-wider ${
                                evalRecord.status === 'Approved' || evalRecord.status === 'completed'
                                  ? 'bg-green-100 text-green-800 border border-green-200'
                                  : evalRecord.status === 'Rejected'
                                    ? 'bg-red-100 text-red-800 border border-red-200'
                                    : 'bg-yellow-100 text-yellow-800 border border-yellow-200'
                              }`}>
                                {evalRecord.status}
                              </span>
                              <span className="ml-2 text-[10px] px-2 py-0.5 rounded uppercase font-bold tracking-wider bg-gray-100 text-gray-400 border border-gray-200">
                                Inactive
                              </span>
                            </div>
                            <div className="text-xs text-gray-500 mt-1">Submitted on: {evalRecord.submittedAt}</div>
                            {evalRecord.feedback && (
                              <div className="mt-2 text-sm text-gray-700 bg-gray-50 p-3 rounded border border-gray-100 shadow-sm">
                                <span className="font-bold block text-xs text-gray-500 mb-1 uppercase tracking-wider">Faculty Feedback</span>
                                {evalRecord.feedback}
                              </div>
                            )}
                            {evalRecord.marks && (
                              <div className="mt-2 text-sm text-gray-700 bg-gray-50 inline-block px-3 py-1.5 rounded border border-gray-100 shadow-sm">
                                <span className="font-bold text-gray-500 uppercase tracking-wider text-xs mr-2">Marks Awarded</span>
                                <span className="font-black text-[#B21B1C]">{evalRecord.marks} / 100</span>
                              </div>
                            )}
                          </div>
                          <a href={evalRecord.fileUrl} target="_blank" rel="noreferrer" className="text-sm font-semibold flex items-center gap-1 px-4 py-2 bg-white border border-gray-200 shadow-sm rounded-lg hover:bg-gray-50 transition-colors">
                            View Report
                            <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"></path></svg>
                          </a>
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            );
          })()}

          {(!reports.finalEvaluations || reports.finalEvaluations.length < 3) && (!reports.finalEvaluations?.some((e:any) => e.status === 'Approved' || e.status === 'completed')) && (
             <form onSubmit={handleFinalReportSubmit} className="mt-6 space-y-4 pt-6 border-t border-gray-100">
               <h3 className="text-xs font-bold text-gray-900 uppercase tracking-wider">Submit New Report</h3>
               <Input 
                 label="Final Report Drive/Shareable Link *" 
                 type="url"
                 placeholder="https://drive.google.com/file/d/..."
                 value={finalReportUrl}
                 onChange={(e) => setFinalReportUrl(e.target.value)}
                 required
               />
               <p className="text-xs text-gray-500 leading-relaxed">
                 <span className="font-semibold text-gray-700">💡 Important Tip:</span> Please upload your PDF report to your personal Google Drive, set link sharing settings so that "Anyone with the link can view", and paste that link above.
               </p>
               {finalReportError && <p className="text-xs font-semibold text-red-500">{finalReportError}</p>}
               <Button type="submit" isLoading={isSubmittingFinalReport}>Submit Final Report</Button>
             </form>
          )}

          {reports.finalEvaluations?.some((e:any) => e.status === 'Approved' || e.status === 'completed') && (
            <div className="mt-4 p-4 bg-green-50 border border-green-200 text-green-800 rounded-lg text-sm font-semibold flex items-start gap-3">
              <svg className="w-5 h-5 text-green-600 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              <div>Your final internship report has been approved. No further submissions are required.</div>
            </div>
          )}
          
          {reports.finalEvaluations?.length >= 3 && !reports.finalEvaluations?.some((e:any) => e.status === 'Approved' || e.status === 'completed') && (
            <div className="mt-4 p-4 bg-red-50 border border-red-200 text-red-800 rounded-lg text-sm font-semibold flex items-start gap-3">
              <svg className="w-5 h-5 text-red-600 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
              <div>You have reached the maximum number of attempts (3). Please contact your faculty advisor for next steps.</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// 2. FACULTY DASHBOARD VIEW
// ──────────────────────────────────────────────────────────────────────────────
function FacultyDashboard() {
  const { user } = useAuth();
  
  const [assignedStudents, setAssignedStudents] = useState<StudentJoinedData[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  
  // Modals
  const [selectedStudent, setSelectedStudent] = useState<StudentJoinedData | null>(null);
  const [showVerifyModal, setShowVerifyModal] = useState(false);
  
  // Verification inputs
  const [verifyStatus, setVerifyStatus] = useState<'Approved' | 'Rejected'>('Approved');
  const [rejectedFields, setRejectedFields] = useState<string[]>([]);
  const [rejectionComments, setRejectionComments] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);

  // Final Evaluation inputs
  const [showEvalModal, setShowEvalModal] = useState(false);
  const [evalRecordToEvaluate, setEvalRecordToEvaluate] = useState<any>(null);
  const [evalStatus, setEvalStatus] = useState<'Approved' | 'Rejected'>('Approved');
  const [evalMarks, setEvalMarks] = useState('');
  const [evalFeedback, setEvalFeedback] = useState('');
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [signOffFilter, setSignOffFilter] = useState<'All' | 'Pending' | 'Completed'>('All');
  const [sourceFilter, setSourceFilter] = useState<'All' | 'Campus Placement' | 'Self Sourced'>('All');

  const generateReportSlotsForStudent = (stdData: StudentJoinedData) => {
    const slots = [];
    try {
      const student = stdData?.student;
      if (!student) return slots;
      const step = student.reportingFrequency === 'Weekly' ? 7 : 14;
      const end = parseSafeDate(student.endDate);
      let currentStart = parseSafeDate(student.startDate);

      if (isNaN(currentStart.getTime()) || isNaN(end.getTime()) || currentStart > end) {
        return slots;
      }

      let i = 1;
      let iterations = 0;
      const maxIterations = 150;

      while (currentStart < end && iterations < maxIterations) {
        iterations++;
        const currentEnd = addDays(currentStart, step - 1);
        const slotEnd = currentEnd > end ? end : currentEnd;
        
        let dateRangeStr = '';
        try {
          dateRangeStr = `${format(currentStart, 'MMM dd, yyyy')} - ${format(slotEnd, 'MMM dd, yyyy')}`;
        } catch (fmtErr) {
          dateRangeStr = `${currentStart.toLocaleDateString()} - ${slotEnd.toLocaleDateString()}`;
        }
        
        const task = stdData.reports?.taskLogs?.find(t => Number(t.reportNumber) === i);
        const review = stdData.reports?.reviews?.find(r => Number(r.reportNumber) === i);
        slots.push({ number: i, dateRange: dateRangeStr, task, review });

        const nextStart = addDays(currentStart, step);
        if (nextStart.getTime() <= currentStart.getTime() || isNaN(nextStart.getTime())) {
          break;
        }
        currentStart = nextStart;
        i++;
      }
    } catch (err) {
      console.error(err);
    }
    return slots;
  };

  const handleOpenEvalModal = (student: StudentJoinedData, evalRecord: any) => {
    setSelectedStudent(student);
    setEvalRecordToEvaluate(evalRecord);
    setEvalStatus('Approved');
    setEvalMarks('');
    setEvalFeedback('');
    setShowEvalModal(true);
  };

  const handleEvalSubmit = async () => {
    if (!selectedStudent || !evalRecordToEvaluate) return;
    setIsEvaluating(true);
    try {
      const res = await authFetch('/api/faculty/evaluate-final-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentId: selectedStudent.student.studentId || selectedStudent.student.id,
          evaluationId: evalRecordToEvaluate.evaluationId,
          status: evalStatus,
          marks: evalMarks,
          feedback: evalFeedback
        })
      });
      const result = await res.json();
      if (result.success) {
        alert("Final report evaluated successfully!");
        setShowEvalModal(false);
        setSelectedStudent(null);
        setEvalRecordToEvaluate(null);
        fetchAssignedStudents();
      } else {
        alert(result.message || "Failed to submit evaluation.");
      }
    } catch (err) {
      console.error(err);
      alert("Error submitting evaluation.");
    } finally {
      setIsEvaluating(false);
    }
  };

  // Direct Field Edits
  const [editingField, setEditingField] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [availableSpecialisations, setAvailableSpecialisations] = useState<string[]>([]);

  const fetchAssignedStudents = async () => {
    try {
      setIsLoading(true);
      const res = await authFetch('/api/faculty/students');
      const result = await res.json();
      if (result.success && result.data) {
        setAssignedStudents(result.data);
      }
    } catch (err) {
      console.error('Failed to load faculty students:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchAssignedStudents();
    fetch('/api/auth/specialisations')
      .then(r => r.json())
      .then(res => {
        if (res.success && Array.isArray(res.data)) {
          setAvailableSpecialisations(res.data.map((s: any) => s.name));
        }
      });
  }, []);

  const handleOpenVerify = (student: StudentJoinedData) => {
    setSelectedStudent(student);
    setVerifyStatus('Approved');
    setRejectedFields([]);
    setRejectionComments('');
    setShowVerifyModal(true);
  };

  const handleOpenSignOff = (student: StudentJoinedData) => {
    setSelectedStudent(student);
    setTimeout(() => {
      const element = document.getElementById('final-reports-section');
      if (element) {
        element.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 150);
  };

  const handleFieldCheckbox = (field: string) => {
    if (rejectedFields.includes(field)) {
      setRejectedFields(rejectedFields.filter(f => f !== field));
    } else {
      setRejectedFields([...rejectedFields, field]);
    }
  };

  const handleVerifySubmit = async () => {
    if (!selectedStudent) return;
    if (verifyStatus === 'Rejected' && rejectedFields.length === 0) {
      alert("Please check at least one field to reject.");
      return;
    }
    if (verifyStatus === 'Rejected' && !rejectionComments.trim()) {
      alert("Please write a rejection comment/feedback.");
      return;
    }

    setIsVerifying(true);
    try {
      const res = await authFetch('/api/faculty/verify', {
        method: 'POST',
        body: JSON.stringify({
          studentId: selectedStudent.student.studentId,
          status: verifyStatus,
          rejectedFields: verifyStatus === 'Rejected' ? rejectedFields : [],
          rejectionComments: verifyStatus === 'Rejected' ? rejectionComments : ''
        })
      });
      const result = await res.json();
      if (result.success) {
        alert(`Successfully ${verifyStatus.toLowerCase()}d student registration.`);
        setShowVerifyModal(false);
        setSelectedStudent(null);
        fetchAssignedStudents();
      } else {
        alert(result.message || "Failed to submit verification.");
      }
    } catch (err) {
      console.error(err);
      alert("Error submitting verification.");
    } finally {
      setIsVerifying(false);
    }
  };

  const startDirectEdit = (fieldName: string, currentVal: string) => {
    setEditingField(fieldName);
    setEditValue(currentVal || '');
  };

  const handleDirectEditSave = async (studentId: string) => {
    if (!editingField) return;
    setIsEditing(true);
    try {
      const res = await authFetch('/api/faculty/edit-student-field', {
        method: 'POST',
        body: JSON.stringify({
          studentId,
          fieldName: editingField,
          newValue: editValue
        })
      });
      const result = await res.json();
      if (result.success) {
        alert("Field successfully corrected!");
        setEditingField(null);
        // Refresh selected student modal details
        const updated = assignedStudents.find(s => s.student.studentId === studentId);
        if (updated) {
          const freshData = { ...updated };
          (freshData.student as any)[editingField] = editValue;
          setSelectedStudent(freshData);
        }
        fetchAssignedStudents();
      } else {
        alert(result.message || "Failed to update field.");
      }
    } catch (err) {
      console.error(err);
      alert("Error updating field.");
    } finally {
      setIsEditing(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center p-20 space-y-4">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-[#B21B1C]" />
        <p className="text-sm font-semibold text-gray-500">Loading student directory...</p>
      </div>
    );
  }

  // Count stats
  const total = assignedStudents.length;
  const approved = assignedStudents.filter(s => s.student.registrationStatus === 'Approved').length;
  const reviewPending = assignedStudents.filter(s => s.student.registrationStatus === 'Review_Pending' || s.student.registrationStatus === 'Pending').length;
  const rejected = assignedStudents.filter(s => s.student.registrationStatus === 'Rejected').length;

  const signOffPending = assignedStudents.filter(s => s.student.finalSignOff === 'pending').length;
  const signOffCompleted = assignedStudents.filter(s => s.student.finalSignOff === 'completed').length;
  const campusPlacement = assignedStudents.filter(s => s.student.sourceOfInternship === 'Campus Placement').length;
  const selfSourced = assignedStudents.filter(s => s.student.sourceOfInternship === 'Self Sourced').length;

  return (
    <div className="w-full relative p-4 sm:p-10 lg:p-12 bg-white">
      
      {/* Faculty Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end mb-8 border-b border-gray-200 pb-6 gap-4">
        <div>
          <h2 className="text-2xl font-black text-gray-900 border-l-4 border-[#B21B1C] pl-3">Faculty Dashboard</h2>
          <p className="text-sm font-semibold text-gray-500 mt-1 ml-4">Review and verify student registrations</p>
        </div>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-6 mb-6">
        <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 text-center">
          <div className="text-xs uppercase font-bold text-gray-400">Total Students</div>
          <div className="text-3xl font-black text-gray-900 mt-1">{total}</div>
        </div>
        <div className="bg-yellow-50 border border-yellow-100 rounded-xl p-4 text-center">
          <div className="text-xs uppercase font-bold text-yellow-700/70">Awaiting Review</div>
          <div className="text-3xl font-black text-yellow-700 mt-1">{reviewPending}</div>
        </div>
        <div className="bg-green-50 border border-green-100 rounded-xl p-4 text-center">
          <div className="text-xs uppercase font-bold text-green-700/70">Approved</div>
          <div className="text-3xl font-black text-green-700 mt-1">{approved}</div>
        </div>
        <div className="bg-red-50 border border-red-100 rounded-xl p-4 text-center">
          <div className="text-xs uppercase font-bold text-red-700/70">Rejected</div>
          <div className="text-3xl font-black text-red-700 mt-1">{rejected}</div>
        </div>
      </div>

      {/* Faculty Sign-off Stats Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mb-8">
        <div className="bg-red-50/50 border border-red-100 rounded-xl p-4 flex justify-between items-center">
          <div>
            <div className="text-xs uppercase font-bold text-red-700/70">Pending Faculty Sign-offs</div>
            <div className="text-2xl font-black text-red-700 mt-1">{signOffPending}</div>
          </div>
          <span className="text-2xl">⏳</span>
        </div>
        <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-4 flex justify-between items-center">
          <div>
            <div className="text-xs uppercase font-bold text-emerald-700/70">Completed Faculty Sign-offs</div>
            <div className="text-2xl font-black text-emerald-800 mt-1">{signOffCompleted}</div>
          </div>
          <span className="text-2xl">✅</span>
        </div>
        <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 flex justify-between items-center">
          <div>
            <div className="text-xs uppercase font-bold text-blue-700/70">Campus Placement</div>
            <div className="text-2xl font-black text-blue-700 mt-1">{campusPlacement}</div>
          </div>
          <span className="text-2xl">🏢</span>
        </div>
        <div className="bg-purple-50 border border-purple-100 rounded-xl p-4 flex justify-between items-center">
          <div>
            <div className="text-xs uppercase font-bold text-purple-700/70">Self Sourced</div>
            <div className="text-2xl font-black text-purple-700 mt-1">{selfSourced}</div>
          </div>
          <span className="text-2xl">🎯</span>
        </div>
      </div>

      {/* Activity Log Moved Up */}
      <div className="mb-8">
        <MyActivityLog />
      </div>

      {/* Filter and Search controls */}
      <div className="flex flex-col sm:flex-row justify-between items-center bg-gray-50 border border-gray-200 p-4 rounded-xl mb-6 gap-4">
        <div>
          <span className="text-xs font-bold text-gray-700 uppercase tracking-wider block mb-1.5">Filter by Faculty Sign-off Status</span>
          <div className="flex gap-2">
            {(['All', 'Pending', 'Completed'] as const).map((status) => (
              <button
                key={status}
                onClick={() => setSignOffFilter(status)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  signOffFilter === status
                    ? 'bg-[#B21B1C] text-white shadow-sm'
                    : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-100'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className="text-xs font-bold text-gray-700 uppercase tracking-wider block mb-1.5">Filter by Source</span>
          <div className="flex gap-2">
            {(['All', 'Campus Placement', 'Self Sourced'] as const).map((source) => (
              <button
                key={source}
                onClick={() => setSourceFilter(source)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  sourceFilter === source
                    ? 'bg-[#B21B1C] text-white shadow-sm'
                    : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-100'
                }`}
              >
                {source}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Students list */}
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200 text-xs font-bold text-gray-400 uppercase tracking-wider">
                <th className="py-4 px-6">Roll Number</th>
                <th className="py-4 px-6">Student Name</th>
                <th className="py-4 px-6">Company Name</th>
                <th className="py-4 px-6">Specialisation</th>
                <th className="py-4 px-6">Status</th>
                <th className="py-4 px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-sm text-gray-700">
              {(() => {
                const filtered = assignedStudents.filter(s => {
                  if (signOffFilter === 'Pending') return s.student.finalSignOff === 'pending';
                  if (signOffFilter === 'Completed') return s.student.finalSignOff === 'completed';
                  return true;
                })
                .filter(s => {
                  if (sourceFilter === 'Campus Placement') return s.student.sourceOfInternship === 'Campus Placement';
                  if (sourceFilter === 'Self Sourced') return s.student.sourceOfInternship === 'Self Sourced';
                  return true;
                });

                if (filtered.length === 0) {
                  return (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-gray-400 italic">No students allocated to you matching the filter.</td>
                    </tr>
                  );
                }

                return filtered.map((s) => {
                  const slots = generateReportSlotsForStudent(s);
                  const totalReports = slots.length;
                  const completedReports = s.reports?.taskLogs?.length || 0;
                  let progressPercent = 0;
                  if (s.student.sourceOfInternship === 'Self Sourced') {
                    if (s.reports?.finalEvaluations && s.reports.finalEvaluations.length > 0) {
                      progressPercent = 100;
                    } else {
                      const start = parseSafeDate(s.student.startDate).getTime();
                      const end = parseSafeDate(s.student.endDate).getTime();
                      const now = Date.now();
                      if (isNaN(start) || isNaN(end) || start >= end) {
                        progressPercent = 0;
                      } else if (now >= end) {
                        progressPercent = 100;
                      } else if (now <= start) {
                        progressPercent = 0;
                      } else {
                        progressPercent = Math.round(((now - start) / (end - start)) * 100);
                      }
                    }
                  } else {
                    progressPercent = totalReports > 0 ? Math.round((completedReports / totalReports) * 100) : 0;
                  }
                  return (
                    <tr key={s.student.studentId} className="hover:bg-gray-50/50 transition-colors">
                      <td className="py-4 px-6 font-bold text-gray-900">{s.student.rollNo}</td>
                      <td className="py-4 px-6 font-bold">{s.student.name}</td>
                      <td className="py-4 px-6 font-semibold">{s.student.company}</td>
                      <td className="py-4 px-6 text-xs font-bold text-gray-500">{s.student.specialisation}</td>
                      <td className="py-4 px-6">
                        <div className="flex flex-col gap-1 items-start">
                          {s.student.registrationStatus === 'Approved' && (
                            <span className="px-2 py-0.5 bg-green-50 text-green-700 border border-green-200 rounded text-[10px] font-bold uppercase">Approved</span>
                          )}
                          {s.student.registrationStatus === 'Rejected' && (
                            <span className="px-2 py-0.5 bg-red-50 text-red-700 border border-red-200 rounded text-[10px] font-bold uppercase">Rejected</span>
                          )}
                          {(s.student.registrationStatus === 'Pending' || s.student.registrationStatus === 'Review_Pending') && (
                            <span className="px-2 py-0.5 bg-yellow-50 text-yellow-700 border border-yellow-200 rounded text-[10px] font-bold uppercase">Pending Review</span>
                          )}
                          
                          {s.student.finalSignOff === 'completed' ? (
                            <span className="px-2 py-0.5 bg-green-50 text-green-700 border border-green-200 rounded text-[10px] font-bold uppercase">Faculty Sign-off: Completed</span>
                          ) : (
                            <span className="px-2 py-0.5 bg-red-50 text-red-700 border border-red-200 rounded text-[10px] font-bold uppercase">Faculty Sign-off: Pending</span>
                          )}

                          {s.student.finalSignOff !== 'completed' && progressPercent === 100 && (
                            <span className="px-2 py-0.5 bg-blue-50 text-blue-700 border border-blue-200 rounded text-[10px] font-bold uppercase">100% Completed</span>
                          )}
                        </div>
                      </td>
                      <td className="py-4 px-6 text-right space-x-2">
                        <Button variant="secondary" className="px-3 py-1.5 text-xs font-bold" onClick={() => setSelectedStudent(s)}>
                          View Details
                        </Button>
                        {s.student.registrationStatus === 'Approved' && s.student.finalSignOff !== 'completed' && (
                          s.reports?.finalEvaluations && s.reports.finalEvaluations.length > 0 ? (
                            <Button className="px-3 py-1.5 text-xs font-bold bg-green-600 hover:bg-green-700 text-white animate-pulse" onClick={() => handleOpenSignOff(s)}>
                              Sign Off
                            </Button>
                          ) : progressPercent === 100 ? (
                            <Button disabled className="px-3 py-1.5 text-xs font-bold bg-gray-200 text-gray-400 cursor-not-allowed" onClick={() => {}}>
                              Internship report submission pending
                            </Button>
                          ) : null
                        )}
                        <Button className="px-3 py-1.5 text-xs font-bold" onClick={() => handleOpenVerify(s)}>
                          Verify
                        </Button>
                      </td>
                    </tr>
                  );
                });
              })()}
            </tbody>
          </table>
        </div>
      </div>

      {/* Selected Student Details Modal */}
      {selectedStudent && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white max-w-4xl w-full border border-gray-200 shadow-2xl rounded-2xl overflow-hidden animate-in fade-in zoom-in duration-150 flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 bg-gray-50 border-b border-gray-200 flex justify-between items-center shrink-0">
              <h3 className="text-base font-black text-gray-900 uppercase">Student Comprehensive Dossier</h3>
              <button onClick={() => { setSelectedStudent(null); setEditingField(null); }} className="text-gray-400 hover:text-gray-600 text-xl font-bold">×</button>
            </div>
            
            <div className="p-6 overflow-y-auto space-y-8 flex-1">
              
              {/* Profile Details & Field Edits */}
              <div className="space-y-4">
                <h4 className="text-xs uppercase font-bold text-[#B21B1C] tracking-wider border-b border-gray-100 pb-2">Academic & Internship Details</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                  {[
                    { label: 'Source of Internship', key: 'sourceOfInternship', value: selectedStudent.student.sourceOfInternship || 'N/A' },
                    ...(selectedStudent.student.sourceOfInternship === 'Self Sourced' ? [{ label: 'Self Declaration', key: 'selfDeclaration', value: selectedStudent.student.selfDeclaration ? 'Accepted by Student' : 'Not Provided' }] : []),
                    { label: 'Student Name', key: 'name', value: selectedStudent.student.name },
                    { label: 'Roll Number', key: 'rollNo', value: selectedStudent.student.rollNo },
                    { label: 'Mobile Number', key: 'mobile', value: selectedStudent.student.mobile },
                    { label: 'Program', key: 'program', value: selectedStudent.student.program, isSelect: true, options: ['BBA', 'MBA'] },
                    { label: 'Admission Year', key: 'admissionYear', value: selectedStudent.student.admissionYear },
                    { label: 'Section', key: 'section', value: selectedStudent.student.section },
                    { label: 'Specialisation', key: 'specialisation', value: selectedStudent.student.specialisation, isSelect: true, options: availableSpecialisations },
                    { label: 'Company', key: 'company', value: selectedStudent.student.company },
                    { label: 'Designation', key: 'designation', value: selectedStudent.student.designation },
                    { label: 'Joining Date', key: 'startDate', value: selectedStudent.student.startDate, isDate: true },
                    { label: 'Completion Date', key: 'endDate', value: selectedStudent.student.endDate, isDate: true },
                    { label: 'Frequency', key: 'reportingFrequency', value: selectedStudent.student.sourceOfInternship === 'Self Sourced' ? 'Not Applicable/Relevant' : 'Bi-Weekly', isSelect: selectedStudent.student.sourceOfInternship !== 'Self Sourced', options: ['Bi-Weekly'] },
                    { label: 'Assigned Faculty', key: 'assignedFacultyName', value: selectedStudent.student.assignedFacultyName ? `${selectedStudent.student.assignedFacultyName} (${selectedStudent.student.assignedFacultyEmail})` : 'Pending Assignment', readOnly: true }
                  ].map((field: any) => (
                    <div key={field.key} className="flex justify-between items-center py-2 border-b border-gray-50">
                      <div className="w-1/3 text-xs font-bold text-gray-400 uppercase">{field.label}</div>
                      <div className="w-2/3 flex items-center justify-between gap-4 font-semibold text-gray-800">
                        {editingField === field.key ? (
                          <div className="flex items-center gap-2 w-full">
                            {field.isSelect ? (
                              <select
                                className="w-full bg-white border border-gray-300 rounded px-2 py-1 text-xs outline-none"
                                value={editValue}
                                onChange={e => setEditValue(e.target.value)}
                              >
                                {field.options?.map(o => <option key={o} value={o}>{o}</option>)}
                              </select>
                            ) : (
                              <input
                                className="w-full bg-white border border-gray-300 rounded px-2 py-1 text-xs outline-none"
                                type={field.isDate ? 'date' : 'text'}
                                value={editValue}
                                onChange={e => setEditValue(e.target.value)}
                              />
                            )}
                            <button onClick={() => handleDirectEditSave(selectedStudent.student.studentId)} disabled={isEditing} className="text-xs px-2.5 py-1 bg-green-600 text-white rounded font-bold hover:bg-green-700">Save</button>
                            <button onClick={() => setEditingField(null)} className="text-xs px-2.5 py-1 bg-gray-200 text-gray-700 rounded font-bold hover:bg-gray-300">Cancel</button>
                          </div>
                        ) : (
                          <>
                            <span className="truncate">{field.value || 'N/A'}</span>
                            {!field.readOnly && <button onClick={() => startDirectEdit(field.key, field.value)} className="text-xs text-[#B21B1C] hover:underline">Edit</button>}
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                  <div className="flex justify-between items-center py-2 border-b border-gray-50 col-span-1 md:col-span-2">
                    <div className="w-1/3 text-xs font-bold text-gray-400 uppercase">Offer Letter Link</div>
                    <div className="w-2/3 flex items-center justify-between gap-4 font-semibold text-[#B21B1C]">
                      {selectedStudent.student.offerLetterUrl ? (
                        <a href={selectedStudent.student.offerLetterUrl} target="_blank" rel="noopener noreferrer" className="hover:underline truncate">{selectedStudent.student.offerLetterUrl}</a>
                      ) : 'N/A'}
                    </div>
                  </div>
                </div>
              </div>

              {/* HR & Manager details */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="space-y-2">
                  <h4 className="text-xs uppercase font-bold text-[#B21B1C] tracking-wider border-b border-gray-100 pb-2">HR Representative Details</h4>
                  {selectedStudent.student.sourceOfInternship === 'Campus Placement' ? (
                    <div className="text-sm text-gray-400 italic mt-2">Not Applicable/Relevant</div>
                  ) : selectedStudent.hr ? (
                    <div className="space-y-1 text-sm text-gray-700">
                      <div>Name: <span className="font-semibold text-gray-900">{selectedStudent.hr.hrName}</span></div>
                      <div>Email: <span className="font-semibold text-gray-900">{selectedStudent.hr.hrEmail}</span></div>
                      <div>Phone: <span className="font-semibold text-gray-900">{selectedStudent.hr.hrPhone}</span></div>
                    </div>
                  ) : <div className="text-sm text-gray-400 italic">No HR details captured.</div>}
                </div>

                <div className="space-y-2">
                  <h4 className="text-xs uppercase font-bold text-[#B21B1C] tracking-wider border-b border-gray-100 pb-2">Manager Details</h4>
                  {selectedStudent.manager ? (
                    <div className="space-y-1 text-sm text-gray-700">
                      <div>Name: <span className="font-semibold text-gray-900">{selectedStudent.manager.managerName}</span></div>
                      <div>Designation: <span className="font-semibold text-gray-900">{selectedStudent.manager.managerDesignation}</span></div>
                      <div>Email: <span className="font-semibold text-gray-900">{selectedStudent.manager.managerEmail}</span></div>
                      <div>Phone: <span className="font-semibold text-gray-900">{selectedStudent.manager.managerPhone}</span></div>
                    </div>
                  ) : <div className="text-sm text-gray-400 italic">No manager details configured yet.</div>}
                </div>
              </div>

              {/* Submitted Logs / Reviews */}
              {selectedStudent.student.sourceOfInternship !== 'Self Sourced' && (
                <div className="space-y-4 pt-4 border-t border-gray-100">
                  <h4 className="text-xs uppercase font-bold text-[#B21B1C] tracking-wider border-b border-gray-100 pb-2">Submitted Reports Evaluations</h4>
                  {(!selectedStudent.reports?.taskLogs || selectedStudent.reports.taskLogs.length === 0) ? (
                    <p className="text-xs text-gray-400 italic">No progress evaluations logged for this student.</p>
                  ) : (
                    <div className="space-y-6">
                      {selectedStudent.reports.taskLogs.map((log) => {
                        const review = selectedStudent.reports?.reviews?.find(r => r.reportNumber === log.reportNumber);
                        return (
                          <div key={log.logId} className="p-4 bg-gray-50 border border-gray-100 rounded-xl space-y-3">
                            <div className="flex justify-between items-center flex-wrap gap-2">
                              <span className="text-xs font-bold text-[#B21B1C] uppercase tracking-wide">Report Cycle #{log.reportNumber} ({log.dateRange})</span>
                              <span className="text-[10px] text-gray-400 font-bold uppercase">Submitted At {log.submittedAt}</span>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm leading-relaxed">
                              <div>
                                <div className="text-[10px] font-bold text-gray-400 uppercase">Core Task details</div>
                                <p className="text-gray-700 mt-1">{log.taskDetails}</p>
                              </div>
                              <div>
                                <div className="text-[10px] font-bold text-gray-400 uppercase">Manager review details</div>
                                <p className="text-gray-700 mt-1">{review?.reviewDetails || 'N/A'}</p>
                                {review && (review.q1OverallPerformance || review.q2LikelyToHire) && (
                                  <div className="mt-2 text-xs font-bold text-[#B21B1C] flex gap-4">
                                    <span>★ Performance: {review.q1OverallPerformance}/5</span>
                                    <span>★ Hire Likelihood: {review.q2LikelyToHire}/5</span>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Final Internship Report Evaluation */}
              <div id="final-reports-section" className="space-y-4 pt-4 border-t border-gray-100">
                <h4 className="text-xs uppercase font-bold text-[#B21B1C] tracking-wider border-b border-gray-100 pb-2">Final Internship Reports</h4>
                {(!selectedStudent.reports?.finalEvaluations || selectedStudent.reports.finalEvaluations.length === 0) ? (
                  <p className="text-xs text-gray-400 italic">No final report submitted by the student yet.</p>
                ) : (() => {
                  const approvedIdx = selectedStudent.reports.finalEvaluations.findIndex((e: any) => e.status === 'Approved' || e.status === 'completed');
                  const featuredIdx = approvedIdx !== -1 ? approvedIdx : selectedStudent.reports.finalEvaluations.length - 1;
                  const featuredRecord = selectedStudent.reports.finalEvaluations[featuredIdx];
                  const olderRecords = selectedStudent.reports.finalEvaluations.filter((_: any, idx: number) => idx !== featuredIdx);

                  return (
                    <div className="space-y-4">
                      {/* Active/Approved Submission for Faculty */}
                      <div className="space-y-2">
                        <div className="font-semibold text-xs text-gray-400 uppercase tracking-wider">
                          {approvedIdx !== -1 ? "Approved Submission" : "Latest Submission (Active)"}
                        </div>
                        <div className="p-4 bg-gray-50 border border-gray-200 rounded-lg flex flex-col justify-between items-start gap-4">
                          <div className="w-full flex justify-between items-start flex-col sm:flex-row gap-3">
                            <div>
                              <div className="font-semibold text-sm text-gray-900">
                                Attempt {featuredRecord.attemptNumber}
                                <span className={`ml-2 text-[10px] px-2 py-0.5 rounded uppercase font-bold tracking-wider ${
                                  featuredRecord.status === 'Approved' || featuredRecord.status === 'completed'
                                    ? 'bg-green-100 text-green-800 border border-green-200'
                                    : featuredRecord.status === 'Rejected'
                                      ? 'bg-red-100 text-red-800 border border-red-200'
                                      : 'bg-yellow-100 text-yellow-800 border border-yellow-200'
                                }`}>
                                  {featuredRecord.status}
                                </span>
                              </div>
                              <div className="text-xs text-gray-500 mt-1">Submitted on: {featuredRecord.submittedAt}</div>
                            </div>
                            <a href={featuredRecord.fileUrl} target="_blank" rel="noreferrer" className="text-sm font-semibold flex items-center gap-1 px-4 py-2 bg-white border border-gray-200 shadow-sm rounded-lg hover:bg-gray-50 transition-colors text-[#B21B1C]">
                              View Report PDF
                              <svg className="w-4 h-4 text-[#B21B1C]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"></path>
                              </svg>
                            </a>
                          </div>
                          {featuredRecord.feedback && (
                            <div className="text-sm text-gray-700 bg-white p-3 w-full rounded border border-gray-100 shadow-sm">
                              <span className="font-bold block text-xs text-gray-500 mb-1 uppercase tracking-wider">Faculty Feedback</span>
                              {featuredRecord.feedback}
                            </div>
                          )}
                          {featuredRecord.marks && (
                            <div className="text-sm text-gray-700 bg-white inline-block px-3 py-1.5 rounded border border-gray-100 shadow-sm">
                              <span className="font-bold text-gray-500 uppercase tracking-wider text-xs mr-2">Marks Awarded</span>
                              <span className="font-black text-[#B21B1C]">{featuredRecord.marks} / 100</span>
                            </div>
                          )}
                          {featuredRecord.status === 'Pending' && (
                            <div className="mt-2 flex justify-end w-full">
                              <Button className="px-4 py-2 text-xs font-bold bg-green-600 hover:bg-green-700 text-white animate-pulse" onClick={() => handleOpenEvalModal(selectedStudent, featuredRecord)}>
                                Evaluate Report
                              </Button>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Older submissions inside collapsible details */}
                      {olderRecords.length > 0 && (
                        <details className="group border border-gray-200 rounded-lg bg-white overflow-hidden mt-4">
                          <summary className="flex justify-between items-center p-4 font-bold text-xs uppercase text-gray-500 cursor-pointer hover:bg-gray-50 select-none">
                            <span>Previous Submissions ({olderRecords.length})</span>
                            <span className="transition group-open:rotate-180">
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" /></svg>
                            </span>
                          </summary>
                          <div className="p-4 border-t border-gray-200 bg-gray-50/50 space-y-4">
                            {olderRecords.map((evalRecord: any, oIdx: number) => (
                              <div key={oIdx} className="p-4 bg-white border border-gray-100 rounded-lg flex flex-col justify-between items-start gap-4 shadow-sm">
                                <div className="w-full flex justify-between items-start flex-col sm:flex-row gap-3">
                                  <div>
                                    <div className="font-semibold text-sm text-gray-900">
                                      Attempt {evalRecord.attemptNumber}
                                      <span className={`ml-2 text-[10px] px-2 py-0.5 rounded uppercase font-bold tracking-wider ${
                                        evalRecord.status === 'Approved' || evalRecord.status === 'completed'
                                          ? 'bg-green-100 text-green-800 border border-green-200'
                                          : evalRecord.status === 'Rejected'
                                            ? 'bg-red-100 text-red-800 border border-red-200'
                                            : 'bg-yellow-100 text-yellow-800 border border-yellow-200'
                                      }`}>
                                        {evalRecord.status}
                                      </span>
                                      <span className="ml-2 text-[10px] px-2 py-0.5 rounded uppercase font-bold tracking-wider bg-gray-100 text-gray-400 border border-gray-200">
                                        Inactive
                                      </span>
                                    </div>
                                    <div className="text-xs text-gray-500 mt-1">Submitted on: {evalRecord.submittedAt}</div>
                                  </div>
                                  <a href={evalRecord.fileUrl} target="_blank" rel="noreferrer" className="text-sm font-semibold flex items-center gap-1 px-4 py-2 bg-white border border-gray-200 shadow-sm rounded-lg hover:bg-gray-50 transition-colors text-gray-500">
                                    View Report PDF
                                    <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"></path></svg>
                                  </a>
                                </div>
                                {evalRecord.feedback && (
                                  <div className="text-sm text-gray-700 bg-gray-50 p-3 w-full rounded border border-gray-100 shadow-sm">
                                    <span className="font-bold block text-xs text-gray-500 mb-1 uppercase tracking-wider">Faculty Feedback</span>
                                    {evalRecord.feedback}
                                  </div>
                                )}
                                {evalRecord.marks && (
                                  <div className="text-sm text-gray-700 bg-gray-50 inline-block px-3 py-1.5 rounded border border-gray-100 shadow-sm">
                                    <span className="font-bold text-gray-500 uppercase tracking-wider text-xs mr-2">Marks Awarded</span>
                                    <span className="font-black text-gray-600">{evalRecord.marks} / 100</span>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </details>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>
            
            <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-3 shrink-0">
              <Button variant="secondary" onClick={() => { setSelectedStudent(null); setEditingField(null); }}>
                Close Dossier
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Verify Modal Form (Approve / Reject) */}
      {showVerifyModal && selectedStudent && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white max-w-lg w-full max-h-[90vh] overflow-y-auto border border-gray-200 shadow-2xl rounded-2xl p-6 sm:p-8 animate-in fade-in zoom-in duration-150">
            <h3 className="text-lg font-black text-gray-900 uppercase mb-2">Verify Internship Registration</h3>
            <p className="text-xs font-bold text-gray-400 uppercase mb-6">Student: {selectedStudent.student.name} ({selectedStudent.student.rollNo})</p>

            <div className="space-y-6">
              <div>
                <label className="text-sm font-bold text-gray-800 block mb-2">Action / Status</label>
                <div className="flex gap-4">
                  <button 
                    onClick={() => setVerifyStatus('Approved')} 
                    className={`flex-1 py-3 border font-bold text-sm rounded-lg transition-all ${verifyStatus === 'Approved' ? 'bg-green-50 border-green-600 text-green-700' : 'bg-white border-gray-200 text-gray-600'}`}
                  >
                    ✓ Approve Profile
                  </button>
                  <button 
                    onClick={() => setVerifyStatus('Rejected')} 
                    className={`flex-1 py-3 border font-bold text-sm rounded-lg transition-all ${verifyStatus === 'Rejected' ? 'bg-red-50 border-red-600 text-red-700' : 'bg-white border-gray-200 text-gray-600'}`}
                  >
                    ✗ Flag (Reject) Details
                  </button>
                </div>
              </div>

              {verifyStatus === 'Rejected' && (
                <div className="space-y-4 animate-in fade-in duration-150">
                  <label className="text-sm font-bold text-gray-800 block">Flag Invalid Fields</label>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    {[
                      { label: 'Student Name', key: 'name' },
                      { label: 'Roll Number', key: 'rollNo' },
                      { label: 'Mobile Number', key: 'mobile' },
                      { label: 'Program', key: 'program' },
                      { label: 'Admission Year', key: 'admissionYear' },
                      { label: 'Section', key: 'section' },
                      { label: 'Specialisation', key: 'specialisation' },
                      { label: 'Company Name', key: 'company' },
                      { label: 'Designation', key: 'designation' },
                      { label: 'Offer Letter link', key: 'offerLetterUrl' },
                      { label: 'Start Date', key: 'startDate' },
                      { label: 'End Date', key: 'endDate' },
                      ...(selectedStudent?.student.sourceOfInternship !== 'Self Sourced' ? [
                        { label: 'Frequency', key: 'frequency' }
                      ] : []),
                      { label: 'Manager Name', key: 'managerName' },
                      { label: 'Manager Designation', key: 'managerDesignation' },
                      { label: 'Manager Email', key: 'managerEmail' },
                      { label: 'Manager Phone', key: 'managerPhone' },
                      ...(selectedStudent?.student.sourceOfInternship === 'Self Sourced' ? [
                        { label: 'Self Declaration', key: 'selfDeclaration' }
                      ] : [])
                    ].map((item) => (
                      <label key={item.key} className="flex items-center gap-2 p-2 bg-gray-50 border border-gray-200 rounded cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={rejectedFields.includes(item.key)}
                          onChange={() => handleFieldCheckbox(item.key)}
                        />
                        <span className="font-semibold text-gray-700">{item.label}</span>
                      </label>
                    ))}
                  </div>

                  <div>
                    <label className="text-sm font-bold text-gray-800 block mb-2">Rejection Comment / Action Steps</label>
                    <textarea
                      className="w-full bg-white border border-gray-300 rounded-lg p-3 text-sm h-24 outline-none focus:border-[#B21B1C] focus:ring-1 focus:ring-[#B21B1C] resize-none"
                      placeholder="e.g. Please upload your formal offer letter; link to Google drive is private."
                      value={rejectionComments}
                      onChange={e => setRejectionComments(e.target.value)}
                    />
                  </div>
                </div>
              )}

              <div className="flex gap-4 pt-4 border-t border-gray-100">
                <Button variant="secondary" className="flex-1" onClick={() => setShowVerifyModal(false)}>Cancel</Button>
                <Button className="flex-1" onClick={handleVerifySubmit} isLoading={isVerifying}>
                  Submit Verification
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Faculty Final Evaluation Modal */}
      {showEvalModal && selectedStudent && evalRecordToEvaluate && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-in fade-in zoom-in duration-150">
          <div className="bg-white max-w-lg w-full max-h-[90vh] overflow-y-auto border border-gray-200 shadow-2xl rounded-2xl p-6 sm:p-8">
            <h3 className="text-lg font-black text-gray-900 uppercase mb-2">Evaluate Final Report</h3>
            <p className="text-xs font-bold text-gray-400 uppercase mb-6">Student: {selectedStudent.student.name} ({selectedStudent.student.rollNo})</p>

            <div className="space-y-4">
              <div>
                <label className="text-xs font-bold text-gray-700 uppercase tracking-wider block mb-2">Evaluation Status</label>
                <div className="flex gap-4">
                  <button 
                    onClick={() => setEvalStatus('Approved')} 
                    className={`flex-1 py-3 border font-bold text-sm rounded-lg transition-all ${evalStatus === 'Approved' ? 'bg-green-50 border-green-600 text-green-700' : 'bg-white border-gray-200 text-gray-600'}`}
                  >
                    ✓ Approve
                  </button>
                  <button 
                    onClick={() => setEvalStatus('Rejected')} 
                    className={`flex-1 py-3 border font-bold text-sm rounded-lg transition-all ${evalStatus === 'Rejected' ? 'bg-red-50 border-red-600 text-red-700' : 'bg-white border-gray-200 text-gray-600'}`}
                  >
                    ✗ Reject
                  </button>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-gray-700 uppercase tracking-wider block mb-2">Marks Awarded (Out of 100)</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  className="w-full bg-white border border-gray-200 rounded-lg p-3 text-sm outline-none focus:border-[#B21B1C] focus:ring-1 focus:ring-[#B21B1C]"
                  placeholder="e.g. 85"
                  value={evalMarks}
                  onChange={e => setEvalMarks(e.target.value)}
                  required={evalStatus === 'Approved'}
                />
              </div>

              <div>
                <label className="text-xs font-bold text-gray-700 uppercase tracking-wider block mb-2">Faculty Feedback</label>
                <textarea
                  className="w-full bg-white border border-gray-200 rounded-lg p-3 text-sm h-24 outline-none focus:border-[#B21B1C] focus:ring-1 focus:ring-[#B21B1C] resize-none"
                  placeholder="Provide feedback on the final report..."
                  value={evalFeedback}
                  onChange={e => setEvalFeedback(e.target.value)}
                  required
                />
              </div>

              <div className="flex gap-4 pt-4 border-t border-gray-100">
                <Button variant="secondary" className="flex-1" onClick={() => setShowEvalModal(false)}>
                  Cancel
                </Button>
                <Button 
                  className="flex-1" 
                  onClick={handleEvalSubmit} 
                  isLoading={isEvaluating}
                >
                  Submit Evaluation
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// 3. MANAGER DASHBOARD VIEW
// ──────────────────────────────────────────────────────────────────────────────
function ManagerDashboard() {
  const { user } = useAuth();
  
  const [mappedStudents, setMappedStudents] = useState<StudentJoinedData[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  
  // Evaluation Modal
  const [selectedStudent, setSelectedStudent] = useState<StudentJoinedData | null>(null);
  const [selectedCycle, setSelectedCycle] = useState<number | null>(null);
  const [selectedDateRange, setSelectedDateRange] = useState('');
  const [showEvalModal, setShowEvalModal] = useState(false);
  const [isFinal, setIsFinal] = useState(false);

  // Form states
  const [taskText, setTaskText] = useState('');
  const [reviewText, setReviewText] = useState('');
  const [q1Rating, setQ1Rating] = useState(0);
  const [q2Rating, setQ2Rating] = useState(0);
  const [q3Improvement, setQ3Improvement] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const fetchMappedStudents = async () => {
    try {
      setIsLoading(true);
      const res = await authFetch('/api/manager/students');
      const result = await res.json();
      if (result.success && result.data) {
        setMappedStudents(result.data);
      }
    } catch (err) {
      console.error('Failed to load manager students:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchMappedStudents();
  }, []);

  const generateReportSlotsForStudent = (stdData: StudentJoinedData) => {
    const slots = [];
    try {
      const student = stdData?.student;
      if (!student) return slots;
      const step = student.reportingFrequency === 'Weekly' ? 7 : 14;
      const end = parseSafeDate(student.endDate);
      let currentStart = parseSafeDate(student.startDate);

      if (isNaN(currentStart.getTime()) || isNaN(end.getTime()) || currentStart > end) {
        return slots;
      }

      let i = 1;
      let iterations = 0;
      const maxIterations = 150;

      while (currentStart < end && iterations < maxIterations) {
        iterations++;
        const currentEnd = addDays(currentStart, step - 1);
        const slotEnd = currentEnd > end ? end : currentEnd;
        
        let dateRangeStr = '';
        try {
          dateRangeStr = `${format(currentStart, 'MMM dd, yyyy')} - ${format(slotEnd, 'MMM dd, yyyy')}`;
        } catch (fmtErr) {
          console.error("Date formatting error in generateReportSlotsForStudent:", fmtErr);
          dateRangeStr = `${currentStart.toLocaleDateString()} - ${slotEnd.toLocaleDateString()}`;
        }
        
        const task = stdData.reports?.taskLogs?.find(t => Number(t.reportNumber) === i);
        const review = stdData.reports?.reviews?.find(r => Number(r.reportNumber) === i);
        slots.push({ number: i, dateRange: dateRangeStr, task, review });

        const nextStart = addDays(currentStart, step);
        if (nextStart.getTime() <= currentStart.getTime() || isNaN(nextStart.getTime())) {
          console.warn("Date addition stalled or became invalid for student. Halting slot generation.");
          break;
        }
        currentStart = nextStart;
        i++;
      }
    } catch (err) {
      console.error("Critical error in generateReportSlotsForStudent:", err);
    }
    return slots;
  };

  const handleOpenEval = (std: StudentJoinedData, slotNum: number, dateRange: string, isFinalCycle: boolean) => {
    setSelectedStudent(std);
    setSelectedCycle(slotNum);
    setSelectedDateRange(dateRange);
    setIsFinal(isFinalCycle);
    
    // Clear form
    setTaskText('');
    setReviewText('');
    setQ1Rating(0);
    setQ2Rating(0);
    setQ3Improvement('');
    
    setShowEvalModal(true);
  };

  const handleEvalSubmit = async () => {
    if (!taskText.trim() || !reviewText.trim()) {
      alert("Please fill out both the Task Log and Review feedback fields.");
      return;
    }
    if (isFinal) {
      if (q1Rating === 0 || q2Rating === 0) {
        alert("Please provide star evaluations for the student final assessment.");
        return;
      }
    }

    setIsSaving(true);
    try {
      const res = await authFetch('/api/manager/report', {
        method: 'POST',
        body: JSON.stringify({
          studentId: selectedStudent?.student.studentId || selectedStudent?.student.id,
          reportNumber: selectedCycle,
          dateRange: selectedDateRange,
          task: taskText,
          performanceReview: reviewText,
          q1OverallPerformance: isFinal ? q1Rating : undefined,
          q2LikelyToHire: isFinal ? q2Rating : undefined,
          q3AreasOfImprovement: isFinal ? q3Improvement : undefined
        })
      });
      const result = await res.json();
      if (result.success) {
        alert(`Evaluation successfully submitted for cycle #${selectedCycle}.`);
        setShowEvalModal(false);
        setSelectedStudent(null);
        fetchMappedStudents();
      } else {
        alert(result.message || "Failed to submit evaluation.");
      }
    } catch (err) {
      console.error(err);
      alert("Error submitting evaluation.");
    } finally {
      setIsSaving(false);
    }
  };

  const renderStars = (rating: number, setRating: (r: number) => void) => {
    return (
      <div className="flex gap-2 mt-1">
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            onClick={() => setRating(star)}
            className={`text-2xl transition-colors focus:outline-none cursor-pointer ${star <= rating ? 'text-amber-500' : 'text-gray-200'}`}
          >
            ★
          </button>
        ))}
      </div>
    );
  };

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center p-20 space-y-4">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-[#B21B1C]" />
        <p className="text-sm font-semibold text-gray-500">Loading manager dashboard...</p>
      </div>
    );
  }

  return (
    <div className="w-full relative p-4 sm:p-10 lg:p-12 bg-white">
      
      {/* Manager Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end mb-8 border-b border-gray-200 pb-6 gap-4">
        <div>
          <h2 className="text-2xl font-black text-gray-900 border-l-4 border-[#B21B1C] pl-3">Manager Workspace</h2>
          <p className="text-sm font-semibold text-gray-500 mt-1 ml-4">Submit evaluations for your allocated interns</p>
        </div>
      </div>

      <div className="space-y-8">
        {mappedStudents.length === 0 ? (
          <div className="text-center py-16 bg-gray-50 border border-dashed border-gray-200 rounded-2xl text-gray-400 italic">
            No students are currently mapped to your email.
          </div>
        ) : (
          mappedStudents.map((stdData) => {
            const slots = generateReportSlotsForStudent(stdData);
            return (
              <div key={stdData.student.studentId} className="bg-white border border-gray-200 rounded-2xl overflow-hidden shadow-sm">
                
                {/* Dossier Header Info */}
                <div className="px-6 py-4 bg-gray-50 border-b border-gray-200 flex flex-col sm:flex-row justify-between sm:items-center gap-4">
                  <div>
                    <h3 className="text-base font-black text-gray-900 uppercase">{stdData.student.name} ({stdData.student.rollNo})</h3>
                    <p className="text-xs font-semibold text-gray-500 mt-0.5">{stdData.student.company} — {stdData.student.designation}</p>
                  </div>
                  <div className="text-xs font-bold text-gray-400 uppercase sm:text-right">
                    Interval: {stdData.student.reportingFrequency} | Dur: {stdData.student.startDate} to {stdData.student.endDate}
                  </div>
                </div>

                {/* Slots grid */}
                <div className="p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {slots.map((slot, idx) => {
                    const isFinalCycle = (idx === slots.length - 1);
                    return (
                      <div key={idx} className="border border-gray-100 rounded-xl p-4 flex flex-col justify-between hover:shadow-md transition-shadow relative overflow-hidden bg-gray-50/30">
                        {isFinalCycle && (
                          <div className="absolute top-0 right-0 bg-[#B21B1C] text-white text-[9px] px-2 py-0.5 font-bold uppercase tracking-wider rounded-bl">
                            Final
                          </div>
                        )}
                        <div>
                          <div className="flex justify-between items-start mb-1">
                            <span className="text-xs font-bold text-gray-400 uppercase tracking-wide">Report 0{slot.number}</span>
                            {slot.task ? (
                              <span className="px-2 py-0.5 bg-green-50 text-green-700 rounded text-[10px] font-bold border border-green-200 uppercase">Evaluated</span>
                            ) : (
                              <span className="px-2 py-0.5 bg-yellow-50 text-yellow-700 rounded text-[10px] font-bold border border-yellow-200 uppercase">Active</span>
                            )}
                          </div>
                          <div className="text-xs font-bold text-gray-900 mb-4">{slot.dateRange}</div>

                          {slot.task ? (
                            <div className="space-y-3 mt-2 text-xs leading-relaxed text-gray-600 border-t border-gray-100/50 pt-2">
                              <div>
                                <strong className="text-gray-800 uppercase text-[9px] block">Task log:</strong>
                                <span className="line-clamp-2">{slot.task.taskDetails}</span>
                              </div>
                              <div>
                                <strong className="text-gray-800 uppercase text-[9px] block">Performance review:</strong>
                                <span className="line-clamp-2">{slot.review?.reviewDetails}</span>
                              </div>
                            </div>
                          ) : (
                            <p className="text-xs text-gray-400 italic mt-2 border-t border-gray-100/50 pt-2">Evaluations pending for this cycle.</p>
                          )}
                        </div>

                        {!slot.task && (
                          <Button 
                            className="mt-6 w-full py-2 text-xs font-bold"
                            onClick={() => handleOpenEval(stdData, slot.number, slot.dateRange, isFinalCycle)}
                          >
                            Submit Evaluation
                          </Button>
                        )}
                      </div>
                    );
                  })}
                </div>

              </div>
            );
          })
        )}
      </div>

      {/* Evaluation Form Modal */}
      {showEvalModal && selectedStudent && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white max-w-xl w-full border border-gray-200 shadow-2xl rounded-2xl p-6 sm:p-8 animate-in fade-in zoom-in duration-150 max-h-[90vh] overflow-y-auto flex flex-col">
            <div className="flex justify-between items-center mb-4 pb-2 border-b border-gray-100 shrink-0">
              <div>
                <h3 className="text-lg font-black text-gray-900 uppercase">Intern Evaluation Sheet</h3>
                <p className="text-xs font-bold text-gray-400 uppercase">Cycle #{selectedCycle} ({selectedDateRange})</p>
              </div>
              <button onClick={() => setShowEvalModal(false)} className="text-gray-400 hover:text-gray-600 text-xl font-bold">×</button>
            </div>

            <div className="space-y-6 flex-1 pr-1 overflow-y-auto">
              <div className="p-3 bg-gray-50 border border-gray-200 rounded-lg text-xs leading-relaxed font-semibold text-gray-700">
                Intern Name: <strong className="text-gray-900">{selectedStudent.student.name} ({selectedStudent.student.rollNo})</strong>
              </div>

              <div>
                <label className="text-sm font-bold text-gray-800 block mb-1">Core Task / Work Log</label>
                <span className="text-[10px] text-gray-400 block mb-2 uppercase">Provide details of accomplishments logged by the student</span>
                <textarea
                  className="w-full bg-white border border-gray-300 rounded-lg p-3 text-sm h-28 outline-none focus:border-[#B21B1C] focus:ring-1 focus:ring-[#B21B1C] resize-none leading-relaxed"
                  placeholder="Describe tasks completed or products delivered during this cycle..."
                  value={taskText}
                  onChange={e => setTaskText(e.target.value)}
                />
              </div>

              <div>
                <label className="text-sm font-bold text-gray-800 block mb-1">Manager's Evaluation / Feedback</label>
                <span className="text-[10px] text-gray-400 block mb-2 uppercase">Write qualitative remarks regarding task execution</span>
                <textarea
                  className="w-full bg-white border border-gray-300 rounded-lg p-3 text-sm h-28 outline-none focus:border-[#B21B1C] focus:ring-1 focus:ring-[#B21B1C] resize-none leading-relaxed"
                  placeholder="Evaluate the student's performance, discipline, and milestones..."
                  value={reviewText}
                  onChange={e => setReviewText(e.target.value)}
                />
              </div>

              {isFinal && (
                <div className="pt-4 border-t border-gray-100 space-y-5 animate-in fade-in duration-150">
                  <h4 className="text-xs uppercase font-bold text-[#B21B1C] tracking-wider mb-2">Final Cycle Review (Mandatory)</h4>
                  
                  <div>
                    <label className="text-sm font-bold text-gray-800 block mb-1">Q1) How was the overall performance of the student?</label>
                    {renderStars(q1Rating, setQ1Rating)}
                  </div>

                  <div>
                    <label className="text-sm font-bold text-gray-800 block mb-1">Q2) How likely are you to hire the student?</label>
                    {renderStars(q2Rating, setQ2Rating)}
                  </div>

                  <div>
                    <label className="text-sm font-bold text-gray-800 block mb-1">Q3) What are the areas of improvement? (Optional)</label>
                    <Input
                      placeholder="e.g. Needs to improve documentation and architectural analysis"
                      value={q3Improvement}
                      onChange={e => setQ3Improvement(e.target.value)}
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex gap-4 pt-6 border-t border-gray-100 shrink-0 mt-6">
              <Button variant="secondary" className="flex-1" onClick={() => setShowEvalModal(false)}>Cancel</Button>
              <Button className="flex-1" onClick={handleEvalSubmit} isLoading={isSaving}>
                Submit Evaluation
              </Button>
            </div>
          </div>
        </div>
      )}

      <MyActivityLog />
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// 4. ADMIN DASHBOARD VIEW
// ──────────────────────────────────────────────────────────────────────────────
function AdminDashboard() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'overview' | 'students' | 'settings' | 'specialisations' | 'audit' | 'faculty' | 'admins'>('overview');
  
  // States
  const [stats, setStats] = useState<any>(null);
  const [students, setStudents] = useState<StudentDetails[]>([]);
  const [isLoadingStats, setIsLoadingStats] = useState(true);
  const [isLoadingStudents, setIsLoadingStudents] = useState(true);
  
  // Pagination & Filtering
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState('');
  const [programFilter, setProgramFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [specFilter, setSpecFilter] = useState('');
  const [signOffFilter, setSignOffFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');
  
  // Settings
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  
  // Specialisations
  const [specialisations, setSpecialisations] = useState<Specialisation[]>([]);
  const [newSpecName, setNewSpecName] = useState('');
  const [newSpecDesc, setNewSpecDesc] = useState('');
  const [isAddingSpec, setIsAddingSpec] = useState(false);

  // Audit Logs
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [auditPage, setAuditPage] = useState(1);
  const [auditTotalPages, setAuditTotalPages] = useState(1);
  const [auditSearch, setAuditSearch] = useState('');
  
  // Modals
  const [selectedStudent, setSelectedStudent] = useState<StudentJoinedData | null>(null);

  // Faculty management states
  const [facultyList, setFacultyList] = useState<any[]>([]);
  const [isLoadingFaculty, setIsLoadingFaculty] = useState(false);
  const [showAddFacultyModal, setShowAddFacultyModal] = useState(false);
  const [newFaculty, setNewFaculty] = useState({ name: '', email: '', phone: '', specialisation: '' });
  const [isAddingFaculty, setIsAddingFaculty] = useState(false);
  
  // Faculty allocation states
  const [showAllocationModal, setShowAllocationModal] = useState(false);
  const [selectedStudentForAlloc, setSelectedStudentForAlloc] = useState<any | null>(null);
  const [selectedFacultyId, setSelectedFacultyId] = useState('');
  const [isAllocatingFaculty, setIsAllocatingFaculty] = useState(false);

  // Admin management states
  const [adminsList, setAdminsList] = useState<any[]>([]);
  const [isLoadingAdmins, setIsLoadingAdmins] = useState(false);


  // Managers management states
  const [managersList, setManagersList] = useState<any[]>([]);
  const [isLoadingManagers, setIsLoadingManagers] = useState(false);
  const [showAddAdminModal, setShowAddAdminModal] = useState(false);
  const [newAdmin, setNewAdmin] = useState({ displayName: '', email: '', password: '', role: 'admin' });
  const [isAddingAdmin, setIsAddingAdmin] = useState(false);

  // CSV Handlers
  const handleCSVImport = async (moduleName: string, event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
      const csvText = e.target?.result;
      if (typeof csvText !== 'string') return;

      try {
        const res = await authFetch(`/api/csv/import/${moduleName}`, {
          method: 'POST',
          body: JSON.stringify({ csvText })
        });
        const result = await res.json();
        if (res.ok && result.success) {
          alert(`CSV Import successful!\n${result.message}`);
          if (moduleName === 'students' || moduleName === 'allocations') {
            fetchStudents();
            fetchStats();
          } else if (moduleName === 'faculty') {
            fetchFaculty();
          } else if (moduleName === 'specialisations') {
            fetchSpecialisations();
          }
        } else {
          alert(`Import failed: ${result.message}\nErrors:\n${result.errors?.join('\n') || ''}`);
        }
      } catch (err) {
        alert('Failed to import CSV. Network error.');
      }
    };
    reader.readAsText(file);
    event.target.value = '';
  };

  const handleCSVExport = async (moduleName: string) => {
    try {
      const res = await authFetch(`/api/csv/export/${moduleName}`);
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${moduleName}_export.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      alert('Failed to export CSV.');
    }
  };

  const handleDownloadTemplate = (moduleName: string) => {
    let headers: string[] = [];
    if (moduleName === 'students') {
      headers = [
        'name', 'roll_no', 'email', 'mobile', 'program', 'admission_year', 'section',
        'specialisation', 'company', 'designation', 'offer_letter_url', 'start_date',
        'end_date', 'reporting_frequency', 'faculty_signoff_status', 'manager_name', 'manager_designation',
        'manager_email', 'manager_phone', 'hr_name', 'hr_email', 'hr_phone'
      ];
    } else if (moduleName === 'faculty') {
      headers = ['faculty_name', 'faculty_email', 'contact_number', 'specialisation'];
    } else if (moduleName === 'specialisations') {
      headers = ['name', 'description'];
    } else if (moduleName === 'allocations') {
      headers = ['roll_no', 'faculty_email'];
    }

    const csvContent = headers.join(',') + '\r\n';
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${moduleName}_template.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  };

  const fetchStats = async () => {
    try {
      setIsLoadingStats(true);
      const res = await authFetch('/api/admin/dashboard');
      const result = await res.json();
      if (result.success && result.data) {
        setStats(result.data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoadingStats(false);
    }
  };

  const fetchStudents = async () => {
    try {
      setIsLoadingStudents(true);
      const queryParams = new URLSearchParams({
        page: String(page),
        limit: '15',
        search,
        program: programFilter,
        status: statusFilter,
        specialisation: specFilter,
        signOff: signOffFilter,
        source: sourceFilter
      });
      const res = await authFetch(`/api/admin/students?${queryParams}`);
      const result = await res.json();
      if (result.success) {
        setStudents(result.data);
        setTotalPages(result.totalPages);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoadingStudents(false);
    }
  };

  const fetchSettings = async () => {
    try {
      const res = await authFetch('/api/admin/settings');
      const result = await res.json();
      if (result.success && result.data) {
        setSettings(result.data);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchSpecialisations = async () => {
    try {
      const res = await authFetch('/api/admin/specialisations');
      const result = await res.json();
      if (result.success && result.data) {
        setSpecialisations(result.data);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchAuditLogs = async () => {
    try {
      const queryParams = new URLSearchParams({
        page: String(auditPage),
        limit: '25',
        search: auditSearch
      });
      const res = await authFetch(`/api/admin/audit-logs?${queryParams}`);
      const result = await res.json();
      if (result.success) {
        setAuditLogs(result.data);
        setAuditTotalPages(result.totalPages);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchStudentDossier = async (studentId: string) => {
    try {
      const res = await authFetch(`/api/admin/students/${studentId}`);
      const result = await res.json();
      if (result.success && result.data) {
        setSelectedStudent(result.data);
      }
    } catch (err) {
      alert("Failed to load student folder details.");
    }
  };

  const fetchFaculty = async () => {
    try {
      setIsLoadingFaculty(true);
      const res = await authFetch('/api/admin/faculty');
      const result = await res.json();
      if (result.success && result.data) {
        setFacultyList(result.data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoadingFaculty(false);
    }
  };

  const fetchManagers = async () => {
    try {
      setIsLoadingManagers(true);
      const res = await authFetch('/api/admin/managers');
      const result = await res.json();
      if (result.success && result.data) {
        setManagersList(result.data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoadingManagers(false);
    }
  };

  const handleResendVerification = async (role: string, id: string, email: string, name: string) => {
    if (!window.confirm(`Are you sure you want to resend the verification link to ${name} (${email})?`)) return;
    try {
      const res = await authFetch('/api/admin/resend-verification', {
        method: 'POST',
        body: JSON.stringify({ role, id, email, name })
      });
      const result = await res.json();
      if (result.success) {
        alert(`Verification link sent successfully to ${email}.`);
      } else {
        alert(result.message || 'Failed to resend verification.');
      }
    } catch (err) {
      console.error(err);
      alert('Error resending verification.');
    }
  };

  const handleAddFaculty = async () => {
    if (!newFaculty.name || !newFaculty.email || !newFaculty.phone || !newFaculty.specialisation) {
      alert("Please fill in all faculty details.");
      return;
    }
    setIsAddingFaculty(true);
    try {
      const res = await authFetch('/api/admin/faculty', {
        method: 'POST',
        body: JSON.stringify({
          name: newFaculty.name,
          email: newFaculty.email,
          phone: newFaculty.phone,
          specialisation: newFaculty.specialisation
        })
      });
      const result = await res.json();
      if (result.success) {
        alert("Faculty member onboarded successfully! Credentials have been sent to their email.");
        setShowAddFacultyModal(false);
        setNewFaculty({ name: '', email: '', phone: '', specialisation: '' });
        fetchFaculty();
      } else {
        alert(result.message || "Failed to onboard faculty.");
      }
    } catch (err) {
      console.error(err);
      alert("Error onboarding faculty.");
    } finally {
      setIsAddingFaculty(false);
    }
  };

  const handleAllocateFaculty = async () => {
    if (!selectedStudentForAlloc || !selectedFacultyId) {
      alert("Please select a faculty member to allocate.");
      return;
    }
    setIsAllocatingFaculty(true);
    try {
      const res = await authFetch('/api/admin/faculty/allocate', {
        method: 'POST',
        body: JSON.stringify({
          studentId: selectedStudentForAlloc.studentId || selectedStudentForAlloc.id,
          facultyId: selectedFacultyId
        })
      });
      const result = await res.json();
      if (result.success) {
        alert("Faculty reviewer allocated successfully!");
        setShowAllocationModal(false);
        setSelectedStudentForAlloc(null);
        setSelectedFacultyId('');
        fetchStudents(); // Refresh student roster to show active assignment
      } else {
        alert(result.message || "Failed to allocate faculty.");
      }
    } catch (err) {
      console.error(err);
      alert("Error allocating faculty.");
    } finally {
      setIsAllocatingFaculty(false);
    }
  };

  const fetchAdmins = async () => {
    try {
      setIsLoadingAdmins(true);
      const res = await authFetch('/api/admin/admins');
      const result = await res.json();
      if (result.success && result.data) {
        setAdminsList(result.data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoadingAdmins(false);
    }
  };

  const handleAddAdmin = async () => {
    if (!newAdmin.displayName || !newAdmin.email || !newAdmin.password) {
      alert("Please fill in all admin account details.");
      return;
    }
    setIsAddingAdmin(true);
    try {
      const res = await authFetch('/api/admin/admins', {
        method: 'POST',
        body: JSON.stringify({
          displayName: newAdmin.displayName,
          email: newAdmin.email,
          password: newAdmin.password,
          role: newAdmin.role
        })
      });
      const result = await res.json();
      if (result.success) {
        alert("Administrator account created successfully!");
        setShowAddAdminModal(false);
        setNewAdmin({ displayName: '', email: '', password: '', role: 'admin' });
        fetchAdmins();
      } else {
        alert(result.message || "Failed to create administrator account.");
      }
    } catch (err) {
      console.error(err);
      alert("Error creating administrator.");
    } finally {
      setIsAddingAdmin(false);
    }
  };

  const handleDeleteAdmin = async (adminId: string) => {
    if (!confirm("Are you absolutely sure you want to revoke administrative privileges for this user? This will delete the account permanently.")) {
      return;
    }
    try {
      const res = await authFetch(`/api/admin/admins/${adminId}`, {
        method: 'DELETE'
      });
      const result = await res.json();
      if (result.success) {
        alert("Administrator account revoked and deleted successfully.");
        fetchAdmins();
      } else {
        alert(result.message || "Failed to revoke administrator.");
      }
    } catch (err) {
      console.error(err);
      alert("Error deleting administrator.");
    }
  };

  useEffect(() => {
    fetchStats();
    fetchSettings();
    fetchSpecialisations();
  }, []);

  useEffect(() => {
    if (activeTab === 'students') {
      fetchStudents();
    } else if (activeTab === 'settings') {
      fetchSettings();
    } else if (activeTab === 'specialisations') {
      fetchSpecialisations();
    } else if (activeTab === 'overview') {
      fetchStats();
    } else if (activeTab === 'faculty') {
      fetchFaculty();
    } else if (activeTab === 'admins') {
      fetchAdmins();
    } else if (activeTab === 'managers') {
      fetchManagers();
    } else if (activeTab === 'audit') {
      fetchAuditLogs();
    }
  }, [activeTab, page, search, programFilter, statusFilter, specFilter, signOffFilter, auditPage, auditSearch]);

  const handleUpdateSettings = async () => {
    setIsSavingSettings(true);
    try {
      const res = await authFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ settings })
      });
      const result = await res.json();
      if (result.success) {
        alert("System parameters successfully updated!");
        fetchSettings();
      } else {
        alert(result.message || "Failed to save settings.");
      }
    } catch (err) {
      console.error(err);
      alert("Error saving settings.");
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleAddSpec = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSpecName.trim()) return;
    setIsAddingSpec(true);
    try {
      const res = await authFetch('/api/admin/specialisations', {
        method: 'POST',
        body: JSON.stringify({ name: newSpecName, description: newSpecDesc })
      });
      const result = await res.json();
      if (result.success) {
        alert(`Specialisation [${newSpecName}] added!`);
        setNewSpecName('');
        setNewSpecDesc('');
        fetchSpecialisations();
      } else {
        alert(result.message || "Failed to add specialisation.");
      }
    } catch (err) {
      console.error(err);
      alert("Error adding specialisation.");
    } finally {
      setIsAddingSpec(false);
    }
  };

  const handleDeleteSpec = async (name: string) => {
    if (!confirm(`Are you sure you want to remove specialisation [${name}]?`)) return;
    try {
      const res = await authFetch(`/api/admin/specialisations/${encodeURIComponent(name)}`, {
        method: 'DELETE'
      });
      const result = await res.json();
      if (result.success) {
        alert(`Specialisation [${name}] removed successfully!`);
        fetchSpecialisations();
      } else {
        alert(result.message || "Failed to delete.");
      }
    } catch (err) {
      console.error(err);
      alert("Error deleting specialisation.");
    }
  };

  return (
    <div className="w-full relative p-4 sm:p-10 lg:p-12 bg-white flex flex-col h-full min-h-[75vh]">
      
      {/* Admin Title */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end mb-6 border-b border-gray-200 pb-4 gap-4">
        <div>
          <h2 className="text-2xl font-black text-gray-900 border-l-4 border-[#B21B1C] pl-3">Administrative Suite</h2>
          <p className="text-sm font-semibold text-gray-500 mt-1 ml-4">Configure settings, audit history, and oversee registrations</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 mb-8 border-b border-gray-100 pb-4">
        {[
          { id: 'overview', label: 'Stats Overview' },
          { id: 'students', label: 'Student Roster' },
          { id: 'settings', label: 'Form Controls' },
          { id: 'specialisations', label: 'Specialisations' },
          { id: 'audit', label: 'Trail Logs' },
          { id: 'faculty', label: 'Faculty Suite' },
          { id: 'managers', label: 'Managers Directory' },
          ...(user?.role === 'master_admin' ? [{ id: 'admins', label: 'Admin Accounts' }] : [])
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={`px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-lg transition-all cursor-pointer ${activeTab === tab.id ? 'bg-[#B21B1C] text-white shadow' : 'bg-gray-50 border border-gray-200 text-gray-500 hover:bg-gray-100'}`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 4.1 STATS OVERVIEW PANEL */}
      {activeTab === 'overview' && (
        <div className="space-y-8 animate-in fade-in duration-150">
          {isLoadingStats || !stats ? (
            <div className="text-center py-20 text-gray-400 font-semibold">Summarizing data pools...</div>
          ) : (
            <>
              {/* Summary card widgets */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-10 gap-6">
                <div className="bg-gray-50 rounded-xl p-4 border border-gray-200 text-center">
                  <div className="text-[10px] font-black text-gray-400 uppercase">Total Students</div>
                  <div className="text-3xl font-black text-gray-950 mt-1">{stats.totalStudents}</div>
                </div>
                <div className="bg-yellow-50 rounded-xl p-4 border border-yellow-100 text-center">
                  <div className="text-[10px] font-black text-yellow-700/60 uppercase">Awaiting Review</div>
                  <div className="text-3xl font-black text-yellow-700 mt-1">{stats.reviewPending + stats.pending}</div>
                </div>
                <div className="bg-green-50 rounded-xl p-4 border border-green-100 text-center">
                  <div className="text-[10px] font-black text-green-700/60 uppercase">Approved</div>
                  <div className="text-3xl font-black text-green-700 mt-1">{stats.approved}</div>
                </div>
                <div className="bg-red-50 rounded-xl p-4 border border-red-100 text-center">
                  <div className="text-[10px] font-black text-red-700/60 uppercase">Rejected</div>
                  <div className="text-3xl font-black text-red-700 mt-1">{stats.rejected}</div>
                </div>
                <div className="bg-orange-50 rounded-xl p-4 border border-orange-100 text-center">
                  <div className="text-[10px] font-black text-orange-700/60 uppercase">Late Registrations</div>
                  <div className="text-3xl font-black text-orange-700 mt-1">{stats.submittedAfterDeadline}</div>
                </div>
                <div className="bg-red-50 rounded-xl p-4 border border-red-100 text-center">
                  <div className="text-[10px] font-black text-red-700/60 uppercase">BBA / MBA Pool</div>
                  <div className="text-lg font-black text-red-700 mt-2">{stats.programDistribution.BBA || 0} / {stats.programDistribution.MBA || 0}</div>
                </div>
                <div className="bg-pink-50 rounded-xl p-4 border border-pink-100 text-center">
                  <div className="text-[10px] font-black text-pink-700/60 uppercase">Sign-offs Pending</div>
                  <div className="text-3xl font-black text-pink-700 mt-1">{stats.signOffPending || 0}</div>
                </div>
                <div className="bg-emerald-50 rounded-xl p-4 border border-emerald-100 text-center">
                  <div className="text-[10px] font-black text-emerald-700/60 uppercase">Sign-offs Completed</div>
                  <div className="text-3xl font-black text-emerald-700 mt-1">{stats.signOffCompleted || 0}</div>
                </div>
                <div className="bg-blue-50 rounded-xl p-4 border border-blue-100 text-center">
                  <div className="text-[10px] font-black text-blue-700/60 uppercase">Campus Placement</div>
                  <div className="text-3xl font-black text-blue-700 mt-1">{stats.campusPlacement || 0}</div>
                </div>
                <div className="bg-purple-50 rounded-xl p-4 border border-purple-100 text-center">
                  <div className="text-[10px] font-black text-purple-700/60 uppercase">Self Sourced</div>
                  <div className="text-3xl font-black text-purple-700 mt-1">{stats.selfSourced || 0}</div>
                </div>
              </div>

              {/* Specialisations Distribution Card */}
              <div className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm">
                <h3 className="text-xs uppercase font-bold text-gray-400 tracking-wider mb-6">Student Specialisation Metrics</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
                  {Object.entries(stats.specialisationDistribution).map(([name, count]: any) => (
                    <div key={name} className="flex justify-between items-center p-3 bg-gray-50 rounded-lg border border-gray-100 text-sm">
                      <span className="font-bold text-gray-700">{name}</span>
                      <span className="px-2.5 py-1 bg-white border border-gray-200 rounded-md font-extrabold text-[#B21B1C]">{count}</span>
                    </div>
                  ))}
                  {Object.keys(stats.specialisationDistribution).length === 0 && (
                    <div className="col-span-full text-center text-gray-400 italic text-xs py-4">No mapped specialisations found.</div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {activeTab === 'students' && (
        <div className="space-y-6 animate-in fade-in duration-150">
          
          <div className="flex flex-wrap gap-2 justify-between items-center bg-gray-50 border border-gray-200 p-4 rounded-xl">
            <div>
              <div className="text-sm font-black text-gray-700 uppercase">Bulk Roster Operations</div>
              <p className="text-[10px] font-semibold text-gray-500 mt-0.5">Import or export student list, allocations and template CSV files</p>
            </div>
            <div className="flex flex-wrap gap-2 items-center">
              <button 
                onClick={() => handleDownloadTemplate('students')}
                className="px-3 py-1.5 bg-white border border-gray-300 hover:bg-gray-50 text-gray-700 text-xs font-bold rounded-lg cursor-pointer flex items-center gap-1 shadow-sm transition-all"
              >
                📥 Student Template
              </button>
              <button 
                onClick={() => handleDownloadTemplate('allocations')}
                className="px-3 py-1.5 bg-white border border-gray-300 hover:bg-gray-50 text-gray-700 text-xs font-bold rounded-lg cursor-pointer flex items-center gap-1 shadow-sm transition-all"
              >
                📥 Allocation Template
              </button>
              <label className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg cursor-pointer flex items-center gap-1 shadow-sm transition-all">
                📁 Import Students
                <input 
                  type="file" 
                  accept=".csv" 
                  onChange={(e) => handleCSVImport('students', e)} 
                  className="hidden" 
                />
              </label>
              <label className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg cursor-pointer flex items-center gap-1 shadow-sm transition-all">
                📁 Import Allocations
                <input 
                  type="file" 
                  accept=".csv" 
                  onChange={(e) => handleCSVImport('allocations', e)} 
                  className="hidden" 
                />
              </label>
              <button 
                onClick={() => handleCSVExport('students')}
                className="px-3 py-1.5 bg-[#B21B1C] hover:bg-[#8F1215] text-white text-xs font-bold rounded-lg cursor-pointer flex items-center gap-1 shadow-sm transition-all"
              >
                📤 Export Students
              </button>
              <button 
                onClick={() => handleCSVExport('allocations')}
                className="px-3 py-1.5 bg-[#B21B1C] hover:bg-[#8F1215] text-white text-xs font-bold rounded-lg cursor-pointer flex items-center gap-1 shadow-sm transition-all"
              >
                📤 Export Allocations
              </button>
            </div>
          </div>
          
          {/* Controls Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-6 gap-4">
            <div className="col-span-1 sm:col-span-2">
              <Input
                placeholder="Search Student Name / Roll No / Email..."
                value={search}
                onChange={e => { setSearch(e.target.value); setPage(1); }}
              />
            </div>
            <select
              className="bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm outline-none cursor-pointer"
              value={programFilter}
              onChange={e => { setProgramFilter(e.target.value); setPage(1); }}
            >
              <option value="">All Programs</option>
              <option value="BBA">BBA</option>
              <option value="MBA">MBA</option>
            </select>
            <select
              className="bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm outline-none cursor-pointer"
              value={statusFilter}
              onChange={e => { setStatusFilter(e.target.value); setPage(1); }}
            >
              <option value="">All Verification States</option>
              <option value="Pending">Pending</option>
              <option value="Review_Pending">Review Pending</option>
              <option value="Approved">Approved</option>
              <option value="Rejected">Rejected</option>
            </select>
            <select
              className="bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm outline-none cursor-pointer"
              value={specFilter}
              onChange={e => { setSpecFilter(e.target.value); setPage(1); }}
            >
              <option value="">All Specialisations</option>
              {specialisations.map(s => <option key={s.name} value={s.name}>{s.name}</option>)}
            </select>
            <select
              className="bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm outline-none cursor-pointer"
              value={signOffFilter}
              onChange={e => { setSignOffFilter(e.target.value); setPage(1); }}
            >
              <option value="">All Sign-offs</option>
              <option value="pending">Pending</option>
              <option value="completed">Completed</option>
            </select>
            <select
              className="bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm outline-none cursor-pointer"
              value={sourceFilter}
              onChange={e => { setSourceFilter(e.target.value); setPage(1); }}
            >
              <option value="">All Sources</option>
              <option value="Campus Placement">Campus Placement</option>
              <option value="Self Sourced">Self Sourced</option>
            </select>
          </div>

          {/* Table */}
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200 text-xs font-bold text-gray-400 uppercase tracking-wider">
                    <th className="py-4 px-6">Roll Number</th>
                    <th className="py-4 px-6">Name</th>
                    <th className="py-4 px-6">Company</th>
                    <th className="py-4 px-6">Program</th>
                    <th className="py-4 px-6">Specialisation</th>
                    <th className="py-4 px-6">Verification</th>
                    <th className="py-4 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-sm text-gray-700">
                  {isLoadingStudents ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-gray-400 font-semibold">Parsing student details...</td>
                    </tr>
                  ) : students.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-gray-400 italic">No student matching selected filters.</td>
                    </tr>
                  ) : (
                    students.map((s) => (
                      <tr key={s.studentId} className="hover:bg-gray-50/50 transition-colors">
                        <td className="py-4 px-6 font-bold text-gray-900">{s.rollNo}</td>
                        <td className="py-4 px-6 font-bold">
                          <div>{s.name}</div>
                          {s.assignedFacultyId && (
                  <div className="text-[10px] text-[#B21B1C] font-semibold mt-0.5">Assigned: {s.assignedFacultyId}</div>
                          )}
                        </td>
                        <td className="py-4 px-6 font-semibold">{s.company}</td>
                        <td className="py-4 px-6 text-xs font-extrabold">{s.program}</td>
                        <td className="py-4 px-6 text-xs font-bold text-gray-500">{s.specialisation}</td>
                        <td className="py-4 px-6">
                          <div className="flex flex-col gap-1.5 items-start">
                            <div>
                              {s.registrationStatus === 'Approved' && <span className="px-2 py-0.5 bg-green-50 text-green-700 border border-green-200 text-[10px] font-bold rounded uppercase">Approved</span>}
                              {s.registrationStatus === 'Rejected' && <span className="px-2 py-0.5 bg-red-50 text-red-700 border border-red-200 text-[10px] font-bold rounded uppercase">Rejected</span>}
                              {(s.registrationStatus === 'Pending' || s.registrationStatus === 'Review_Pending') && <span className="px-2 py-0.5 bg-yellow-50 text-yellow-700 border border-yellow-200 text-[10px] font-bold rounded uppercase">Review Pending</span>}
                            </div>
                            <div>
                              {s.finalSignOff === 'completed' ? (
                                <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold rounded uppercase">Sign-off: Completed</span>
                              ) : (
                                <span className="px-2 py-0.5 bg-pink-50 text-pink-700 border border-pink-200 text-[10px] font-bold rounded uppercase">Sign-off: Pending</span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-4 px-6 text-right whitespace-nowrap">
                          <div className="flex justify-end gap-2">
                            <Button variant="secondary" className="px-3 py-1 text-xs font-bold" onClick={() => fetchStudentDossier(s.studentId)}>
                              Folder
                            </Button>
                            <Button 
                              className="px-3 py-1 text-xs bg-[#B21B1C] hover:bg-[#8F1215] text-white font-bold"
                              onClick={() => {
                                setSelectedStudentForAlloc({ studentId: s.studentId, name: s.name, rollNo: s.rollNo, assignedFacultyId: s.assignedFacultyId });
                                setSelectedFacultyId(s.assignedFacultyId || '');
                                setShowAllocationModal(true);
                                fetchFaculty();
                              }}
                            >
                              {s.assignedFacultyId ? 'Re-allocate' : 'Allocate'}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination footer */}
            {totalPages > 1 && (
              <div className="px-6 py-4 bg-gray-50 border-t border-gray-200 flex justify-between items-center text-xs font-bold">
                <button
                  disabled={page === 1}
                  onClick={() => setPage(page - 1)}
                  className="px-3 py-1.5 bg-white border border-gray-300 rounded text-gray-600 disabled:opacity-50"
                >
                  Previous
                </button>
                <span className="text-gray-500">Page {page} of {totalPages}</span>
                <button
                  disabled={page === totalPages}
                  onClick={() => setPage(page + 1)}
                  className="px-3 py-1.5 bg-white border border-gray-300 rounded text-gray-600 disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4.3 SYSTEM FORM CONTROLS PANEL */}
      {activeTab === 'settings' && (
        <div className="bg-white border border-gray-200 rounded-xl p-6 sm:p-8 max-w-2xl mx-auto shadow-sm space-y-6 animate-in fade-in duration-150">
          <h3 className="text-lg font-black text-gray-900 border-b border-gray-100 pb-3 uppercase">Registration Portal Parameters</h3>

          <div className="space-y-6 text-sm">
            <div>
              <label className="font-bold text-gray-800 block mb-1">Form Registrations Status</label>
              <select
                className="w-full bg-white border border-gray-300 rounded-lg px-4 py-2.5 outline-none cursor-pointer"
                value={settings.Form_Open || 'Yes'}
                onChange={e => setSettings({ ...settings, Form_Open: e.target.value })}
              >
                <option value="Yes">Open (Allow Submissions)</option>
                <option value="No">Closed (Lock Portals)</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="font-bold text-gray-800 block mb-1">Deadline Date</label>
                <input
                  type="date"
                  className="w-full bg-white border border-gray-300 rounded-lg px-4 py-2 outline-none"
                  value={settings.Deadline_Date || ''}
                  onChange={e => setSettings({ ...settings, Deadline_Date: e.target.value })}
                />
              </div>
              <div>
                <label className="font-bold text-gray-800 block mb-1">Deadline Time (IST)</label>
                <input
                  type="time"
                  className="w-full bg-white border border-gray-300 rounded-lg px-4 py-2 outline-none"
                  value={settings.Deadline_Time || '23:59'}
                  onChange={e => setSettings({ ...settings, Deadline_Time: e.target.value })}
                />
              </div>
            </div>

            <div>
              <label className="font-bold text-gray-800 block mb-1">Accept After Deadline?</label>
              <select
                className="w-full bg-white border border-gray-300 rounded-lg px-4 py-2.5 outline-none cursor-pointer"
                value={settings.Accept_After_Deadline || 'No'}
                onChange={e => setSettings({ ...settings, Accept_After_Deadline: e.target.value })}
              >
                <option value="No">No (Strict Lockdown)</option>
                <option value="Yes">Yes (Mark as Submitted After Deadline)</option>
              </select>
            </div>

            <div>
              <label className="font-bold text-gray-800 block mb-1">Publish Final Results?</label>
              <select
                className="w-full bg-white border border-gray-300 rounded-lg px-4 py-2.5 outline-none cursor-pointer"
                value={settings.Publish_Final_Results || 'No'}
                onChange={e => setSettings({ ...settings, Publish_Final_Results: e.target.value })}
              >
                <option value="No">No (Hidden from students)</option>
                <option value="Yes">Yes (Visible to students)</option>
              </select>
            </div>

            <div className="pt-4 border-t border-gray-100 flex justify-end">
              <Button onClick={handleUpdateSettings} isLoading={isSavingSettings}>
                Apply Global Changes
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* 4.4 SPECIALISATIONS MANAGEMENT PANEL */}
      {activeTab === 'specialisations' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 animate-in fade-in duration-150">
          
          {/* List of Specs */}
          <div className="md:col-span-2 space-y-4">
            <h3 className="text-base font-black text-gray-900 border-b border-gray-100 pb-2 uppercase">Active Academic Specialisations</h3>
            
            <div className="flex flex-wrap gap-2 justify-between items-center bg-gray-50 border border-gray-200 p-4 rounded-xl mb-4">
              <div>
                <div className="text-xs font-black text-gray-700 uppercase">Bulk CSV Operations</div>
              </div>
              <div className="flex flex-wrap gap-2 items-center">
                <button 
                  onClick={() => handleDownloadTemplate('specialisations')}
                  className="px-2.5 py-1.5 bg-white border border-gray-300 hover:bg-gray-50 text-gray-700 text-xs font-bold rounded-lg cursor-pointer shadow-sm transition-all"
                >
                  📥 Template
                </button>
                <label className="px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg cursor-pointer shadow-sm transition-all">
                  📁 Import CSV
                  <input 
                    type="file" 
                    accept=".csv" 
                    onChange={(e) => handleCSVImport('specialisations', e)} 
                    className="hidden" 
                  />
                </label>
                <button 
                  onClick={() => handleCSVExport('specialisations')}
                  className="px-2.5 py-1.5 bg-[#B21B1C] hover:bg-[#8F1215] text-white text-xs font-bold rounded-lg cursor-pointer shadow-sm transition-all"
                >
                  📤 Export CSV
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {specialisations.map((spec) => (
                <div key={spec.name} className="bg-gray-50 border border-gray-200 rounded-xl p-4 flex flex-col justify-between shadow-sm relative overflow-hidden">
                  <div>
                    <h4 className="font-black text-gray-900 text-sm mb-1">{spec.name}</h4>
                    <p className="text-xs text-gray-500 font-semibold leading-relaxed mb-4">{spec.description || 'No description provided.'}</p>
                  </div>
                  <div className="flex justify-between items-center text-[10px] text-gray-400 font-bold border-t border-gray-200/50 pt-2">
                    <span>Added {spec.createdAt.split(',')[0]}</span>
                    <button onClick={() => handleDeleteSpec(spec.name)} className="text-red-600 hover:underline">Remove</button>
                  </div>
                </div>
              ))}
              {specialisations.length === 0 && (
                <div className="col-span-full text-center py-12 text-gray-400 italic text-sm">No specialisations configured in dynamic metadata.</div>
              )}
            </div>
          </div>

          {/* Add Form */}
          <div className="bg-white border border-gray-200 rounded-xl p-6 h-fit shadow-sm space-y-4">
            <h3 className="text-sm font-black text-gray-900 border-b border-gray-100 pb-2 uppercase">New Specialisation</h3>
            <form onSubmit={handleAddSpec} className="space-y-4">
              <Input
                label="Specialisation Name"
                placeholder="e.g. Business Analytics"
                value={newSpecName}
                onChange={e => setNewSpecName(e.target.value)}
                required
              />
              <div>
                <label className="text-sm font-semibold text-gray-800 mb-1 block">Description</label>
                <textarea
                  className="w-full bg-white border border-gray-300 rounded-md p-3 text-xs h-24 outline-none focus:border-[#B21B1C]"
                  placeholder="Summarize the pathway context..."
                  value={newSpecDesc}
                  onChange={e => setNewSpecDesc(e.target.value)}
                />
              </div>
              <Button type="submit" className="w-full py-2" isLoading={isAddingSpec}>
                Add Specialisation
              </Button>
            </form>
          </div>
        </div>
      )}

      {/* 4.5 TRAIL LOGS (AUDIT TRAIL) */}
      {activeTab === 'audit' && (
        <div className="space-y-6 animate-in fade-in duration-150">
          
          <div className="flex items-center gap-4">
            <div className="flex-1">
              <Input
                placeholder="Search logs by email, name, action type..."
                value={auditSearch}
                onChange={e => { setAuditSearch(e.target.value); setAuditPage(1); }}
              />
            </div>
          </div>

          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200 font-bold text-gray-400 uppercase tracking-wider">
                    <th className="py-3.5 px-6">Timestamp (IST)</th>
                    <th className="py-3.5 px-6">Actor</th>
                    <th className="py-3.5 px-6">Role</th>
                    <th className="py-3.5 px-6">Action / Event</th>
                    <th className="py-3.5 px-6">Changes / Context</th>
                    <th className="py-3.5 px-6">IP Address</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-gray-700 leading-relaxed">
                  {auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-gray-400 italic font-semibold">No audit entries matching query.</td>
                    </tr>
                  ) : (
                    auditLogs.map((log) => (
                      <tr key={log.logId} className="hover:bg-gray-50/50">
                        <td className="py-3.5 px-6 font-semibold whitespace-nowrap">{log.timestamp}</td>
                        <td className="py-3.5 px-6 font-bold">
                          <div>{log.userName}</div>
                          <div className="text-[10px] text-gray-400 font-semibold">{log.userEmail}</div>
                        </td>
                        <td className="py-3.5 px-6 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase ${log.userRole === 'admin' ? 'bg-red-50 text-red-700' : log.userRole === 'faculty' ? 'bg-blue-50 text-blue-700' : 'bg-gray-100 text-gray-600'}`}>{log.userRole}</span>
                        </td>
                        <td className="py-3.5 px-6 font-bold text-gray-900">{log.actionType}</td>
                        <td className="py-3.5 px-6 font-semibold">
                          {log.fieldChanged && (
                            <div>Field: <strong className="text-gray-800">{log.fieldChanged}</strong></div>
                          )}
                          {log.reasonComment || (
                            <div>
                              {log.previousValue && <div>Prev: <span className="line-through text-gray-400">{log.previousValue}</span></div>}
                              {log.newValue && <div>New: <span className="text-green-700">{log.newValue}</span></div>}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-6 font-bold text-gray-400 whitespace-nowrap">{log.ipAddress || 'N/A'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {auditTotalPages > 1 && (
              <div className="px-6 py-4 bg-gray-50 border-t border-gray-200 flex justify-between items-center text-xs font-bold shrink-0">
                <button
                  disabled={auditPage === 1}
                  onClick={() => setAuditPage(auditPage - 1)}
                  className="px-3 py-1.5 bg-white border border-gray-300 rounded text-gray-600 disabled:opacity-50"
                >
                  Previous
                </button>
                <span className="text-gray-500">Page {auditPage} of {auditTotalPages}</span>
                <button
                  disabled={auditPage === auditTotalPages}
                  onClick={() => setAuditPage(auditPage + 1)}
                  className="px-3 py-1.5 bg-white border border-gray-300 rounded text-gray-600 disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'faculty' && (
        <div className="space-y-6 animate-in fade-in duration-150">
          <div className="flex justify-between items-center border-b border-gray-100 pb-4 gap-4">
            <div>
              <h3 className="text-base font-black text-gray-900 uppercase">Academic Reviewer Onboarding</h3>
              <p className="text-xs font-semibold text-gray-500 mt-0.5">Manage institutional reviewers and assign academic specialisations</p>
            </div>
            <Button
              className="px-4 py-2 text-xs bg-[#B21B1C] hover:bg-[#8F1215] text-white flex items-center gap-1.5"
              onClick={() => setShowAddFacultyModal(true)}
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              Onboard Reviewer
            </Button>
          </div>

          <div className="flex flex-wrap gap-2 justify-between items-center bg-gray-50 border border-gray-200 p-4 rounded-xl">
            <div>
              <div className="text-sm font-black text-gray-700 uppercase">Bulk Reviewer Operations</div>
              <p className="text-[10px] font-semibold text-gray-500 mt-0.5">Import or export faculty list using formatted templates</p>
            </div>
            <div className="flex flex-wrap gap-2 items-center">
              <button 
                onClick={() => handleDownloadTemplate('faculty')}
                className="px-3 py-1.5 bg-white border border-gray-300 hover:bg-gray-50 text-gray-700 text-xs font-bold rounded-lg cursor-pointer shadow-sm transition-all"
              >
                📥 Download Template
              </button>
              <label className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg cursor-pointer shadow-sm transition-all">
                📁 Import Faculty CSV
                <input 
                  type="file" 
                  accept=".csv" 
                  onChange={(e) => handleCSVImport('faculty', e)} 
                  className="hidden" 
                />
              </label>
              <button 
                onClick={() => handleCSVExport('faculty')}
                className="px-3 py-1.5 bg-[#B21B1C] hover:bg-[#8F1215] text-white text-xs font-bold rounded-lg cursor-pointer shadow-sm transition-all"
              >
                📤 Export Faculty List
              </button>
            </div>
          </div>

          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200 text-xs font-bold text-gray-400 uppercase tracking-wider">
                    <th className="py-4 px-6">Reviewer ID</th>
                    <th className="py-4 px-6">Name</th>
                    <th className="py-4 px-6">Institutional Email</th>
                    <th className="py-4 px-6">Contact Number</th>
                    <th className="py-4 px-6">Specialisation Domain</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-sm text-gray-700">
                  {isLoadingFaculty ? (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-gray-400 font-semibold">Retrieving reviewer records...</td>
                    </tr>
                  ) : facultyList.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-gray-400 italic">No onboarded faculty members. Click "Onboard Reviewer" to invite.</td>
                    </tr>
                  ) : (
                    facultyList.map((fac) => (
                      <tr key={fac.facultyId || fac.id} className="hover:bg-gray-50/50 transition-colors">
                        <td className="py-4 px-6 font-bold text-gray-900">{fac.facultyId || fac.id}</td>
                        <td className="py-4 px-6 font-bold">{fac.name}</td>
                        <td className="py-4 px-6 font-semibold">{fac.email}</td>
                        <td className="py-4 px-6 text-gray-500 font-semibold">{fac.phone || fac.mobile || 'N/A'}</td>
                        <td className="py-4 px-6">
                          <span className="px-2.5 py-1 bg-red-50 text-[#B21B1C] border border-red-200 text-xs font-bold rounded-full">{fac.specialisation}</span>
                        </td>
                        <td className="py-4 px-6">
                          {!fac.emailVerified && (
                            <button
                              onClick={() => handleResendVerification('faculty', fac.facultyId || fac.id, fac.email, fac.name)}
                              className="text-xs text-[#B21B1C] hover:underline font-bold"
                            >
                              Resend Verification
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'managers' && (
        <div className="space-y-6 animate-in fade-in duration-150">
          <div className="flex justify-between items-center border-b border-gray-100 pb-4 gap-4">
            <div>
              <h3 className="text-base font-black text-gray-900 uppercase">Managers Directory</h3>
              <p className="text-xs font-semibold text-gray-500 mt-0.5">View manager accounts and resend setup links</p>
            </div>
          </div>

          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-gray-50 text-xs uppercase font-bold text-gray-500 border-b border-gray-200">
                  <tr>
                    <th className="py-3 px-6">Manager Name</th>
                    <th className="py-3 px-6">Email</th>
                    <th className="py-3 px-6">Account Status</th>
                    <th className="py-3 px-6">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-sm text-gray-700">
                  {isLoadingManagers ? (
                    <tr>
                      <td colSpan={4} className="py-12 text-center text-gray-400 font-semibold">Retrieving manager records...</td>
                    </tr>
                  ) : managersList.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-12 text-center text-gray-400 italic">No managers found.</td>
                    </tr>
                  ) : (
                    managersList.map((mgr) => (
                      <tr key={mgr.id} className="hover:bg-gray-50/50 transition-colors">
                        <td className="py-4 px-6 font-bold">{mgr.name}</td>
                        <td className="py-4 px-6 font-semibold">{mgr.email}</td>
                        <td className="py-4 px-6">
                          <span className={`px-2.5 py-1 text-xs font-bold rounded-full ${mgr.accountStatus === 'Active' ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-yellow-50 text-yellow-700 border border-yellow-200'}`}>
                            {mgr.accountStatus || 'Pending'}
                          </span>
                        </td>
                        <td className="py-4 px-6">
                          {mgr.accountStatus !== 'Active' && (
                            <button
                              onClick={() => handleResendVerification('manager', mgr.id, mgr.email, mgr.name)}
                              className="text-xs text-[#B21B1C] hover:underline font-bold"
                            >
                              Resend Verification
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'admins' && (
        <div className="space-y-6 animate-in fade-in duration-150">
          <div className="flex justify-between items-center border-b border-gray-100 pb-4 gap-4">
            <div>
              <h3 className="text-base font-black text-gray-900 uppercase">System Administrators</h3>
              <p className="text-xs font-semibold text-gray-500 mt-0.5">Manage administrative credentials and revokes</p>
            </div>
            <Button
              className="px-4 py-2 text-xs bg-[#B21B1C] hover:bg-[#8F1215] text-white flex items-center gap-1.5"
              onClick={() => setShowAddAdminModal(true)}
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              Add Administrator
            </Button>
          </div>

          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200 text-xs font-bold text-gray-400 uppercase tracking-wider">
                    <th className="py-4 px-6">Display Name</th>
                    <th className="py-4 px-6">Email Address</th>
                    <th className="py-4 px-6">System Role</th>
                    <th className="py-4 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-sm text-gray-700">
                  {isLoadingAdmins ? (
                    <tr>
                      <td colSpan={4} className="py-12 text-center text-gray-400 font-semibold">Reading administrator records...</td>
                    </tr>
                  ) : adminsList.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-12 text-center text-gray-400 italic">No other administrators found.</td>
                    </tr>
                  ) : (
                    adminsList.map((adm) => {
                      const isCurrentSessionUser = adm.email.toLowerCase() === user?.email?.toLowerCase();
                      return (
                        <tr key={adm.userId || adm.id} className="hover:bg-gray-50/50 transition-colors">
                          <td className="py-4 px-6 font-bold text-gray-900">{adm.displayName}</td>
                          <td className="py-4 px-6 font-semibold">{adm.email}</td>
                          <td className="py-4 px-6">
                            <span className={`px-2.5 py-1 text-[10px] font-black rounded uppercase border ${
                              adm.role === 'master_admin'
                                ? 'bg-red-50 text-red-700 border-red-200'
                                : 'bg-gray-50 text-gray-700 border-gray-200'
                            }`}>
                              {adm.role === 'master_admin' ? 'Master Admin' : 'Admin'}
                            </span>
                          </td>
                          <td className="py-4 px-6 text-right">
                            {isCurrentSessionUser ? (
                              <span className="px-2.5 py-1 bg-gray-100 text-gray-500 border border-gray-200 text-xs font-bold rounded-lg select-none">Active Session</span>
                            ) : (
                              <Button
                                className="px-3 py-1 text-xs bg-red-600 hover:bg-red-800 text-white font-bold"
                                onClick={() => handleDeleteAdmin(adm.userId || adm.id)}
                              >
                                Revoke Access
                              </Button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Selected Student Details Modal for Admin */}
      {selectedStudent && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white max-w-4xl w-full border border-gray-200 shadow-2xl rounded-2xl overflow-hidden animate-in fade-in zoom-in duration-150 flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 bg-gray-50 border-b border-gray-200 flex justify-between items-center shrink-0">
              <h3 className="text-base font-black text-gray-900 uppercase">Student Dossier Folder</h3>
              <button onClick={() => setSelectedStudent(null)} className="text-gray-400 hover:text-gray-600 text-xl font-bold">×</button>
            </div>
            
            <div className="p-6 overflow-y-auto space-y-6 flex-1 text-sm">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[
                  { label: 'Student Name', value: selectedStudent.student.name },
                  { label: 'Roll Number', value: selectedStudent.student.rollNo },
                  { label: 'Email', value: selectedStudent.student.email },
                  { label: 'Mobile Number', value: selectedStudent.student.mobile },
                  { label: 'Program & Admission Year', value: `${selectedStudent.student.program} (${selectedStudent.student.admissionYear})` },
                  { label: 'Section & Specialisation', value: `${selectedStudent.student.section} — ${selectedStudent.student.specialisation}` },
                  { label: 'Company & Designation', value: `${selectedStudent.student.company} — ${selectedStudent.student.designation}` },
                  { label: 'Joining & End Date', value: `${selectedStudent.student.startDate} to ${selectedStudent.student.endDate}` },
                  { label: 'Reporting Frequency', value: selectedStudent.student.reportingFrequency },
                  { label: 'Verification Status', value: selectedStudent.student.registrationStatus },
                  { label: 'Faculty Sign-off Status', value: selectedStudent.student.finalSignOff === 'completed' ? 'Completed' : 'Pending' }
                ].map((item) => (
                  <div key={item.label} className="border-b border-gray-50 py-2">
                    <div className="text-[10px] font-black text-gray-400 uppercase">{item.label}</div>
                    <div className="font-bold text-gray-800 mt-0.5">{item.value || 'N/A'}</div>
                  </div>
                ))}
              </div>

              {/* Offer Letter */}
              <div className="border-b border-gray-50 py-2 col-span-full">
                <div className="text-[10px] font-black text-gray-400 uppercase">Offer Letter Drive Link</div>
                {selectedStudent.student.offerLetterUrl ? (
                  <a href={selectedStudent.student.offerLetterUrl} target="_blank" rel="noopener noreferrer" className="font-bold text-[#B21B1C] hover:underline truncate block mt-0.5">{selectedStudent.student.offerLetterUrl}</a>
                ) : <span className="font-bold text-gray-800">N/A</span>}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-gray-100">
                <div className="space-y-1">
                  <h4 className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Captured HR Rep</h4>
                  {selectedStudent.hr ? (
                    <div className="text-xs space-y-0.5 text-gray-600">
                      <div>Name: <span className="font-semibold text-gray-900">{selectedStudent.hr.hrName}</span></div>
                      <div>Email: <span className="font-semibold text-gray-900">{selectedStudent.hr.hrEmail}</span></div>
                      <div>Phone: <span className="font-semibold text-gray-900">{selectedStudent.hr.hrPhone}</span></div>
                    </div>
                  ) : <div className="text-xs text-gray-400 italic">No capture</div>}
                </div>

                <div className="space-y-1">
                  <h4 className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Allocated Manager</h4>
                  {selectedStudent.manager ? (
                    <div className="text-xs space-y-0.5 text-gray-600">
                      <div>Name: <span className="font-semibold text-gray-900">{selectedStudent.manager.managerName}</span></div>
                      <div>Email: <span className="font-semibold text-gray-900">{selectedStudent.manager.managerEmail}</span></div>
                      <div>Phone: <span className="font-semibold text-gray-900">{selectedStudent.manager.managerPhone}</span></div>
                    </div>
                  ) : <div className="text-xs text-gray-400 italic">No allocation</div>}
                </div>
              </div>

              {/* Progress Evaluated Logs */}
              <div className="space-y-4 pt-6 border-t border-gray-100">
                <h4 className="text-xs uppercase font-bold text-[#B21B1C] tracking-wider border-b border-gray-100 pb-2">Periodic Report Logs</h4>
                {(!selectedStudent.reports?.taskLogs || selectedStudent.reports.taskLogs.length === 0) ? (
                  <p className="text-xs text-gray-400 italic">No reports submitted.</p>
                ) : (
                  <div className="space-y-4">
                    {selectedStudent.reports.taskLogs.map((log) => {
                      const review = selectedStudent.reports?.reviews?.find(r => r.reportNumber === log.reportNumber);
                      return (
                        <div key={log.logId} className="p-3 bg-gray-50 rounded-lg text-xs leading-relaxed text-gray-600 border border-gray-100">
                          <div className="flex justify-between font-bold text-gray-900 mb-2">
                            <span>Cycle #{log.reportNumber} ({log.dateRange})</span>
                            <span className="text-[9px] text-gray-400 uppercase">Sub: {log.submittedAt}</span>
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                              <strong>Task Details:</strong>
                              <p className="mt-0.5 text-gray-700">{log.taskDetails}</p>
                            </div>
                            <div>
                              <strong>Manager Remarks:</strong>
                              <p className="mt-0.5 text-gray-700">{review?.reviewDetails}</p>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

            </div>
            
            <div className="px-6 py-4 border-t border-gray-100 flex justify-end shrink-0">
              <Button variant="secondary" onClick={() => setSelectedStudent(null)}>
                Close Dossier
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Allocation Modal */}
      {showAllocationModal && selectedStudentForAlloc && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-in fade-in duration-200">
          <div className="bg-white max-w-md w-full max-h-[90vh] overflow-y-auto border border-gray-200 shadow-2xl rounded-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 flex flex-col">
            <div className="px-6 py-4 bg-gray-50 border-b border-gray-200 flex justify-between items-center">
              <h3 className="text-base font-black text-gray-900 uppercase">Allocate Faculty Reviewer</h3>
              <button 
                onClick={() => { setShowAllocationModal(false); setSelectedStudentForAlloc(null); setSelectedFacultyId(''); }} 
                className="text-gray-400 hover:text-gray-600 text-xl font-bold"
              >
                ×
              </button>
            </div>
            
            <div className="p-6 space-y-4 text-sm">
              <div className="bg-red-50/50 border border-red-100 rounded-xl p-4 text-xs">
                <div className="font-bold text-gray-700">Student: <span className="font-extrabold text-gray-900">{selectedStudentForAlloc.name}</span></div>
                <div className="font-bold text-gray-500 mt-1">Roll No: <span className="font-extrabold text-gray-800">{selectedStudentForAlloc.rollNo}</span></div>
              </div>

              <div>
                <label className="text-xs font-bold text-gray-700 uppercase tracking-wider block mb-1.5">Select Faculty Reviewer</label>
                <select
                  className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2.5 outline-none cursor-pointer text-sm font-semibold"
                  value={selectedFacultyId}
                  onChange={e => setSelectedFacultyId(e.target.value)}
                >
                  <option value="">-- Choose Reviewer --</option>
                  {facultyList.map(f => (
                    <option key={f.facultyId || f.id} value={f.facultyId || f.id}>
                      {f.name} ({f.specialisation})
                    </option>
                  ))}
                </select>
              </div>

              {facultyList.length === 0 && (
                <div className="text-xs text-amber-600 font-bold bg-amber-50 border border-amber-100 p-3 rounded-lg">
                  Notice: No onboarded faculty members available. Go to "Faculty Suite" to onboard them first.
                </div>
              )}
            </div>
            
            <div className="px-6 py-4 bg-gray-50 border-t border-gray-200 flex justify-end gap-3">
              <Button 
                variant="secondary" 
                onClick={() => { setShowAllocationModal(false); setSelectedStudentForAlloc(null); setSelectedFacultyId(''); }}
              >
                Cancel
              </Button>
              <Button 
                onClick={handleAllocateFaculty} 
                isLoading={isAllocatingFaculty}
                disabled={!selectedFacultyId}
              >
                Confirm Allocation
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Add Faculty Modal */}
      {showAddFacultyModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-in fade-in duration-200">
          <div className="bg-white max-w-md w-full max-h-[90vh] overflow-y-auto border border-gray-200 shadow-2xl rounded-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 flex flex-col">
            <div className="px-6 py-4 bg-gray-50 border-b border-gray-200 flex justify-between items-center">
              <h3 className="text-base font-black text-gray-900 uppercase">Onboard Academic Reviewer</h3>
              <button 
                onClick={() => { setShowAddFacultyModal(false); setNewFaculty({ name: '', email: '', phone: '', specialisation: '' }); }} 
                className="text-gray-400 hover:text-gray-600 text-xl font-bold"
              >
                ×
              </button>
            </div>
            
            <div className="p-6 space-y-4 text-sm">
              <Input
                label="Full Name"
                placeholder="e.g. Dr. Rajesh Kumar"
                value={newFaculty.name}
                onChange={e => setNewFaculty({ ...newFaculty, name: e.target.value })}
                required
              />
              <Input
                label="Institutional Email"
                placeholder="e.g. rajesh.kumar@galgotiasuniversity.edu.in"
                value={newFaculty.email}
                onChange={e => setNewFaculty({ ...newFaculty, email: e.target.value })}
                required
              />
              <Input
                label="Contact Number (10-digit)"
                placeholder="e.g. 9876543210"
                value={newFaculty.phone}
                onChange={e => setNewFaculty({ ...newFaculty, phone: e.target.value })}
                required
              />
              <div>
                <label className="text-xs font-bold text-gray-700 uppercase tracking-wider block mb-1.5">Specialisation Domain</label>
                <select
                  className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2.5 outline-none cursor-pointer text-sm font-semibold"
                  value={newFaculty.specialisation}
                  onChange={e => setNewFaculty({ ...newFaculty, specialisation: e.target.value })}
                >
                  <option value="">-- Choose Domain --</option>
                  {specialisations.map(s => (
                    <option key={s.name} value={s.name}>{s.name}</option>
                  ))}
                </select>
              </div>
            </div>
            
            <div className="px-6 py-4 bg-gray-50 border-t border-gray-200 flex justify-end gap-3">
              <Button 
                variant="secondary" 
                onClick={() => { setShowAddFacultyModal(false); setNewFaculty({ name: '', email: '', phone: '', specialisation: '' }); }}
              >
                Cancel
              </Button>
              <Button 
                onClick={handleAddFaculty} 
                isLoading={isAddingFaculty}
              >
                Onboard Faculty
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Add Admin Modal */}
      {showAddAdminModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-in fade-in duration-200">
          <div className="bg-white max-w-md w-full max-h-[90vh] overflow-y-auto border border-gray-200 shadow-2xl rounded-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 flex flex-col">
            <div className="px-6 py-4 bg-gray-50 border-b border-gray-200 flex justify-between items-center">
              <h3 className="text-base font-black text-gray-900 uppercase">Create Administrator Credentials</h3>
              <button 
                onClick={() => { setShowAddAdminModal(false); setNewAdmin({ displayName: '', email: '', password: '', role: 'admin' }); }} 
                className="text-gray-400 hover:text-gray-600 text-xl font-bold"
              >
                ×
              </button>
            </div>
            
            <div className="p-6 space-y-4 text-sm">
              <Input
                label="Display Name / Office Name"
                placeholder="e.g. SOB Dean Office"
                value={newAdmin.displayName}
                onChange={e => setNewAdmin({ ...newAdmin, displayName: e.target.value })}
                required
              />
              <Input
                label="Institutional Email"
                placeholder="e.g. admin.sob@galgotiasuniversity.edu.in"
                value={newAdmin.email}
                onChange={e => setNewAdmin({ ...newAdmin, email: e.target.value })}
                required
              />
              <Input
                label="Password"
                type="password"
                placeholder="••••••••"
                value={newAdmin.password}
                onChange={e => setNewAdmin({ ...newAdmin, password: e.target.value })}
                required
              />
              <div>
                <label className="text-xs font-bold text-gray-700 uppercase tracking-wider block mb-1.5">Administrative Role</label>
                <select
                  className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2.5 outline-none cursor-pointer text-sm font-semibold"
                  value={newAdmin.role}
                  onChange={e => setNewAdmin({ ...newAdmin, role: e.target.value })}
                >
                  <option value="admin">Administrator (Regular)</option>
                  <option value="master_admin">Master Administrator (Full Access)</option>
                </select>
              </div>
            </div>
            
            <div className="px-6 py-4 bg-gray-50 border-t border-gray-200 flex justify-end gap-3">
              <Button 
                variant="secondary" 
                onClick={() => { setShowAddAdminModal(false); setNewAdmin({ displayName: '', email: '', password: '', role: 'admin' }); }}
              >
                Cancel
              </Button>
              <Button 
                onClick={handleAddAdmin} 
                isLoading={isAddingAdmin}
              >
                Create Administrator
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
