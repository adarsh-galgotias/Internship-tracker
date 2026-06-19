import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Input, Select, Button } from './ui';
import { StudentDetails } from '../types';
import { differenceInDays } from 'date-fns';

export default function RegistrationForm() {
  const navigate = useNavigate();
  const [formData, setFormData] = useState<any>({
    name: localStorage.getItem('sso_name') || '',
    rollNo: localStorage.getItem('sso_rollNo') || '',
    email: localStorage.getItem('sso_email') || '',
    mobile: localStorage.getItem('sso_phone') || '',
    program: localStorage.getItem('sso_program') || '',
    admissionYear: localStorage.getItem('sso_admissionYear') || '',
    section:  localStorage.getItem('sso_section') || '',
    specialisation: '',
    company: '',
    designation: '',
    offerLetter: '',
    startDate: '',
    endDate: '',
    managerProvidedDetailsLater: false,
    managerName: '',
    managerDesignation: '',
    managerEmail: '',
    managerPhone: '',
    hrName: '',
    hrEmail: '',
    hrPhone: '',
    frequency: 'Bi-Weekly',
    password: '',
    confirmPassword: '',
    sourceOfInternship: 'Campus Placement',
    selfDeclaration: false
  });

  const [specialisations, setSpecialisations] = useState<{ value: string; label: string }[]>([]);
  const [showConfirm, setShowConfirm] = useState(false);
  const [validationErrorsForModal, setValidationErrorsForModal] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [registrationError, setRegistrationError] = useState<string | null>(null);
  const [isRegistered, setIsRegistered] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [devVerificationLink, setDevVerificationLink] = useState<string | null>(null);
  const [devManagerLink, setDevManagerLink] = useState<string | null>(null);

  const admissionYearOptions = Array.from({ length: 6 }, (_, i) => ({
    value: (2021 + i).toString(),
    label: (2021 + i).toString()
  }));

  // Fetch specialisations on mount
  useEffect(() => {
    const fetchSpecialisations = async () => {
      try {
        const res = await fetch('/api/auth/specialisations');
        const result = await res.json();
        if (result.success && Array.isArray(result.data) && result.data.length > 0) {
          setSpecialisations(result.data.map((item: any) => ({
            value: item.name,
            label: item.name
          })));
        } else {
          throw new Error('No specialisations returned');
        }
      } catch (error) {
        console.error('Failed to fetch specialisations, using fallback:', error);
        const fallback = ['Consulting', 'HR', 'Marketing', 'Finance', 'Sales'];
        setSpecialisations(fallback.map(item => ({ value: item, label: item })));
      }
    };
    fetchSpecialisations();
  }, []);

  const isValidEmail = (email: string): boolean => {
    if (!email) return false;
    const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return re.test(email.trim());
  };

  const isValidMobile = (mobile: string): boolean => {
    if (!mobile) return false;
    const cleaned = mobile.trim().replace(/[\s\-()]/g, '');
    return /^(?:\+?91|0)?[6-9]\d{9}$/.test(cleaned);
  };

  const validate = () => {
    const newErrors: Record<string, string> = {};

    // Basic validations
    if (!formData.name?.trim()) newErrors.name = 'Full Name is required';
    if (!formData.rollNo?.trim()) newErrors.rollNo = 'Roll Number is required';
    
    if (!formData.email?.trim()) {
      newErrors.email = 'Email is required';
    } else if (!isValidEmail(formData.email)) {
      newErrors.email = 'Please enter a valid email address';
    }

    if (!formData.mobile?.trim()) {
      newErrors.mobile = 'Mobile Number is required';
    } else if (!isValidMobile(formData.mobile)) {
      newErrors.mobile = 'Please enter a valid 10-digit Indian mobile number';
    }

    if (!formData.program) newErrors.program = 'Program is required';
    if (!formData.admissionYear) newErrors.admissionYear = 'Admission Year is required';
    if (!formData.section?.trim()) newErrors.section = 'Section is required';
    
    // Checked if roll number includes 'gsob' to require specialisation safely without mutating state
    const isGsobStudent = formData.rollNo ? formData.rollNo.toLowerCase().includes('gsob') : false;

    if (isGsobStudent) {
      // Agar student GSOB hai, toh strictly check karo
      if (!formData.specialisation || !formData.specialisation.trim()) {
        newErrors.specialisation = 'Specialisation is required';
      }
    } else {
      // Agar GSOB nahi hai, toh newErrors mein specialisation daalo hi mat
      // Aur sath hi main React state se purana bacha-kucha error bhi delete kar do
      setErrors(prev => {
        const copy = { ...prev };
        delete copy.specialisation;
        return copy;
      });
    }

    if (!formData.password) {
      newErrors.password = 'Password is required';
    } else {
      if (formData.password.length < 8) {
        newErrors.password = 'Password must be at least 8 characters';
      } else if (!/[A-Z]/.test(formData.password)) {
        newErrors.password = 'Password must contain at least one uppercase letter';
      } else if (!/[a-z]/.test(formData.password)) {
        newErrors.password = 'Password must contain at least one lowercase letter';
      } else if (!/\d/.test(formData.password)) {
        newErrors.password = 'Password must contain at least one number';
      } else if (!/[!@#$%^&*(),.?\":{}|<>]/.test(formData.password)) {
        newErrors.password = 'Password must contain at least one special character';
      }
    }

    if (formData.password !== formData.confirmPassword) {
      newErrors.confirmPassword = 'Passwords do not match';
    }

    // Internship validation
    if (!formData.company?.trim()) newErrors.company = 'Company is required';
    if (!formData.designation?.trim()) newErrors.designation = 'Designation is required';
    
    if (!formData.offerLetter?.trim()) {
      newErrors.offerLetter = 'Offer Letter link is required';
    } else if (!formData.offerLetter.trim().startsWith('http://') && !formData.offerLetter.trim().startsWith('https://')) {
      newErrors.offerLetter = 'Please enter a valid URL starting with http:// or https://';
    }

    if (!formData.startDate) newErrors.startDate = 'Start date is required';
    if (!formData.endDate) newErrors.endDate = 'End date is required';

    if (formData.sourceOfInternship === 'Self Sourced') {
      if (!formData.selfDeclaration) {
        newErrors.selfDeclaration = 'You must accept the self-declaration to proceed';
      }
      
      // HR validation is mandatory for Self Sourced
      if (!formData.hrName?.trim()) newErrors.hrName = 'HR Name is required for Self Sourced internships';
      if (!formData.hrEmail?.trim()) {
        newErrors.hrEmail = 'HR Email is required';
      } else if (!isValidEmail(formData.hrEmail)) {
        newErrors.hrEmail = 'Please enter a valid email address';
      }
  
      if (!formData.hrPhone?.trim()) {
        newErrors.hrPhone = 'HR Phone is required';
      } else if (!isValidMobile(formData.hrPhone)) {
        newErrors.hrPhone = 'Please enter a valid 10-digit Indian number';
      }
    }

    // Manager validation — applies to BOTH Campus Placement and Self Sourced
    if (!formData.managerProvidedDetailsLater) {
      if (!formData.managerName?.trim()) newErrors.managerName = 'Manager Name is required';
      if (!formData.managerDesignation?.trim()) newErrors.managerDesignation = 'Manager Designation is required';
      if (!formData.managerEmail?.trim()) {
        newErrors.managerEmail = 'Manager Email is required';
      } else if (!isValidEmail(formData.managerEmail)) {
        newErrors.managerEmail = 'Please enter a valid email address';
      }
      if (!formData.managerPhone?.trim()) {
        newErrors.managerPhone = 'Manager Phone is required';
      } else if (!isValidMobile(formData.managerPhone)) {
        newErrors.managerPhone = 'Please enter a valid 10-digit Indian mobile number';
      }
    }

    if (formData.startDate && formData.managerProvidedDetailsLater) {
      const daysSinceStart = differenceInDays(new Date(), new Date(formData.startDate));
      if (daysSinceStart >= 4) {
        newErrors.managerProvidedDetailsLater = `It has been 4 or more days since your Date of Joining. Manager details are now mandatory.`;
      }
    }

    setErrors(newErrors);

    // Modal validation check
    if (Object.keys(newErrors).length > 0) {
      const fieldMapping: Record<string, string> = {
        name: 'Student Full Name',
        rollNo: 'Roll Number',
        email: 'Student Email',
        mobile: 'Student Mobile Number',
        program: 'Program',
        admissionYear: 'Year of Admission',
        section: 'Section',
        specialisation: 'Specialisation',
        password: 'Password',
        confirmPassword: 'Confirm Password',
        company: 'Company / Organisation Name',
        designation: 'Internship Designation / Job Role',
        offerLetter: 'Offer Letter Drive/Shareable Link',
        startDate: 'Start Date (Date of Joining)',
        endDate: 'End Date',
        hrName: 'HR Name',
        hrEmail: 'HR Email',
        hrPhone: 'HR Phone',
        managerName: 'Reporting Manager Name',
        managerDesignation: "Reporting Manager's Designation",
        managerEmail: 'Reporting Manager Email',
        managerPhone: 'Reporting Manager Contact',
        managerProvidedDetailsLater: 'Manager details requirement'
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

  const handleInitialSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (validate()) {
      setShowConfirm(true);
    }
  };

 const confirmSubmit = async () => {
    setIsSaving(true);
    setRegistrationError(null);

    // CHANGE 1: Agar specialisation khali hai, toh backend ko 'N/A' bhej do taaki required check fail na ho
    const finalSpecialisation = formData.specialisation?.trim() || 'N/A';

    const payload = {
      ...formData,
      specialisation: finalSpecialisation,
      offerLetterUrl: formData.offerLetter
    };

    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const result = await response.json();

      if (!response.ok) {
        if (result.errors && Array.isArray(result.errors)) {
          // CHANGE 2: Backend agar galti se specialisation ka error bhejta hai, toh use filter out (delete) kar do
          const filteredBackendErrors = result.errors.filter(
            (err: string) => !err.toLowerCase().includes('specialisation')
          );
          
          if (filteredBackendErrors.length > 0) {
            setValidationErrorsForModal(filteredBackendErrors);
          } else {
            setRegistrationError('An unexpected server error occurred.');
          }
          setShowConfirm(false);
          return;
        }
        throw new Error(result.message || 'An error occurred during registration.');
      }

      setIsRegistered(true);
      if (result.devVerificationLink) {
        setDevVerificationLink(result.devVerificationLink);
      }
      if (result.devManagerLink) {
        setDevManagerLink(result.devManagerLink);
      }
      setShowConfirm(false);
    } catch (err: any) {
      console.error("API error during student registration:", err);
      setRegistrationError(err.message || 'Failed to connect to the server.');
    } finally {
      setIsSaving(false);
    }
  };

  if (isRegistered) {
    return (
      <div className="w-full relative p-6 sm:p-10 lg:p-12 max-w-2xl mx-auto text-center">
        <div className="bg-white border border-gray-200 shadow-2xl rounded-2xl p-8 sm:p-12 space-y-6">
          <div className="flex justify-center items-center h-20 w-20 mx-auto rounded-full bg-green-50 scale-110 border-2 border-green-500">
            <svg className="h-10 w-10 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h2 className="text-3xl font-extrabold text-gray-900">Registration Successful!</h2>
          <div className="p-4 bg-gray-50 border border-gray-200 rounded-lg text-left space-y-2">
            <p className="text-sm text-gray-600 leading-relaxed">
              We have sent a verification email to your address: <strong className="text-gray-900">{formData.email}</strong>.
            </p>
            <p className="text-xs text-gray-500 leading-relaxed font-semibold">
              ⚠️ Note: Please check your Spam/Junk folder if you don't receive the verification email in your inbox within a few minutes.
            </p>
          </div>

          {/* Developer SMTP Bypass Banners — only shown in local development */}
          {(devVerificationLink || devManagerLink) && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') && (
            <div className="p-5 bg-amber-50 border border-amber-200 rounded-xl text-left space-y-4 shadow-sm animate-in fade-in slide-in-from-bottom-2 duration-300">
              <div className="flex items-center gap-2 text-amber-800">
                <svg className="h-5 w-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                <h4 className="text-sm font-bold uppercase tracking-wider">Developer Sandbox Bypass</h4>
              </div>
              <p className="text-xs text-amber-700 font-semibold leading-relaxed">
                SMTP credentials are not configured in your <code className="px-1 bg-amber-100/50 rounded font-mono text-[11px]">.env</code> file. As a result, no emails can be sent. Use the following bypass links to manually proceed:
              </p>
              
              {devVerificationLink && (
                <div className="space-y-1.5 p-3 bg-white/60 rounded-lg border border-amber-100">
                  <span className="text-[11px] font-bold text-amber-800 block uppercase tracking-wider">Student Verification Link</span>
                  <a 
                    href={devVerificationLink} 
                    target="_blank" 
                    rel="noopener noreferrer" 
                    className="text-xs font-semibold text-[#B21B1C] hover:underline break-all block animate-pulse"
                  >
                    {devVerificationLink}
                  </a>
                  <button 
                    onClick={() => {
                      navigator.clipboard.writeText(devVerificationLink);
                      alert('Student verification link copied to clipboard!');
                    }}
                    className="inline-flex items-center gap-1.5 text-[10px] font-bold text-amber-800 hover:text-[#B21B1C] mt-1.5 cursor-pointer bg-amber-100 px-2 py-0.5 rounded transition-all"
                  >
                    <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" />
                    </svg>
                    Copy Link
                  </button>
                </div>
              )}

              {devManagerLink && (
                <div className="space-y-1.5 p-3 bg-white/60 rounded-lg border border-amber-100">
                  <span className="text-[11px] font-bold text-amber-800 block uppercase tracking-wider">Manager Invitation / Password Reset Link</span>
                  <a 
                    href={devManagerLink} 
                    target="_blank" 
                    rel="noopener noreferrer" 
                    className="text-xs font-semibold text-[#B21B1C] hover:underline break-all block"
                  >
                    {devManagerLink}
                  </a>
                  <button 
                    onClick={() => {
                      navigator.clipboard.writeText(devManagerLink);
                      alert('Manager invitation link copied to clipboard!');
                    }}
                    className="inline-flex items-center gap-1.5 text-[10px] font-bold text-amber-800 hover:text-[#B21B1C] mt-1.5 cursor-pointer bg-amber-100 px-2 py-0.5 rounded transition-all"
                  >
                    <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" />
                    </svg>
                    Copy Link
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="space-y-4 pt-4">
            <p className="text-sm text-gray-500 leading-relaxed">
              Once you verify your email address, your registration details will be routed to your assigned faculty supervisor for review and approval. You can then log in to submit your reports.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center pt-2">
              <Link to="/login" className="w-full sm:w-auto">
                <Button className="w-full px-8">Go to Login</Button>
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full relative p-4 sm:p-10 lg:p-12">
      <div className="mb-10">
        <h2 className="text-2xl font-bold text-gray-900 border-l-4 border-[#B21B1C] pl-3">Part I: Student Registration</h2>
        <p className="text-sm text-gray-500 mt-2 ml-4">Fill out your information, internship details, and security credentials to get started.</p>
      </div>

      <form onSubmit={handleInitialSubmit} className="space-y-12">
        {/* Section 1: Personal Details */}
        <div className="bg-white border border-gray-100 p-6 sm:p-8 rounded-xl shadow-sm space-y-6">
          <h2 className="text-xl font-bold text-gray-900 border-b border-gray-100 pb-3">Personal & Academic Details</h2>
          <div className="grid grid-cols-1 gap-y-6 gap-x-8 sm:grid-cols-2">
            <Input label="Student Full Name *" placeholder="e.g. Alex Henderson" value={formData.name || ''} onChange={e => setFormData({ ...formData, name: e.target.value })} error={errors.name} disabled={!!localStorage.getItem('sso_name')}/>
            <Input label="Roll Number *" placeholder="e.g. 21GSOB1010025" value={formData.rollNo || ''} onChange={e => setFormData({ ...formData, rollNo: e.target.value })} error={errors.rollNo} disabled={!!localStorage.getItem('sso_rollNo')}/>
            <Input label="Student Email *" type="email" placeholder="student@university.edu" value={formData.email || ''} onChange={e => setFormData({ ...formData, email: e.target.value })} error={errors.email} disabled={!!localStorage.getItem('sso_email')}/>
            <Input label="Student Mobile Number *" type="tel" placeholder="e.g. 9876543210 (10-digit)" value={formData.mobile || ''} onChange={e => setFormData({ ...formData, mobile: e.target.value })} error={errors.mobile} disabled={!!localStorage.getItem('sso_phone')}/>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select label="Source of Internship *" value={formData.sourceOfInternship} onChange={e => setFormData({ ...formData, sourceOfInternship: e.target.value as any })} options={[{ value: 'Campus Placement', label: 'Campus Placement' }, { value: 'Self Sourced', label: 'Self Sourced' }]} error={errors.sourceOfInternship} />
              <div className="hidden sm:block"></div>
              <Input label="Program *"  placeholder="e.g. Bachelor of Business Administration" value={formData.program || ''} onChange={e => setFormData({ ...formData, program: e.target.value })} error={errors.program} disabled={!!localStorage.getItem('sso_program')}/>
              {/* <Select label="Program *" value={formData.program} onChange={e => setFormData({ ...formData, program: e.target.value as any })} options={[{ value: 'BBA', label: 'BBA' }, { value: 'MBA', label: 'MBA' }]} error={errors.program} /> */}
              <Select label="Year of Admission *" value={formData.admissionYear} onChange={e => setFormData({ ...formData, admissionYear: e.target.value })} options={admissionYearOptions} error={errors.admissionYear} disabled={!!localStorage.getItem('sso_admissionYear')}/>
            </div>

            <Input label="Section *" placeholder="e.g. A, B, C" value={formData.section || ''} onChange={e => setFormData({ ...formData, section: e.target.value })} error={errors.section} disabled={!!localStorage.getItem('sso_section')}/>
            
           {formData.rollNo?.toLowerCase().includes('gsob') && (
              <div className="sm:col-span-2">
                <Select 
                  label="Academic Specialisation " 
                  value={formData.specialisation} 
                  onChange={e => setFormData((prev: any) => ({ ...prev, specialisation: e.target.value }))} 
                  options={specialisations} 
                  error={errors.specialisation} 
                />
              </div>
            )}
          </div>
        </div>
        {/* Section 2: Account Password */}
        <div className="bg-white border border-gray-100 p-6 sm:p-8 rounded-xl shadow-sm space-y-6">
          <h2 className="text-xl font-bold text-gray-900 border-b border-gray-100 pb-3">Security Credentials</h2>
          <div className="grid grid-cols-1 gap-y-6 gap-x-8 sm:grid-cols-2">
            <Input 
              label="Account Password *" 
              type={showPassword ? "text" : "password"} 
              placeholder="Minimum 8 characters" 
              value={formData.password || ''} 
              onChange={e => setFormData({ ...formData, password: e.target.value })} 
              error={errors.password}
              suffix={
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="text-gray-400 hover:text-[#B21B1C] cursor-pointer focus:outline-none flex items-center justify-center"
                  title={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                      <line x1="1" y1="1" x2="23" y2="23" />
                    </svg>
                  ) : (
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              }
            />
            <Input 
              label="Confirm Password *" 
              type={showConfirmPassword ? "text" : "password"} 
              placeholder="Re-enter password" 
              value={formData.confirmPassword || ''} 
              onChange={e => setFormData({ ...formData, confirmPassword: e.target.value })} 
              error={errors.confirmPassword}
              suffix={
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="text-gray-400 hover:text-[#B21B1C] cursor-pointer focus:outline-none flex items-center justify-center"
                  title={showConfirmPassword ? "Hide password" : "Show password"}
                >
                  {showConfirmPassword ? (
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                      <line x1="1" y1="1" x2="23" y2="23" />
                    </svg>
                  ) : (
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              }
            />
            
            <div className="sm:col-span-2 bg-gray-50 border border-gray-200 rounded-xl p-4 text-xs space-y-1.5">
              <span className="font-bold text-gray-700 block mb-1 uppercase tracking-wider">Password Complexity Requirements:</span>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-gray-500 font-semibold list-disc pl-4">
                <li>Minimum 8 characters</li>
                <li>At least one uppercase letter (A-Z)</li>
                <li>At least one lowercase letter (a-z)</li>
                <li>At least one number (0-9)</li>
                <li className="sm:col-span-2">At least one special character (e.g. ! @ # $ % ^ & * ( ) , . ? " : { } | &lt; &gt;)</li>
              </ul>
            </div>
          </div>
        </div>

        {/* Section 3: Internship Details */}
        <div className="bg-white border border-gray-100 p-6 sm:p-8 rounded-xl shadow-sm space-y-6">
          <h2 className="text-xl font-bold text-gray-900 border-b border-gray-100 pb-3">Internship Details</h2>
          <div className="grid grid-cols-1 gap-y-6 gap-x-8 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Input label="Company / Organisation Name *" placeholder="Enter full corporate legal name" value={formData.company || ''} onChange={e => setFormData({ ...formData, company: e.target.value })} error={errors.company} />
            </div>
            
            <Input label="Internship Designation / Job Role *" placeholder="e.g. Management Intern" value={formData.designation || ''} onChange={e => setFormData({ ...formData, designation: e.target.value })} error={errors.designation} />
            
            <div className="sm:col-span-2 space-y-2">
              <Input 
                label="Offer Letter Drive/Shareable Link *" 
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
              <p className="text-xs text-gray-500 leading-relaxed pt-1">
                <span className="font-semibold text-gray-700">💡 Important Tip:</span> Please first upload your Offer / Appointment letter to your **personal Google Drive (or OneDrive/Dropbox)**, set link sharing settings so that **"Anyone with the link can view / read"**, and paste that link in the field above to complete registration.
              </p>
            </div>

            <Input label="Start Date (Date of Joining) *" type="date" value={formData.startDate || ''} onChange={e => setFormData({ ...formData, startDate: e.target.value })} error={errors.startDate} />
            <Input label="End Date *" type="date" value={formData.endDate || ''} onChange={e => setFormData({ ...formData, endDate: e.target.value })} error={errors.endDate} />
          </div>
        </div>

        {/* Section 4: HR Contact Details */}
        {formData.sourceOfInternship === 'Self Sourced' && (
        <div className="bg-white border border-gray-100 p-6 sm:p-8 rounded-xl shadow-sm space-y-6">
          <h2 className="text-xl font-bold text-gray-900 border-b border-gray-100 pb-3">HR / Corporate Coordinator Contact (Mandatory)</h2>
          <p className="text-xs text-gray-500 -mt-3">Provide the details of the HR representative or corporate mentor handling your internship placement.</p>
          <div className="grid grid-cols-1 gap-y-6 gap-x-8 sm:grid-cols-3">
            <Input label="HR Coordinator Name *" placeholder="e.g. Jane Smith" value={formData.hrName || ''} onChange={e => setFormData({ ...formData, hrName: e.target.value })} error={errors.hrName} />
            <Input label="HR Coordinator Email *" type="email" placeholder="hr@company.com" value={formData.hrEmail || ''} onChange={e => setFormData({ ...formData, hrEmail: e.target.value })} error={errors.hrEmail} />
            <Input label="HR Contact Number *" placeholder="e.g. 9876543210" value={formData.hrPhone || ''} onChange={e => setFormData({ ...formData, hrPhone: e.target.value })} error={errors.hrPhone} />
          </div>
        </div>
        )}

        {/* Section 5: Reporting Manager Details */}
        <div className="bg-white border border-gray-100 p-6 sm:p-8 rounded-xl shadow-sm space-y-6">
          <h2 className="text-xl font-bold text-gray-900 border-b border-gray-100 pb-3">Reporting Manager Info</h2>
          <div>
            <div className="flex items-center gap-2">
              <input 
                type="checkbox" 
                id="later"
                className="w-4 h-4 accent-[#B21B1C] rounded-sm cursor-pointer"
                checked={formData.managerProvidedDetailsLater || false}
                onChange={e => setFormData({ ...formData, managerProvidedDetailsLater: e.target.checked })}
              />
              <label htmlFor="later" className="text-sm font-semibold text-gray-700 cursor-pointer select-none">
                Provide manager details after Date of Joining
              </label>
            </div>
            {errors.managerProvidedDetailsLater && <p className="text-sm text-red-500 mt-2 font-semibold">{errors.managerProvidedDetailsLater}</p>}
          </div>

          <div className={`grid grid-cols-1 gap-y-6 gap-x-8 sm:grid-cols-2 ${formData.managerProvidedDetailsLater ? 'opacity-50 pointer-events-none' : ''}`}>
            <Input label={`Reporting Manager Name ${formData.managerProvidedDetailsLater ? '' : '*'}`} placeholder="Manager Full Name" value={formData.managerName || ''} onChange={e => setFormData({ ...formData, managerName: e.target.value })} error={errors.managerName} disabled={formData.managerProvidedDetailsLater} />
            <Input label={`Reporting Manager Designation ${formData.managerProvidedDetailsLater ? '' : '*'}`} placeholder="e.g. Senior Business Analyst" value={formData.managerDesignation || ''} onChange={e => setFormData({ ...formData, managerDesignation: e.target.value })} error={errors.managerDesignation} disabled={formData.managerProvidedDetailsLater} />
            <Input label={`Reporting Manager Email ${formData.managerProvidedDetailsLater ? '' : '*'}`} type="email" placeholder="manager@company.com" value={formData.managerEmail || ''} onChange={e => setFormData({ ...formData, managerEmail: e.target.value })} error={errors.managerEmail} disabled={formData.managerProvidedDetailsLater} />
            <Input label={`Reporting Manager Contact ${formData.managerProvidedDetailsLater ? '' : '*'}`} placeholder="e.g. 9876543210" value={formData.managerPhone || ''} onChange={e => setFormData({ ...formData, managerPhone: e.target.value })} error={errors.managerPhone} disabled={formData.managerProvidedDetailsLater} />
          </div>
        </div>

        {/* Section 6: Reporting Frequency */}
        {(
        <div className="bg-white border border-gray-100 p-6 sm:p-8 rounded-xl shadow-sm space-y-6">
          <h2 className="text-xl font-bold text-gray-900 border-b border-gray-100 pb-3">Reporting Frequency</h2>
          <div className="grid grid-cols-1 gap-y-6 gap-x-8 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1">
                Your manager’s frequency of recording/updating your internship progress will be:
              </label>
              <div className="w-full px-3 py-2 border border-gray-300 rounded-md bg-gray-50 text-gray-700 text-sm font-medium">
                Bi-weekly (Once in two weeks)
              </div>
            </div>
            
            <div className="sm:col-span-2 p-4 bg-red-50 border border-red-100 rounded-md mt-2">
              <p className="text-xs sm:text-sm text-[#A30F16] leading-relaxed">
                <strong className="text-[#B21B1C]">IMPORTANT:</strong> Details in Part 01 (Registration) are non-changeable once submitted. Ensure all professional information matches your offer letter exactly.
              </p>
            </div>
          </div>
        </div>
        )}

        {/* Section 7: Self Declaration */}
        {formData.sourceOfInternship === 'Self Sourced' && (
          <div className="bg-white border border-gray-100 p-6 sm:p-8 rounded-xl shadow-sm space-y-6">
            <h2 className="text-xl font-bold text-gray-900 border-b border-gray-100 pb-3">Self-Declaration</h2>
            <div className="flex items-start gap-3 bg-red-50 p-4 border border-red-100 rounded-md">
              <input type="checkbox" id="selfDeclaration" className="mt-1 w-5 h-5 accent-[#B21B1C] rounded-sm cursor-pointer" checked={formData.selfDeclaration || false} onChange={e => setFormData({ ...formData, selfDeclaration: e.target.checked })} />
              <label htmlFor="selfDeclaration" className="text-sm font-semibold text-gray-800 cursor-pointer select-none leading-relaxed">
                I declare that the details provided are accurate and the internship has been self-sourced by me without the university's placement cell assistance. I take full responsibility for its authenticity.
              </label>
            </div>
            {errors.selfDeclaration && <p className="text-sm text-red-500 font-semibold">{errors.selfDeclaration}</p>}
          </div>
        )}

        {/* Submit */}
        <div className="flex flex-col sm:flex-row justify-between items-center sm:items-end pt-10 gap-4 border-t border-gray-100">
          <Button type="submit" className="w-full sm:w-auto px-12 order-2 sm:order-1">
            Submit Registration
          </Button>
          <div className="text-xs font-semibold text-gray-500 order-1 sm:order-2">Section 1/1 Completed</div>
        </div>
      </form>

      {/* Confirmation Modal Overlay */}
      {showConfirm && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white p-8 sm:p-10 max-w-md border border-gray-200 rounded-2xl shadow-2xl text-center animate-in fade-in zoom-in duration-200">
            <h3 className="text-2xl font-bold mb-4 text-gray-900">Confirm Submission?</h3>
            <p className="text-sm text-gray-500 mb-6 leading-relaxed">
              Are you sure you want to submit this registration data? You will not be able to edit any details once submitted.
            </p>
            
            {registrationError && (
              <div className="mb-6 p-3 bg-red-50 border border-red-100 text-red-600 text-xs rounded-md text-left font-semibold">
                ⚠️ {registrationError}
              </div>
            )}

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
          <div className="bg-white p-6 sm:p-8 max-w-md border border-gray-200 w-full rounded-2xl shadow-2xl text-left animate-in fade-in zoom-in duration-200">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-100 mb-4 scale-110">
              <svg className="h-6 w-6 text-[#B21B1C]" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9-.75a9 9 0 1118 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
              </svg>
            </div>
            <h3 className="text-xl font-bold mb-3 text-gray-900 text-center">Form Submission Failed</h3>
            <p className="text-sm text-gray-500 mb-4 text-center leading-relaxed font-semibold">
              Please correct or complete the following mandatory fields:
            </p>
            <div className="max-h-60 overflow-y-auto mb-6 bg-red-50/50 p-4 rounded-lg border border-red-100 space-y-2.5">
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