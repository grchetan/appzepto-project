import { env } from '../config/env';
import { logger } from '../config/logger';
import { JobLog } from '../models/JobLog';
import { IOrder } from '../models/Order';
import { baileysManager } from './baileysManager';

function normalizePhone(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) return digits;
  // Default India (+91) if 10-digit mobile number supplied without country code
  if (/^\d{10}$/.test(digits)) return `+91${digits}`;
  return `+${digits}`;
}

function buildOrderMessage(order: IOrder): string {
  const itemsText = order.items
    .map((i) => `• ${i.productName} (${i.size}/${i.color}) x${i.quantity}`)
    .join('\n');

  const statusEmoji: Record<string, string> = {
    PENDING: '⏳ Order Placed (Stock Reserved)',
    PAID: '✅ Payment Confirmed',
    PROCESSING: '📦 Being Prepared / Packing',
    SHIPPED: '🚚 Shipped & On The Way',
    DELIVERED: '🎉 Delivered & Fulfilled',
    CANCELLED: '❌ Order Cancelled',
    PAYMENT_FAILED: '⚠️ Payment Failed',
    REFUNDED: '💸 Refund Issued',
  };

  const headline = statusEmoji[order.status] ?? order.status;

  return [
    `*AETHER // ATELIER*`,
    `${headline}`,
    `Order: *${order.orderNumber}*`,
    `Total: *₹${order.pricing.total.toFixed(2)}*`,
    `Payment: ${order.paymentInfo?.status ?? 'PENDING'}`,
    ``,
    itemsText,
  ].join('\n');
}

export async function sendWhatsAppMessage(
  toPhone: string,
  text: string,
  referenceId: string
): Promise<{ sent: boolean; provider: string; details?: unknown }> {
  if (env.nodeEnv === 'test') {
    return { sent: false, provider: 'test-skip' };
  }

  const targetPhone = normalizePhone(toPhone || env.whatsapp.adminPhone);
  const provider = env.whatsapp.provider;

  if (!targetPhone || targetPhone === '+') {
    return { sent: false, provider, details: 'No recipient phone configured' };
  }

  try {
    if ((provider === 'baileys' || baileysManager.isConnected()) && baileysManager.isConnected()) {
      const sent = await baileysManager.sendMessage(targetPhone, text);
      await JobLog.create({
        jobType: 'ORDER_WHATSAPP_NOTIFICATION',
        queueBackend: 'in-memory',
        referenceId,
        status: 'COMPLETED',
        details: { provider: 'baileys-qr', to: targetPhone, messageId: sent.messageId },
      });
      return { sent: true, provider: 'baileys', details: sent };
    }

    if (provider === 'meta' && env.whatsapp.metaToken && env.whatsapp.metaPhoneNumberId) {
      const resp = await fetch(
        `https://graph.facebook.com/v21.0/${env.whatsapp.metaPhoneNumberId}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.whatsapp.metaToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: targetPhone.replace('+', ''),
            type: 'text',
            text: { body: text },
          }),
        }
      );
      const body = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(`Meta WhatsApp API error (${resp.status}): ${JSON.stringify(body)}`);
      }
      await JobLog.create({
        jobType: 'ORDER_WHATSAPP_NOTIFICATION',
        queueBackend: 'in-memory',
        referenceId,
        status: 'COMPLETED',
        details: { provider: 'meta', to: targetPhone, response: body },
      });
      return { sent: true, provider: 'meta', details: body };
    }

    if (
      provider === 'twilio' &&
      env.whatsapp.twilioAccountSid &&
      env.whatsapp.twilioAuthToken
    ) {
      const auth = Buffer.from(
        `${env.whatsapp.twilioAccountSid}:${env.whatsapp.twilioAuthToken}`
      ).toString('base64');
      const params = new URLSearchParams({
        From: env.whatsapp.twilioWhatsappFrom,
        To: `whatsapp:${targetPhone}`,
        Body: text,
      });
      const resp = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${env.whatsapp.twilioAccountSid}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: params.toString(),
        }
      );
      const body = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(`Twilio WhatsApp API error (${resp.status}): ${JSON.stringify(body)}`);
      }
      await JobLog.create({
        jobType: 'ORDER_WHATSAPP_NOTIFICATION',
        queueBackend: 'in-memory',
        referenceId,
        status: 'COMPLETED',
        details: { provider: 'twilio', to: targetPhone, sid: (body as { sid?: string }).sid },
      });
      return { sent: true, provider: 'twilio', details: body };
    }

    if (provider === 'callmebot' && env.whatsapp.callmebotApiKey) {
      const adminOrTarget = normalizePhone(env.whatsapp.adminPhone || targetPhone);
      const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(
        adminOrTarget.replace('+', '')
      )}&text=${encodeURIComponent(text)}&apikey=${encodeURIComponent(env.whatsapp.callmebotApiKey)}`;
      const resp = await fetch(url);
      const bodyText = await resp.text();
      if (!resp.ok) {
        throw new Error(`CallMeBot error (${resp.status}): ${bodyText}`);
      }
      await JobLog.create({
        jobType: 'ORDER_WHATSAPP_NOTIFICATION',
        queueBackend: 'in-memory',
        referenceId,
        status: 'COMPLETED',
        details: { provider: 'callmebot', to: adminOrTarget, response: bodyText.slice(0, 200) },
      });
      return { sent: true, provider: 'callmebot', details: bodyText };
    }

    // Mock mode (default when API keys are not yet configured)
    await JobLog.create({
      jobType: 'ORDER_WHATSAPP_NOTIFICATION',
      queueBackend: 'in-memory',
      referenceId,
      status: 'COMPLETED',
      details: {
        provider: 'mock',
        to: targetPhone,
        preview: text.replace(/\n/g, ' | '),
      },
    });
    logger.info('Simulated WhatsApp notification logged', { referenceId, to: targetPhone });
    return { sent: true, provider: 'mock', details: { to: targetPhone } };
  } catch (err) {
    logger.error('WhatsApp dispatch failed', {
      referenceId,
      provider,
      error: err instanceof Error ? err.message : String(err),
    });
    await JobLog.create({
      jobType: 'ORDER_WHATSAPP_NOTIFICATION',
      queueBackend: 'in-memory',
      referenceId,
      status: 'FAILED',
      details: {
        provider,
        to: targetPhone,
        error: err instanceof Error ? err.message : String(err),
      },
    }).catch(() => undefined);
    return { sent: false, provider, details: err instanceof Error ? err.message : String(err) };
  }
}

export function dispatchOrderWhatsApp(order: IOrder): void {
  const recipients = new Set<string>();
  if (order.shippingAddress?.phone) {
    recipients.add(normalizePhone(order.shippingAddress.phone));
  }
  if (env.whatsapp.adminPhone) {
    recipients.add(normalizePhone(env.whatsapp.adminPhone));
  }

  const message = buildOrderMessage(order);
  for (const phone of recipients) {
    void sendWhatsAppMessage(phone, message, order.orderNumber);
  }
}
