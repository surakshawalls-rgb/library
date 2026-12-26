// Synthetic sessions only. Every non-local request is intercepted.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const base = 'http://localhost:4200';
const todayIst = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
const user = (name, role) => ({
  id: '00000000-0000-4000-8000-00000000000' + (name === 'Asha' ? 1 : name === 'Neha' ? 2 : 3),
  email: (name || 'new').toLowerCase() + '@example.test',
  aud: 'authenticated',
  role: 'authenticated',
  user_metadata: { full_name: name, role: role || 'library_viewer', modules: ['library'] },
  app_metadata: role ? { library_role: role } : {},
});
const users = [
  user('Asha'),
  user('Neha'),
  user(''),
  ...['su', 'admin', 'library_manager', 'editor'].map((r) => user(r, r)),
];
let who,
  offline = false,
  signouts = 0,
  staffCalls = 0,
  quoteCalls = 0;
const readNoticeIds = new Set();
const sentNotices = [
  {
    id: '00000000-0000-4000-8000-000000000201',
    audience: 'all',
    target_student_id: null,
    target_student_name: null,
    title: 'Winter Reading Hours',
    message: 'Library stays open from 6:00 AM to 10:00 PM all week.',
    category: 'announcement',
    created_at: '2026-12-26T09:00:00.000Z',
  },
];
const errors = [];
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const page = await b.newPage();
  page.setDefaultTimeout(6500);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', async (r) => {
    const req = r.request(),
      url = new URL(req.url()),
      path = url.pathname;
    if (url.origin === base) return r.continue();
    if (!url.hostname.endsWith('.supabase.co')) return r.abort();
    if (offline) return r.abort();
    const reply = (value, status = 200) =>
      r.fulfill({
        status,
        json: value,
        headers: { 'access-control-allow-origin': '*', 'content-range': '*/0' },
      });
    if (path === '/auth/v1/token') {
      const { email, password } = req.postDataJSON();
      who = users.find((u) => u.email === email);
      if (!who || password !== 'test-only')
        return reply({ message: 'Invalid login credentials' }, 400);
      const payload = Buffer.from(
        JSON.stringify({ sub: who.id, exp: Math.floor(Date.now() / 1000) + 3600 })
      ).toString('base64url');
      return reply({
        access_token: 'eyJhbGciOiJIUzI1NiJ9.' + payload + '.dGVzdA',
        refresh_token: 'fixture',
        expires_in: 3600,
        token_type: 'bearer',
        user: who,
      });
    }
    if (path === '/auth/v1/logout') {
      signouts++;
      return reply({});
    }
    if (path === '/auth/v1/user') {
      if (req.method() === 'PUT') Object.assign(who.user_metadata, req.postDataJSON().data);
      return reply(who);
    }
    if (path.endsWith('/rpc/library_random_quote')) {
      quoteCalls++;
      return reply(
        quoteCalls % 2 === 1
          ? {
              quote: 'Dream, dream, dream. Dreams transform into thoughts and thoughts result in action.',
              author: 'Dr. A.P.J. Abdul Kalam',
              category: 'education',
            }
          : {
              quote: 'Cultivation of mind should be the ultimate aim of human existence.',
              author: 'Dr. B.R. Ambedkar',
              category: 'education',
            }
      );
    }
    if (path.endsWith('/rpc/get_unread_notification_count')) return reply(154);
    if (path.endsWith('/rpc/library_my_notices')) {
      const items = [
        {
          id: '00000000-0000-4000-8000-000000000201',
          audience: 'all',
          title: 'Winter Reading Hours',
          message: 'Library stays open from 6:00 AM to 10:00 PM all week.',
          category: 'announcement',
          created_at: '2026-12-26T09:00:00.000Z',
          is_read: readNoticeIds.has('00000000-0000-4000-8000-000000000201'),
        },
      ];
      if (who === users[0]) {
        items.push({
          id: '00000000-0000-4000-8000-000000000202',
          audience: 'student',
          title: 'Monthly fee reminder',
          message: 'Please renew your Morning seat before 31 Dec.',
          category: 'fee_reminder',
          created_at: '2026-12-25T10:30:00.000Z',
          is_read: true,
        });
      }
      return reply(items);
    }
    if (path.endsWith('/rpc/library_mark_notice_read')) {
      const body = req.postDataJSON() || {};
      if (body.p_notice_id) readNoticeIds.add(body.p_notice_id);
      return reply(true);
    }
    if (path.endsWith('/rpc/library_list_sent_notices')) return reply(sentNotices);
    if (path.endsWith('/rpc/library_send_notice')) {
      const body = req.postDataJSON() || {};
      sentNotices.unshift({
        id: '00000000-0000-4000-8000-000000000299',
        audience: body.p_target_student_ids?.length ? 'student' : 'all',
        target_student_id: null,
        target_student_name: body.p_target_student_ids?.length ? 'Asha' : null,
        title: body.p_title,
        message: body.p_message,
        category: body.p_category || 'announcement',
        created_at: '2026-12-26T15:00:00.000Z',
      });
      return reply({ success: true, sent: body.p_target_student_ids?.length || 1 });
    }
    if (path.endsWith('/rpc/library_mark_my_checkout'))
      return reply({
        success: true,
        already_checked_out: false,
        date: todayIst,
        status: 'present',
        check_in_time: '08:15:00',
        check_out_time: '13:45:00',
      });
    if (path.endsWith('/rpc/library_ensure_expiry_notice')) return reply(false);
    if (path.endsWith('/rpc/library_mark_my_attendance'))
      return reply({
        success: true,
        already_marked: false,
        date: '2026-12-26',
        status: 'present',
        check_in_time: '10:30:00',
      });
    if (path.endsWith('/rpc/library_seat_availability'))
      return reply([
        { seat_no: 1, full_day_occupied: true, morning_occupied: false, evening_occupied: false },
        { seat_no: 12, full_day_occupied: false, morning_occupied: true, evening_occupied: false },
        { seat_no: 13, full_day_occupied: false, morning_occupied: false, evening_occupied: false },
        { seat_no: 14, full_day_occupied: true, morning_occupied: false, evening_occupied: false },
      ]);
    if (path.endsWith('/rpc/library_self_summary'))
      return reply({
        owner: who.id,
        member:
          who === users[0]
            ? {
                id: 'c8835fc3-8fe1-408f-9fba-96dbb2ae2a8b',
                active: false,
                seat: 1,
                shift: 'Full day',
                expiry: '2026-12-15',
                due: 0,
                attendance: [
                  { date: todayIst, status: 'present', check_in_time: '08:15:00', check_out_time: null },
                  { date: '2026-12-24', status: 'present', check_in_time: '07:30:00', check_out_time: '14:15:00' },
                  { date: '2026-12-22', status: 'present', check_in_time: '08:00:00', check_out_time: '16:30:00' },
                  { date: '2026-12-21', status: 'present', check_in_time: '09:00:00', check_out_time: '13:00:00' },
                  { date: '2026-12-19', status: 'present', check_in_time: '07:45:00', check_out_time: '12:45:00' },
                ],
                fees: [
                  {
                    id: '896f406d-1234-4000-8000-000000000001',
                    payment_date: '2026-11-23',
                    amount_paid: 400,
                    payment_mode: 'cash',
                    valid_until: '2026-12-15',
                  },
                ],
              }
            : null,
      });
    if (path.endsWith('/library_seats') || path.endsWith('/library_students')) staffCalls++;
    if (path.includes('/rpc/')) return reply(0);
    return reply([]);
  });
  const go = (p) => page.goto(base + p);
  const at = (p) => page.waitForURL((u) => u.pathname === p);
  const click = (label) => page.getByRole('button', { name: label, exact: true }).first().click();
  const login = async (u, password = 'test-only') => {
    await page.fill('#login-email', u.email);
    await page.fill('#login-password', password);
    await page.locator('.btn-signin').click();
  };
  const out = async () => {
    await page.locator('summary[aria-label="Account menu"]').click();
    await page.locator('.menu button').click();
    await at('/login');
    await page.waitForSelector('#login-email');
  };
  async function capture(title) {
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        animations: 'disabled',
        path: 'dist/architecture/' + title + '-' + width + '.png',
      });
      const spill = await page.evaluate(() =>
        ['app-root', 'sl-workspace .workspace', 'body']
          .map((s) => document.querySelector(s))
          .filter(Boolean)
          .map((el) => el.scrollWidth - el.clientWidth)
      );
      if (spill.some((n) => n > 2))
        console.log(
          await page.evaluate(() =>
            [...document.querySelectorAll('.content *')]
              .filter((el) => el.getBoundingClientRect().right > innerWidth + 1)
              .map((el) => el.className)
              .slice(0, 10)
          )
        );
      if (spill.some((n) => n > 2)) errors.push(title + ' ' + width + ' ' + spill);
    }
  }
  try {
    await go('/');
    await at('/library');
    await page.getByRole('heading', { name: 'Study Calendar' }).waitFor();
    await page.getByRole('heading', { name: 'Smart Diary' }).waitFor();
    await page.getByRole('heading', { name: 'Calculator', exact: true }).waitFor();
    await page.getByRole('heading', { name: 'Smart Clock' }).waitFor();
    await page.getByRole('heading', { name: 'Mind Refresh' }).waitFor();
    await page.getByRole('heading', { name: 'Unit Converter' }).waitFor();
    await page.getByRole('heading', { name: 'Document Scanner' }).waitFor();
    await page.getByRole('heading', { name: 'PDF Tools' }).waitFor();
    await page.getByRole('heading', { name: 'PDF Editor' }).waitFor();
    await page.getByRole('heading', { name: 'Image Editor' }).waitFor();
    await page.getByRole('heading', { name: 'QR Codes' }).waitFor();
    await page.getByRole('heading', { name: 'OCR Text Extractor' }).waitFor();
    await page.getByRole('heading', { name: 'Age Calculator' }).waitFor();
    await page.getByRole('heading', { name: 'Date Difference' }).waitFor();
    await page.getByRole('heading', { name: 'English–Hindi Dictionary' }).waitFor();
    await page.getByRole('heading', { name: 'Resume Builder' }).waitFor();
    await page.getByRole('heading', { name: 'Digital Resources' }).waitFor();
    const plansText = await page.locator('#plans').innerText();
    assert.ok(!plansText.includes('₹'), 'Public plans section should not expose prices');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('#plans').scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'dist/architecture/library-plans-1440.png', animations: 'disabled' });
    await capture('library');
    await page.getByRole('button', { name: 'Register for Membership' }).click();
    await page.locator('app-registration-dialog').waitFor();
    await page.getByText('Online · Razorpay').waitFor();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({ path: 'dist/architecture/reg-dialog-1440.png', animations: 'disabled' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: 'dist/architecture/reg-dialog-390.png', animations: 'disabled' });
    await page.getByRole('button', { name: 'Close' }).click();
    await page.locator('app-registration-dialog').waitFor({ state: 'hidden' });
    for (const pub of ['calendar', 'diary', 'calculator', 'clock', 'games', 'utilities', 'pdf-editor', 'image-editor', 'age', 'date-diff', 'dictionary', 'resume', 'resources']) {
      await go('/library/' + pub);
      await at('/library/' + pub);
      await page.locator('sl-public-shell').waitFor();
      if (pub === 'resources') {
        await page.locator('.res-card').first().waitFor();
        await capture('public-resources');
      } else if (pub === 'calculator') {
        await page.locator('.calc').waitFor();
      } else if (pub === 'clock') {
        await page.getByRole('heading', { name: 'Smart Clock' }).waitFor();
        await page.getByRole('tab', { name: 'Stopwatch' }).waitFor();
        await page.getByRole('tab', { name: 'Exam Timer' }).waitFor();
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.screenshot({ path: 'dist/architecture/smart-clock-1440.png', animations: 'disabled' });
        await page.setViewportSize({ width: 390, height: 844 });
        await page.screenshot({ path: 'dist/architecture/smart-clock-390.png', animations: 'disabled' });
        await capture('smart-clock');
      } else if (pub === 'games') {
        await page.getByRole('heading', { name: 'Mind Refresh' }).waitFor();
        await page.getByRole('tab', { name: 'Sudoku' }).waitFor();
        await page.getByRole('tab', { name: 'Number Puzzle' }).waitFor();
        await page.getByRole('tab', { name: 'Memory Game' }).waitFor();
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.screenshot({ path: 'dist/architecture/mind-refresh-1440.png', animations: 'disabled' });
        await page.setViewportSize({ width: 390, height: 844 });
        await page.screenshot({ path: 'dist/architecture/mind-refresh-390.png', animations: 'disabled' });
        await capture('mind-refresh');
      } else if (pub === 'utilities') {
        await page.getByRole('heading', { name: 'Utility Hub' }).waitFor();
        await page.getByRole('tab', { name: 'Converter' }).waitFor();
        await page.getByRole('tab', { name: 'Scanner' }).waitFor();
        await page.getByRole('tab', { name: 'PDF Tools' }).waitFor();
        await page.getByRole('tab', { name: 'QR Codes' }).waitFor();
        await page.getByRole('tab', { name: 'OCR' }).waitFor();
        await page.getByRole('button', { name: 'Save to History' }).click();
        await page.getByText('Saved Conversions (1)').waitFor();
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.screenshot({ path: 'dist/architecture/utility-hub-1440.png', animations: 'disabled' });
        await page.setViewportSize({ width: 390, height: 844 });
        await page.screenshot({ path: 'dist/architecture/utility-hub-390.png', animations: 'disabled' });
        await capture('utility-hub');
        await go('/library/utilities?tool=pdf');
        await page.getByRole('tab', { name: 'PDF Tools', selected: true }).waitFor();
      } else if (pub === 'pdf-editor') {
        await page.getByRole('heading', { name: 'PDF Editor' }).waitFor();
        await page.getByText('Open PDF File').waitFor();
        const { PDFDocument, StandardFonts } = require('pdf-lib');
        const sampleDoc = await PDFDocument.create();
        const pg = sampleDoc.addPage([595, 842]);
        const fnt = await sampleDoc.embedFont(StandardFonts.Helvetica);
        pg.drawText('Suraksha Library Sample PDF', { x: 60, y: 740, size: 22, font: fnt });
        const samplePdf = Buffer.from(await sampleDoc.save());
        await page.locator('input[type="file"][accept="application/pdf"]').setInputFiles({
          name: 'sample.pdf',
          mimeType: 'application/pdf',
          buffer: samplePdf,
        });
        await page.getByText('Page 1 / 1').waitFor();
        await page.getByRole('button', { name: 'Export PDF' }).waitFor();
        await page.waitForTimeout(250);
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.screenshot({ path: 'dist/architecture/pdf-editor-1440.png', animations: 'disabled' });
        await page.setViewportSize({ width: 390, height: 844 });
        await page.screenshot({ path: 'dist/architecture/pdf-editor-390.png', animations: 'disabled' });
        await capture('pdf-editor');
      } else if (pub === 'image-editor') {
        await page.getByRole('heading', { name: 'Image Editor' }).waitFor();
        await page.getByText('Choose / Capture Image').waitFor();
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.screenshot({ path: 'dist/architecture/image-editor-1440.png', animations: 'disabled' });
        await page.setViewportSize({ width: 390, height: 844 });
        await page.screenshot({ path: 'dist/architecture/image-editor-390.png', animations: 'disabled' });
        await capture('image-editor');
      } else if (pub === 'age') {
        await page.getByRole('heading', { name: 'Age Calculator' }).waitFor();
        await page.getByText('Quick Exam Age Check').waitFor();
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.screenshot({ path: 'dist/architecture/age-1440.png', animations: 'disabled' });
        await capture('age');
      } else if (pub === 'date-diff') {
        await page.getByRole('heading', { name: 'Date Difference' }).waitFor();
        await page.getByRole('button', { name: 'Between Two Dates' }).waitFor();
        await capture('date-diff');
      } else if (pub === 'dictionary') {
        await page.getByRole('heading', { name: 'English–Hindi Dictionary' }).waitFor();
        await page.getByText('Word of the Day').waitFor();
        await page.locator('input[type="search"]').fill('private');
        await page.getByText('निजी / व्यक्तिगत / गुप्त').waitFor();
        await page.locator('input[type="search"]').fill('abacus');
        await page.getByText('गिनतारा', { exact: false }).first().waitFor({ timeout: 15000 });
        await page.locator('input[type="search"]').fill('anopheles');
        await page.getByText('mosquitoes', { exact: false }).first().waitFor({ timeout: 15000 });
        await page.locator('input[type="search"]').fill('');
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.screenshot({ path: 'dist/architecture/dict-1440.png', animations: 'disabled' });
        await capture('dictionary');
      } else if (pub === 'resume') {
        await page.getByRole('heading', { name: 'Resume Builder' }).waitFor();
        await page.getByText('Modern Indigo').waitFor();
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.screenshot({ path: 'dist/architecture/resume-1440.png', animations: 'disabled' });
        await page.setViewportSize({ width: 390, height: 844 });
        await page.screenshot({ path: 'dist/architecture/resume-390.png', animations: 'disabled' });
        await capture('resume');
      } else {
        await page.getByText('Free tool').waitFor();
        if (pub === 'calendar') await capture('public-calendar');
      }
    }
    await go('/admin/seats');
    await at('/login');
    await page.getByText('Register for Membership').waitFor();
    await capture('login');
    await login(users[0], 'wrong');
    await page.locator('.error-box').waitFor();
    await login(users[0]);
    await at('/student/home');
    await page.locator('.top-flag').waitFor();
    await page.locator('.top-flag').getByText('Membership Expired').waitFor();
    await page.locator('.top-flag').getByText(/\d+d overdue/).waitFor();
    await page.locator('.push-strip').waitFor();
    await page.getByText('Inactive membership').waitFor();
    await page.getByText('Dr. A.P.J. Abdul Kalam').waitFor();
    await page.getByRole('button', { name: 'Load another motivational quote' }).click();
    await page.getByText('Dr. B.R. Ambedkar').waitFor();
    await page.locator('sl-membership').getByText('Renew Now →').waitFor();
    await page.locator('sl-home-calendar').waitFor();
    await page.getByText('Christmas Day').waitFor();
    await page.getByText('Winter Reading Hours').waitFor();
    await page.locator('sl-profile-todos').waitFor();
    await page.locator('input[name="todoTitle"]').fill('Revise Polity Ch. 4');
    await page.getByRole('button', { name: '+ Add', exact: true }).click();
    await page.getByText('Revise Polity Ch. 4').waitFor();
    await page.getByText('0 / 1 done').waitFor();
    await page.locator('.todo-row input[type="checkbox"]').click();
    await page.getByText('1 / 1 done').waitFor();
    await page.locator('sl-profile-todos').scrollIntoViewIfNeeded();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({ path: 'dist/architecture/home-todos-1440.png', animations: 'disabled' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: 'dist/architecture/home-todos-390.png', animations: 'disabled' });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(150);
    await page.screenshot({ path: 'dist/architecture/student-top-1440.png', animations: 'disabled' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: 'dist/architecture/student-top-390.png', animations: 'disabled' });
    await page.locator('sl-membership').scrollIntoViewIfNeeded();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({ path: 'dist/architecture/membership-card-1440.png', animations: 'disabled' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: 'dist/architecture/membership-card-390.png', animations: 'disabled' });
    await page.locator('sl-home-calendar').scrollIntoViewIfNeeded();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({ path: 'dist/architecture/calendar-hours-1440.png', animations: 'disabled' });
    const bellBadge = await page.locator('a.bell b').textContent();
    assert.equal(bellBadge?.trim(), '1', 'Student bell count must come from student notices, not admin notifications');
    const homeBody = await page.locator('body').innerText();
    for (const leak of ['Library Income', 'Seat Allocated', 'Bipin yadav']) {
      assert.ok(!homeBody.includes(leak), 'Student home leaked admin text: ' + leak);
    }
    await capture('student');
    await go('/library-grid');
    await at('/student/home');
    assert.equal(staffCalls, 0);
    await page.reload();
    await page.locator('h1').waitFor();
    await go('/student/profile');
    await page.getByText('Inactive membership').waitFor();
    await page.getByText('Push Notifications', { exact: true }).waitFor();
    await capture('profile');
    await page.locator('input[name="gmail"]').fill('asha.study@gmail.com');
    await page.getByLabel('Exam or career goal').fill('Civil services');
    await click('Save profile');
    await page.getByText('Profile saved.').waitFor();
    await page.reload();
    assert.equal(await page.locator('[name=goal]').inputValue(), 'Civil services');
    assert.equal(await page.locator('input[name="gmail"]').inputValue(), 'asha.study@gmail.com');
    for (const tab of ['attendance', 'complaints', 'seats', 'fees', 'diary', 'utilities/calculator', 'clock', 'games', 'utilities', 'pdf-editor', 'image-editor', 'age', 'date-diff', 'dictionary', 'resume', 'explore', 'notifications', 'resources']) {
      await go('/student/' + tab);
      await page.locator('sl-workspace').waitFor();
      if (tab === 'complaints') {
        await page.getByRole('heading', { name: 'Lodge Complaint' }).waitFor();
        await page.locator('input[name="seatNo"]').fill('12');
        await page.locator('textarea[name="description"]').fill('Phone ringing near my desk.');
        await page.getByRole('button', { name: 'Submit Complaint' }).click();
        await page.getByText('Complaint submitted!').waitFor();
        await capture('student-complaints');
      }
      if (tab === 'attendance') {
        await page.getByText('Monthly Attendance Report').waitFor();
        await page.getByText('Daily Attendance & Study Hours').waitFor();
        await page.getByRole('button', { name: 'Check Out Now' }).click();
        await page.getByText('Checked out successfully. Great study session!').waitFor();
        await capture('attendance-report');
      }
      if (tab === 'resources') assert.equal(await page.locator('.page-header').count(), 0);
      if (tab === 'seats') {
        await page.getByText('Your seat').waitFor();
        assert.equal(await page.getByText('Bulk Operations').count(), 0);
        await capture('student-seats');
      }
      if (tab === 'fees') {
        await page.getByText('Secure Online Payment').waitFor();
        await page.getByText('Membership Expired — Renewal Required').waitFor();
        assert.equal(await page.getByText('Your account is up to date.').count(), 0);
        await capture('student-fees');
      }
      if (tab === 'notifications') {
        await page.getByText('Winter Reading Hours').waitFor();
        await page.getByText('Monthly fee reminder').waitFor();
        const inboxText = await page.locator('body').innerText();
        for (const leak of ['Library Income', 'Seat Allocated', 'Bipin yadav']) {
          assert.ok(!inboxText.includes(leak), 'Student inbox leaked admin text: ' + leak);
        }
        await capture('student-notices');
        await page.getByRole('button', { name: 'Mark as read' }).first().click();
        await page.getByRole('button', { name: 'Mark as read' }).waitFor({ state: 'hidden' });
      }
    }
    await require('./study-smoke.cjs')(page, base);
    await go('/student/calendar');
    await at('/student/home');
    await page.setViewportSize({ width: 390, height: 900 });
    for (const [label, url] of [
      ['Home', 'home'],
      ['Seats', 'seats'],
      ['Fees', 'fees'],
      ['Explore', 'explore'],
      ['Profile', 'profile'],
    ]) {
      await page.locator('nav[aria-label="Workspace"]').getByText(label, { exact: false }).click();
      await at('/student/' + url);
    }
    await go('/student/diary');
    await click('+ New note');
    await page.getByLabel('Title').fill('Private A');
    await click('Save');
    await page.getByText('Private A').waitFor();
    await out();
    await page.goBack();
    await at('/login');
    await go('/login');
    await login(users[1]);
    await at('/student/home');
    await page.getByText('Register for Membership', { exact: false }).waitFor();
    await go('/student/diary');
    await page.getByText('Your diary is empty').waitFor();
    assert.ok(!(await page.getByText('Private A').count()));
    await go('/student/home');
    await page.getByText('My To-Do List').waitFor();
    assert.ok(!(await page.getByText('Revise Polity Ch. 4').count()), 'To-do leaked across accounts!');
    offline = true;
    await out();
    offline = false;
    await page.reload();
    await page.waitForSelector('#login-email');
    await page.setViewportSize({ width: 1280, height: 900 });
    await login(users[2]);
    await at('/student/onboarding');
    await page.locator('[name=name]').fill('New student');
    await click('Save profile');
    await at('/student/home');
    await out();
    for (const u of users.slice(3)) {
      await login(u);
      await at('/admin/dashboard');
      await page.waitForSelector('app-library-dashboard');
      if (u === users[3]) {
        await page.waitForSelector('.dashboard-content');
        await capture('admin');
        await go('/library-grid');
        await at('/admin/seats');
        await page.locator('.library-grid-container').waitFor();
        await capture('admin-seats');
        await go('/admin/students/ST-101');
        await at('/admin/students/ST-101');
        await page.locator('app-library-students').waitFor();
        await go('/admin/resources');
        await at('/admin/resources');
        assert.equal(await page.locator('.page-header').count(), 0);
        await go('/admin/payments');
        await at('/admin/payments');
        await page.locator('app-admin-payments .sl-toolbar').waitFor();
        await capture('admin-payments');
        await go('/admin/bulk-whatsapp');
        await at('/admin/notifications');
        await page.getByText('1. Choose a Template').waitFor();
        await page.getByRole('button', { name: /1\. Renewal Notice/ }).click();
        assert.equal(await page.locator('input[name="title"]').inputValue(), 'Library Membership Renewal Due');
        await page.locator('input[name="title"]').fill('Mock Test Notice');
        await page.locator('textarea[name="message"]').fill('Silent study hall from 9 AM to 5 PM.');
        await page.getByRole('button', { name: 'Send to All Students' }).click();
        await page.getByText('Announcement sent to all students.').waitFor();
        await page.getByText('Mock Test Notice').waitFor();
        await capture('admin-notices');
      }
      await page.locator('nav .exit').click();
      await at('/login');
    }
    await login(users[0]);
    await at('/student/home');
    await go('/student/profile');
    assert.equal(await page.locator('[name=goal]').inputValue(), 'Civil services');
    await page.locator('form button[type=button]').last().click();
    await at('/login');
    assert.ok(signouts >= 6);
    assert.deepEqual(errors, []);
    console.log('PASS synthetic login, routes, profile, logout, account isolation and 15 layouts');
  } catch (e) {
    console.error(page.url(), errors, (await page.locator('body').innerText()).slice(0, 350));
    throw e;
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
