import { Injectable, inject } from '@angular/core';
import { SupabaseService } from './supabase.service';

export type NoticeCategory =
  | 'announcement'
  | 'fee_reminder'
  | 'renewal'
  | 'holiday'
  | 'personal'
  | 'general';

export interface NoticeTemplate {
  key: string;
  label: string;
  icon: string;
  category: NoticeCategory;
  title: string;
  message: string;
  hint: string;
}

export const NOTICE_TEMPLATES: NoticeTemplate[] = [
  {
    key: 'renewal',
    label: '1. Renewal Notice',
    icon: 'autorenew',
    category: 'renewal',
    title: 'Library Membership Renewal Due',
    message:
      'Your library membership renewal is due soon. Please renew online under Fees or visit the Suraksha Library desk to keep your seat active.',
    hint: 'Best for students expiring within 5 days.',
  },
  {
    key: 'welcome',
    label: '2. Welcome',
    icon: 'waving_hand',
    category: 'announcement',
    title: 'Welcome to Suraksha Library!',
    message:
      'Welcome aboard! Library hours are 7:00 AM to 8:00 PM. Please mark daily attendance from your dashboard and keep the study hall peaceful.',
    hint: 'Great for newly admitted students.',
  },
  {
    key: 'birthday',
    label: '3. Happy Birthday',
    icon: 'cake',
    category: 'personal',
    title: 'Happy Birthday from Suraksha Library!',
    message:
      'Wishing you a very happy birthday and a successful year ahead! Keep chasing your goals — Team Suraksha Library.',
    hint: 'Send as a personal wish.',
  },
  {
    key: 'discipline',
    label: '4. Discipline Notice',
    icon: 'gavel',
    category: 'personal',
    title: 'Important Library Conduct Reminder',
    message:
      'Please help maintain a quiet and respectful reading environment for everyone. Kindly keep phones on silent and contact the desk if you need assistance.',
    hint: 'Use for seat or noise reminders.',
  },
  {
    key: 'fee_reminder',
    label: '5. Fee Reminder',
    icon: 'payments',
    category: 'fee_reminder',
    title: 'Pending Fee Reminder',
    message:
      'Your library fee payment is pending. Please clear the outstanding amount from the Fees section or at the desk to avoid any seat interruption.',
    hint: 'Reminds students about pending dues.',
  },
  {
    key: 'holiday',
    label: '6. Holiday Notice',
    icon: 'event_busy',
    category: 'holiday',
    title: 'Library Holiday / Timing Update',
    message:
      'Please note that Suraksha Library will remain closed on [Date] for [Occasion]. Regular hours (7:00 AM – 8:00 PM) resume the next day.',
    hint: 'Edit date & occasion before sending.',
  },
  {
    key: 'custom',
    label: '7. Custom Message',
    icon: 'edit_note',
    category: 'announcement',
    title: '',
    message: '',
    hint: 'Write any custom announcement or reminder.',
  },
];

export interface StudentNotice {
  id: string;
  audience: 'all' | 'student';
  title: string;
  message: string;
  category: NoticeCategory;
  created_at: string;
  is_read: boolean;
}

export interface SentNotice {
  id: string;
  audience: 'all' | 'student';
  target_student_id: string | null;
  target_student_name: string | null;
  title: string;
  message: string;
  category: NoticeCategory;
  created_at: string;
}

@Injectable({ providedIn: 'root' })
export class NoticeService {
  private supabase = inject(SupabaseService);

  readonly templates = NOTICE_TEMPLATES;

  async getMyNotices(limit = 50): Promise<StudentNotice[]> {
    const { data, error } = await this.supabase.supabase.rpc('library_my_notices', {
      p_limit: limit,
    });
    if (error || !Array.isArray(data)) return [];
    return data as StudentNotice[];
  }

  async ensureExpiryNotice(): Promise<void> {
    try {
      await this.supabase.supabase.rpc('library_ensure_expiry_notice');
    } catch {
      // Safe no-op if migration has not been applied yet.
    }
  }

  async getUnreadCount(): Promise<number> {
    const items = await this.getMyNotices(100);
    return items.filter((n) => !n.is_read).length;
  }

  async markRead(id: string): Promise<boolean> {
    const { data, error } = await this.supabase.supabase.rpc('library_mark_notice_read', {
      p_notice_id: id,
    });
    return !error && data === true;
  }

  async sendNotice(input: {
    title: string;
    message: string;
    category: NoticeCategory;
    targetStudentIds?: string[] | null;
  }): Promise<{ success: boolean; sent?: number; message?: string }> {
    const { data, error } = await this.supabase.supabase.rpc('library_send_notice', {
      p_title: input.title,
      p_message: input.message,
      p_category: input.category,
      p_target_student_ids:
        input.targetStudentIds && input.targetStudentIds.length ? input.targetStudentIds : null,
    });
    if (error) {
      return { success: false, message: 'Could not send notice right now. Please try again.' };
    }
    if (data?.success) {
      // Best-effort FCM push delivery (no-op if FIREBASE_SERVICE_ACCOUNT is not deployed yet).
      void this.supabase.supabase.functions
        .invoke('send-push-notification', {
          body: {
            title: input.title,
            message: input.message,
            target_student_ids:
              input.targetStudentIds && input.targetStudentIds.length ? input.targetStudentIds : null,
            route: '/student/notifications',
          },
        })
        .catch(() => {});
    }
    return data ?? { success: false, message: 'Could not send notice.' };
  }

  async listSentNotices(limit = 50): Promise<SentNotice[]> {
    const { data, error } = await this.supabase.supabase.rpc('library_list_sent_notices', {
      p_limit: limit,
    });
    if (error || !Array.isArray(data)) return [];
    return data as SentNotice[];
  }

  categoryLabel(cat: string): string {
    const map: Record<string, string> = {
      announcement: 'Announcement',
      fee_reminder: 'Fee Reminder',
      renewal: 'Renewal',
      holiday: 'Holiday',
      personal: 'Personal',
      general: 'Notice',
    };
    return map[cat] || 'Notice';
  }
}
