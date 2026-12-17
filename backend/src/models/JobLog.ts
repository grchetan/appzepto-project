import mongoose, { Document, Schema } from 'mongoose';

export type JobType =
  | 'ORDER_CONFIRMATION_EMAIL'
  | 'ORDER_WHATSAPP_NOTIFICATION'
  | 'RELEASE_EXPIRED_RESERVATION'
  | 'ABANDONED_CART_CHECK';

export interface IJobLog extends Document {
  jobType: JobType;
  queueBackend: 'bullmq' | 'in-memory';
  referenceId: string;
  status: 'QUEUED' | 'COMPLETED' | 'FAILED';
  details: Record<string, unknown>;
  createdAt: Date;
}

const JobLogSchema = new Schema<IJobLog>(
  {
    jobType: {
      type: String,
      enum: [
        'ORDER_CONFIRMATION_EMAIL',
        'ORDER_WHATSAPP_NOTIFICATION',
        'RELEASE_EXPIRED_RESERVATION',
        'ABANDONED_CART_CHECK',
      ],
      required: true,
      index: true,
    },
    queueBackend: { type: String, enum: ['bullmq', 'in-memory'], required: true },
    referenceId: { type: String, required: true, index: true },
    status: { type: String, enum: ['QUEUED', 'COMPLETED', 'FAILED'], default: 'COMPLETED' },
    details: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

JobLogSchema.index({ createdAt: -1 });

export const JobLog = mongoose.model<IJobLog>('JobLog', JobLogSchema);
