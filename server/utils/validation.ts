/**
 * Input validation helpers used across auth and student routes.
 */

/**
 * Validates an email address against a reasonable RFC-5322-ish pattern.
 */
export function isValidEmail(email: string): boolean {
  if (!email) return false;
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return re.test(email.trim());
}

/**
 * Validates a 10-digit Indian mobile number (with optional +91 / 0 prefix).
 */
export function isValidMobile(mobile: string): boolean {
  if (!mobile) return false;
  const cleaned = mobile.trim().replace(/[\s\-()]/g, '');
  // Accept: 9876543210 | 09876543210 | +919876543210 | 919876543210
  return /^(?:\+?91|0)?[6-9]\d{9}$/.test(cleaned);
}

/**
 * Validates that a string is a well-formed http or https URL.
 */
export function isValidURL(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Returns `true` when the value is a non-empty string after trimming.
 */
export function isNonEmpty(value: string | undefined | null): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * Trims whitespace and strips HTML tags from a string.
 */
export function sanitizeString(value: string): string {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/<[^>]*>/g, '');
}

// ─── Composite validators ────────────────────────────────────────────

interface ValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Validate the full student-registration payload.
 *
 * Required fields:
 *   name, rollNo, email, mobile, program, admissionYear, section,
 *   specialisation, company, designation, offerLetterUrl, startDate,
 *   endDate, hrName, hrEmail, hrPhone, frequency, password, confirmPassword
 *
 * Manager fields are required only when `managerProvidedDetailsLater` is
 * falsy (i.e. student IS providing manager details now).
 */
export function validateRegistrationData(data: any): ValidationResult {
  const errors: string[] = [];

  // Sanitize free-text fields in-place
  if (data) {
    if (typeof data.name === 'string') data.name = sanitizeString(data.name);
    if (typeof data.rollNo === 'string') data.rollNo = sanitizeString(data.rollNo);
    if (typeof data.section === 'string') data.section = sanitizeString(data.section);
    if (typeof data.company === 'string') data.company = sanitizeString(data.company);
    if (typeof data.designation === 'string') data.designation = sanitizeString(data.designation);
    if (typeof data.managerName === 'string') data.managerName = sanitizeString(data.managerName);
    if (typeof data.managerDesignation === 'string') data.managerDesignation = sanitizeString(data.managerDesignation);
    if (typeof data.hrName === 'string') data.hrName = sanitizeString(data.hrName);
  }

  // --- basic required fields ---
  if (!isNonEmpty(data?.name)) errors.push('Student name is required.');
  if (!isNonEmpty(data?.rollNo)) errors.push('Roll number is required.');

  if (!isNonEmpty(data?.email)) {
    errors.push('Email is required.');
  } else if (!isValidEmail(data.email)) {
    errors.push('Email is not valid.');
  }

  if (!isNonEmpty(data?.mobile)) {
    errors.push('Mobile number is required.');
  } else if (!isValidMobile(data.mobile)) {
    errors.push('Mobile number is not a valid 10-digit Indian number.');
  }

  if (!isNonEmpty(data?.program)) errors.push('Program is required.');
  if (!isNonEmpty(data?.admissionYear)) errors.push('Admission year is required.');
  if (!isNonEmpty(data?.section)) errors.push('Section is required.');
  if (!isNonEmpty(data?.specialisation)) errors.push('Specialisation is required.');
  if (!isNonEmpty(data?.company)) errors.push('Company name is required.');
  if (!isNonEmpty(data?.designation)) errors.push('Designation is required.');

  if (!isNonEmpty(data?.offerLetterUrl)) {
    errors.push('Offer letter URL is required.');
  } else if (!isValidURL(data.offerLetterUrl)) {
    errors.push('Offer letter URL must be a valid http/https link.');
  }

  if (!isNonEmpty(data?.startDate)) errors.push('Start date is required.');
  if (!isNonEmpty(data?.endDate)) errors.push('End date is required.');

  // --- conditional fields based on sourceOfInternship ---
  if (data?.sourceOfInternship === 'Self Sourced') {
    if (!data?.selfDeclaration) errors.push('Self-declaration is required for Self Sourced internships.');
    
    // --- HR fields ---
    if (!isNonEmpty(data?.hrName)) errors.push('HR name is required.');
    if (!isNonEmpty(data?.hrEmail)) {
      errors.push('HR email is required.');
    } else if (!isValidEmail(data.hrEmail)) {
      errors.push('HR email is not valid.');
    }
    if (!isNonEmpty(data?.hrPhone)) {
      errors.push('HR phone is required.');
    } else if (!isValidMobile(data.hrPhone)) {
      errors.push('HR phone is not a valid number.');
    }
  }

  // --- Manager fields (required for both Campus Placement and Self Sourced) ---
  if (!data?.managerProvidedDetailsLater) {
    if (!isNonEmpty(data?.managerName)) errors.push('Manager name is required (or mark "provide later").');
    if (!isNonEmpty(data?.managerEmail)) {
      errors.push('Manager email is required (or mark "provide later").');
    } else if (!isValidEmail(data.managerEmail)) {
      errors.push('Manager email is not valid.');
    }
  }

  if (!isNonEmpty(data?.frequency)) errors.push('Reporting frequency is required.');

  // --- password ---
  if (!isNonEmpty(data?.password)) {
    errors.push('Password is required.');
  } else {
    if (data.password.length < 8) {
      errors.push('Password must be at least 8 characters.');
    }
    if (!/[A-Z]/.test(data.password)) {
      errors.push('Password must contain at least one uppercase letter.');
    }
    if (!/[a-z]/.test(data.password)) {
      errors.push('Password must contain at least one lowercase letter.');
    }
    if (!/\d/.test(data.password)) {
      errors.push('Password must contain at least one number.');
    }
    if (!/[!@#$%^&*(),.?":{}|<>]/.test(data.password)) {
      errors.push('Password must contain at least one special character.');
    }
  }

  if (data?.password !== data?.confirmPassword) {
    errors.push('Password and confirm-password do not match.');
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Validate login payload (email-or-rollNo + password).
 */
export function validateLoginData(data: any): ValidationResult {
  const errors: string[] = [];

  if (!isNonEmpty(data?.emailOrRollNo)) {
    errors.push('Email or roll number is required.');
  }

  if (!isNonEmpty(data?.password)) {
    errors.push('Password is required.');
  }

  return { valid: errors.length === 0, errors };
}
