-- Daily Motivational Quotes table (60 curated Indian education, discipline & perseverance quotes)
-- Publicly readable (non-sensitive), writable only by su/admin.

begin;

create table if not exists public.library_motivational_quotes (
  id uuid primary key default gen_random_uuid(),
  quote text not null unique,
  author text not null,
  category text not null default 'education',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.library_motivational_quotes enable row level security;

drop policy if exists "Anyone can read active motivational quotes" on public.library_motivational_quotes;
create policy "Anyone can read active motivational quotes"
  on public.library_motivational_quotes for select
  using (is_active = true);

drop policy if exists "Admins manage motivational quotes" on public.library_motivational_quotes;
create policy "Admins manage motivational quotes"
  on public.library_motivational_quotes for all
  using (
    exists (
      select 1 from auth.users u
      where u.id = auth.uid()
        and u.raw_app_meta_data->>'library_role' in ('su', 'admin')
    )
  )
  with check (
    exists (
      select 1 from auth.users u
      where u.id = auth.uid()
        and u.raw_app_meta_data->>'library_role' in ('su', 'admin')
    )
  );

create or replace function public.library_random_quote()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select jsonb_build_object('quote', q.quote, 'author', q.author, 'category', q.category)
     from public.library_motivational_quotes q
     where q.is_active = true
     order by random()
     limit 1),
    jsonb_build_object('quote', 'Learning gives creativity, creativity leads to thinking, thinking provides knowledge, and knowledge makes you great.', 'author', 'Dr. A.P.J. Abdul Kalam', 'category', 'education')
  );
$$;
grant execute on function public.library_random_quote() to anon, authenticated;

