import React, { useEffect, useState } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { v4 as uuidv4 } from 'uuid';
import { Button, Input } from './ui';
import { StudentDetails, Report } from '../types';
import { format, addDays } from 'date-fns';

export default function ReportForm() {
  const { studentId, reportNumber } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const isFinal = new URLSearchParams(location.search).get('isFinal') === 'true';

  const [student, setStudent] = useState<StudentDetails | null>(null);
  const [task, setTask] = useState('');
  const [review, setReview] = useState('');
  const [dateRange, setDateRange] = useState('');
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Final Report states
  const [q1OverallPerformance, setQ1OverallPerformance] = useState(0);
  const [q2LikelyToHire, setQ2LikelyToHire] = useState(0);
  const [q3AreasOfImprovement, setQ3AreasOfImprovement] = useState('');

  useEffect(() => {
    const allStudents = JSON.parse(localStorage.getItem('students') || '[]');
    const current = allStudents.find((s: any) => s.id === studentId);
    if (!current) {
      alert("Invalid Report Link");
      navigate('/');
      return;
    }
    setStudent(current);

    const step = current.frequency === 'Weekly' ? 7 : 14;
    const reportNum = parseInt(reportNumber || '1', 10);
    const end = new Date(current.endDate);
    
    const currentStart = addDays(new Date(current.startDate), (reportNum - 1) * step);
    const currentEnd = addDays(currentStart, step - 1);
    const slotEnd = currentEnd > end ? end : currentEnd;

    setDateRange(`${format(currentStart, 'MMM dd, yyyy')} - ${format(slotEnd, 'MMM dd, yyyy')}`);

  }, [studentId, reportNumber, navigate]);

  const handleInitialSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const errors: string[] = [];
    if (!task.trim()) {
      errors.push("Core Task / Work Log is required");
    }
    if (!review.trim()) {
      errors.push("Manager Performance Review is required");
    }
    if (isFinal) {
      if (q1OverallPerformance === 0) {
        errors.push("Overall student performance rating is required");
      }
      if (q2LikelyToHire === 0) {
        errors.push("Manager's likelihood to hire rating is required");
      }
    }

    if (errors.length > 0) {
      setValidationErrors(errors);
      return;
    }
    setShowConfirm(true);
  };

  const confirmSubmit = async () => {
    setIsSaving(true);
    const report: Report = {
      id: uuidv4(),
      studentId: studentId as string,
      reportNumber: parseInt(reportNumber || '1', 10),
      dateRange,
      task,
      performanceReview: review,
      q1OverallPerformance: isFinal ? q1OverallPerformance : undefined,
      q2LikelyToHire: isFinal ? q2LikelyToHire : undefined,
      q3AreasOfImprovement: isFinal ? q3AreasOfImprovement : undefined,
      createdAt: new Date().toISOString()
    };

    const existing = JSON.parse(localStorage.getItem('reports') || '[]');
    localStorage.setItem('reports', JSON.stringify([...existing, report]));

    try {
      const response = await fetch('/api/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...report, rollNo: student?.rollNo, frequency: student?.frequency }),
      });
      if (response.ok) {
        const result = await response.json();
        if (result.warning || result.sheetSynced === false) {
          alert(`Warning: ${result.warning || 'Your report may not have been saved to the Google Sheet.'} Your session is stored locally.`);
        }
      }
    } catch (err) {
      console.error(err);
      alert("Note: There was an issue saving the report to Google Sheets. Your session is stored locally.");
    } finally {
      setIsSaving(false);
      navigate('/dashboard');
    }
  };

  const renderStars = (value: number, setter: (val: number) => void) => {
    return (
      <div className="flex gap-2 mt-2">
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            onClick={() => setter(star)}
            className={`text-2xl transition-colors focus:outline-none ${star <= value ? 'text-[#B21B1C]' : 'text-gray-300 hover:text-gray-400'}`}
          >
            ★
          </button>
        ))}
      </div>
    );
  };

  if (!student) return null;

  return (
    <div className="w-full relative p-4 sm:p-10 lg:p-12">
      <div className="mb-10 border-b border-gray-200 pb-6 flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 border-l-4 border-[#B21B1C] pl-3">{student.frequency} Report 0{reportNumber}</h2>
          <p className="text-sm font-semibold text-gray-500 mt-2 ml-4">{dateRange}</p>
        </div>
      </div>

      <div className="bg-gray-50 p-6 border border-gray-200 rounded-md mb-8 flex flex-col md:flex-row justify-between text-sm md:items-center">
         <div>
            <span className="text-xs font-bold text-gray-500 uppercase tracking-widest">Student</span>
            <div className="font-semibold mt-1 text-gray-900">{student.name} ({student.rollNo})</div>
         </div>
      </div>

      <form onSubmit={handleInitialSubmit} className="space-y-8">
        <div>
          <div className="flex justify-between items-baseline mb-2">
            <label className="block text-sm font-bold text-gray-800">
              Core Task / Work Log
            </label>
            <span className="text-xs font-semibold text-gray-500">To be filled by: <strong className="text-gray-900">Reporting Manager</strong></span>
          </div>
          <textarea
            className="w-full h-40 bg-white border border-gray-300 rounded-md p-4 text-sm outline-none focus:border-[#B21B1C] focus:ring-1 focus:ring-[#B21B1C] resize-none leading-relaxed transition-all"
            placeholder="Describe the tasks, projects, or learning activities..."
            value={task}
            onChange={e => setTask(e.target.value)}
          />
        </div>

        <div>
           <div className="flex justify-between items-baseline mb-2">
             <label className="block text-sm font-bold text-gray-800">
               Manager Performance Review
             </label>
             <span className="text-xs font-semibold text-gray-500">To be filled by: <strong className="text-gray-900">{student.managerName || 'Reporting Manager'}</strong></span>
           </div>
          
          <textarea
            className="w-full h-40 bg-white border border-gray-300 rounded-md p-4 text-sm outline-none focus:border-[#B21B1C] focus:ring-1 focus:ring-[#B21B1C] resize-none leading-relaxed transition-all"
            placeholder="Manager's evaluation of the tasks performed..."
            value={review}
            onChange={e => setReview(e.target.value)}
          />
        </div>

        {isFinal && (
          <div className="pt-6 border-t border-gray-200 mt-8 space-y-8">
            <div>
              <h3 className="text-xl font-bold text-gray-900 mb-6">Final Assessment</h3>
            </div>
            
            <div>
              <label className="block text-sm font-bold text-gray-800">
                Q1) How was the overall performance of the student?
              </label>
              {renderStars(q1OverallPerformance, setQ1OverallPerformance)}
            </div>

            <div>
              <label className="block text-sm font-bold text-gray-800">
                Q2) How likely are you to hire the student?
              </label>
              {renderStars(q2LikelyToHire, setQ2LikelyToHire)}
            </div>

            <div>
              <label className="block text-sm font-bold text-gray-800 mb-2">
                Q3) What are the areas of improvement? <span className="text-gray-500 font-normal">(Optional)</span>
              </label>
              <Input 
                value={q3AreasOfImprovement}
                onChange={(e) => setQ3AreasOfImprovement(e.target.value)}
                placeholder="Enter areas of improvement..."
              />
            </div>
          </div>
        )}

        <div className="flex flex-col sm:flex-row justify-end items-center pt-6 gap-4">
          <Button variant="secondary" type="button" onClick={() => navigate(-1)} className="w-full sm:w-auto px-12">Cancel</Button>
          <Button type="submit" className="w-full sm:w-auto px-12">Submit Report</Button>
        </div>
      </form>

      {/* Confirmation Modal */}
      {showConfirm && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white p-8 sm:p-10 max-w-md border border-gray-300 rounded-md shadow-xl text-center animate-in fade-in zoom-in duration-200">
            <h3 className="text-xl font-bold mb-4 text-gray-900">Confirm Submission?</h3>
            <p className="text-sm text-gray-600 mb-8 leading-relaxed">
              Are you sure you want to submit this reporting session? You will not be able to change these evaluations later.
            </p>
            <div className="flex gap-4 justify-center">
              <Button variant="secondary" onClick={() => setShowConfirm(false)}>Cancel</Button>
              <Button isLoading={isSaving} onClick={confirmSubmit}>Yes, Confirm</Button>
            </div>
          </div>
        </div>
      )}

      {/* Validation Errors Modal Overlay */}
      {validationErrors.length > 0 && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white p-6 sm:p-8 max-w-md border border-gray-300 w-full rounded-md shadow-xl text-left animate-in fade-in zoom-in duration-200">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-100 mb-4 scale-110">
              <svg className="h-6 w-6 text-[#B21B1C]" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9-.75a9 9 0 1118 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
              </svg>
            </div>
            <h3 className="text-xl font-bold mb-3 text-gray-900 text-center">Missing Incomplete Evaluations</h3>
            <p className="text-sm text-gray-500 mb-4 text-center leading-relaxed font-semibold">
              Please fill out and complete the following mandatory inputs:
            </p>
            <div className="max-h-60 overflow-y-auto mb-6 bg-red-50/50 p-4 rounded-md border border-red-100 space-y-2.5">
              {validationErrors.map((err, idx) => (
                <div key={idx} className="flex items-start gap-2 text-xs font-semibold text-gray-700">
                  <span className="text-[#B21B1C] select-none text-base leading-none">•</span>
                  <span>{err}</span>
                </div>
              ))}
            </div>
            <div className="flex justify-center">
              <Button className="w-full" onClick={() => setValidationErrors([])}>Okay, Got it</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
