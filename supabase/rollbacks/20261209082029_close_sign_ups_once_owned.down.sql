-- =============================================================================
-- ROLLBACK of 20261209082029_close_sign_ups_once_owned
-- Removes the guard: Supabase Auth can create accounts again, as far as the
-- project's "Allow new users to sign up" setting lets it. No data is changed.
-- =============================================================================
drop trigger if exists refuse_new_accounts on auth.users;
drop function if exists private.refuse_new_accounts();
