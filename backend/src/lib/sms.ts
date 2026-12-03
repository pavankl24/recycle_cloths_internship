/**
 * SMS sending, behind a tiny provider interface so the gateway can be swapped
 * without touching the OTP logic.
 *
 *  - "console" (default, development): writes the message to the Worker log
 *    (`wrangler dev` terminal / `wrangler tail`). Nothing is sent and nothing costs money.
 *  - "twilio": Twilio Programmable Messaging REST API. Needs TWILIO_ACCOUNT_SID,
 *    TWILIO_AUTH_TOKEN and TWILIO_FROM. Paid per message; Indian numbers also
 *    need DLT registration with Indian carriers. Not exercised against the live
 *    Twilio API in this project, so test it with a trial account before relying on it.
 */
export interface SmsSender {
  send(to: string, message: string): Promise<void>;
}

export interface SmsConfig {
  provider: 'console' | 'twilio';
  /** Console provider only: print the message (with the code) to the log. Development only. */
  logMessages?: boolean;
  twilio?: { accountSid: string; authToken: string; from: string };
}

class ConsoleSender implements SmsSender {
  constructor(private readonly logMessages: boolean) {}

  async send(to: string, message: string) {
    // Development only: the code is printed so you can type it in. Outside
    // development nothing identifying (no number, no code) is logged.
    if (this.logMessages) console.log(`[sms:console] to ••••${to.slice(-3)}: ${message}`);
    else console.log('[sms:console] SMS provider is "console": message not sent.');
  }
}

class TwilioSender implements SmsSender {
  constructor(private readonly c: { accountSid: string; authToken: string; from: string }) {}

  async send(to: string, message: string) {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${this.c.accountSid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${btoa(`${this.c.accountSid}:${this.c.authToken}`)}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ To: to, From: this.c.from, Body: message }),
    });
    if (!res.ok) {
      // Log the provider error server-side only; callers show a generic message.
      // Status only: the provider's body can echo the phone number.
      console.error(JSON.stringify({ level: 'error', event: 'sms_send_failed', provider: 'twilio', status: res.status }));
      throw new Error('SMS_SEND_FAILED');
    }
  }
}

export function createSmsSender(config: SmsConfig): SmsSender {
  if (config.provider === 'twilio') {
    if (!config.twilio) throw new Error('Twilio SMS provider selected but TWILIO_* settings are missing.');
    return new TwilioSender(config.twilio);
  }
  return new ConsoleSender(config.logMessages ?? false);
}
