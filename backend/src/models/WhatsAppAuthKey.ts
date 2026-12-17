import mongoose, { Document, Schema } from 'mongoose';

export interface IWhatsAppAuthKey extends Document {
  keyId: string;
  data: string;
  updatedAt: Date;
}

const WhatsAppAuthKeySchema = new Schema<IWhatsAppAuthKey>(
  {
    keyId: { type: String, required: true, unique: true, index: true },
    data: { type: String, required: true },
  },
  { timestamps: true }
);

export const WhatsAppAuthKey = mongoose.model<IWhatsAppAuthKey>(
  'WhatsAppAuthKey',
  WhatsAppAuthKeySchema
);
