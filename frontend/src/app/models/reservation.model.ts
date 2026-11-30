export type ReservationStatus = 'HELD' | 'CONFIRMED' | 'RELEASED' | 'EXPIRED';

export interface Part {
  sku: string;
  name: string;
  availableQuantity: number;
}

export interface Reservation {
  id: string;
  jobId: number;
  sku: string;
  quantity: number;
  owner: string;
  requestId: string;
  createdAt: string;
  expiresAt: string;
  notes: string | null;
  status: ReservationStatus;
}

export interface ReservePartRequest {
  requestId: string;
  jobId: number;
  sku: string;
  quantity: number;
  user: string;
  notes: string | null;
}

export interface ReservationResult {
  originalResult: Reservation;
  currentStatus: ReservationStatus;
}
