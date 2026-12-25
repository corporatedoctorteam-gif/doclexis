/* DocLexis: connection to Supabase. Holds no answer keys and no secret keys. */
window.DL_SUPABASE = (CFG, DC) => {
  const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'doclexis-auth' } });
  const help = DC.help, chk = r => { if (r.error) throw new Error(r.error.message); return r.data; }, rpc = async (f, a) => chk(await sb.rpc(f, a));
  async function all(q) { const o = []; for (let i = 0; ; i += 500) { const d = chk(await q().range(i, i + 499)); o.push(...d); if (d.length < 500) return o; } }
  async function who() { const m = await rpc('dl_me'); if (m && m.state === 'active') return m; await sb.auth.signOut({ scope: 'local' }); throw new Error(`${{ paused: 'Your access is paused', expired: 'Your access has ended' }[(m || {}).state] || 'This email has not been given access'}. Please ${help()}.`); }
  const verify = async (email, password) => { const r = await sb.auth.signInWithPassword({ email, password }); if (r.error) throw new Error('The current password is not correct.'); };
  return {
    mode: 'live',
    async login(email, password) { const r = await sb.auth.signInWithPassword({ email, password }); if (r.error) throw new Error(`${/invalid login/i.test(r.error.message) ? 'The email or password is not correct.' : /fetch|network/i.test(r.error.message) ? 'The sign-in service could not be reached. Check your internet connection.' : 'Sign-in did not work.'} Please ${help()}.`); const m = await who(); sb.rpc('dl_touch').then(() => {}, () => {}); return m; },
    async logout() { await sb.auth.signOut({ scope: 'local' }); }, async me() { const { data } = await sb.auth.getSession(); return data.session ? who() : null; },
    async changePw(email, cur, pw) { await verify(email, cur); const r = await sb.auth.updateUser({ password: pw }); if (r.error) throw new Error(r.error.message); },
    async content() { const d = await all(() => sb.from('dl_tasks').select('data').order('ord')); return { tasks: d.map(x => x.data) }; },
    work: () => all(() => sb.from('dl_work').select('*').order('email').order('task_id')), assigns: () => all(() => sb.from('dl_assign').select('*').order('id')),
    save: (t, a) => rpc('dl_save', { p_task: t, p_answers: a }), submit: t => rpc('dl_submit', { p_task: t }), model: t => rpc('dl_model', { p_task: t }),
    users: () => all(() => sb.from('dl_users').select('*').order('created_at').order('email')),
    async addUsers(r) { chk(await sb.from('dl_users').insert(r).select()); }, async patchUser(e, p) { chk(await sb.from('dl_users').update(p).eq('email', e).select()); }, async delUser(e) { chk(await sb.from('dl_users').delete().eq('email', e).select()); },
    async addAssign(r) { chk(await sb.from('dl_assign').upsert(r, { onConflict: 'target,task_id' }).select()); }, async delAssign(ids) { chk(await sb.from('dl_assign').delete().in('id', ids).select()); },
    review: l => rpc('dl_review', { p_list: l }), async keys() { const d = await all(() => sb.from('dl_keys').select('task_id,data').order('task_id')); return Object.fromEntries(d.map(r => [r.task_id, r.data])); },
    async folio() { return chk(await sb.from('dl_folio').select('*').eq('email', (await sb.auth.getSession()).data.session.user.email.toLowerCase()).maybeSingle()); }, saveFolio: d => rpc('dl_folio_save', { p_data: d }), publishFolio: v => rpc('dl_folio_publish', { p_on: v }), folios: () => all(() => sb.from('dl_folio').select('*').order('email')), unpublishFolio: e => rpc('dl_folio_off', { p_email: e }), publicFolio: s => rpc('dl_folio_public', { p_slug: s })
  };
};
