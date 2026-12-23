create policy educator_conversation_owner on public.educator_conversations
  as restrictive for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy educator_turn_conversation_owner on public.educator_chat_turns
  as restrictive for all to authenticated
  using (exists (
    select 1 from public.educator_conversations c
    where c.id = educator_chat_turns.conversation_id and c.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.educator_conversations c
    where c.id = educator_chat_turns.conversation_id and c.user_id = (select auth.uid())
  ));
