import type { ComponentType } from 'react'
import {
  FaFacebook,
  FaInstagram,
  FaTiktok,
  FaXTwitter,
  FaWhatsapp,
  FaYoutube,
  FaUserGroup,
  FaPersonFalling,
} from 'react-icons/fa6'
import {
  Users,
  Globe,
  Tag,
  Megaphone,
  Mail,
  Phone,
  Link2,
  HelpCircle,
} from 'lucide-react'

export type LeadOriginIconComponent = ComponentType<{
  size?: number
  className?: string
}>

/** Nombre que usa `getLeadOriginIcon` cuando `icon_name` no está en el registro. */
export const DEFAULT_LEAD_ORIGIN_ICON_NAME = 'HelpCircle'

/**
 * Registro de íconos elegibles para un origen de lead — es el único universo
 * que ofrece el selector del panel de administración; no hay forma de subir
 * o pegar uno nuevo. Los 8 de marca (`react-icons/fa6`) son los que ya usaban
 * los orígenes originales; el resto (`lucide-react`, la librería genérica del
 * resto de la app) es para que un origen nuevo no tenga que reusar el logo de
 * una marca ajena.
 */
export const LEAD_ORIGIN_ICONS: Record<string, LeadOriginIconComponent> = {
  FaFacebook,
  FaInstagram,
  FaTiktok,
  FaXTwitter,
  FaWhatsapp,
  FaYoutube,
  FaUserGroup,
  FaPersonFalling,
  Users,
  Globe,
  Tag,
  Megaphone,
  Mail,
  Phone,
  Link2,
  HelpCircle,
}

/**
 * Nunca devuelve `undefined`: un `icon_name` que no está en el registro (dato
 * viejo, o el registro cambió) cae al ícono por defecto en vez de romper el
 * render.
 */
export function getLeadOriginIcon(
  name: string | null | undefined,
): LeadOriginIconComponent {
  return (
    (name ? LEAD_ORIGIN_ICONS[name] : undefined) ??
    LEAD_ORIGIN_ICONS[DEFAULT_LEAD_ORIGIN_ICON_NAME]!
  )
}
