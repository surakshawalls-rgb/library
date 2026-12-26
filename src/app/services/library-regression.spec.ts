import { TestBed } from '@angular/core/testing';
import { LibraryService } from './library.service';
import { SupabaseService } from './supabase.service';
import { AdminUserService } from './admin-user.service';
import { AuthService } from './auth.service';
import { WhatsAppService } from './whatsapp.service';

describe('Library workflows with a synthetic Supabase adapter', () => {
  const writes: { table: string; row: any }[] = [];
  const rpc = jasmine.createSpy().and.resolveTo({ data: { success: true } });
  const invoke = jasmine.createSpy().and.resolveTo({ data: { sent: 1 } });
  function from(table: string) {
    let data: any = null;
    const query = {
      eq: () => query,
      select: () => query,
      single: async () => ({ data }),
      insert: (row: any) => {
        writes.push({ table, row });
        data = { id: '01234567-89', ...row };
        return query;
      },
      update: (row: any) => {
        writes.push({ table, row });
        return query;
      },
    };
    return query;
  }
  let library: LibraryService;
  beforeEach(() => {
    writes.length = 0;
    TestBed.configureTestingModule({
      providers: [
        { provide: SupabaseService, useValue: { supabase: { from, rpc, functions: { invoke } } } },
        { provide: AdminUserService, useValue: {} },
        { provide: AuthService, useValue: { currentUserValue: { id: 'staff' } } },
      ],
    });
    library = TestBed.inject(LibraryService);
  });
  it('submits pending registration then sends approval with authenticated reviewer', async () => {
    const fees = {
      registration_fee_amount: 10,
      seat_fee_amount: 25,
      payment_mode: 'cash' as const,
    };
    await library.createRegistrationRequest({
      ...fees,
      name: 'Test',
      mobile: '0000000000',
      address: 'Example',
      requested_start_date: '2026-01-01',
      requested_end_date: '2026-01-31',
      requested_shift_type: 'full_time',
    });
    expect(writes[0].row.status).toBe('pending');
    expect(writes[0].row.payment_verified).toBeFalse();
    await library.approveRegistrationRequest('request', { ...fees, seat_no: 4 });
    expect(rpc).toHaveBeenCalledWith(
      'approve_library_registration_request',
      jasmine.objectContaining({ p_reviewed_by: 'staff', p_seat_no: 4 })
    );
  });
  it('preserves the opposite half shift and clears both on full assignment', async () => {
    await library.assignSeat(4, 'A', 'first_half', '2026-02-01');
    await library.assignSeat(4, 'B', 'second_half', '2026-02-01');
    await library.releaseSeat(4, 'first_half');
    await library.assignSeat(4, 'C', 'full_time', '2026-02-01');
    expect(writes[0].row.second_half_student_id).toBeUndefined();
    expect(writes[1].row.first_half_student_id).toBeUndefined();
    expect(writes[2].row.first_half_student_id).toBeNull();
    expect(writes[3].row.second_half_student_id).toBeNull();
    expect(writes[3].row.first_half_student_id).toBeNull();
  });
  it('records payment, ledger, expiry, receipt and expense references', async () => {
    const payment = await library.recordFeePayment({
      seat_no: 4,
      student_id: 'A',
      payment_date: '2026-01-01',
      shift_type: 'full_time',
      amount_paid: 250,
      valid_until: '2026-02-01',
      payment_mode: 'cash',
    });
    expect(writes.map((w) => w.table)).toEqual([
      'library_fee_payments',
      'library_cash_ledger',
      'library_seats',
    ]);
    expect(writes[1].row.reference_id).toBe(payment.payment?.id);
    expect(writes[2].row.full_time_expiry).toBe('2026-02-01');
    expect(library.generateReceiptData(payment.payment!, { name: 'Test' } as any).receipt_no).toBe(
      'LIB-01234567'
    );
    await library.addExpense({ amount: 50, payment_mode: 'cash' });
    expect(writes[4].row.type).toBe('expense');
  });
  it('keeps attendance and complaint inserts distinct', async () => {
    await library.checkInStudent('A', true);
    await library.lodgeComplaint({
      complaint_against_seat_no: 4,
      complaint_type: 'noise',
      description: 'test',
    });
    expect(writes.map((w) => w.table)).toEqual(['library_attendance', 'library_complaints']);
  });
  it('uses the existing reminder function without sending a live message', async () => {
    const body = { mode: 'text' as const, students: [], request_id: 'fixture' };
    await TestBed.inject(WhatsAppService).sendBulk(body);
    expect(invoke).toHaveBeenCalledWith('send-whatsapp-reminder', { body });
  });
});
