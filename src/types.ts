// ===== User Roles =====
export type UserRole = 'admin' | 'master_admin' | 'student' | 'faculty' | 'manager';

export type Program = 'BBA' | 'MBA';
export type Frequency = 'Weekly' | 'Bi-Weekly';
export type RegistrationStatus = 'Pending' | 'Review_Pending' | 'Approved' | 'Rejected';
export type AccountStatus = 'pending_verification' | 'active' | 'disabled';

// ===== Auth Types =====
export interface AuthUser {
  userId: string;
  id?: string;
  email: string;
  role: UserRole;
  name: string;
}

export interface LoginRequest {
  emailOrRollNo: string;
  password: string;
  rememberMe?: boolean;
}

export interface LoginResponse {
  success: boolean;
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
}

export interface RegisterRequest {
  name: string;
  rollNo: string;
  email: string;
  mobile: string;
  program: Program | '';
  admissionYear: string;
  section: string;
  specialisation: string;
  company: string;
  designation: string;
  sourceOfInternship: string;
  offerLetter: string; // URL
  startDate: string;
  endDate: string;
  managerProvidedDetailsLater: boolean;
  managerName: string;
  managerDesignation: string;
  managerEmail: string;
  managerPhone: string;
  hrName: string;
  hrEmail: string;
  hrPhone: string;
  frequency: Frequency;
  password: string;
  confirmPassword: string;
}

// ===== Student Types =====
export interface StudentDetails {
  id: string;
  name: string;
  rollNo: string;
  email: string;
  mobile: string;
  program: Program | '';
  admissionYear: string;
  section: string;
  specialisation: string;
  company: string;
  designation: string;
  sourceOfInternship?: string;
  selfDeclaration?: boolean;
  offerLetter: string;
  startDate: string;
  endDate: string;
  managerProvidedDetailsLater: boolean;
  managerName: string;
  managerDesignation: string;
  managerEmail: string;
  managerPhone: string;
  hrName: string;
  hrEmail: string;
  hrPhone: string;
  frequency: Frequency;
  registrationStatus: 'Review_Pending' | 'Approved' | 'Rejected';
  assignedFacultyId?: string;
  assignedFacultyName?: string;
  assignedFacultyEmail?: string;
  submittedAfterDeadline: boolean;
  createdAt: string;
  updatedAt?: string;
}

// ===== Manager Details =====
export interface ManagerDetails {
  studentId: string;
  managerName: string;
  managerDesignation: string;
  managerEmail: string;
  managerPhone: string;
  detailsProvided: boolean;
  updatedBy: string;
  updatedAt: string;
}

// ===== HR Details =====
export interface HRDetails {
  studentId: string;
  hrName: string;
  hrEmail: string;
  hrPhone: string;
  createdAt: string;
}

// ===== Report Types =====
export interface CoreTaskLog {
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

export interface PerformanceReview {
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

// ===== Legacy Report (kept for backward compat during transition) =====
export interface Report {
  id: string;
  studentId: string;
  reportNumber: number;
  dateRange: string;
  task: string;
  performanceReview: string;
  q1OverallPerformance?: number;
  q2LikelyToHire?: number;
  q3AreasOfImprovement?: string;
  createdAt: string;
}

// ===== Verification =====
export interface VerificationStatus {
  verificationId: string;
  studentId: string;
  facultyId: string;
  status: RegistrationStatus;
  rejectedFields?: string[];
  rejectionComments?: string;
  reviewedAt?: string;
  resubmittedAt?: string;
}

export interface FieldEdit {
  editId: string;
  studentId: string;
  fieldName: string;
  originalValue: string;
  newValue: string;
  editedByRole: 'Faculty' | 'Admin';
  editedByName: string;
  editedById: string;
  editedAt: string;
}

// ===== Faculty =====
export interface FacultyDetails {
  facultyId: string;
  facultyName: string;
  facultyEmail: string;
  contactNumber: string;
  specialisation: string;
  accountStatus: 'Active' | 'Inactive';
  createdBy: string;
  createdAt: string;
}

// ===== Form Settings =====
export interface FormSettings {
  formOpen: boolean;
  deadlineDate: string;
  deadlineTime: string;
  acceptAfterDeadline: boolean;
  lastUpdatedBy: string;
  lastUpdatedAt: string;
}

// ===== Audit Log =====
export interface AuditLogEntry {
  logId: string;
  recordId: string;
  userRole: UserRole;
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

// ===== API Response =====
export interface ApiResponse<T = any> {
  success: boolean;
  message?: string;
  warning?: string;
  data?: T;
  error?: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  totalPages: number;
}
