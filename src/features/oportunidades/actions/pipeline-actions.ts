'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'

// ── Pipelines ─────────────────────────────────────────────────────────────────

export async function createPipeline(name: string) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const { data, error } = await supabase
    .from('pipelines')
    .insert({ name: name.trim(), owner_id: user.id })
    .select('id')
    .single()
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/oportunidades')
  return { ok: true, id: data.id }
}

export async function updatePipeline(
  id: string,
  patch: { name?: string; is_default?: boolean },
) {
  const supabase = await createClient()
  if (patch.is_default) {
    // Unset other defaults first
    await supabase.from('pipelines').update({ is_default: false })
  }
  const { error } = await supabase.from('pipelines').update(patch).eq('id', id)
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/oportunidades')
  return { ok: true }
}

export async function deletePipeline(id: string) {
  const supabase = await createClient()
  const { error } = await supabase.from('pipelines').delete().eq('id', id)
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/oportunidades')
  return { ok: true }
}

// ── Stages ────────────────────────────────────────────────────────────────────

export type StageInput = {
  name: string
  color: string
  is_initial: boolean
  is_won: boolean
  is_lost: boolean
  sort_order?: number
}

export async function createStage(pipelineId: string, data: StageInput) {
  const supabase = await createClient()
  const { data: row, error } = await supabase
    .from('pipeline_stages')
    .insert({ pipeline_id: pipelineId, ...data })
    .select('id')
    .single()
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/oportunidades')
  return { ok: true, id: row.id }
}

export async function updateStage(
  pipelineId: string,
  stageId: string,
  patch: Partial<StageInput>,
) {
  const supabase = await createClient()
  const { error } = await supabase
    .from('pipeline_stages')
    .update(patch)
    .eq('id', stageId)
    .eq('pipeline_id', pipelineId)
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/oportunidades')
  return { ok: true }
}

export async function deleteStage(pipelineId: string, stageId: string) {
  const supabase = await createClient()
  const { error } = await supabase
    .from('pipeline_stages')
    .delete()
    .eq('id', stageId)
    .eq('pipeline_id', pipelineId)
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/oportunidades')
  return { ok: true }
}

// ── Transitions ───────────────────────────────────────────────────────────────

export async function setTransition(
  pipelineId: string,
  fromStageId: string,
  toStageId: string,
  enabled: boolean,
) {
  const supabase = await createClient()
  if (enabled) {
    const { error } = await supabase.from('pipeline_transitions').insert({
      pipeline_id: pipelineId,
      from_stage_id: fromStageId,
      to_stage_id: toStageId,
    })
    if (error) {
      return { error: error.message }
    }
  } else {
    const { error } = await supabase
      .from('pipeline_transitions')
      .delete()
      .eq('pipeline_id', pipelineId)
      .eq('from_stage_id', fromStageId)
      .eq('to_stage_id', toStageId)
    if (error) {
      return { error: error.message }
    }
  }
  revalidatePath('/oportunidades')
  return { ok: true }
}

export async function clearTransitions(pipelineId: string) {
  const supabase = await createClient()
  const { error } = await supabase
    .from('pipeline_transitions')
    .delete()
    .eq('pipeline_id', pipelineId)
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/oportunidades')
  return { ok: true }
}