insert into public.library_motivational_quotes (quote, author, category) values
  ('Dream, dream, dream. Dreams transform into thoughts and thoughts result in action.', 'Dr. A.P.J. Abdul Kalam', 'education'),
  ('You have to dream before your dreams can come true.', 'Dr. A.P.J. Abdul Kalam', 'education'),
  ('Learning gives creativity, creativity leads to thinking, thinking provides knowledge, and knowledge makes you great.', 'Dr. A.P.J. Abdul Kalam', 'education'),
  ('If you want to shine like a sun, first burn like a sun.', 'Dr. A.P.J. Abdul Kalam', 'discipline'),
  ('Excellence is a continuous process and not an accident.', 'Dr. A.P.J. Abdul Kalam', 'excellence'),
  ('Don''t take rest after your first victory because if you fail in second, more lips are waiting to say that your first victory was just luck.', 'Dr. A.P.J. Abdul Kalam', 'perseverance'),
  ('All birds find shelter during a rain. But eagle avoids rain by flying above the clouds.', 'Dr. A.P.J. Abdul Kalam', 'perseverance'),
  ('Failure will never overtake me if my determination to succeed is strong enough.', 'Dr. A.P.J. Abdul Kalam', 'perseverance'),
  ('The best brains of the nation may be found on the last benches of the classroom.', 'Dr. A.P.J. Abdul Kalam', 'education'),
  ('To succeed in your mission, you must have single-minded devotion to your goal.', 'Dr. A.P.J. Abdul Kalam', 'focus'),
  ('Small aim is a crime; have great aim.', 'Dr. A.P.J. Abdul Kalam', 'ambition'),
  ('Be active! Take on responsibility! Work for the things you believe in.', 'Dr. A.P.J. Abdul Kalam', 'discipline'),
  ('Live as if you were to die tomorrow. Learn as if you were to live forever.', 'Mahatma Gandhi', 'education'),
  ('Be the change that you wish to see in the world.', 'Mahatma Gandhi', 'inspiration'),
  ('By education I mean an all-round drawing out of the best in child and man — body, mind and spirit.', 'Mahatma Gandhi', 'education'),
  ('Strength does not come from physical capacity. It comes from an indomitable will.', 'Mahatma Gandhi', 'perseverance'),
  ('You may never know what results come of your actions, but if you do nothing, there will be no results.', 'Mahatma Gandhi', 'discipline'),
  ('The future depends on what you do today.', 'Mahatma Gandhi', 'focus'),
  ('Satisfaction lies in the effort, not in the attainment. Full effort is full victory.', 'Mahatma Gandhi', 'perseverance'),
  ('First they ignore you, then they laugh at you, then they fight you, then you win.', 'Mahatma Gandhi', 'perseverance'),
  ('Persistent questioning and healthy inquisitiveness are the first requisite for acquiring learning.', 'Mahatma Gandhi', 'education'),
  ('In a gentle way, you can shake the world.', 'Mahatma Gandhi', 'inspiration'),
  ('Educate, Agitate, Organize.', 'Dr. B.R. Ambedkar', 'education'),
  ('Cultivation of mind should be the ultimate aim of human existence.', 'Dr. B.R. Ambedkar', 'education'),
  ('Education is the milk of a lioness; whoever drinks it will roar.', 'Dr. B.R. Ambedkar', 'education'),
  ('Life should be great rather than long.', 'Dr. B.R. Ambedkar', 'ambition'),
  ('I measure the progress of a community by the degree of progress which women have achieved.', 'Dr. B.R. Ambedkar', 'education'),
  ('So long as you do not achieve social liberty, whatever freedom is provided by the law is of no avail to you.', 'Dr. B.R. Ambedkar', 'education'),
  ('Knowledge is the foundation of every free and just society.', 'Dr. B.R. Ambedkar', 'education'),
  ('A great man is different from an eminent one in that he is ready to be the servant of the society.', 'Dr. B.R. Ambedkar', 'character'),
  ('Arise, awake, and stop not till the goal is reached.', 'Swami Vivekananda', 'focus'),
  ('Education is the manifestation of the perfection already in man.', 'Swami Vivekananda', 'education'),
  ('Take up one idea. Make that one idea your life; dream of it, think of it, live on that idea.', 'Swami Vivekananda', 'focus'),
  ('All power is within you; you can do anything and everything.', 'Swami Vivekananda', 'confidence'),
  ('You cannot believe in God until you believe in yourself.', 'Swami Vivekananda', 'confidence'),
  ('In a day, when you don''t come across any problems, you can be sure that you are travelling in a wrong path.', 'Swami Vivekananda', 'perseverance'),
  ('We want that education by which character is formed, strength of mind is increased, and the intellect is expanded.', 'Swami Vivekananda', 'education'),
  ('Concentration is the essence of all knowledge.', 'Swami Vivekananda', 'focus'),
  ('Talk to yourself once in a day, otherwise you may miss meeting an intelligent person in this world.', 'Swami Vivekananda', 'reflection'),
  ('The greatest sin is to think yourself weak.', 'Swami Vivekananda', 'confidence'),
  ('You can''t cross the sea merely by standing and staring at the water.', 'Rabindranath Tagore', 'discipline'),
  ('Don''t limit a child to your own learning, for he was born in another time.', 'Rabindranath Tagore', 'education'),
  ('The highest education is that which does not merely give us information but makes our life in harmony with all existence.', 'Rabindranath Tagore', 'education'),
  ('Everything comes to us that belongs to us if we create the capacity to receive it.', 'Rabindranath Tagore', 'focus'),
  ('Faith is the bird that feels the light when the dawn is still dark.', 'Rabindranath Tagore', 'hope'),
  ('Education is the best friend. An educated person is respected everywhere.', 'Chanakya', 'education'),
  ('As soon as fear approaches near, attack and destroy it through preparation and knowledge.', 'Chanakya', 'courage'),
  ('Once you start working on something, don''t be afraid of failure and don''t abandon it.', 'Chanakya', 'perseverance'),
  ('Learn from the mistakes of others; you can''t live long enough to make them all yourself.', 'Chanakya', 'wisdom'),
  ('A disciplined mind brings lasting freedom, clarity, and success in every examination of life.', 'Chanakya', 'discipline'),
  ('Sit in a quiet place and study with dedication; knowledge never betrays its owner.', 'Chanakya', 'focus'),
  ('Educate girls, educate the nation.', 'Savitribai Phule', 'education'),
  ('Without knowledge, wisdom is lost; without wisdom, progress is impossible.', 'Savitribai Phule', 'education'),
  ('True teachers are those who help us think for ourselves.', 'Dr. Sarvepalli Radhakrishnan', 'education'),
  ('The end-product of education should be a free creative man who can battle against historical circumstances and adversities.', 'Dr. Sarvepalli Radhakrishnan', 'education'),
  ('Books are the means by which we build bridges between cultures.', 'Dr. Sarvepalli Radhakrishnan', 'education'),
  ('One individual may die for an idea, but that idea will, after his death, incarnate itself in a thousand lives.', 'Subhas Chandra Bose', 'inspiration'),
  ('Ask the right questions, and nature will open the doors to her secrets.', 'C.V. Raman', 'science'),
  ('The path from dreams to success does exist. May you have the vision to find it and the courage to get onto it.', 'Kalpana Chawla', 'ambition'),
  ('Manpower without unity is not a strength unless it is harmonized and united properly.', 'Sardar Vallabhbhai Patel', 'discipline')
on conflict (quote) do nothing;

commit;

notify pgrst, 'reload schema';
