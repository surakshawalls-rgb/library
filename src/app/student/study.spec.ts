import { indiaDay, monthDays, occurs, Schedule } from './calendar';
import { evaluate } from './engine';
import { DiaryStore, block, Entry } from './diary-store';

describe('Student tools', () => {
  it('uses IST at midnight and handles leap years', () => {
    expect(indiaDay(new Date('2024-02-28T18:30:00Z'))).toBe('2024-02-29');
    expect(monthDays('2024-01-01',1).length).toBe(29);
  });

  it('does not shift recurring month-end events into the next month', () => {
    const event: Schedule = {day:'2026-01-31', time:'', repeat:'monthly', state:'scheduled'};
    expect(occurs(event,'2026-02-28')).toBeFalse();
    expect(occurs(event,'2026-03-31')).toBeTrue();
    expect(occurs(event,'2025-12-31')).toBeFalse();
  });

  it('calculates with decimal precision and rejects invalid input', () => {
    expect(evaluate('0.1+0.2')).toBe('0.3');
    expect(evaluate('200+10%')).toBe('220');
    expect(() => evaluate('1/0')).toThrow();
  });

  it('separates local diaries and rejects a stale edit', async () => {
    const store = new DiaryStore();
    const partition = crypto.randomUUID();
    const entry: Entry = { partition, pending:false, note:{
      id:'test', mutation:'first', version:1, updated:1,
      content:{format:1,title:'Example',tags:'',color:'',folder:'notes',pinned:false,blocks:[block()]}
    }};
    try {
      await store.write(entry);
      expect((await store.read(partition)).length).toBe(1);
      expect(await store.read(partition+'-other')).toEqual([]);
      await expectAsync(store.write(entry,'stale')).toBeRejected();
    } finally { await store.close(); }
  });
});
