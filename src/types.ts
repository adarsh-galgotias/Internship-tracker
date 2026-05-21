export type Program = 'BBA' | 'MBA';
export type Frequency = 'Weekly' | 'Bi-Weekly';

export interface StudentDetails {
  id: string; // uuid
  name: string;
  rollNo: string;
  email: string;
  program: Program | '';
  admissionYear: string;
  section: string;
  company: string;
  designation: string;
  offerLetter: string; // Filename or base64 for local
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  
  // Manager Details (Can be null if they select "will provide later")
  managerProvidedDetailsLater: boolean;
  managerName: string;
  managerDesignation: string;
  managerEmail: string;
  managerPhone: string;
  
  frequency: Frequency;
  createdAt: string;
}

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
