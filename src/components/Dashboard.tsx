import React, { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Input } from './ui';
import { StudentDetails, Report } from '../types';
import { addDays, format, differenceInDays } from 'date-fns';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';

export default function Dashboard() {
  const navigate = useNavigate();
  const [student, setStudent] = useState<StudentDetails | null>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const [showManagerUpdate, setShowManagerUpdate] = useState(false);
  const [isUpdatingManager, setIsUpdatingManager] = useState(false);
  const [isExportingPDF, setIsExportingPDF] = useState(false);
  const [updatedManager, setUpdatedManager] = useState({ name: '', desig: '', email: '', phone: '' });
  const dashboardRef = useRef<HTMLDivElement>(null);
  
  useEffect(() => {
    const studentId = localStorage.getItem('currentStudentId');
    if (!studentId) {
      navigate('/');
      return;
    }

    const allStudents = JSON.parse(localStorage.getItem('students') || '[]');
    const current = allStudents.find((s: any) => s.id === studentId);
    if (!current) {
      navigate('/');
      return;
    }
    setStudent(current);

    const allReports = JSON.parse(localStorage.getItem('reports') || '[]');
    setReports(allReports.filter((r: any) => r.studentId === studentId));

  }, [navigate]);

  if (!student) return null;

  const daysSinceStart = differenceInDays(new Date(), new Date(student.startDate));
  const isManagerMandatory = student.managerProvidedDetailsLater && daysSinceStart >= 4;

  const handleUpdateManager = async () => {
    if (!updatedManager.name || !updatedManager.desig || !updatedManager.email || !updatedManager.phone) {
      alert("Please fill all manager details.");
      return;
    }
    
    setIsUpdatingManager(true);
    
    const updatedStudent = {
      ...student,
      managerName: updatedManager.name,
      managerDesignation: updatedManager.desig,
      managerEmail: updatedManager.email,
      managerPhone: updatedManager.phone,
      managerProvidedDetailsLater: false
    };

    try {
      const response = await fetch('/api/student/manager', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentId: student.id,
          email: student.email,
          managerName: updatedManager.name,
          managerDesignation: updatedManager.desig,
          managerEmail: updatedManager.email,
          managerPhone: updatedManager.phone,
        }),
      });

      if (!response.ok) {
        throw new Error(`Failed to save manager info: Server responded with status ${response.status}`);
      }

      const result = await response.json();
      if (result.warning || result.sheetSynced === false) {
        alert(`Warning: ${result.warning || 'Manager details may not have been saved to the Google Sheet.'} Your session is updated locally.`);
      }

      const allStudents = JSON.parse(localStorage.getItem('students') || '[]');
      const newStudents = allStudents.map((s: any) => s.id === student.id ? updatedStudent : s);
      localStorage.setItem('students', JSON.stringify(newStudents));
      setStudent(updatedStudent);
      setShowManagerUpdate(false);
    } catch (err: any) {
      console.error("API error during manager details update:", err);
      alert("Note: There was an issue saving manager details to Google Sheets. However, your session is updated locally.");
      
      const allStudents = JSON.parse(localStorage.getItem('students') || '[]');
      const newStudents = allStudents.map((s: any) => s.id === student.id ? updatedStudent : s);
      localStorage.setItem('students', JSON.stringify(newStudents));
      setStudent(updatedStudent);
      setShowManagerUpdate(false);
    } finally {
      setIsUpdatingManager(false);
    }
  };

  const generateReportSlots = () => {
    const slots = [];
    const step = student.frequency === 'Weekly' ? 7 : 14;
    const end = new Date(student.endDate);
    let currentStart = new Date(student.startDate);
    let i = 1;

    while (currentStart < end) {
      const currentEnd = addDays(currentStart, step - 1);
      const slotEnd = currentEnd > end ? end : currentEnd;
      const dateRangeStr = `${format(currentStart, 'MMM dd, yyyy')} - ${format(slotEnd, 'MMM dd, yyyy')}`;
      
      const existingReport = reports.find(r => Number(r.reportNumber) === i);
      slots.push({ number: i, dateRange: dateRangeStr, report: existingReport });

      currentStart = addDays(currentStart, step);
      i++;
    }
    return slots;
  };

  const handleExportPDF = async () => {
    if (!student) return;
    setIsExportingPDF(true);
    try {
      const pdf = new jsPDF('p', 'mm', 'a4');
      const maxPageHeight = 275;
      let y = 20;

      // Helper function to safely handle page boundaries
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

      // Section: Personal & Internship Info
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

      // Left Column
      pdf.setFont("Helvetica", "bold");
      pdf.text("Student Name:", leftCol, y);
      pdf.setFont("Helvetica", "normal");
      pdf.text(student.name || "N/A", leftCol + 30, y);

      // Right Column
      pdf.setFont("Helvetica", "bold");
      pdf.text("Company Name:", rightCol, y);
      pdf.setFont("Helvetica", "normal");
      pdf.text(student.company || "N/A", rightCol + 32, y);
      y += 6;

      pdf.setFont("Helvetica", "bold");
      pdf.text("Roll Number:", leftCol, y);
      pdf.setFont("Helvetica", "normal");
      pdf.text(student.rollNo || "N/A", leftCol + 30, y);

      pdf.setFont("Helvetica", "bold");
      pdf.text("Designation:", rightCol, y);
      pdf.setFont("Helvetica", "normal");
      pdf.text(student.designation || "N/A", rightCol + 32, y);
      y += 6;

      pdf.setFont("Helvetica", "bold");
      pdf.text("Student Email:", leftCol, y);
      pdf.setFont("Helvetica", "normal");
      pdf.text(student.email || "N/A", leftCol + 30, y);

      pdf.setFont("Helvetica", "bold");
      pdf.text("Duration:", rightCol, y);
      pdf.setFont("Helvetica", "normal");
      pdf.text(`${student.startDate || "N/A"} to ${student.endDate || "N/A"}`, rightCol + 32, y);
      y += 6;

      pdf.setFont("Helvetica", "bold");
      pdf.text("Academic Prog:", leftCol, y);
      pdf.setFont("Helvetica", "normal");
      pdf.text(`${student.program || "N/A"} (${student.admissionYear || "N/A"})`, leftCol + 30, y);

      pdf.setFont("Helvetica", "bold");
      pdf.text("Frequency:", rightCol, y);
      pdf.setFont("Helvetica", "normal");
      pdf.text(student.frequency || "N/A", rightCol + 32, y);
      y += 10;

      // Section: Manager Details
      pdf.setFont("Helvetica", "bold");
      pdf.setFontSize(11);
      pdf.setTextColor(100, 100, 100);
      pdf.text("REPORTING MANAGER DETAILS", 14, y);
      y += 6;

      pdf.setFont("Helvetica", "normal");
      pdf.setFontSize(10);
      pdf.setTextColor(60, 60, 60);

      if (student.managerProvidedDetailsLater) {
        pdf.text("Manager Details: Pending Assignment", 14, y);
        y += 8;
      } else {
        pdf.setFont("Helvetica", "bold");
        pdf.text("Manager Name:", leftCol, y);
        pdf.setFont("Helvetica", "normal");
        pdf.text(student.managerName || "N/A", leftCol + 30, y);

        pdf.setFont("Helvetica", "bold");
        pdf.text("Manager Email:", rightCol, y);
        pdf.setFont("Helvetica", "normal");
        pdf.text(student.managerEmail || "N/A", rightCol + 32, y);
        y += 6;

        pdf.setFont("Helvetica", "bold");
        pdf.text("Designation:", leftCol, y);
        pdf.setFont("Helvetica", "normal");
        pdf.text(student.managerDesignation || "N/A", leftCol + 30, y);

        pdf.setFont("Helvetica", "bold");
        pdf.text("Contact:", rightCol, y);
        pdf.setFont("Helvetica", "normal");
        pdf.text(student.managerPhone || "N/A", rightCol + 32, y);
        y += 10;
      }

      pdf.setLineWidth(0.4);
      pdf.setDrawColor(200, 200, 200);
      pdf.line(14, y, 196, y);
      y += 10;

      // Section: Reporting Logs Title
      pdf.setFont("Helvetica", "bold");
      pdf.setFontSize(12);
      pdf.setTextColor(100, 100, 100);
      pdf.text(`WEEKLY PROGRESS REPORT LOGS (${reports.length} SUBMITTED)`, 14, y);
      y += 8;

      if (reports.length === 0) {
        pdf.setFont("Helvetica", "italic");
        pdf.setFontSize(10);
        pdf.setTextColor(120, 120, 120);
        pdf.text("No internship reports have been submitted yet.", 14, y);
      } else {
        // Sort reports by reportNumber
        const sortedReports = [...reports].sort((a, b) => Number(a.reportNumber) - Number(b.reportNumber));

        sortedReports.forEach((r) => {
          checkPageBreak(30);

          // Report Sub-Header
          pdf.setFont("Helvetica", "bold");
          pdf.setFontSize(11);
          pdf.setTextColor(178, 27, 28); // #B21B1C
          pdf.text(`Report #${r.reportNumber} (${r.dateRange || "N/A"})`, 14, y);
          y += 6;

          pdf.setFontSize(10);
          pdf.setTextColor(50, 50, 50);

          // Tasks completed
          pdf.setFont("Helvetica", "bold");
          pdf.text("Core Tasks Completed:", 14, y);
          y += 5;

          pdf.setFont("Helvetica", "normal");
          const taskLines = pdf.splitTextToSize(r.task || "No tasks logged.", 182);
          taskLines.forEach((line: string) => {
            checkPageBreak(5);
            pdf.text(line, 14, y);
            y += 5;
          });
          y += 2;

          // Performance Review
          checkPageBreak(15);
          pdf.setFont("Helvetica", "bold");
          pdf.text("Manager's Performance Review & Feedback:", 14, y);
          y += 5;

          pdf.setFont("Helvetica", "normal");
          const reviewLines = pdf.splitTextToSize(r.performanceReview || "No review logged.", 182);
          reviewLines.forEach((line: string) => {
            checkPageBreak(5);
            pdf.text(line, 14, y);
            y += 5;
          });

          y += 4;
          
          // Draw thin separator line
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

      pdf.save(`Internship_Report_${student.name}.pdf`);
    } catch (error) {
      console.error("PDF generation failed:", error);
      alert("Failed to export PDF programmatically. Falling back to browser print standard.");
      window.print();
    } finally {
      setIsExportingPDF(false);
    }
  };

  const handleExportDocx = async () => {
    // Dynamic import to avoid SSR issues if any, simple document creation
    const { Document, Packer, Paragraph, TextRun, HeadingLevel } = await import('docx');
    const { saveAs } = await import('file-saver');

    const doc = new Document({
      sections: [{
        properties: {},
        children: [
          new Paragraph({ text: `Internship Report - ${student.name}`, heading: HeadingLevel.HEADING_1 }),
          new Paragraph({ text: `Roll No: ${student.rollNo}` }),
          new Paragraph({ text: `Company: ${student.company} - ${student.designation}` }),
          new Paragraph({ text: `Duration: ${student.startDate} to ${student.endDate}` }),
          new Paragraph({ text: "" }),
          new Paragraph({ text: "Submitted Reports", heading: HeadingLevel.HEADING_2 }),
          ...reports.flatMap(r => [
            new Paragraph({ text: `Report ${r.reportNumber} (${r.dateRange})`, heading: HeadingLevel.HEADING_3 }),
            new Paragraph({ text: "Core Task Log:" }),
            new Paragraph({ text: r.task }),
            new Paragraph({ text: "" }),
            new Paragraph({ text: "Performance Review:" }),
            new Paragraph({ text: r.performanceReview }),
            new Paragraph({ text: "" })
          ])
        ]
      }]
    });

    const blob = await Packer.toBlob(doc);
    saveAs(blob, `Internship_Report_${student.name}.docx`);
  };

  const totalReports = generateReportSlots().length;
  const completedReports = reports.length;
  const progressPercent = totalReports > 0 ? Math.round((completedReports / totalReports) * 100) : 0;

  return (
    <div className="w-full relative p-4 sm:p-10 lg:p-12 print:p-0">
      
      {/* Mandatory Manager Update Modal */}
      {(isManagerMandatory || showManagerUpdate) && student.managerProvidedDetailsLater && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4 print:hidden">
            <div className="bg-white p-8 sm:p-10 max-w-md border border-gray-300 shadow-xl rounded-md w-full animate-in fade-in zoom-in duration-200">
               <h3 className="text-xl font-bold mb-4 text-gray-900">Manager Details Required</h3>
               {isManagerMandatory ? (
                  <p className="text-sm text-gray-600 mb-8 leading-relaxed">It has been 4 or more days since your joining date. You must provide your reporting manager's details to proceed.</p>
               ) : (
                  <p className="text-sm text-gray-600 mb-8 leading-relaxed">Update your manager details.</p>
               )}
               
               <div className="space-y-6">
                  <Input label="Manager Name" onChange={e => setUpdatedManager({...updatedManager, name: e.target.value})} />
                  <Input label="Manager Designation" onChange={e => setUpdatedManager({...updatedManager, desig: e.target.value})} />
                  <Input label="Manager Email" type="email" onChange={e => setUpdatedManager({...updatedManager, email: e.target.value})} />
                  <Input label="Manager Contact Number" onChange={e => setUpdatedManager({...updatedManager, phone: e.target.value})} />
                  <Button className="w-full mt-4" onClick={handleUpdateManager} disabled={isUpdatingManager}>
                     {isUpdatingManager ? "Saving..." : "Save Details"}
                  </Button>
               </div>
            </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end mb-10 print:hidden border-b border-gray-200 pb-6 gap-6">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 border-l-4 border-[#B21B1C] pl-3">Progress Dashboard</h2>
          <p className="text-sm font-semibold text-gray-500 mt-2 ml-4">Manage your {student.frequency.toLowerCase()} reports</p>
        </div>
        <div className="flex flex-col sm:flex-row text-sm gap-2.5 w-full sm:w-auto shrink-0">
           <Button 
             variant="outline" 
             onClick={handleExportPDF} 
             disabled={isExportingPDF}
             className="flex items-center justify-center gap-2 w-full sm:w-auto"
           >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              <span>{isExportingPDF ? "Exporting..." : "Export PDF"}</span>
           </Button>
           <Button 
             variant="outline" 
             onClick={handleExportDocx} 
             className="flex items-center justify-center gap-2 w-full sm:w-auto"
           >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><path d="M16 13H8"/><path d="M16 17H8"/><path d="M10 9H8"/></svg>
              <span>Export DOCX</span>
           </Button>
        </div>
      </div>

      <div ref={dashboardRef} className="pb-8">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6 mb-10">
           <div className="bg-white/50 p-5 sm:p-6 border border-gray-200 rounded-lg flex flex-col justify-between shadow-sm">
              <div>
                 <h3 className="text-[10px] sm:text-xs uppercase font-bold text-gray-500 tracking-wider mb-4">Student Info</h3>
                 <div className="space-y-4 text-sm">
                    <div><div className="text-[10px] font-bold text-gray-400">NAME</div> <div className="font-semibold text-gray-900 mt-0.5">{student.name}</div></div>
                    <div><div className="text-[10px] font-bold text-gray-400">ROLL NO.</div> <div className="font-semibold text-gray-900 mt-0.5">{student.rollNo}</div></div>
                 </div>
              </div>
           </div>

           <div className="bg-white/50 p-5 sm:p-6 border border-gray-200 rounded-lg flex flex-col justify-between shadow-sm">
              <div>
                <h3 className="text-[10px] sm:text-xs uppercase font-bold text-gray-500 tracking-wider mb-4">Internship Info</h3>
                <div className="space-y-4 text-sm">
                   <div><div className="text-[10px] font-bold text-gray-400">COMPANY / ROLE</div> <div className="font-semibold text-gray-900 mt-0.5">{student.company} — {student.designation}</div></div>
                   <div><div className="text-[10px] font-bold text-gray-400">DURATION</div> <div className="font-semibold text-gray-900 mt-0.5">{student.startDate} to {student.endDate}</div></div>
                </div>
              </div>
           </div>

           <div className="bg-red-50/50 p-5 sm:p-6 rounded-lg border border-red-100 flex flex-col justify-between shadow-sm">
              <div className="flex justify-between items-start mb-4">
                 <h3 className="text-[10px] sm:text-xs uppercase font-bold text-[#B21B1C] tracking-wider">Manager Info</h3>
                 {student.managerProvidedDetailsLater && !isManagerMandatory && (
                   <button onClick={() => setShowManagerUpdate(true)} className="text-[10px] sm:text-xs font-bold text-[#B21B1C] hover:underline underline-offset-2 print:hidden">Assign</button>
                 )}
              </div>
              {student.managerProvidedDetailsLater ? (
                 <div className="text-xs text-red-600 italic leading-relaxed">
                   Assignment pending. Manager details required starting 4 days after Date of Joining.
                 </div>
              ) : (
                 <div className="space-y-4 text-sm">
                   <div><div className="text-[10px] font-bold text-[#B21B1C]/60">NAME</div> <div className="font-semibold text-gray-900 mt-0.5 truncate">{student.managerName}</div></div>
                   <div><div className="text-[10px] font-bold text-[#B21B1C]/60">CONTACT</div> <div className="font-semibold text-gray-900 mt-0.5 truncate">{student.managerPhone}</div><div className="font-semibold text-gray-900 mt-0.5 truncate">{student.managerEmail}</div></div>
                 </div>
              )}
           </div>
        </div>

        <div className="bg-white border border-gray-200 rounded-lg flex flex-col overflow-hidden shadow-sm">
           <div className="px-4 sm:px-6 py-4 border-b border-gray-200 bg-gray-50 flex justify-between items-center">
              <h2 className="text-sm font-bold text-gray-900">Reporting Log ({student.frequency})</h2>
              <div className="text-xs font-semibold text-gray-500 print:hidden">Share to fill</div>
           </div>
           <div className="flex flex-col p-4 sm:p-8 space-y-6">
              {generateReportSlots().map((slot, idx) => (
                <div key={idx} className={`border-l-4 pl-4 py-2 ${slot.report ? 'border-gray-900' : 'border-gray-200'}`}>
                   <div className="flex flex-col md:flex-row md:items-start justify-between mb-2 gap-4">
                      <div>
                         <div className="flex items-center gap-3 flex-wrap">
                           <h3 className="text-sm font-bold text-gray-900">{student.frequency} Report 0{slot.number}</h3>
                           {slot.report ? (
                              <span className="text-[10px] px-2 py-0.5 bg-gray-100 text-gray-600 rounded font-bold uppercase">Locked</span>
                           ) : (
                              <span className="text-[10px] px-2 py-0.5 bg-red-50 text-[#B21B1C] rounded font-bold uppercase tracking-wide">Active</span>
                           )}
                         </div>
                         <p className="text-xs font-semibold text-gray-500 mt-1">{slot.dateRange}</p>
                      </div>
                      {!slot.report && (
                          <div className="w-full md:w-auto print:hidden">
                             <Button 
                               variant="outline" 
                               className="w-full md:w-auto text-center"
                               onClick={() => navigate(`/report/${student.id}/${slot.number}${idx === generateReportSlots().length - 1 ? '?isFinal=true' : ''}`)}
                             >
                                Fill Report Data
                             </Button>
                          </div>
                      )}
                   </div>

                   {slot.report ? (
                      <div className="mt-2 h-1 overflow-hidden shrink-0 print:hidden">
                      </div>
                   ) : (
                      <div className="mt-4 p-4 bg-gray-50 rounded-md border border-dashed border-gray-200">
                        <p className="text-xs text-gray-500 font-semibold">Awaiting Manager Input for this cycle...</p>
                      </div>
                   )}

                   {slot.report && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8 mt-6">
                         <div className="space-y-2">
                            <h5 className="text-xs font-bold text-gray-500 tracking-wider border-b border-gray-200 pb-2">Core Task Log</h5>
                            <p className="text-sm text-gray-800 whitespace-pre-wrap leading-relaxed pt-1">{slot.report.task}</p>
                         </div>
                         <div className="space-y-2">
                            <h5 className="text-xs font-bold text-gray-500 tracking-wider border-b border-gray-200 pb-2">Performance Review</h5>
                            <p className="text-sm text-gray-800 whitespace-pre-wrap leading-relaxed pt-1">{slot.report.performanceReview}</p>
                         </div>
                      </div>
                   )}
                </div>
              ))}
           </div>
        </div>

        <div className="mt-12 pt-8 border-t border-gray-200 print:hidden">
          <div className="flex justify-between text-xs font-bold text-gray-500 mb-3">
            <span>Internship Completion</span>
            <span>{progressPercent}%</span>
          </div>
          <div className="h-2 w-full bg-gray-200 rounded-full overflow-hidden">
            <div className="h-full bg-[#B21B1C] transition-all duration-500" style={{ width: `${progressPercent}%` }}></div>
          </div>
        </div>
      </div>
    </div>
  );
}
