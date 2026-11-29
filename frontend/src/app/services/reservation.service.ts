import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { Part, Reservation, ReservationResult, ReservePartRequest } from '../models/reservation.model';

@Injectable({ providedIn: 'root' })
export class ReservationService {
  private readonly baseUrl = environment.apiBaseUrl;

  constructor(private http: HttpClient) {}

  catalogue(): Observable<Part[]> {
    return this.http.get<Part[]>(`${this.baseUrl}/parts`);
  }

  forJob(jobId: number): Observable<Reservation[]> {
    return this.http.get<Reservation[]>(`${this.baseUrl}/jobs/${jobId}/reservations`);
  }

  reserve(request: ReservePartRequest): Observable<ReservationResult> {
    return this.http.post<ReservationResult>(`${this.baseUrl}/reservations`, request);
  }

  confirm(id: string): Observable<Reservation> {
    return this.http.post<Reservation>(`${this.baseUrl}/reservations/${encodeURIComponent(id)}/confirm`, {});
  }

  release(id: string, user: string): Observable<Reservation> {
    return this.http.post<Reservation>(`${this.baseUrl}/reservations/${encodeURIComponent(id)}/release`, { user });
  }
}
