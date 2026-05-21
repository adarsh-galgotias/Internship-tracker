import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { v4 as uuidv4 } from 'uuid';
import { Input, Select, Button } from './ui';
import { StudentDetails } from '../types';
import { differenceInDays } from 'date-fns';

export default function RegistrationForm() {
  const navigate = useNavigate();
  const [formData, setFormData] = useState<Partial<StudentDetails>>({
    program: '',
    admissionYear: '',
    managerProvidedDetailsLater: false,
    frequency: 'Weekly'
  });
  const [showConfirm, setShowConfirm] = useState(false);
  const [validationErrorsForModal, setValidationErrorsForModal] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [checkingEmail, setCheckingEmail] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const admissionYearOptions = Array.from({ length: 6 }, (_, i) => ({
    value: (2021 + i).toString(),
    label: (2021 + i).toString()
  }));

  const validate = () => {
    const newErrors: Record<string, string> = {};
    if (!formData.name) newErrors.name = 'Name is required';
    if (!formData.rollNo) newErrors.rollNo = 'Roll No is required';
    if (!formData.email) newErrors.email = 'Email is required';
    if (!formData.program) newErrors.program = 'Program is required';
    if (!formData.admissionYear) newErrors.admissionYear = 'Admission Year is required';
    if (!formData.section) newErrors.section = 'Section is required';
    if (!formData.company) newErrors.company = 'Company is required';
    if (!formData.designation) newErrors.designation = 'Designation is required';
    
    if (!formData.offerLetter) {
      newErrors.offerLetter = 'Offer / Appointment letter Drive/Shareable link is required';
    } else if (!formData.offerLetter.trim().startsWith('http://') && !formData.offerLetter.trim().startsWith('https://')) {
      newErrors.offerLetter = 'Please enter a valid URL starting with http:// or https://';
    }

    if (!formData.startDate) newErrors.startDate = 'Start date is required';
    if (!formData.endDate) newErrors.endDate = 'End date is required';

    if (!formData.managerProvidedDetailsLater) {
      if (!formData.managerName) newErrors.managerName = 'Manager Name is required';
      if (!formData.managerDesignation) newErrors.managerDesignation = 'Manager Designation is required';
      if (!formData.managerEmail) newErrors.managerEmail = 'Manager Email is required';
      if (!formData.managerPhone) newErrors.managerPhone = 'Manager Contact is required';
    } else if (formData.startDate) {
        const daysSinceStart = differenceInDays(new Date(), new Date(formData.startDate));
        if (daysSinceStart >= 4) {
             newErrors.managerProvidedDetailsLater = `It has been 4 or more days since your Date of Joining. Manager details are now mandatory.`;
        }
    }

    setErrors(newErrors);

    if (Object.keys(newErrors).length > 0) {
      const fieldMapping: Record<string, string> = {
        name: 'Student Full Name',
        rollNo: 'Roll Number',
        email: 'Student Email',
        program: 'Program',
        admissionYear: 'Year of Admission',
        section: 'Section',
        company: 'Company / Organisation Name',
        designation: 'Internship Designation / Job Role',
        offerLetter: 'Offer Letter Drive/Shareable Link',
        startDate: 'Start Date (Date of Joining)',
        endDate: 'End Date',
        managerName: 'Reporting Manager Name',
        managerDesignation: "Reporting Manager's Designation",
        managerEmail: 'Reporting Manager Email',
        managerPhone: 'Reporting Manager Contact',
        managerProvidedDetailsLater: 'Manager details requirement checkbox'
      };

      const errorList = Object.keys(newErrors).map(key => {
        const fieldName = fieldMapping[key] || key;
        return `${fieldName}: ${newErrors[key]}`;
      });
      setValidationErrorsForModal(errorList);
    } else {
      setValidationErrorsForModal([]);
    }

    return Object.keys(newErrors).length === 0;
  };

  const handleInitialSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (validate()) {
      setCheckingEmail(true);
      try {
        const res = await fetch(`/api/student?email=${encodeURIComponent(formData.email!)}`);
        const data = await res.json();
        if (data.student) {
          navigate('/', { state: { alreadySubmitted: true } });
          return;
        }
        setShowConfirm(true);
      } catch (err) {
        console.error(err);
        setShowConfirm(true);
      } finally {
        setCheckingEmail(false);
      }
    }
  };

  const confirmSubmit = async () => {
    setIsSaving(true);
    const newStudent: StudentDetails = {
      ...(formData as StudentDetails),
      id: uuidv4(),
      createdAt: new Date().toISOString()
    };

    // Strip heavy base64 data before saving to browser's limited localStorage to avoid QuotaExceededError
    const localStudent: StudentDetails = {
      ...newStudent,
      offerLetter: newStudent.offerLetter
    };

    try {
      const existing = JSON.parse(localStorage.getItem('students') || '[]');
      localStorage.setItem('students', JSON.stringify([...existing, localStudent]));
      localStorage.setItem('currentStudentId', localStudent.id);
    } catch (err) {
      console.error("Failed to write to local storage (Quota exceeded or security restrictions):", err);
    }

    try {
      const response = await fetch('/api/student', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newStudent),
      });
      if (!response.ok) {
        throw new Error(`Failed to save to Google sheet: Server responded with status ${response.status}`);
      }
      const result = await response.json();
      if (result.warning || result.sheetSynced === false) {
        alert(`Warning: ${result.warning || 'Your data may not have been saved to the Google Sheet.'} Your session is stored locally. Please contact your coordinator if your name doesn't show up in the sheet.`);
      }
    } catch (err) {
      console.error("API error during student registration:", err);
      alert("Note: There was an issue registering with the servers. However, your session is stored locally. Please contact your coordinator if your name doesn't show up in the sheet.");
    } finally {
      setIsSaving(false);
      navigate('/dashboard');
    }
  };

  return (
    <div className="w-full relative p-4 sm:p-10 lg:p-12">
      <div className="mb-10">
        <h2 className="text-2xl font-bold text-gray-900 border-l-4 border-[#B21B1C] pl-3">Part I: Student Registration</h2>
        <p className="text-sm text-gray-500 mt-2 ml-4">Fill out your internship and manager details to get started.</p>
      </div>

      <form onSubmit={handleInitialSubmit} className="space-y-12">
        {/* Section 1: Personal Details */}
        <div className="grid grid-cols-1 gap-y-6 gap-x-8 sm:grid-cols-2">
          <Input label="Student Full Name *" placeholder="e.g. Alex Henderson" value={formData.name || ''} onChange={e => setFormData({ ...formData, name: e.target.value })} error={errors.name} />
          <Input label="Roll Number *" placeholder="e.g; XXGSOBXXXXXXX" value={formData.rollNo || ''} onChange={e => setFormData({ ...formData, rollNo: e.target.value })} error={errors.rollNo} />
          <Input label="Student Email *" type="email" placeholder="student@university.edu" value={formData.email || ''} onChange={e => setFormData({ ...formData, email: e.target.value })} error={errors.email} />
          <div className="grid grid-cols-2 gap-4">
            <Select label="Program *" value={formData.program} onChange={e => setFormData({ ...formData, program: e.target.value as any })} options={[{ value: 'BBA', label: 'BBA' }, { value: 'MBA', label: 'MBA' }]} error={errors.program} />
            <Select label="Year of Admission *" value={formData.admissionYear} onChange={e => setFormData({ ...formData, admissionYear: e.target.value })} options={admissionYearOptions} error={errors.admissionYear} />
          </div>
          <Input label="Section *" value={formData.section || ''} onChange={e => setFormData({ ...formData, section: e.target.value })} error={errors.section} />
        </div>

        {/* Section 2: Internship Details */}
        <div className="mt-8 pt-6 border-t border-gray-100">
          <h2 className="text-xl font-bold text-gray-900 mb-6">Internship Details</h2>
        </div>

        <div className="grid grid-cols-1 gap-y-6 gap-x-8 sm:grid-cols-2 pb-6 border-b border-gray-100">
          <div className="sm:col-span-2">
            <Input label="Company / Organisation Name *" placeholder="Enter full corporate legal name" value={formData.company || ''} onChange={e => setFormData({ ...formData, company: e.target.value })} error={errors.company} />
          </div>
          <Input label="Internship Designation / Job Role *" value={formData.designation || ''} onChange={e => setFormData({ ...formData, designation: e.target.value })} error={errors.designation} />
          
          <div className="col-span-1 sm:col-span-2 space-y-2">
            <Input 
              label="Google Drive / Shareable Link of Offer Letter *" 
              type="url"
              placeholder="https://drive.google.com/file/d/... or any shareable link"
              value={formData.offerLetter || ''}
              onChange={e => {
                const val = e.target.value;
                setFormData(prev => ({ ...prev, offerLetter: val }));
                if (val && (val.trim().startsWith('http://') || val.trim().startsWith('https://'))) {
                  setErrors(prev => {
                    const copy = { ...prev };
                    delete copy.offerLetter;
                    return copy;
                  });
                }
              }}
              error={errors.offerLetter}
            />
            <p className="text-xs text-gray-500 leading-relaxed pt-2">
              <span className="font-semibold text-gray-700">💡 Important Tip:</span> Please first upload your Offer / Appointment letter to your **personal Google Drive (or OneDrive/Dropbox)**, set link sharing settings so that **"Anyone with the link can view / read"**, and paste that link in the field above to complete registration.
            </p>
          </div>

          <Input label="Start Date *" type="date" value={formData.startDate || ''} onChange={e => setFormData({ ...formData, startDate: e.target.value })} error={errors.startDate} />
          <Input label="End Date *" type="date" value={formData.endDate || ''} onChange={e => setFormData({ ...formData, endDate: e.target.value })} error={errors.endDate} />
        </div>

        {/* Section 3: Manager Details */}
        <div className="grid grid-cols-1 gap-y-6 gap-x-8 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <h2 className="text-xl font-bold text-gray-900 mb-2">Manager Info</h2>
            <div className="flex items-center gap-2 mt-2">
              <input 
                type="checkbox" 
                id="later"
                className="w-4 h-4 accent-[#B21B1C] rounded-sm cursor-pointer"
                checked={formData.managerProvidedDetailsLater || false}
                onChange={e => setFormData({ ...formData, managerProvidedDetailsLater: e.target.checked })}
              />
              <label htmlFor="later" className="text-sm font-semibold text-gray-600 cursor-pointer select-none">
                Provide manager details after Date of Joining
              </label>
            </div>
            {errors.managerProvidedDetailsLater && <p className="text-sm text-red-500 mt-2 font-semibold">{errors.managerProvidedDetailsLater}</p>}
          </div>

          <div className={`sm:col-span-2 grid grid-cols-1 gap-y-6 gap-x-8 sm:grid-cols-2 ${formData.managerProvidedDetailsLater ? 'opacity-50 pointer-events-none' : ''}`}>
            <Input label={`Reporting Manager Name ${formData.managerProvidedDetailsLater ? '' : '*'}`} value={formData.managerName || ''} onChange={e => setFormData({ ...formData, managerName: e.target.value })} error={errors.managerName} disabled={formData.managerProvidedDetailsLater} />
            <Input label={`Reporting Manager's Designation ${formData.managerProvidedDetailsLater ? '' : '*'}`} value={formData.managerDesignation || ''} onChange={e => setFormData({ ...formData, managerDesignation: e.target.value })} error={errors.managerDesignation} disabled={formData.managerProvidedDetailsLater} />
            <Input label={`Reporting Manager Email ${formData.managerProvidedDetailsLater ? '' : '*'}`} type="email" value={formData.managerEmail || ''} onChange={e => setFormData({ ...formData, managerEmail: e.target.value })} error={errors.managerEmail} disabled={formData.managerProvidedDetailsLater} />
            <Input label={`Reporting Manager Contact ${formData.managerProvidedDetailsLater ? '' : '*'}`} value={formData.managerPhone || ''} onChange={e => setFormData({ ...formData, managerPhone: e.target.value })} error={errors.managerPhone} disabled={formData.managerProvidedDetailsLater} />
          </div>
        </div>

        {/* Section 4: Reporting Plan & Important Note */}
        <div className="grid grid-cols-1 gap-y-6 gap-x-8 sm:grid-cols-2">
          <div className="sm:col-span-2 w-full">
              <Select 
                label="How often you would like to record your Internship report" 
                value={formData.frequency} 
                onChange={e => setFormData({ ...formData, frequency: e.target.value as any })} 
                options={[{ value: 'Weekly', label: 'Weekly (Once in a week)' }, { value: 'Bi-Weekly', label: 'Bi-Weekly (Once in two weeks)' }]} 
                error={errors.frequency} 
              />
          </div>
          
          <div className="sm:col-span-2 p-4 bg-red-50 border border-red-100 rounded-md mt-2">
            <p className="text-xs sm:text-sm text-[#A30F16] leading-relaxed">
              <strong className="text-[#B21B1C]">IMPORTANT:</strong> Details in Part 01 (Registration) are non-changeable once submitted. Ensure all professional information matches your offer letter exactly.
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row justify-between items-center sm:items-end pt-10 gap-4 border-t border-gray-100">
          <Button type="submit" isLoading={checkingEmail} className="w-full sm:w-auto px-12 order-2 sm:order-1">
            Submit Part I
          </Button>
          <div className="text-xs font-semibold text-gray-500 order-1 sm:order-2">Section 1/2 Completed</div>
        </div>
      </form>

      {/* Confirmation Modal Overlay */}
      {showConfirm && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white p-8 sm:p-10 max-w-md border border-gray-300 rounded-md shadow-xl text-center animate-in fade-in zoom-in duration-200">
            <h3 className="text-xl font-bold mb-4 text-gray-900">Confirm Submission?</h3>
            <p className="text-sm text-gray-500 mb-8 leading-relaxed">
              Are you sure you want to submit this data? You will not be able to change any details once submitted.
            </p>
            <div className="flex gap-4 justify-center">
              <Button variant="secondary" onClick={() => setShowConfirm(false)}>Cancel</Button>
              <Button isLoading={isSaving} onClick={confirmSubmit}>Yes, Confirm</Button>
            </div>
          </div>
        </div>
      )}

      {/* Validation Errors Modal Overlay */}
      {validationErrorsForModal.length > 0 && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white p-6 sm:p-8 max-w-md border border-gray-300 w-full rounded-md shadow-xl text-left animate-in fade-in zoom-in duration-200">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-100 mb-4 scale-110">
              <svg className="h-6 w-6 text-[#B21B1C]" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9-.75a9 9 0 1118 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
              </svg>
            </div>
            <h3 className="text-xl font-bold mb-3 text-gray-900 text-center">Form Submission Failed</h3>
            <p className="text-sm text-gray-500 mb-4 text-center leading-relaxed font-semibold">
              Please correct or complete the following mandatory fields:
            </p>
            <div className="max-h-60 overflow-y-auto mb-6 bg-red-50/50 p-4 rounded-md border border-red-100 space-y-2.5">
              {validationErrorsForModal.map((err, idx) => (
                <div key={idx} className="flex items-start gap-2 text-xs font-semibold text-gray-700">
                  <span className="text-[#B21B1C] select-none text-base leading-none">•</span>
                  <span>{err}</span>
                </div>
              ))}
            </div>
            <div className="flex justify-center">
              <Button className="w-full" onClick={() => setValidationErrorsForModal([])}>Okay, Got it</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
