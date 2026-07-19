export type ActionResult = {
  ok?: boolean
  error?: string
  result?: { leads_transferred: number; importer_id?: string }
}
