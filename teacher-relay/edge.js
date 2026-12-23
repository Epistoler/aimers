import { siteToolsPrompt, siteToolsReply } from "./site-tools.js";

// Installed inside the existing AIMERS API, which authenticates teachers and paired hosts.
export function installTeacherRelay(H, {bad, nowIso}) {
  const requestId = value => {
    if (typeof value !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) {
      bad("Invalid chat request.", 400);
    }
    return value;
  };
  const families = value => Array.isArray(value)
    ? [...new Set(value)].filter(name => typeof name === "string" && /^[a-z][a-z0-9-]{0,39}$/.test(name)).slice(0, 40)
    : [];
  const read = ({data, error}) => {
    if (error) throw new Error(error.message);
    return data;
  };
  const getHost = async (sv, owner) => read(await sv.from("production_hosts")
    .select("host_id,chat_polled_at,chat_provider_families").eq("owner_user_id", owner)
    .order("chat_polled_at", {ascending: false, nullsFirst: false}).limit(1).maybeSingle());
  const available = host => host && Date.now() - Date.parse(host.chat_polled_at) <= 35000
    ? families(host.chat_provider_families) : [];
  const requests = "teacher_relay_chat_requests";

  H.teacher_relay_status = async ({sv, user}) => ({
    families: available(await getHost(sv, user.id)),
  });
  H.teacher_relay_send = async ({sv, user, b}) => {
    const id = requestId(b.request_id);
    const message = typeof b.message === "string" ? b.message.trim() : "";
    if (!message || message.length > 2000) bad("Enter a message of up to 2,000 characters.");
    const prior = read(await sv.from(requests).select("id").eq("id", id).eq("user_id", user.id).maybeSingle());
    if (prior) return {request_id: id};
    const host = await getHost(sv, user.id);
    const online = available(host);
    if (!online.length) bad("Your private Relay is offline. Try again or choose Cloud chat.", 503);
    const selected = b.family ? [b.family] : online;
    if (!selected.every(name => online.includes(name))) bad("That provider is unavailable on your private Relay.", 400);
    let cid = b.conversation_id;
    if (cid) {
      const own = read(await sv.from("educator_conversations").select("id")
        .eq("id", requestId(cid)).eq("user_id", user.id).maybeSingle());
      if (!own) bad("Conversation not found.", 404);
    } else {
      cid = read(await sv.from("educator_conversations")
        .insert({user_id: user.id, title: message.slice(0, 60)}).select("id").single()).id;
    }
    read(await sv.from(requests).insert({
      id, user_id: user.id, conversation_id: cid, host_id: host.host_id, message, families: selected,
      site_tools: b.site_tools === true,
    }));
    return {request_id: id};
  };
  H.teacher_relay_result = async ({sv, user, b}) => {
    const id = requestId(b.request_id);
    const job = read(await sv.from(requests).select("conversation_id,state,expires_at")
      .eq("id", id).eq("user_id", user.id).maybeSingle());
    if (!job) bad("Chat request not found.", 404);
    if (job.state === "done") {
      const turn = read(await sv.from("educator_chat_turns").select("text,provider_used")
        .eq("conversation_id", job.conversation_id).eq("request_id", "relay:assistant:" + id).single());
      return {state: job.state, conversation_id: job.conversation_id, reply: turn.text, provider: turn.provider_used};
    }
    return {state: Date.parse(job.expires_at) <= Date.now() ? "expired" : job.state};
  };

  H.host_teacher_chat_claim = async ({sv, b}) => {
    const host = read(await sv.from("production_hosts").select("host_id,owner_user_id")
      .eq("host_id", b.host_id).maybeSingle());
    if (!host?.owner_user_id) return {request: null};
    const online = families(b.families);
    const time = nowIso();
    read(await sv.from("production_hosts").update({
      chat_polled_at: time, chat_provider_families: online,
    }).eq("host_id", host.host_id).eq("owner_user_id", host.owner_user_id));
    if (!online.length) return {request: null};
    const job = read(await sv.from(requests).select("id")
      .eq("host_id", host.host_id).eq("user_id", host.owner_user_id).eq("state", "queued")
      .gt("expires_at", time).order("created_at").limit(1).maybeSingle());
    if (!job) return {request: null};
    const claimed = read(await sv.from(requests).update({state: "running", claim_id: crypto.randomUUID()})
      .eq("id", job.id).eq("state", "queued").select("id,claim_id,conversation_id,message,families,site_tools").maybeSingle());
    if (!claimed) return {request: null};
    const own = read(await sv.from("educator_conversations").select("id")
      .eq("id", claimed.conversation_id).eq("user_id", host.owner_user_id).maybeSingle());
    if (!own) return {request: null};
    const turns = read(await sv.from("educator_chat_turns").select("role,text")
      .eq("conversation_id", own.id).order("created_at", {ascending: false}).order("id", {ascending: false}).limit(12));
    return {request: {
      id: claimed.id, claim_id: claimed.claim_id,
      message: claimed.site_tools ? await siteToolsPrompt(sv, claimed.message, claimed.id) : claimed.message,
      families: claimed.families.filter(name => online.includes(name)),
      history: turns.reverse().map(turn => ({role: turn.role, text: turn.text.slice(0, 1000)})),
    }};
  };
  H.host_teacher_chat_finish = async ({sv, b}) => {
    const id = requestId(b.request_id), claimId = requestId(b.claim_id);
    const job = read(await sv.from(requests).select("site_tools").eq("id", id)
      .eq("host_id", b.host_id).eq("claim_id", claimId).maybeSingle());
    if (!job) bad("This Relay chat request has expired or its claim is invalid.", 409);
    const raw = typeof b.reply === "string" ? b.reply.trim() : "";
    const reply = (job.site_tools ? siteToolsReply(raw, id) : raw).slice(0, 16000);
    const ok = read(await sv.rpc("finish_teacher_relay_chat", {
      p_request: id, p_host: b.host_id, p_claim: claimId,
      p_reply: reply || null, p_family: reply ? b.family : null,
      p_model: reply && typeof b.model === "string" ? b.model.slice(0, 120) : null,
    }));
    if (!ok) bad("This Relay chat request has expired or its claim is invalid.", 409);
    return {ok: true};
  };
}
