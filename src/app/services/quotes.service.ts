import { Injectable, inject } from '@angular/core';
import { SupabaseService } from './supabase.service';

export interface MotivationalQuote {
  quote: string;
  author: string;
  category?: string;
}

const FALLBACK_QUOTES: MotivationalQuote[] = [
  { quote: 'Dream, dream, dream. Dreams transform into thoughts and thoughts result in action.', author: 'Dr. A.P.J. Abdul Kalam' },
  { quote: 'Live as if you were to die tomorrow. Learn as if you were to live forever.', author: 'Mahatma Gandhi' },
  { quote: 'Cultivation of mind should be the ultimate aim of human existence.', author: 'Dr. B.R. Ambedkar' },
  { quote: 'Arise, awake, and stop not till the goal is reached.', author: 'Swami Vivekananda' },
  { quote: 'You can\'t cross the sea merely by standing and staring at the water.', author: 'Rabindranath Tagore' },
  { quote: 'Education is the best friend. An educated person is respected everywhere.', author: 'Chanakya' },
  { quote: 'True teachers are those who help us think for ourselves.', author: 'Dr. Sarvepalli Radhakrishnan' },
  { quote: 'Without knowledge, wisdom is lost; without wisdom, progress is impossible.', author: 'Savitribai Phule' },
  { quote: 'Excellence is a continuous process and not an accident.', author: 'Dr. A.P.J. Abdul Kalam' },
  { quote: 'Concentration is the essence of all knowledge.', author: 'Swami Vivekananda' },
  { quote: 'The future depends on what you do today.', author: 'Mahatma Gandhi' },
  { quote: 'Educate, Agitate, Organize.', author: 'Dr. B.R. Ambedkar' },
];

@Injectable({ providedIn: 'root' })
export class QuotesService {
  private supabase = inject(SupabaseService);

  async getRandomQuote(): Promise<MotivationalQuote> {
    try {
      const { data, error } = await this.supabase.supabase.rpc('library_random_quote');
      if (!error && data?.quote) {
        return {
          quote: String(data.quote),
          author: String(data.author || 'Suraksha Library'),
          category: data.category,
        };
      }
    } catch {
      // Offline / migration pending fallback below.
    }
    return FALLBACK_QUOTES[Math.floor(Math.random() * FALLBACK_QUOTES.length)];
  }
}
