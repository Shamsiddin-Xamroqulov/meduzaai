import { Injectable } from '@nestjs/common';
import { DoctorUpdatesGateway } from './doctor-updates.gateway';

@Injectable()
export class RealtimeService {
  constructor(private readonly doctorUpdatesGateway: DoctorUpdatesGateway) {}

  publishDoctorPatientsChanged(input: {
    doctorId: string;
    reason:
      | 'patient_created'
      | 'patient_status_updated'
      | 'patient_updated'
      | 'queue_updated';
    responseId?: string;
  }) {
    this.doctorUpdatesGateway.emitDoctorPatientsChanged(input.doctorId, {
      doctorId: input.doctorId,
      reason: input.reason,
      responseId: input.responseId,
      at: new Date().toISOString(),
    });
  }
}
