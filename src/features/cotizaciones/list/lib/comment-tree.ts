export type CommentRow = {
  id: string
  quote_id: string
  author_id: string
  parent_id: string | null
  body: string
  is_deleted: boolean
  created_at: string
  updated_at: string
  author: { handle: string | null; full_name: string } | null
}

export type CommentNode = CommentRow & { children: CommentNode[] }

/** Convierte la lista plana de comentarios en un árbol anidado por `parent_id`. */
export function buildTree(flat: CommentRow[]): CommentNode[] {
  const map = new Map<string, CommentNode>()
  for (const c of flat) {
    map.set(c.id, { ...c, children: [] })
  }
  const roots: CommentNode[] = []
  for (const node of map.values()) {
    if (node.parent_id && map.has(node.parent_id)) {
      map.get(node.parent_id)!.children.push(node)
    } else {
      roots.push(node)
    }
  }
  const sort = (ns: CommentNode[]) => {
    ns.sort((a, b) => a.created_at.localeCompare(b.created_at))
    for (const n of ns) {
      sort(n.children)
    }
  }
  sort(roots)
  return roots
}
