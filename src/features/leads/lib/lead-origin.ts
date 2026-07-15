import React, { type ReactNode } from 'react'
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

export type LeadOriginValue =
  | 'facebook'
  | 'instagram'
  | 'tiktok'
  | 'x'
  | 'whatsapp'
  | 'youtube'
  | 'referido'
  | 'paracaidista'

export const LEAD_ORIGIN_OPTIONS: {
  value: LeadOriginValue
  label: string
  icon: ReactNode
  color: string
}[] = [
  {
    value: 'facebook',
    label: 'Facebook',
    icon: React.createElement(FaFacebook, { size: 12 }),
    color: '#1877f2',
  },
  {
    value: 'instagram',
    label: 'Instagram',
    icon: React.createElement(FaInstagram, { size: 12 }),
    color: '#e1306c',
  },
  {
    value: 'tiktok',
    label: 'TikTok',
    icon: React.createElement(FaTiktok, { size: 12 }),
    color: '#010101',
  },
  {
    value: 'x',
    label: 'X',
    icon: React.createElement(FaXTwitter, { size: 12 }),
    color: '#000000',
  },
  {
    value: 'whatsapp',
    label: 'WhatsApp',
    icon: React.createElement(FaWhatsapp, { size: 12 }),
    color: '#25d366',
  },
  {
    value: 'youtube',
    label: 'YouTube',
    icon: React.createElement(FaYoutube, { size: 12 }),
    color: '#ff0000',
  },
  {
    value: 'referido',
    label: 'Referido',
    icon: React.createElement(FaUserGroup, { size: 12 }),
    color: '#7c3aed',
  },
  {
    value: 'paracaidista',
    label: 'Paracaidista',
    icon: React.createElement(FaPersonFalling, { size: 12 }),
    color: '#0891b2',
  },
]

export const LEAD_ORIGIN_MAP = Object.fromEntries(
  LEAD_ORIGIN_OPTIONS.map((o) => [o.value, o]),
) as Record<LeadOriginValue, (typeof LEAD_ORIGIN_OPTIONS)[number]>
