import mongoose, { Document, Schema } from 'mongoose';

export interface IIdempotencyRecord extends Document {
  key: string;
  scope: string;
  requestHash: string;
  status: 'PROCESSING' | 'COMPLETED';
  statusCode?: number;
  responseBody?: unknown;
  expiresAt: Date;
  createdAt: Date;
}

const IdempotencyRecordSchema = new Schema<IIdempotencyRecord>(
  {
    key: { type: String, required: true },
    scope: { type: String, required: true },
    requestHash: { type: String, required: true },
    status: { type: String, enum: ['PROCESSING', 'COMPLETED'], default: 'PROCESSING' },
    statusCode: { type: Number },
    responseBody: { type: Schema.Types.Mixed },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

IdempotencyRecordSchema.index({ key: 1, scope: 1 }, { unique: true });
IdempotencyRecordSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const IdempotencyRecord = mongoose.model<IIdempotencyRecord>(
  'IdempotencyRecord',
  IdempotencyRecordSchema
);
