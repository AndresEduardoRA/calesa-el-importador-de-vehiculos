import {
  Phone,
  MessageSquare,
  Mail,
  Users,
  MapPin,
  FileText,
  Clock,
} from 'lucide-react'
import type { FollowUpType } from '@/types/database'

/** Icono por tipo de seguimiento, compartido por la lista y el detalle de lead. */
export const FOLLOW_UP_ICON: Record<FollowUpType, React.ReactNode> = {
  call: <Phone size={13} />,
  whatsapp: <MessageSquare size={13} />,
  email: <Mail size={13} />,
  meeting: <Users size={13} />,
  visit: <MapPin size={13} />,
  note: <FileText size={13} />,
  other: <Clock size={13} />,
}
