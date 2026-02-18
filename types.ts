export interface Expense {
  id: string;
  description: string;
  amount: number;
  category: 'bom' | 'parkering' | 'ferge' | 'annet';
  receiptImage?: string; // Base64 string of the receipt
}

export interface Detour {
  active: boolean;
  address: string;
  reason: string;
  distanceKm: number;
  isRoundTrip: boolean;
}

export interface Trip {
  id: string;
  date: string; // YYYY-MM-DD
  startAddress: string;
  destinationAddress: string;
  distanceKm: number;
  durationMinutes?: number; // Estimated driving time one way
  
  // Updated detour structure
  detour?: Detour;

  startTime: string; // HH:MM
  arrivalTime: string; // HH:MM
  returnTime?: string; // HH:MM
  purpose: string;
  isRoundTrip: boolean;
  notes?: string;
  expenses: Expense[];
  timestamp: number;
}

export interface Settings {
  defaultStartAddress: string; // Jobb
  defaultHomeAddress: string; // Hjemme
  accountantEmail: string;
  defaultPurpose: string;
  reportIntervalMonths: number;
  perKmRate: number; // Statens sats (e.g., 3.50)
  
  // Personal/Employee Info
  employeeName: string;
  employeeId: string;

  // Company/Vehicle Info
  companyName: string;
  companyOrgNumber: string;
  carRegistrationNumber: string;
}

export type View = 'home' | 'history' | 'expenses' | 'settings';

export interface ParsedTripData {
  destination: string;
  date: string;
  startTime?: string;
  arrivalTime?: string;
  returnTime?: string;
  purpose?: string;
  distanceKm?: number;
  
  // Parsing specifically for detour
  detourAddress?: string;
  detourReason?: string;
  detourKm?: number;
  detourIsRoundTrip?: boolean;
  
  startFromHome?: boolean; // New flag if user says "from home"
  
  // Parsed expenses from voice
  expenses?: Array<{
    description: string;
    amount: number;
    category: string;
  }>;

  durationMinutes?: number;
  isRoundTrip?: boolean;
}