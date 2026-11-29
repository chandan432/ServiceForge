import { Component, OnInit } from '@angular/core';
import { Part, Reservation, ReservationResult, ReservePartRequest } from '../models/reservation.model';
import { ReservationService } from '../services/reservation.service';

@Component({
  selector: 'app-parts-reservation',
  templateUrl: './parts-reservation.component.html',
  styleUrls: ['./parts-reservation.component.css']
})
export class PartsReservationComponent implements OnInit {
  parts: Part[] = [];
  reservations: Reservation[] = [];
  jobId: number | null = null;
  sku = '';
  quantity = 1;
  user = '';
  requestId = '';
  notes = '';
  message = '';
  error = '';
  result: ReservationResult | null = null;

  constructor(private reservationsService: ReservationService) {}

  ngOnInit(): void {
    this.refreshParts();
  }

  refreshParts(): void {
    this.reservationsService.catalogue().subscribe({
      next: parts => this.parts = parts,
      error: err => this.showError(err)
    });
  }

  loadReservations(clearError = true): void {
    if (!this.jobId || this.jobId <= 0) {
      this.error = 'Enter a positive job ID.';
      return;
    }
    this.reservationsService.forJob(this.jobId).subscribe({
      next: reservations => { this.reservations = reservations; if (clearError) this.error = ''; },
      error: err => { this.reservations = []; this.showError(err); }
    });
  }

  reserve(): void {
    if (!this.jobId || !this.sku || !this.user.trim() || !this.requestId.trim() || !this.quantity || this.quantity < 1) {
      this.error = 'Enter a job, part, positive quantity, user and request ID.';
      return;
    }
    const request: ReservePartRequest = {
      jobId: this.jobId, sku: this.sku, quantity: this.quantity, user: this.user,
      requestId: this.requestId, notes: this.notes || null
    };
    this.reservationsService.reserve(request).subscribe({
      next: result => {
        this.result = result;
        this.error = '';
        this.message = `Original result: ${result.originalResult.status}; current status: ${result.currentStatus}.`;
        this.refreshParts();
        this.loadReservations();
      },
      error: err => { this.result = null; this.showError(err); this.refreshParts(); }
    });
  }

  confirm(reservation: Reservation): void {
    this.reservationsService.confirm(reservation.id).subscribe({
      next: result => this.actionComplete(`Reservation ${result.id}: ${result.status}.`),
      error: err => { this.showError(err); this.refreshParts(); this.loadReservations(false); }
    });
  }

  release(reservation: Reservation): void {
    this.reservationsService.release(reservation.id, this.user).subscribe({
      next: result => this.actionComplete(`Reservation ${result.id}: ${result.status}.`),
      error: err => { this.showError(err); this.refreshParts(); }
    });
  }

  private actionComplete(message: string): void {
    this.message = message;
    this.error = '';
    this.refreshParts();
    this.loadReservations();
  }

  private showError(err: any): void {
    this.message = '';
    this.error = err?.error?.message || 'Reservation request failed.';
  }
}
