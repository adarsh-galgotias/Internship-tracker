import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Input, Select, Button } from './ui';
import { differenceInDays } from 'date-fns';

export default function RegistrationForm() {
  const navigate = useNavigate();
  const [formData, setFormData] = useState<any>({
    name: '',
    rollNo: localStorage.getItem('sso_rollNo') || '',
    email: localStorage.getItem('sso_email') || '',
    mobile: localStorage.getItem('sso_phone') || '',
    program: localStorage.getItem('sso_program') || '',
    admissionYear: '',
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

  // ─── 🟢 MOODLE PRE-FILL LOGIC ──────────────────────────────────────────────
  useEffect(() => {
    const ssoEmail = localStorage.getItem('sso_email');
    const ssoName = localStorage.getItem('sso_name');
    const ssoPhone = localStorage.getItem('sso_phone');
    const ssoRollNo = localStorage.getItem('sso_rollNo');
    const ssoAdmissionYear = localStorage.getItem('sso_admissionYear');
    const ssoSection = localStorage.getItem('sso_section'); 

    console.log(ssoSection + "Adarsh Kumar Shah");
    console.log("📊 Raw SSO Section from LocalStorage:", ssoSection);

    if (ssoEmail) {
      setFormData((prev: any) => ({
        ...prev,
        email: ssoEmail,
        name: ssoName || prev.name,
        mobile: ssoPhone || prev.mobile, 
        rollNo: ssoRollNo || prev.rollNo,
        admissionYear: ssoAdmissionYear || prev.admissionYear,
        section: ssoSection || prev.section 
      }));
      
      console.log("📝 Pre-filled student data with section:", ssoSection);
    }
  }, []);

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
    if (formData.rollNo?.toLowerCase().includes('gsob')) {
      if (!formData.specialisation) {
        newErrors.specialisation = 'Specialisation is required';
      }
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
    } else {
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
    }

    if (formData.startDate && formData.managerProvidedDetailsLater) {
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

    // Safeguard the payload: clear specialisation value if it is an SCSE student
    const finalSpecialisation = formData.rollNo?.toLowerCase().includes('gsob') ? formData.specialisation : '';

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
          setValidationErrorsForModal(result.errors);
          setShowConfirm(false);
          return;
        }
        throw new Error(result.message || 'An error occurred during registration.');
      }

      setIsRegistered(true);
      if (result.devVerificationLink) setDevVerificationLink(result.devVerificationLink);
      if (result.devManagerLink) setDevManagerLink(result.devManagerLink);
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

          {(devVerificationLink || devManagerLink) && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') && (
            <div className="p-5 bg-amber-50 border border-amber-200 rounded-xl text-left space-y-4 shadow-sm animate-in fade-in slide-in-from-bottom-2 duration-300">
              <div className="flex items-center gap-2 text-amber-800">
                <svg className="h-5 w-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                <h4 className="text-sm font-bold uppercase tracking-wider">Developer Sandbox Bypass</h4>
              </div>
              <p className="text-xs text-amber-700 font-semibold leading-relaxed">
                SMTP credentials are not configured. Use links below to manually proceed:
              </p>
              
              {devVerificationLink && (
                <div className="space-y-1.5 p-3 bg-white/60 rounded-lg border border-amber-100">
                  <span className="text-[11px] font-bold text-amber-800 block uppercase tracking-wider">Student Verification Link</span>
                  <a href={devVerificationLink} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-[#B21B1C] hover:underline break-all block animate-pulse">
                    {devVerificationLink}
                  </a>
                </div>
              )}

              {devManagerLink && (
                <div className="space-y-1.5 p-3 bg-white/60 rounded-lg border border-amber-100">
                  <span className="text-[11px] font-bold text-amber-800 block uppercase tracking-wider">Manager Invitation Link</span>
                  <a href={devManagerLink} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-[#B21B1C] hover:underline break-all block">
                    {devManagerLink}
                  </a>
                </div>
              )}
            </div>
          )}

          <div className="space-y-4 pt-4">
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
            <Input label="Student Full Name *" placeholder="e.g. Alex Henderson" value={formData.name || ''} onChange={e => setFormData((prev: any) => ({ ...prev, name: e.target.value }))} error={errors.name} />
            <Input label="Roll Number *" placeholder="e.g. 21GSOB1010025" value={formData.rollNo || ''} onChange={e => setFormData((prev: any) => ({ ...prev, rollNo: e.target.value }))} error={errors.rollNo} />
            <Input label="Student Email *" type="email" placeholder="student@university.edu" value={formData.email || ''} onChange={e => setFormData((prev: any) => ({ ...prev, email: e.target.value }))} error={errors.email} />
            <Input label="Student Mobile Number *" type="tel" placeholder="e.g. 9876543210 (10-digit)" value={formData.mobile || ''} onChange={e => setFormData((prev: any) => ({ ...prev, mobile: e.target.value }))} error={errors.mobile} />
            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select label="Source of Internship *" value={formData.sourceOfInternship} onChange={e => setFormData((prev: any) => ({ ...prev, sourceOfInternship: e.target.value as any }))} options={[{ value: 'Campus Placement', label: 'Campus Placement' }, { value: 'Self Sourced', label: 'Self Sourced' }]} error={errors.sourceOfInternship} />
              <div className="hidden sm:block"></div>
              <Input label="Program *"  placeholder="e.g. Bachelor of Business Administration" value={formData.program || ''} onChange={e => setFormData({ ...formData, program: e.target.value })} error={errors.program} />
              {/* <Select label="Program *" value={formData.program} onChange={e => setFormData({ ...formData, program: e.target.value as any })} options={[{ value: 'BBA', label: 'BBA' }, { value: 'MBA', label: 'MBA' }]} error={errors.program} /> */}
              <Select label="Year of Admission *" value={formData.admissionYear} onChange={e => setFormData({ ...formData, admissionYear: e.target.value })} options={admissionYearOptions} error={errors.admissionYear} />
            </div>

            <Input label="Section *" placeholder="e.g. A, B, C" value={formData.section || ''} onChange={e => setFormData((prev: any) => ({ ...prev, section: e.target.value }))} error={errors.section} />
            
            {formData.rollNo?.toLowerCase().includes('gsob') && (
              <div className="sm:col-span-2">
                <Select 
                  label="Academic Specialisation *" 
                  value={formData.specialisation} 
                  onChange={e => setFormData((prev: any) => ({ ...prev, specialisation: e.target.value }))} 
                  options={specialisations} 
                  error={errors.specialisation} 
                />
              </div>
            )}
          </div>
        </div>

        {/* Section 2: Security Credentials */}
        <div className="bg-white border border-gray-100 p-6 sm:p-8 rounded-xl shadow-sm space-y-6">
          <h2 className="text-xl font-bold text-gray-900 border-b border-gray-100 pb-3">Security Credentials</h2>
          <div className="grid grid-cols-1 gap-y-6 gap-x-8 sm:grid-cols-2">
            <Input 
              label="Account Password *" 
              type={showPassword ? "text" : "password"} 
              placeholder="Minimum 8 characters" 
              value={formData.password || ''} 
              onChange={e => setFormData((prev: any) => ({ ...prev, password: e.target.value }))} 
              error={errors.password}
              suffix={
                <button type="button" onClick={() => setShowPassword(!showPassword)} className="text-gray-400 hover:text-[#B21B1C] focus:outline-none">
                  {showPassword ? "Hide" : "Show"}
                </button>
              }
            />
            <Input 
              label="Confirm Password *" 
              type={showConfirmPassword ? "text" : "password"} 
              placeholder="Re-enter password" 
              value={formData.confirmPassword || ''} 
              onChange={e => setFormData((prev: any) => ({ ...prev, confirmPassword: e.target.value }))} 
              error={errors.confirmPassword}
              suffix={
                <button type="button" onClick={() => setShowConfirmPassword(!showConfirmPassword)} className="text-gray-400 hover:text-[#B21B1C] focus:outline-none">
                  {showConfirmPassword ? "Hide" : "Show"}
                </button>
              }
            />
          </div>
        </div>

        {/* Section 3: Internship Details */}
        <div className="bg-white border border-gray-100 p-6 sm:p-8 rounded-xl shadow-sm space-y-6">
          <h2 className="text-xl font-bold text-gray-900 border-b border-gray-100 pb-3">Intership Details</h2>
          <div className="grid grid-cols-1 gap-y-6 gap-x-8 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Input label="Company / Organisation Name *" placeholder="Enter full corporate legal name" value={formData.company || ''} onChange={e => setFormData((prev: any) => ({ ...prev, company: e.target.value }))} error={errors.company} />
            </div>
            <Input label="Internship Designation / Job Role *" placeholder="e.g. Management Intern" value={formData.designation || ''} onChange={e => setFormData((prev: any) => ({ ...prev, designation: e.target.value }))} error={errors.designation} />
            <div className="sm:col-span-2">
              <Input label="Offer Letter Drive/Shareable Link *" type="url" placeholder="https://drive.google.com/..." value={formData.offerLetter || ''} onChange={e => setFormData((prev: any) => ({ ...prev, offerLetter: e.target.value }))} error={errors.offerLetter} />
            </div>
            <Input label="Start Date (Date of Joining) *" type="date" value={formData.startDate || ''} onChange={e => setFormData((prev: any) => ({ ...prev, startDate: e.target.value }))} error={errors.startDate} />
            <Input label="End Date *" type="date" value={formData.endDate || ''} onChange={e => setFormData((prev: any) => ({ ...prev, endDate: e.target.value }))} error={errors.endDate} />
          </div>
        </div>

        {/* Section 4: HR Contact Details (Conditional) */}
        {formData.sourceOfInternship === 'Self Sourced' && (
          <div className="bg-white border border-gray-100 p-6 sm:p-8 rounded-xl shadow-sm space-y-6">
            <h2 className="text-xl font-bold text-gray-900 border-b border-gray-100 pb-3">HR Coordinator Contact (Mandatory)</h2>
            <div className="grid grid-cols-1 gap-y-6 gap-x-8 sm:grid-cols-3">
              <Input label="HR Coordinator Name *" placeholder="e.g. Jane Smith" value={formData.hrName || ''} onChange={e => setFormData((prev: any) => ({ ...prev, hrName: e.target.value }))} error={errors.hrName} />
              <Input label="HR Coordinator Email *" type="email" placeholder="hr@company.com" value={formData.hrEmail || ''} onChange={e => setFormData((prev: any) => ({ ...prev, hrEmail: e.target.value }))} error={errors.hrEmail} />
              <Input label="HR Contact Number *" placeholder="e.g. 9876543210" value={formData.hrPhone || ''} onChange={e => setFormData((prev: any) => ({ ...prev, hrPhone: e.target.value }))} error={errors.hrPhone} />
            </div>
            <div className="flex items-center gap-2 mt-4">
              <input type="checkbox" id="selfDeclaration" className="w-4 h-4 accent-[#B21B1C]" checked={formData.selfDeclaration || false} onChange={e => setFormData((prev: any) => ({ ...prev, selfDeclaration: e.target.checked }))} />
              <label htmlFor="selfDeclaration" className="text-sm text-gray-700 font-semibold cursor-pointer">I declare that this internship is self-sourced and genuine.</label>
            </div>
            {errors.selfDeclaration && <p className="text-xs text-red-500 font-semibold">{errors.selfDeclaration}</p>}
          </div>
        )}

        {/* Section 5: Reporting Manager Details */}
        <div className="bg-white border border-gray-100 p-6 sm:p-8 rounded-xl shadow-sm space-y-6">
          <h2 className="text-xl font-bold text-gray-900 border-b border-gray-100 pb-3">Reporting Manager Info</h2>
          <div className="flex items-center gap-2">
            <input type="checkbox" id="later" className="w-4 h-4 accent-[#B21B1C]" checked={formData.managerProvidedDetailsLater || false} onChange={e => setFormData((prev: any) => ({ ...prev, managerProvidedDetailsLater: e.target.checked }))} />
            <label htmlFor="later" className="text-sm font-semibold text-gray-700 cursor-pointer">Provide manager details after Date of Joining</label>
          </div>
          {errors.managerProvidedDetailsLater && <p className="text-sm text-red-500 font-semibold">{errors.managerProvidedDetailsLater}</p>}

          <div className={`grid grid-cols-1 gap-y-6 gap-x-8 sm:grid-cols-2 ${formData.managerProvidedDetailsLater ? 'opacity-50 pointer-events-none' : ''}`}>
            <Input label="Reporting Manager Name *" value={formData.managerName || ''} onChange={e => setFormData((prev: any) => ({ ...prev, managerName: e.target.value }))} error={errors.managerName} disabled={formData.managerProvidedDetailsLater} />
            <Input label="Reporting Manager Designation *" value={formData.managerDesignation || ''} onChange={e => setFormData((prev: any) => ({ ...prev, managerDesignation: e.target.value }))} error={errors.managerDesignation} disabled={formData.managerProvidedDetailsLater} />
            <Input label="Reporting Manager Email *" value={formData.managerEmail || ''} onChange={e => setFormData((prev: any) => ({ ...prev, managerEmail: e.target.value }))} error={errors.managerEmail} disabled={formData.managerProvidedDetailsLater} />
            <Input label="Reporting Manager Contact *" value={formData.managerPhone || ''} onChange={e => setFormData((prev: any) => ({ ...prev, managerPhone: e.target.value }))} error={errors.managerPhone} disabled={formData.managerProvidedDetailsLater} />
          </div>
        </div>

        {/* Submit Actions */}
        <div className="flex justify-end gap-4">
          <Button type="button" variant="secondary" onClick={() => navigate('/login')}>Cancel</Button>
          <Button type="submit">Register Account</Button>
        </div>
      </form>

      {/* Confirmation Modal */}
      {showConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white p-6 rounded-xl max-w-md w-full space-y-4">
            <h3 className="text-lg font-bold text-gray-900">Confirm Registration</h3>
            <p className="text-sm text-gray-500">Are you sure all details are correct? You will be sent an activation link to your email.</p>
            {registrationError && <p className="text-xs text-red-500 font-semibold">{registrationError}</p>}
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="secondary" onClick={() => setShowConfirm(false)} disabled={isSaving}>Review</Button>
              <Button onClick={confirmSubmit} disabled={isSaving}>{isSaving ? 'Registering...' : 'Confirm & Submit'}</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}