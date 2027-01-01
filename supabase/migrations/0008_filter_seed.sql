-- incognitoU Build 3: starter word list for the chat filter (English + Hinglish). Editable in /admin/filters.
-- Matching is case-insensitive, ignores spacing tricks and common letter swaps (0->o, 1->i, @->a, $->s).
-- Contact details (links, phone numbers, @handles, emails) are blocked by code, not by this list.
insert into public.filter_terms (term, category, action, severity) values
  -- abuse and slurs
  ('fuck you', 'abuse', 'block', 'normal'), ('motherfucker', 'abuse', 'block', 'normal'), ('bitch', 'abuse', 'block', 'normal'),
  ('asshole', 'abuse', 'block', 'normal'), ('bastard', 'abuse', 'block', 'normal'), ('slut', 'abuse', 'block', 'normal'),
  ('whore', 'abuse', 'block', 'normal'), ('retard', 'slur', 'block', 'normal'),
  ('madarchod', 'abuse', 'block', 'normal'), ('behenchod', 'abuse', 'block', 'normal'), ('bhenchod', 'abuse', 'block', 'normal'),
  ('chutiya', 'abuse', 'block', 'normal'), ('gandu', 'abuse', 'block', 'normal'), ('gaandu', 'abuse', 'block', 'normal'),
  ('randi', 'abuse', 'block', 'normal'), ('bhosdike', 'abuse', 'block', 'normal'), ('bhosdi', 'abuse', 'block', 'normal'),
  ('harami', 'abuse', 'block', 'normal'), ('lund', 'sexual', 'block', 'normal'), ('lauda', 'sexual', 'block', 'normal'),
  -- sexual content
  ('send nudes', 'sexual', 'block', 'normal'), ('nudes', 'sexual', 'block', 'normal'), ('dick pic', 'sexual', 'block', 'normal'),
  ('sex chat', 'sexual', 'block', 'normal'), ('sexting', 'sexual', 'block', 'normal'), ('horny', 'sexual', 'block', 'normal'),
  ('boobs', 'sexual', 'block', 'normal'), ('blowjob', 'sexual', 'block', 'normal'), ('hookup', 'sexual', 'block', 'normal'),
  ('chudai', 'sexual', 'block', 'normal'), ('sexy pic', 'sexual', 'block', 'normal'),
  -- threats and blackmail: blocked AND reported automatically for same-day review
  ('i will kill you', 'threat', 'block', 'high'), ('i will find you', 'threat', 'block', 'high'),
  ('i know where you live', 'threat', 'block', 'high'), ('i will leak', 'threat', 'block', 'high'),
  ('leak your', 'threat', 'block', 'high'), ('blackmail', 'threat', 'block', 'high'), ('expose you', 'threat', 'block', 'high'),
  ('i will make you viral', 'threat', 'block', 'high'), ('i will tell everyone who you are', 'threat', 'block', 'high'),
  ('mar dunga', 'threat', 'block', 'high'), ('jaan se maar', 'threat', 'block', 'high'), ('dhamki', 'threat', 'block', 'high'),
  -- pressure to reveal identity
  ('send your pic', 'reveal_pressure', 'block', 'normal'), ('send a selfie', 'reveal_pressure', 'block', 'normal'),
  ('show your face', 'reveal_pressure', 'block', 'normal'), ('what is your real name', 'reveal_pressure', 'block', 'normal'),
  ('tell me your name', 'reveal_pressure', 'block', 'normal'), ('which hostel', 'reveal_pressure', 'block', 'normal'),
  ('which branch are you', 'reveal_pressure', 'block', 'normal'), ('your roll number', 'reveal_pressure', 'block', 'normal'),
  ('where do you live', 'reveal_pressure', 'block', 'normal'), ('apna naam batao', 'reveal_pressure', 'block', 'normal'),
  ('photo bhejo', 'reveal_pressure', 'block', 'normal'), ('pic bhejo', 'reveal_pressure', 'block', 'normal'),
  ('tap reveal now', 'reveal_pressure', 'block', 'normal')
on conflict (term) do nothing;
