import { createClient } from 'jsr:@supabase/supabase-js@2'

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
)

const BUCKET = 'avatars'
const GRACE_MS = 24 * 60 * 60 * 1000

Deno.serve(async () => {
  const { data: profiles, error: pErr } = await supabase
    .from('profiles')
    .select('id')
    .not('avatar_url', 'is', null)
  if (pErr) {
    return json({ error: pErr.message }, 500)
  }

  const withAvatar = new Set(profiles.map((p) => p.id))

  const { data: folders, error: lErr } = await supabase.storage
    .from(BUCKET)
    .list('', { limit: 1000 })
  if (lErr) {
    return json({ error: lErr.message }, 500)
  }

  const toDelete: string[] = []
  const now = Date.now()

  for (const folder of folders ?? []) {
    const userId = folder.name
    if (!userId) {
      continue
    }
    const { data: files } = await supabase.storage
      .from(BUCKET)
      .list(userId, { limit: 10 })
    for (const file of files ?? []) {
      // En uso solo si es el archivo "avatar" Y el perfil tiene avatar_url
      const inUse = file.name === 'avatar' && withAvatar.has(userId)
      if (inUse) {
        continue
      }
      const updated = new Date(
        file.updated_at ?? file.created_at ?? 0,
      ).getTime()
      if (now - updated > GRACE_MS) {
        toDelete.push(`${userId}/${file.name}`)
      }
    }
  }

  if (toDelete.length) {
    const { error: dErr } = await supabase.storage.from(BUCKET).remove(toDelete)
    if (dErr) {
      return json({ error: dErr.message }, 500)
    }
  }
  return json({ deleted: toDelete.length, paths: toDelete })
})

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}
