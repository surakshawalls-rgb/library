
import { Injectable } from '@angular/core';
import { SupabaseService } from './supabase.service';

export type WaTrackingStatus =
  | 'queued'
  | 'accepted'
  | 'sent'
  | 'delivered'
  | 'read'
  | 'failed';

export interface WaStudent {
  student_id?: string;
  phone: string;
  name: string;
  expiry_date?: string;
}

/** Payload accepted by the Edge Function */
export interface WaBulkRequest {
  request_id: string;
  students: WaStudent[];
  mode: 'template' | 'text';

  // Template mode
  template_name?: string;
  template_language?: string;
  template_params?: string[];
  use_student_values?: boolean;

  // Text mode
  text_message?: string;
}

export interface WaResult {
  student_id?: string;
  log_id?: string;
  phone: string;
  name: string;
  success: boolean;
  status: WaTrackingStatus;
  wa_message_id?: string;
  error?: string;
  accepted_at?: string;
  sent_at?: string;
  delivered_at?: string;
  read_at?: string;
  failed_at?: string;
  last_status_at?: string;
}

export interface WaBulkResponse {
  sent: number;
  failed: number;
  results: WaResult[];
  batch_id?: string;
  tracking_enabled?: boolean;
}

export interface WaStatusSummary {
  queued: number;
  accepted: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
}

export interface WaStatusResponse {
  batch_id: string;
  all_complete: boolean;
  summary: WaStatusSummary;
  results: WaResult[];
}

export interface WaPreset {
  id: string;
  label: string;
  mode: 'template' | 'text';
  template_name?: string;
  template_language?: string;
  template_params?: string[];
  use_student_values?: boolean;
  text_message?: string;
  preview: string;
}

export const WA_PRESETS: WaPreset[] = [
  {
    id: 'expiry_reminder_template',
    label: '1. Library Renewal Notice',
    mode: 'template',
    template_name: 'library_renewal_notice',
    template_language: 'en',
    template_params: [],
    use_student_values: false,
    preview:
      'Your library membership renewal is due. Please contact Suraksha Library to continue your seat.',
  },
  {
    id: 'welcome_template',
    label: '2. Welcome',
    mode: 'template',
    template_name: 'library_welcome_message',
    template_language: 'en',
    template_params: ['{name}'],
    use_student_values: true,
    preview:
      'Welcome to Suraksha Library, {name}! We are happy to have you as a member. Please contact the library desk if you need assistance.',
  },
  {
    id: 'birthday_template',
    label: '3. Happy Birthday',
    mode: 'template',
    template_name: 'library_happy_birthday',
    template_language: 'en',
    template_params: ['{name}'],
    use_student_values: true,
    preview:
      'Happy Birthday, {name}! Wishing you happiness, success, and a wonderful year ahead. - Suraksha Library',
  },
  {
    id: 'complaint_discipline_template',
    label: '4. Complaint / Discipline Issue',
    mode: 'template',
    template_name: 'library_concern_notice',
    template_language: 'en',
    template_params: ['{name}'],
    use_student_values: true,
    preview:
      'Dear {name}, please contact Suraksha Library regarding an important membership matter. We appreciate your cooperation.',
  },
  {
    id: 'fee_reminder_template',
    label: '5. Fee Reminder',
    mode: 'template',
    template_name: 'library_pending_fee_reminder',
    template_language: 'en',
    template_params: ['{name}'],
    use_student_values: true,
    preview:
      'Hello {name}, our records show that your Suraksha Library membership fee is pending. Please contact the library desk to confirm the outstanding amount and payment options. If you have already paid, please ignore this message. Thank you.',
  },
  {
    id: 'holiday_notice_template',
    label: '6. Holiday / Workday Off',
    mode: 'template',
    template_name: 'library_holiday_notice',
    template_language: 'en',
    template_params: [],
    use_student_values: false,
    preview:
      'Notice: Suraksha Library will remain closed on the announced holiday. Please check the library notice for reopening details.',
  },
  {
    id: 'custom_text',
    label: '7. Custom Message',
    mode: 'text',
    text_message: '',
    preview: '(Write your own message)',
  },
];

@Injectable({ providedIn: 'root' })
export class WhatsAppService {
  constructor(private supabase: SupabaseService) {}

  /**
   * Send bulk WhatsApp messages via the Edge Function.
   * Returns a structured result with per-student send status.
   */
  async sendBulk(request: WaBulkRequest): Promise<WaBulkResponse> {
    const { data, error } =
      await this.supabase.supabase.functions.invoke(
        'send-whatsapp-reminder',
        { body: request }
      );

    if (error) {
      let errorMessage = error.message ?? JSON.stringify(error);

      if (error.context instanceof Response) {
        const responseText = await error.context.clone().text();

        if (responseText) {
          try {
            const responseBody: unknown = JSON.parse(responseText);

            if (
              responseBody !== null &&
              typeof responseBody === 'object' &&
              'error' in responseBody &&
              typeof responseBody.error === 'string'
            ) {
              errorMessage = responseBody.error;
            } else {
              errorMessage = responseText;
            }
          } catch {
            errorMessage = `${errorMessage}: ${responseText}`;
          }
        }
      }

      throw new Error(`Edge function error: ${errorMessage}`);
    }

    if (!data || typeof data.sent !== 'number') {
      throw new Error(
        `Unexpected response from Edge Function: ${JSON.stringify(data)}`
      );
    }

    return data as WaBulkResponse;
  }

  async getBatchStatus(batchId: string): Promise<WaStatusResponse> {
    const { data, error } =
      await this.supabase.supabase.functions.invoke(
        'whatsapp-message-status',
        { body: { batch_id: batchId } }
      );

    if (error) {
      throw new Error(
        `Status function error: ${error.message ?? JSON.stringify(error)}`
      );
    }

    if (!data || !Array.isArray(data.results)) {
      throw new Error(
        `Unexpected response from status function: ${JSON.stringify(data)}`
      );
    }

    return data as WaStatusResponse;
  }

  /** Build a request from a template preset and optional overrides. */
  buildRequest(
    preset: WaPreset,
    students: WaStudent[],
    overrides: Partial<WaBulkRequest> = {}
  ): WaBulkRequest {
    const base: WaBulkRequest = {
      request_id: overrides.request_id ?? crypto.randomUUID(),
      students,
      mode: preset.mode,
      template_name: preset.template_name,
      template_language: preset.template_language,
      template_params: preset.template_params,
      use_student_values: preset.use_student_values,
      text_message: preset.text_message,
    };

    return { ...base, ...overrides };
  }

  /** Resolve preview text for a single student. */
  resolvePreview(text: string, student: WaStudent): string {
    return text
      .replace(/\{name\}/g, student.name)
      .replace(/\{expiry_date\}/g, student.expiry_date ?? 'N/A')
      .replace(/\{phone\}/g, student.phone);
  }

  isTerminalStatus(status?: WaTrackingStatus): boolean {
    return (
      status === 'delivered' ||
      status === 'read' ||
      status === 'failed'
    );
  }
}
