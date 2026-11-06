// AUTO-GENERADO por `pnpm gen:types` (supabase gen types). No editar a mano.
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      app_settings: {
        Row: {
          company_address: string | null
          company_legal_name: string | null
          company_phone: string | null
          company_tax_id: string | null
          id: number
          importer_profile_id: string | null
          logistics_eta_warn_days: number
          logistics_stale_days_default: number
          logistics_tax_due_warn_days: number
          ports_default_country: string | null
          quote_blue_dollar: number
          quote_china_crane: number
          quote_china_deconsolidation: number
          quote_china_entry_docs: number
          quote_china_export_docs: number
          quote_china_ga_percent: number
          quote_china_ice_percent: number
          quote_china_iva_percent: number
          quote_china_land_transport: number
          quote_china_logistics_commission: number
          quote_commission: number
          quote_documentation: number
          quote_exchange_mode_china: string
          quote_exchange_mode_dealer: string
          quote_exchange_mode_office: string
          quote_exchange_mode_usa: string
          quote_fees_percent: number
          quote_flete: number
          quote_ga_percent: number
          quote_gasoline_dp_factor: number
          quote_gto_garage: number
          quote_gto_pto: number
          quote_hybrid_export_cost: number
          quote_ice_percent: number
          quote_iva_percent: number
          quote_label_blue: string
          quote_label_official: string
          quote_label_unified: string
          quote_official_dollar: number
          quote_participation_guarantee_percent: number
          quote_policy_agencia: number
          quote_policy_garage_invoice: number
          quote_policy_gas_and_sao: number
          quote_policy_sales_invoice: number
          quote_policy_storage: number
          quote_show_bob_china: boolean
          quote_show_bob_dealer: boolean
          quote_show_bob_office: boolean
          quote_show_bob_usa: boolean
          quote_show_exchange_mode_blue_china: boolean
          quote_show_exchange_mode_blue_dealer: boolean
          quote_show_exchange_mode_blue_office: boolean
          quote_show_exchange_mode_blue_usa: boolean
          quote_show_exchange_mode_both_china: boolean
          quote_show_exchange_mode_both_dealer: boolean
          quote_show_exchange_mode_both_office: boolean
          quote_show_exchange_mode_both_usa: boolean
          quote_show_exchange_mode_official_china: boolean
          quote_show_exchange_mode_official_dealer: boolean
          quote_show_exchange_mode_official_office: boolean
          quote_show_exchange_mode_official_usa: boolean
          quote_show_exchange_mode_unified_china: boolean
          quote_show_exchange_mode_unified_dealer: boolean
          quote_show_exchange_mode_unified_office: boolean
          quote_show_exchange_mode_unified_usa: boolean
          quote_special_usa_account: number
          quote_sure_percent: number
          quote_transfer_percent: number
          quote_unified_dollar: number
          quote_utility: number
          rates_updated_at: string | null
          updated_at: string
          updated_by: string | null
          visited_ttl_hours: number
        }
        Insert: {
          company_address?: string | null
          company_legal_name?: string | null
          company_phone?: string | null
          company_tax_id?: string | null
          id?: number
          importer_profile_id?: string | null
          logistics_eta_warn_days?: number
          logistics_stale_days_default?: number
          logistics_tax_due_warn_days?: number
          ports_default_country?: string | null
          quote_blue_dollar?: number
          quote_china_crane?: number
          quote_china_deconsolidation?: number
          quote_china_entry_docs?: number
          quote_china_export_docs?: number
          quote_china_ga_percent?: number
          quote_china_ice_percent?: number
          quote_china_iva_percent?: number
          quote_china_land_transport?: number
          quote_china_logistics_commission?: number
          quote_commission?: number
          quote_documentation?: number
          quote_exchange_mode_china?: string
          quote_exchange_mode_dealer?: string
          quote_exchange_mode_office?: string
          quote_exchange_mode_usa?: string
          quote_fees_percent?: number
          quote_flete?: number
          quote_ga_percent?: number
          quote_gasoline_dp_factor?: number
          quote_gto_garage?: number
          quote_gto_pto?: number
          quote_hybrid_export_cost?: number
          quote_ice_percent?: number
          quote_iva_percent?: number
          quote_label_blue?: string
          quote_label_official?: string
          quote_label_unified?: string
          quote_official_dollar?: number
          quote_participation_guarantee_percent?: number
          quote_policy_agencia?: number
          quote_policy_garage_invoice?: number
          quote_policy_gas_and_sao?: number
          quote_policy_sales_invoice?: number
          quote_policy_storage?: number
          quote_show_bob_china?: boolean
          quote_show_bob_dealer?: boolean
          quote_show_bob_office?: boolean
          quote_show_bob_usa?: boolean
          quote_show_exchange_mode_blue_china?: boolean
          quote_show_exchange_mode_blue_dealer?: boolean
          quote_show_exchange_mode_blue_office?: boolean
          quote_show_exchange_mode_blue_usa?: boolean
          quote_show_exchange_mode_both_china?: boolean
          quote_show_exchange_mode_both_dealer?: boolean
          quote_show_exchange_mode_both_office?: boolean
          quote_show_exchange_mode_both_usa?: boolean
          quote_show_exchange_mode_official_china?: boolean
          quote_show_exchange_mode_official_dealer?: boolean
          quote_show_exchange_mode_official_office?: boolean
          quote_show_exchange_mode_official_usa?: boolean
          quote_show_exchange_mode_unified_china?: boolean
          quote_show_exchange_mode_unified_dealer?: boolean
          quote_show_exchange_mode_unified_office?: boolean
          quote_show_exchange_mode_unified_usa?: boolean
          quote_special_usa_account?: number
          quote_sure_percent?: number
          quote_transfer_percent?: number
          quote_unified_dollar?: number
          quote_utility?: number
          rates_updated_at?: string | null
          updated_at?: string
          updated_by?: string | null
          visited_ttl_hours?: number
        }
        Update: {
          company_address?: string | null
          company_legal_name?: string | null
          company_phone?: string | null
          company_tax_id?: string | null
          id?: number
          importer_profile_id?: string | null
          logistics_eta_warn_days?: number
          logistics_stale_days_default?: number
          logistics_tax_due_warn_days?: number
          ports_default_country?: string | null
          quote_blue_dollar?: number
          quote_china_crane?: number
          quote_china_deconsolidation?: number
          quote_china_entry_docs?: number
          quote_china_export_docs?: number
          quote_china_ga_percent?: number
          quote_china_ice_percent?: number
          quote_china_iva_percent?: number
          quote_china_land_transport?: number
          quote_china_logistics_commission?: number
          quote_commission?: number
          quote_documentation?: number
          quote_exchange_mode_china?: string
          quote_exchange_mode_dealer?: string
          quote_exchange_mode_office?: string
          quote_exchange_mode_usa?: string
          quote_fees_percent?: number
          quote_flete?: number
          quote_ga_percent?: number
          quote_gasoline_dp_factor?: number
          quote_gto_garage?: number
          quote_gto_pto?: number
          quote_hybrid_export_cost?: number
          quote_ice_percent?: number
          quote_iva_percent?: number
          quote_label_blue?: string
          quote_label_official?: string
          quote_label_unified?: string
          quote_official_dollar?: number
          quote_participation_guarantee_percent?: number
          quote_policy_agencia?: number
          quote_policy_garage_invoice?: number
          quote_policy_gas_and_sao?: number
          quote_policy_sales_invoice?: number
          quote_policy_storage?: number
          quote_show_bob_china?: boolean
          quote_show_bob_dealer?: boolean
          quote_show_bob_office?: boolean
          quote_show_bob_usa?: boolean
          quote_show_exchange_mode_blue_china?: boolean
          quote_show_exchange_mode_blue_dealer?: boolean
          quote_show_exchange_mode_blue_office?: boolean
          quote_show_exchange_mode_blue_usa?: boolean
          quote_show_exchange_mode_both_china?: boolean
          quote_show_exchange_mode_both_dealer?: boolean
          quote_show_exchange_mode_both_office?: boolean
          quote_show_exchange_mode_both_usa?: boolean
          quote_show_exchange_mode_official_china?: boolean
          quote_show_exchange_mode_official_dealer?: boolean
          quote_show_exchange_mode_official_office?: boolean
          quote_show_exchange_mode_official_usa?: boolean
          quote_show_exchange_mode_unified_china?: boolean
          quote_show_exchange_mode_unified_dealer?: boolean
          quote_show_exchange_mode_unified_office?: boolean
          quote_show_exchange_mode_unified_usa?: boolean
          quote_special_usa_account?: number
          quote_sure_percent?: number
          quote_transfer_percent?: number
          quote_unified_dollar?: number
          quote_utility?: number
          rates_updated_at?: string | null
          updated_at?: string
          updated_by?: string | null
          visited_ttl_hours?: number
        }
        Relationships: [
          {
            foreignKeyName: 'app_settings_importer_profile_id_fkey'
            columns: ['importer_profile_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'app_settings_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      audit_logs: {
        Row: {
          action: Database['public']['Enums']['log_action']
          actor_id: string | null
          created_at: string
          id: number
          ip_address: unknown
          new_data: Json | null
          old_data: Json | null
          target_id: string | null
          target_table: string | null
          user_agent: string | null
        }
        Insert: {
          action: Database['public']['Enums']['log_action']
          actor_id?: string | null
          created_at?: string
          id?: number
          ip_address?: unknown
          new_data?: Json | null
          old_data?: Json | null
          target_id?: string | null
          target_table?: string | null
          user_agent?: string | null
        }
        Update: {
          action?: Database['public']['Enums']['log_action']
          actor_id?: string | null
          created_at?: string
          id?: number
          ip_address?: unknown
          new_data?: Json | null
          old_data?: Json | null
          target_id?: string | null
          target_table?: string | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'audit_logs_actor_id_fkey'
            columns: ['actor_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      catalog_categories: {
        Row: {
          created_at: string
          created_by: string
          description: string | null
          id: string
          is_active: boolean
          name: string
          sort_order: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by: string
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'catalog_categories_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'catalog_categories_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      catalog_vehicle_files: {
        Row: {
          catalog_vehicle_id: string
          created_at: string
          filename: string
          id: string
          mime_type: string
          size_bytes: number
          storage_path: string
          uploaded_by: string | null
        }
        Insert: {
          catalog_vehicle_id: string
          created_at?: string
          filename: string
          id?: string
          mime_type: string
          size_bytes: number
          storage_path: string
          uploaded_by?: string | null
        }
        Update: {
          catalog_vehicle_id?: string
          created_at?: string
          filename?: string
          id?: string
          mime_type?: string
          size_bytes?: number
          storage_path?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'catalog_vehicle_files_catalog_vehicle_id_fkey'
            columns: ['catalog_vehicle_id']
            isOneToOne: false
            referencedRelation: 'catalog_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'catalog_vehicle_files_uploaded_by_fkey'
            columns: ['uploaded_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      catalog_vehicle_images: {
        Row: {
          catalog_vehicle_id: string
          created_at: string
          id: string
          sort_order: number
          url: string
        }
        Insert: {
          catalog_vehicle_id: string
          created_at?: string
          id?: string
          sort_order?: number
          url: string
        }
        Update: {
          catalog_vehicle_id?: string
          created_at?: string
          id?: string
          sort_order?: number
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: 'catalog_vehicle_images_catalog_vehicle_id_fkey'
            columns: ['catalog_vehicle_id']
            isOneToOne: false
            referencedRelation: 'catalog_vehicles'
            referencedColumns: ['id']
          },
        ]
      }
      catalog_vehicles: {
        Row: {
          body_style: Database['public']['Enums']['catalog_body_style'] | null
          brand: string | null
          category_id: string
          condition: string | null
          created_at: string
          created_by: string
          custom_fields: Json
          deleted_at: string | null
          deleted_by: string | null
          description: string
          dimensions: string | null
          displacement_cc: number | null
          drivetrain: Database['public']['Enums']['catalog_drivetrain'] | null
          fob_usd: number | null
          fuel_type: Database['public']['Enums']['catalog_fuel_type'] | null
          id: string
          is_active: boolean
          is_public: boolean
          mileage_km: number | null
          model: string | null
          note: string | null
          public_highlight: boolean
          public_price_at: string | null
          public_price_blue: number | null
          public_price_from_usd: number | null
          public_price_note: string | null
          public_price_official: number | null
          public_price_to_usd: number | null
          public_price_usd: number | null
          public_price_version_id: string | null
          public_slug: string | null
          purchase_price_china: number | null
          qty_per_40hq: number | null
          sort_order: number
          transmission: Database['public']['Enums']['transmission_type'] | null
          trash_batch_id: string | null
          updated_at: string
          updated_by: string | null
          year: number | null
        }
        Insert: {
          body_style?: Database['public']['Enums']['catalog_body_style'] | null
          brand?: string | null
          category_id: string
          condition?: string | null
          created_at?: string
          created_by: string
          custom_fields?: Json
          deleted_at?: string | null
          deleted_by?: string | null
          description: string
          dimensions?: string | null
          displacement_cc?: number | null
          drivetrain?: Database['public']['Enums']['catalog_drivetrain'] | null
          fob_usd?: number | null
          fuel_type?: Database['public']['Enums']['catalog_fuel_type'] | null
          id?: string
          is_active?: boolean
          is_public?: boolean
          mileage_km?: number | null
          model?: string | null
          note?: string | null
          public_highlight?: boolean
          public_price_at?: string | null
          public_price_blue?: number | null
          public_price_from_usd?: number | null
          public_price_note?: string | null
          public_price_official?: number | null
          public_price_to_usd?: number | null
          public_price_usd?: number | null
          public_price_version_id?: string | null
          public_slug?: string | null
          purchase_price_china?: number | null
          qty_per_40hq?: number | null
          sort_order?: number
          transmission?: Database['public']['Enums']['transmission_type'] | null
          trash_batch_id?: string | null
          updated_at?: string
          updated_by?: string | null
          year?: number | null
        }
        Update: {
          body_style?: Database['public']['Enums']['catalog_body_style'] | null
          brand?: string | null
          category_id?: string
          condition?: string | null
          created_at?: string
          created_by?: string
          custom_fields?: Json
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string
          dimensions?: string | null
          displacement_cc?: number | null
          drivetrain?: Database['public']['Enums']['catalog_drivetrain'] | null
          fob_usd?: number | null
          fuel_type?: Database['public']['Enums']['catalog_fuel_type'] | null
          id?: string
          is_active?: boolean
          is_public?: boolean
          mileage_km?: number | null
          model?: string | null
          note?: string | null
          public_highlight?: boolean
          public_price_at?: string | null
          public_price_blue?: number | null
          public_price_from_usd?: number | null
          public_price_note?: string | null
          public_price_official?: number | null
          public_price_to_usd?: number | null
          public_price_usd?: number | null
          public_price_version_id?: string | null
          public_slug?: string | null
          purchase_price_china?: number | null
          qty_per_40hq?: number | null
          sort_order?: number
          transmission?: Database['public']['Enums']['transmission_type'] | null
          trash_batch_id?: string | null
          updated_at?: string
          updated_by?: string | null
          year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: 'catalog_vehicles_category_id_fkey'
            columns: ['category_id']
            isOneToOne: false
            referencedRelation: 'catalog_categories'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'catalog_vehicles_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'catalog_vehicles_deleted_by_fkey'
            columns: ['deleted_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'catalog_vehicles_public_price_version_id_fkey'
            columns: ['public_price_version_id']
            isOneToOne: false
            referencedRelation: 'quote_formula_versions'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'catalog_vehicles_trash_batch_id_fkey'
            columns: ['trash_batch_id']
            isOneToOne: false
            referencedRelation: 'trash_batches'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'catalog_vehicles_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      chat_conversation_members: {
        Row: {
          conversation_id: string
          created_at: string
          id: string
          last_read_at: string | null
          member_id: string
        }
        Insert: {
          conversation_id: string
          created_at?: string
          id?: string
          last_read_at?: string | null
          member_id: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          id?: string
          last_read_at?: string | null
          member_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'chat_conversation_members_conversation_id_fkey'
            columns: ['conversation_id']
            isOneToOne: false
            referencedRelation: 'chat_conversation_summaries'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'chat_conversation_members_conversation_id_fkey'
            columns: ['conversation_id']
            isOneToOne: false
            referencedRelation: 'chat_conversations'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'chat_conversation_members_member_id_fkey'
            columns: ['member_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      chat_conversations: {
        Row: {
          created_at: string
          created_by: string
          id: string
          is_everyone: boolean
          kind: string
          name: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          is_everyone?: boolean
          kind: string
          name?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          is_everyone?: boolean
          kind?: string
          name?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'chat_conversations_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      chat_messages: {
        Row: {
          body: string | null
          conversation_id: string
          created_at: string
          deleted_at: string | null
          event_id: string | null
          id: string
          kind: string
          lead_id: string | null
          quote_id: string | null
          reply_to_message_id: string | null
          sender_id: string
          task_id: string | null
          updated_at: string
          vehicle_id: string | null
        }
        Insert: {
          body?: string | null
          conversation_id: string
          created_at?: string
          deleted_at?: string | null
          event_id?: string | null
          id?: string
          kind?: string
          lead_id?: string | null
          quote_id?: string | null
          reply_to_message_id?: string | null
          sender_id: string
          task_id?: string | null
          updated_at?: string
          vehicle_id?: string | null
        }
        Update: {
          body?: string | null
          conversation_id?: string
          created_at?: string
          deleted_at?: string | null
          event_id?: string | null
          id?: string
          kind?: string
          lead_id?: string | null
          quote_id?: string | null
          reply_to_message_id?: string | null
          sender_id?: string
          task_id?: string | null
          updated_at?: string
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'chat_messages_conversation_id_fkey'
            columns: ['conversation_id']
            isOneToOne: false
            referencedRelation: 'chat_conversation_summaries'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'chat_messages_conversation_id_fkey'
            columns: ['conversation_id']
            isOneToOne: false
            referencedRelation: 'chat_conversations'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'chat_messages_event_id_fkey'
            columns: ['event_id']
            isOneToOne: false
            referencedRelation: 'events'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'chat_messages_event_id_fkey'
            columns: ['event_id']
            isOneToOne: false
            referencedRelation: 'events_agenda'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'chat_messages_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'chat_messages_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads_safe'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'chat_messages_quote_id_fkey'
            columns: ['quote_id']
            isOneToOne: false
            referencedRelation: 'quotes'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'chat_messages_reply_to_message_id_fkey'
            columns: ['reply_to_message_id']
            isOneToOne: false
            referencedRelation: 'chat_conversation_summaries'
            referencedColumns: ['last_message_id']
          },
          {
            foreignKeyName: 'chat_messages_reply_to_message_id_fkey'
            columns: ['reply_to_message_id']
            isOneToOne: false
            referencedRelation: 'chat_messages'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'chat_messages_sender_id_fkey'
            columns: ['sender_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'chat_messages_task_id_fkey'
            columns: ['task_id']
            isOneToOne: false
            referencedRelation: 'tasks'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'chat_messages_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'chat_messages_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles_scoped'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'chat_messages_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'quote_picker_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'chat_messages_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'vehicles'
            referencedColumns: ['id']
          },
        ]
      }
      china_commission_rates: {
        Row: {
          category: string
          created_at: string
          created_by: string | null
          grua: number
          id: string
          is_active: boolean
          sort_order: number
          total: number | null
          transporte: number
          updated_at: string
          updated_by: string | null
          venta: number
        }
        Insert: {
          category: string
          created_at?: string
          created_by?: string | null
          grua: number
          id?: string
          is_active?: boolean
          sort_order?: number
          total?: number | null
          transporte: number
          updated_at?: string
          updated_by?: string | null
          venta: number
        }
        Update: {
          category?: string
          created_at?: string
          created_by?: string | null
          grua?: number
          id?: string
          is_active?: boolean
          sort_order?: number
          total?: number | null
          transporte?: number
          updated_at?: string
          updated_by?: string | null
          venta?: number
        }
        Relationships: [
          {
            foreignKeyName: 'china_commission_rates_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'china_commission_rates_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      china_document_types: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_active: boolean
          name: string
          sort_order: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'china_document_types_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'china_document_types_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      china_quote_units: {
        Row: {
          quote_id: string
          units_count: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          quote_id: string
          units_count: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          quote_id?: string
          units_count?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'china_quote_units_quote_id_fkey'
            columns: ['quote_id']
            isOneToOne: true
            referencedRelation: 'quotes'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'china_quote_units_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      china_unit_documents: {
        Row: {
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          document_type_id: string
          filename: string | null
          id: string
          mime_type: string | null
          notes: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          size_bytes: number | null
          status: string
          storage_path: string | null
          unit_id: string
          updated_at: string
          uploaded_by: string | null
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          document_type_id: string
          filename?: string | null
          id?: string
          mime_type?: string | null
          notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          size_bytes?: number | null
          status?: string
          storage_path?: string | null
          unit_id: string
          updated_at?: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          document_type_id?: string
          filename?: string | null
          id?: string
          mime_type?: string | null
          notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          size_bytes?: number | null
          status?: string
          storage_path?: string | null
          unit_id?: string
          updated_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'china_unit_documents_deleted_by_fkey'
            columns: ['deleted_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'china_unit_documents_document_type_id_fkey'
            columns: ['document_type_id']
            isOneToOne: false
            referencedRelation: 'china_document_types'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'china_unit_documents_reviewed_by_fkey'
            columns: ['reviewed_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'china_unit_documents_unit_id_fkey'
            columns: ['unit_id']
            isOneToOne: false
            referencedRelation: 'china_units'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'china_unit_documents_uploaded_by_fkey'
            columns: ['uploaded_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      china_unit_state_allowed_roles: {
        Row: {
          created_at: string
          created_by: string | null
          role_id: string
          state_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          role_id: string
          state_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          role_id?: string
          state_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'china_unit_state_allowed_roles_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'china_unit_state_allowed_roles_role_id_fkey'
            columns: ['role_id']
            isOneToOne: false
            referencedRelation: 'roles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'china_unit_state_allowed_roles_state_id_fkey'
            columns: ['state_id']
            isOneToOne: false
            referencedRelation: 'china_unit_states'
            referencedColumns: ['id']
          },
        ]
      }
      china_unit_state_history: {
        Row: {
          changed_at: string
          changed_by: string | null
          from_state_id: string | null
          id: string
          note: string | null
          to_state_id: string
          unit_id: string
        }
        Insert: {
          changed_at?: string
          changed_by?: string | null
          from_state_id?: string | null
          id?: string
          note?: string | null
          to_state_id: string
          unit_id: string
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          from_state_id?: string | null
          id?: string
          note?: string | null
          to_state_id?: string
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'china_unit_state_history_changed_by_fkey'
            columns: ['changed_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'china_unit_state_history_from_state_id_fkey'
            columns: ['from_state_id']
            isOneToOne: false
            referencedRelation: 'china_unit_states'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'china_unit_state_history_to_state_id_fkey'
            columns: ['to_state_id']
            isOneToOne: false
            referencedRelation: 'china_unit_states'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'china_unit_state_history_unit_id_fkey'
            columns: ['unit_id']
            isOneToOne: false
            referencedRelation: 'china_units'
            referencedColumns: ['id']
          },
        ]
      }
      china_unit_state_requirements: {
        Row: {
          allowed_mime_types: string[] | null
          created_at: string
          created_by: string | null
          document_type_id: string | null
          field_key: string | null
          id: string
          is_blocking: boolean
          kind: string
          max_files: number | null
          min_files: number
          notes: string | null
          state_id: string
          wait_part_state_id: string | null
        }
        Insert: {
          allowed_mime_types?: string[] | null
          created_at?: string
          created_by?: string | null
          document_type_id?: string | null
          field_key?: string | null
          id?: string
          is_blocking?: boolean
          kind?: string
          max_files?: number | null
          min_files?: number
          notes?: string | null
          state_id: string
          wait_part_state_id?: string | null
        }
        Update: {
          allowed_mime_types?: string[] | null
          created_at?: string
          created_by?: string | null
          document_type_id?: string | null
          field_key?: string | null
          id?: string
          is_blocking?: boolean
          kind?: string
          max_files?: number | null
          min_files?: number
          notes?: string | null
          state_id?: string
          wait_part_state_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'china_unit_state_requirements_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'china_unit_state_requirements_document_type_id_fkey'
            columns: ['document_type_id']
            isOneToOne: false
            referencedRelation: 'china_document_types'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'china_unit_state_requirements_state_id_fkey'
            columns: ['state_id']
            isOneToOne: false
            referencedRelation: 'china_unit_states'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'china_unit_state_requirements_wait_part_state_id_fkey'
            columns: ['wait_part_state_id']
            isOneToOne: false
            referencedRelation: 'part_states'
            referencedColumns: ['id']
          },
        ]
      }
      china_unit_state_transitions: {
        Row: {
          created_at: string
          created_by: string | null
          from_state_id: string
          id: string
          to_state_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          from_state_id: string
          id?: string
          to_state_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          from_state_id?: string
          id?: string
          to_state_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'china_unit_state_transitions_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'china_unit_state_transitions_from_state_id_fkey'
            columns: ['from_state_id']
            isOneToOne: false
            referencedRelation: 'china_unit_states'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'china_unit_state_transitions_to_state_id_fkey'
            columns: ['to_state_id']
            isOneToOne: false
            referencedRelation: 'china_unit_states'
            referencedColumns: ['id']
          },
        ]
      }
      china_unit_states: {
        Row: {
          allows_container_assignment: boolean
          color: string
          counts_as_parts_arrival: boolean
          created_at: string
          created_by: string | null
          description: string | null
          icon: string | null
          id: string
          is_active: boolean
          is_final: boolean
          is_initial: boolean
          name: string
          sort_order: number
          stale_after_days: number | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          allows_container_assignment?: boolean
          color?: string
          counts_as_parts_arrival?: boolean
          created_at?: string
          created_by?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          is_active?: boolean
          is_final?: boolean
          is_initial?: boolean
          name: string
          sort_order?: number
          stale_after_days?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          allows_container_assignment?: boolean
          color?: string
          counts_as_parts_arrival?: boolean
          created_at?: string
          created_by?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          is_active?: boolean
          is_final?: boolean
          is_initial?: boolean
          name?: string
          sort_order?: number
          stale_after_days?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'china_unit_states_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'china_unit_states_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      china_unit_transport: {
        Row: {
          booking_reference: string | null
          carrier_company_id: string | null
          container_number: string | null
          created_at: string
          departed_at: string | null
          destination_port_id: string | null
          eta: string | null
          notes: string | null
          origin_port_id: string | null
          unit_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          booking_reference?: string | null
          carrier_company_id?: string | null
          container_number?: string | null
          created_at?: string
          departed_at?: string | null
          destination_port_id?: string | null
          eta?: string | null
          notes?: string | null
          origin_port_id?: string | null
          unit_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          booking_reference?: string | null
          carrier_company_id?: string | null
          container_number?: string | null
          created_at?: string
          departed_at?: string | null
          destination_port_id?: string | null
          eta?: string | null
          notes?: string | null
          origin_port_id?: string | null
          unit_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'china_unit_transport_carrier_company_id_fkey'
            columns: ['carrier_company_id']
            isOneToOne: false
            referencedRelation: 'contact_companies'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'china_unit_transport_destination_port_id_fkey'
            columns: ['destination_port_id']
            isOneToOne: false
            referencedRelation: 'ports'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'china_unit_transport_origin_port_id_fkey'
            columns: ['origin_port_id']
            isOneToOne: false
            referencedRelation: 'ports'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'china_unit_transport_unit_id_fkey'
            columns: ['unit_id']
            isOneToOne: true
            referencedRelation: 'china_units'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'china_unit_transport_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      china_units: {
        Row: {
          catalog_vehicle_id: string | null
          client_name: string
          client_phone: string | null
          created_at: string
          created_by: string | null
          current_state_id: string
          id: string
          lead_id: string | null
          model_label: string
          notes: string | null
          quote_id: string | null
          updated_at: string
          updated_by: string | null
          vin: string | null
        }
        Insert: {
          catalog_vehicle_id?: string | null
          client_name: string
          client_phone?: string | null
          created_at?: string
          created_by?: string | null
          current_state_id: string
          id?: string
          lead_id?: string | null
          model_label: string
          notes?: string | null
          quote_id?: string | null
          updated_at?: string
          updated_by?: string | null
          vin?: string | null
        }
        Update: {
          catalog_vehicle_id?: string | null
          client_name?: string
          client_phone?: string | null
          created_at?: string
          created_by?: string | null
          current_state_id?: string
          id?: string
          lead_id?: string | null
          model_label?: string
          notes?: string | null
          quote_id?: string | null
          updated_at?: string
          updated_by?: string | null
          vin?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'china_units_catalog_vehicle_id_fkey'
            columns: ['catalog_vehicle_id']
            isOneToOne: false
            referencedRelation: 'catalog_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'china_units_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'china_units_current_state_id_fkey'
            columns: ['current_state_id']
            isOneToOne: false
            referencedRelation: 'china_unit_states'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'china_units_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'china_units_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads_safe'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'china_units_quote_id_fkey'
            columns: ['quote_id']
            isOneToOne: false
            referencedRelation: 'quotes'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'china_units_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      contact_categories: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_active: boolean
          name: string
          purpose_key: string | null
          sort_order: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          purpose_key?: string | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          purpose_key?: string | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'contact_categories_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      contact_companies: {
        Row: {
          address: string | null
          city: string | null
          country: string | null
          created_at: string
          email: string | null
          id: string
          name: string
          notes: string | null
          owner_id: string
          phone: string | null
          relation: string | null
          updated_at: string
          updated_by: string | null
          visibility: string
        }
        Insert: {
          address?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name: string
          notes?: string | null
          owner_id: string
          phone?: string | null
          relation?: string | null
          updated_at?: string
          updated_by?: string | null
          visibility?: string
        }
        Update: {
          address?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          notes?: string | null
          owner_id?: string
          phone?: string | null
          relation?: string | null
          updated_at?: string
          updated_by?: string | null
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: 'contact_companies_owner_id_fkey'
            columns: ['owner_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'contact_companies_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      contact_company_categories: {
        Row: {
          category_id: string
          company_id: string
          created_at: string
          id: string
        }
        Insert: {
          category_id: string
          company_id: string
          created_at?: string
          id?: string
        }
        Update: {
          category_id?: string
          company_id?: string
          created_at?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'contact_company_categories_category_id_fkey'
            columns: ['category_id']
            isOneToOne: false
            referencedRelation: 'contact_categories'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'contact_company_categories_company_id_fkey'
            columns: ['company_id']
            isOneToOne: false
            referencedRelation: 'contact_companies'
            referencedColumns: ['id']
          },
        ]
      }
      contact_people: {
        Row: {
          company_id: string
          created_at: string
          email: string | null
          full_name: string
          id: string
          notes: string | null
          phone: string | null
          position: string | null
          profile_id: string | null
          relation: string | null
          sort_order: number
          updated_at: string
        }
        Insert: {
          company_id: string
          created_at?: string
          email?: string | null
          full_name: string
          id?: string
          notes?: string | null
          phone?: string | null
          position?: string | null
          profile_id?: string | null
          relation?: string | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          email?: string | null
          full_name?: string
          id?: string
          notes?: string | null
          phone?: string | null
          position?: string | null
          profile_id?: string | null
          relation?: string | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'contact_people_company_id_fkey'
            columns: ['company_id']
            isOneToOne: false
            referencedRelation: 'contact_companies'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'contact_people_profile_id_fkey'
            columns: ['profile_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      contact_person_categories: {
        Row: {
          category_id: string
          created_at: string
          id: string
          person_id: string
        }
        Insert: {
          category_id: string
          created_at?: string
          id?: string
          person_id: string
        }
        Update: {
          category_id?: string
          created_at?: string
          id?: string
          person_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'contact_person_categories_category_id_fkey'
            columns: ['category_id']
            isOneToOne: false
            referencedRelation: 'contact_categories'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'contact_person_categories_person_id_fkey'
            columns: ['person_id']
            isOneToOne: false
            referencedRelation: 'contact_people'
            referencedColumns: ['id']
          },
        ]
      }
      customs_declaration_vehicles: {
        Row: {
          added_at: string
          added_by: string | null
          declaration_id: string
          id: string
          removed_at: string | null
          vehicle_id: string
        }
        Insert: {
          added_at?: string
          added_by?: string | null
          declaration_id: string
          id?: string
          removed_at?: string | null
          vehicle_id: string
        }
        Update: {
          added_at?: string
          added_by?: string | null
          declaration_id?: string
          id?: string
          removed_at?: string | null
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'customs_declaration_vehicles_added_by_fkey'
            columns: ['added_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'customs_declaration_vehicles_declaration_id_fkey'
            columns: ['declaration_id']
            isOneToOne: false
            referencedRelation: 'customs_declarations'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'customs_declaration_vehicles_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'customs_declaration_vehicles_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles_scoped'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'customs_declaration_vehicles_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'quote_picker_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'customs_declaration_vehicles_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'vehicles'
            referencedColumns: ['id']
          },
        ]
      }
      customs_declarations: {
        Row: {
          accepted_at: string | null
          aforo_channel: string | null
          broker_company_id: string | null
          created_at: string
          created_by: string | null
          customs_warehouse: string | null
          dui_number: string | null
          id: string
          notes: string | null
          tax_due_date: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          accepted_at?: string | null
          aforo_channel?: string | null
          broker_company_id?: string | null
          created_at?: string
          created_by?: string | null
          customs_warehouse?: string | null
          dui_number?: string | null
          id?: string
          notes?: string | null
          tax_due_date?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          accepted_at?: string | null
          aforo_channel?: string | null
          broker_company_id?: string | null
          created_at?: string
          created_by?: string | null
          customs_warehouse?: string | null
          dui_number?: string | null
          id?: string
          notes?: string | null
          tax_due_date?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'customs_declarations_broker_company_id_fkey'
            columns: ['broker_company_id']
            isOneToOne: false
            referencedRelation: 'contact_companies'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'customs_declarations_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'customs_declarations_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      dealer_vehicle_images: {
        Row: {
          created_at: string
          dealer_vehicle_id: string
          id: string
          sort_order: number
          url: string
        }
        Insert: {
          created_at?: string
          dealer_vehicle_id: string
          id?: string
          sort_order?: number
          url: string
        }
        Update: {
          created_at?: string
          dealer_vehicle_id?: string
          id?: string
          sort_order?: number
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: 'dealer_vehicle_images_dealer_vehicle_id_fkey'
            columns: ['dealer_vehicle_id']
            isOneToOne: false
            referencedRelation: 'dealer_vehicles'
            referencedColumns: ['id']
          },
        ]
      }
      dealer_vehicles: {
        Row: {
          brand: string | null
          color: string | null
          created_at: string
          created_by: string
          dealer_location: string | null
          dealer_name: string | null
          dealer_price_at: string | null
          dealer_price_new_usd: number | null
          dealer_price_used_usd: number | null
          id: string
          is_active: boolean
          listing_url: string | null
          mileage_mi: number | null
          model: string | null
          note: string | null
          search_text: string | null
          title: string
          trim: string | null
          updated_at: string
          updated_by: string | null
          vehicle_type: string
          vin: string | null
          year: number | null
        }
        Insert: {
          brand?: string | null
          color?: string | null
          created_at?: string
          created_by: string
          dealer_location?: string | null
          dealer_name?: string | null
          dealer_price_at?: string | null
          dealer_price_new_usd?: number | null
          dealer_price_used_usd?: number | null
          id?: string
          is_active?: boolean
          listing_url?: string | null
          mileage_mi?: number | null
          model?: string | null
          note?: string | null
          search_text?: string | null
          title: string
          trim?: string | null
          updated_at?: string
          updated_by?: string | null
          vehicle_type?: string
          vin?: string | null
          year?: number | null
        }
        Update: {
          brand?: string | null
          color?: string | null
          created_at?: string
          created_by?: string
          dealer_location?: string | null
          dealer_name?: string | null
          dealer_price_at?: string | null
          dealer_price_new_usd?: number | null
          dealer_price_used_usd?: number | null
          id?: string
          is_active?: boolean
          listing_url?: string | null
          mileage_mi?: number | null
          model?: string | null
          note?: string | null
          search_text?: string | null
          title?: string
          trim?: string | null
          updated_at?: string
          updated_by?: string | null
          vehicle_type?: string
          vin?: string | null
          year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: 'dealer_vehicles_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'dealer_vehicles_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      document_types: {
        Row: {
          created_at: string
          created_by: string | null
          default_validity_days: number | null
          description: string | null
          expiry_mode: string | null
          expiry_warn_days: number | null
          id: string
          is_active: boolean
          is_client_visible_allowed: boolean
          name: string
          purpose_key: string | null
          sort_order: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          default_validity_days?: number | null
          description?: string | null
          expiry_mode?: string | null
          expiry_warn_days?: number | null
          id?: string
          is_active?: boolean
          is_client_visible_allowed?: boolean
          name: string
          purpose_key?: string | null
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          default_validity_days?: number | null
          description?: string | null
          expiry_mode?: string | null
          expiry_warn_days?: number | null
          id?: string
          is_active?: boolean
          is_client_visible_allowed?: boolean
          name?: string
          purpose_key?: string | null
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'document_types_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'document_types_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      event_recipients: {
        Row: {
          advisor_id: string
          created_at: string
          event_id: string
          id: string
        }
        Insert: {
          advisor_id: string
          created_at?: string
          event_id: string
          id?: string
        }
        Update: {
          advisor_id?: string
          created_at?: string
          event_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'event_recipients_advisor_id_fkey'
            columns: ['advisor_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'event_recipients_event_id_fkey'
            columns: ['event_id']
            isOneToOne: false
            referencedRelation: 'events'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'event_recipients_event_id_fkey'
            columns: ['event_id']
            isOneToOne: false
            referencedRelation: 'events_agenda'
            referencedColumns: ['id']
          },
        ]
      }
      events: {
        Row: {
          created_at: string
          created_by: string
          deleted_at: string | null
          description: string | null
          ends_at: string | null
          id: string
          location: string | null
          starts_at: string
          status: Database['public']['Enums']['follow_up_status']
          title: string
          updated_at: string
          updated_by: string | null
          visibility: Database['public']['Enums']['event_visibility']
        }
        Insert: {
          created_at?: string
          created_by: string
          deleted_at?: string | null
          description?: string | null
          ends_at?: string | null
          id?: string
          location?: string | null
          starts_at: string
          status?: Database['public']['Enums']['follow_up_status']
          title: string
          updated_at?: string
          updated_by?: string | null
          visibility?: Database['public']['Enums']['event_visibility']
        }
        Update: {
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          description?: string | null
          ends_at?: string | null
          id?: string
          location?: string | null
          starts_at?: string
          status?: Database['public']['Enums']['follow_up_status']
          title?: string
          updated_at?: string
          updated_by?: string | null
          visibility?: Database['public']['Enums']['event_visibility']
        }
        Relationships: [
          {
            foreignKeyName: 'events_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'events_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      expense_categories: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_active: boolean
          name: string
          purpose_key: string | null
          sort_order: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          purpose_key?: string | null
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          purpose_key?: string | null
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'expense_categories_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'expense_categories_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      flow_settings: {
        Row: {
          client_arrival_state_id: string | null
          client_portal: boolean
          flow_key: string
          logistics: boolean
          public_showcase: boolean
          stale_alert: boolean
          transport_offer_from: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          client_arrival_state_id?: string | null
          client_portal: boolean
          flow_key: string
          logistics: boolean
          public_showcase: boolean
          stale_alert: boolean
          transport_offer_from?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          client_arrival_state_id?: string | null
          client_portal?: boolean
          flow_key?: string
          logistics?: boolean
          public_showcase?: boolean
          stale_alert?: boolean
          transport_offer_from?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'flow_settings_client_arrival_state_fkey'
            columns: ['client_arrival_state_id']
            isOneToOne: false
            referencedRelation: 'logistics_state_durations'
            referencedColumns: ['state_id']
          },
          {
            foreignKeyName: 'flow_settings_client_arrival_state_fkey'
            columns: ['client_arrival_state_id']
            isOneToOne: false
            referencedRelation: 'vehicle_states'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'flow_settings_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      flow_transport_carriers: {
        Row: {
          company_id: string
          flow_key: string
        }
        Insert: {
          company_id: string
          flow_key: string
        }
        Update: {
          company_id?: string
          flow_key?: string
        }
        Relationships: [
          {
            foreignKeyName: 'flow_transport_carriers_company_id_fkey'
            columns: ['company_id']
            isOneToOne: false
            referencedRelation: 'contact_companies'
            referencedColumns: ['id']
          },
        ]
      }
      flow_transport_ports: {
        Row: {
          flow_key: string
          port_id: string
          role: string
        }
        Insert: {
          flow_key: string
          port_id: string
          role: string
        }
        Update: {
          flow_key?: string
          port_id?: string
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: 'flow_transport_ports_port_id_fkey'
            columns: ['port_id']
            isOneToOne: false
            referencedRelation: 'ports'
            referencedColumns: ['id']
          },
        ]
      }
      follow_ups: {
        Row: {
          advisor_id: string
          created_at: string
          deleted_at: string | null
          detail: string | null
          detail_format: Database['public']['Enums']['follow_up_detail_format']
          happened_at: string
          id: string
          is_reminder: boolean
          lead_id: string
          reminder_at: string | null
          reminder_sent: boolean
          status: Database['public']['Enums']['follow_up_status']
          summary: string
          type: Database['public']['Enums']['follow_up_type']
          updated_at: string
          visibility: Database['public']['Enums']['follow_up_visibility']
        }
        Insert: {
          advisor_id: string
          created_at?: string
          deleted_at?: string | null
          detail?: string | null
          detail_format?: Database['public']['Enums']['follow_up_detail_format']
          happened_at?: string
          id?: string
          is_reminder?: boolean
          lead_id: string
          reminder_at?: string | null
          reminder_sent?: boolean
          status?: Database['public']['Enums']['follow_up_status']
          summary: string
          type?: Database['public']['Enums']['follow_up_type']
          updated_at?: string
          visibility?: Database['public']['Enums']['follow_up_visibility']
        }
        Update: {
          advisor_id?: string
          created_at?: string
          deleted_at?: string | null
          detail?: string | null
          detail_format?: Database['public']['Enums']['follow_up_detail_format']
          happened_at?: string
          id?: string
          is_reminder?: boolean
          lead_id?: string
          reminder_at?: string | null
          reminder_sent?: boolean
          status?: Database['public']['Enums']['follow_up_status']
          summary?: string
          type?: Database['public']['Enums']['follow_up_type']
          updated_at?: string
          visibility?: Database['public']['Enums']['follow_up_visibility']
        }
        Relationships: [
          {
            foreignKeyName: 'follow_ups_advisor_id_fkey'
            columns: ['advisor_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'follow_ups_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'follow_ups_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads_safe'
            referencedColumns: ['id']
          },
        ]
      }
      help_link_hidden: {
        Row: {
          created_at: string
          id: string
          link_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          link_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          link_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'help_link_hidden_link_id_fkey'
            columns: ['link_id']
            isOneToOne: false
            referencedRelation: 'help_links'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'help_link_hidden_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      help_links: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string
          owner_id: string | null
          sort_order: number
          updated_at: string
          url: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          owner_id?: string | null
          sort_order?: number
          updated_at?: string
          url: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          owner_id?: string | null
          sort_order?: number
          updated_at?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: 'help_links_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'help_links_owner_id_fkey'
            columns: ['owner_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      invoice_counters: {
        Row: {
          last_number: number
          series: string
          updated_at: string
        }
        Insert: {
          last_number?: number
          series: string
          updated_at?: string
        }
        Update: {
          last_number?: number
          series?: string
          updated_at?: string
        }
        Relationships: []
      }
      lead_advisors: {
        Row: {
          access_type: string
          acquired_at: string
          advisor_id: string
          id: string
          lead_id: string
          revoked_at: string | null
          revoked_by: string | null
          shared_by: string | null
        }
        Insert: {
          access_type: string
          acquired_at?: string
          advisor_id: string
          id?: string
          lead_id: string
          revoked_at?: string | null
          revoked_by?: string | null
          shared_by?: string | null
        }
        Update: {
          access_type?: string
          acquired_at?: string
          advisor_id?: string
          id?: string
          lead_id?: string
          revoked_at?: string | null
          revoked_by?: string | null
          shared_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'lead_advisors_advisor_id_fkey'
            columns: ['advisor_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'lead_advisors_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'lead_advisors_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads_safe'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'lead_advisors_revoked_by_fkey'
            columns: ['revoked_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'lead_advisors_shared_by_fkey'
            columns: ['shared_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      lead_favorites: {
        Row: {
          created_at: string
          id: string
          lead_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          lead_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          lead_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'lead_favorites_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'lead_favorites_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads_safe'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'lead_favorites_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      lead_origins: {
        Row: {
          color: string
          created_at: string
          created_by: string | null
          icon_name: string
          id: string
          is_active: boolean
          key: string
          label: string
          sort_order: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          color: string
          created_at?: string
          created_by?: string | null
          icon_name: string
          id?: string
          is_active?: boolean
          key: string
          label: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          color?: string
          created_at?: string
          created_by?: string | null
          icon_name?: string
          id?: string
          is_active?: boolean
          key?: string
          label?: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'lead_origins_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'lead_origins_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      lead_phones: {
        Row: {
          created_at: string
          id: string
          label: string | null
          lead_id: string
          phone: string
        }
        Insert: {
          created_at?: string
          id?: string
          label?: string | null
          lead_id: string
          phone: string
        }
        Update: {
          created_at?: string
          id?: string
          label?: string | null
          lead_id?: string
          phone?: string
        }
        Relationships: [
          {
            foreignKeyName: 'lead_phones_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'lead_phones_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads_safe'
            referencedColumns: ['id']
          },
        ]
      }
      lead_portal_access: {
        Row: {
          access_code: string
          created_at: string
          failed_attempts: number
          granted_at: string
          granted_by: string | null
          is_enabled: boolean
          last_login_at: string | null
          lead_id: string
          locked_until: string | null
          must_change_password: boolean
          password_hash: string
          revoked_at: string | null
          revoked_by: string | null
          updated_at: string
        }
        Insert: {
          access_code: string
          created_at?: string
          failed_attempts?: number
          granted_at?: string
          granted_by?: string | null
          is_enabled?: boolean
          last_login_at?: string | null
          lead_id: string
          locked_until?: string | null
          must_change_password?: boolean
          password_hash: string
          revoked_at?: string | null
          revoked_by?: string | null
          updated_at?: string
        }
        Update: {
          access_code?: string
          created_at?: string
          failed_attempts?: number
          granted_at?: string
          granted_by?: string | null
          is_enabled?: boolean
          last_login_at?: string | null
          lead_id?: string
          locked_until?: string | null
          must_change_password?: boolean
          password_hash?: string
          revoked_at?: string | null
          revoked_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'lead_portal_access_granted_by_fkey'
            columns: ['granted_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'lead_portal_access_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: true
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'lead_portal_access_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: true
            referencedRelation: 'leads_safe'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'lead_portal_access_revoked_by_fkey'
            columns: ['revoked_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      lead_strikethroughs: {
        Row: {
          created_at: string
          id: string
          lead_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          lead_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          lead_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'lead_strikethroughs_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'lead_strikethroughs_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads_safe'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'lead_strikethroughs_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      lead_tag_assignments: {
        Row: {
          created_at: string
          id: string
          lead_id: string
          tag_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          lead_id: string
          tag_id: string
        }
        Update: {
          created_at?: string
          id?: string
          lead_id?: string
          tag_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'lead_tag_assignments_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'lead_tag_assignments_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads_safe'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'lead_tag_assignments_tag_id_fkey'
            columns: ['tag_id']
            isOneToOne: false
            referencedRelation: 'lead_tags'
            referencedColumns: ['id']
          },
        ]
      }
      lead_tags: {
        Row: {
          color: string
          created_at: string
          id: string
          name: string
          owner_id: string
          updated_at: string
        }
        Insert: {
          color?: string
          created_at?: string
          id?: string
          name: string
          owner_id: string
          updated_at?: string
        }
        Update: {
          color?: string
          created_at?: string
          id?: string
          name?: string
          owner_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'lead_tags_owner_id_fkey'
            columns: ['owner_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      leads: {
        Row: {
          address: string | null
          age: number | null
          city: string | null
          country: string | null
          created_at: string
          created_by: string
          creator_seq: number | null
          deleted_at: string | null
          full_name: string
          gender: string | null
          id: string
          last_follow_up_at: string | null
          notes: string | null
          origin: string | null
          primary_phone: string
          type: Database['public']['Enums']['lead_type']
          updated_at: string
        }
        Insert: {
          address?: string | null
          age?: number | null
          city?: string | null
          country?: string | null
          created_at?: string
          created_by: string
          creator_seq?: number | null
          deleted_at?: string | null
          full_name: string
          gender?: string | null
          id?: string
          last_follow_up_at?: string | null
          notes?: string | null
          origin?: string | null
          primary_phone: string
          type?: Database['public']['Enums']['lead_type']
          updated_at?: string
        }
        Update: {
          address?: string | null
          age?: number | null
          city?: string | null
          country?: string | null
          created_at?: string
          created_by?: string
          creator_seq?: number | null
          deleted_at?: string | null
          full_name?: string
          gender?: string | null
          id?: string
          last_follow_up_at?: string | null
          notes?: string | null
          origin?: string | null
          primary_phone?: string
          type?: Database['public']['Enums']['lead_type']
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'leads_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'leads_origin_fkey'
            columns: ['origin']
            isOneToOne: false
            referencedRelation: 'lead_origins'
            referencedColumns: ['key']
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          id: string
          is_read: boolean
          read_at: string | null
          recipient_id: string
          ref_id: string | null
          ref_table: string | null
          title: string
          type: Database['public']['Enums']['notification_type']
        }
        Insert: {
          body?: string | null
          created_at?: string
          id?: string
          is_read?: boolean
          read_at?: string | null
          recipient_id: string
          ref_id?: string | null
          ref_table?: string | null
          title: string
          type?: Database['public']['Enums']['notification_type']
        }
        Update: {
          body?: string | null
          created_at?: string
          id?: string
          is_read?: boolean
          read_at?: string | null
          recipient_id?: string
          ref_id?: string | null
          ref_table?: string | null
          title?: string
          type?: Database['public']['Enums']['notification_type']
        }
        Relationships: [
          {
            foreignKeyName: 'notifications_recipient_id_fkey'
            columns: ['recipient_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      office_vehicle_images: {
        Row: {
          created_at: string
          id: string
          office_vehicle_id: string
          sort_order: number
          url: string
        }
        Insert: {
          created_at?: string
          id?: string
          office_vehicle_id: string
          sort_order?: number
          url: string
        }
        Update: {
          created_at?: string
          id?: string
          office_vehicle_id?: string
          sort_order?: number
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: 'office_vehicle_images_office_vehicle_id_fkey'
            columns: ['office_vehicle_id']
            isOneToOne: false
            referencedRelation: 'office_vehicles'
            referencedColumns: ['id']
          },
        ]
      }
      office_vehicles: {
        Row: {
          accepts_trade_in: boolean
          body_style: string | null
          brand: string
          color: string | null
          condition: string | null
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          deleted_by: string | null
          description: string | null
          doors: number | null
          drivetrain: string | null
          engine_type: string | null
          fuel_type: Database['public']['Enums']['catalog_fuel_type'] | null
          has_plates: boolean | null
          id: string
          is_active: boolean
          is_negotiable: boolean
          is_public: boolean
          location: string | null
          mileage_km: number | null
          min_price_usd: number | null
          model: string | null
          note: string | null
          passengers: number | null
          plate: string | null
          price_bob: number | null
          price_usd: number | null
          public_highlight: boolean
          public_price_at: string | null
          public_price_blue: number | null
          public_price_from_usd: number | null
          public_price_official: number | null
          public_price_to_usd: number | null
          public_price_version_id: string | null
          public_slug: string | null
          published_at: string | null
          reserved_for_lead_id: string | null
          sold_at: string | null
          sold_price_usd: number | null
          sort_order: number
          source_vehicle_id: string | null
          status: string
          title: string
          transmission: Database['public']['Enums']['transmission_type'] | null
          trash_batch_id: string | null
          updated_at: string
          updated_by: string | null
          vin: string | null
          year: number | null
        }
        Insert: {
          accepts_trade_in?: boolean
          body_style?: string | null
          brand: string
          color?: string | null
          condition?: string | null
          created_at?: string
          created_by?: string | null
          custom_fields?: Json
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string | null
          doors?: number | null
          drivetrain?: string | null
          engine_type?: string | null
          fuel_type?: Database['public']['Enums']['catalog_fuel_type'] | null
          has_plates?: boolean | null
          id?: string
          is_active?: boolean
          is_negotiable?: boolean
          is_public?: boolean
          location?: string | null
          mileage_km?: number | null
          min_price_usd?: number | null
          model?: string | null
          note?: string | null
          passengers?: number | null
          plate?: string | null
          price_bob?: number | null
          price_usd?: number | null
          public_highlight?: boolean
          public_price_at?: string | null
          public_price_blue?: number | null
          public_price_from_usd?: number | null
          public_price_official?: number | null
          public_price_to_usd?: number | null
          public_price_version_id?: string | null
          public_slug?: string | null
          published_at?: string | null
          reserved_for_lead_id?: string | null
          sold_at?: string | null
          sold_price_usd?: number | null
          sort_order?: number
          source_vehicle_id?: string | null
          status?: string
          title: string
          transmission?: Database['public']['Enums']['transmission_type'] | null
          trash_batch_id?: string | null
          updated_at?: string
          updated_by?: string | null
          vin?: string | null
          year?: number | null
        }
        Update: {
          accepts_trade_in?: boolean
          body_style?: string | null
          brand?: string
          color?: string | null
          condition?: string | null
          created_at?: string
          created_by?: string | null
          custom_fields?: Json
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string | null
          doors?: number | null
          drivetrain?: string | null
          engine_type?: string | null
          fuel_type?: Database['public']['Enums']['catalog_fuel_type'] | null
          has_plates?: boolean | null
          id?: string
          is_active?: boolean
          is_negotiable?: boolean
          is_public?: boolean
          location?: string | null
          mileage_km?: number | null
          min_price_usd?: number | null
          model?: string | null
          note?: string | null
          passengers?: number | null
          plate?: string | null
          price_bob?: number | null
          price_usd?: number | null
          public_highlight?: boolean
          public_price_at?: string | null
          public_price_blue?: number | null
          public_price_from_usd?: number | null
          public_price_official?: number | null
          public_price_to_usd?: number | null
          public_price_version_id?: string | null
          public_slug?: string | null
          published_at?: string | null
          reserved_for_lead_id?: string | null
          sold_at?: string | null
          sold_price_usd?: number | null
          sort_order?: number
          source_vehicle_id?: string | null
          status?: string
          title?: string
          transmission?: Database['public']['Enums']['transmission_type'] | null
          trash_batch_id?: string | null
          updated_at?: string
          updated_by?: string | null
          vin?: string | null
          year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: 'office_vehicles_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'office_vehicles_deleted_by_fkey'
            columns: ['deleted_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'office_vehicles_public_price_version_id_fkey'
            columns: ['public_price_version_id']
            isOneToOne: false
            referencedRelation: 'quote_formula_versions'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'office_vehicles_reserved_for_lead_id_fkey'
            columns: ['reserved_for_lead_id']
            isOneToOne: false
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'office_vehicles_reserved_for_lead_id_fkey'
            columns: ['reserved_for_lead_id']
            isOneToOne: false
            referencedRelation: 'leads_safe'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'office_vehicles_source_vehicle_id_fkey'
            columns: ['source_vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'office_vehicles_source_vehicle_id_fkey'
            columns: ['source_vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles_scoped'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'office_vehicles_source_vehicle_id_fkey'
            columns: ['source_vehicle_id']
            isOneToOne: false
            referencedRelation: 'quote_picker_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'office_vehicles_source_vehicle_id_fkey'
            columns: ['source_vehicle_id']
            isOneToOne: false
            referencedRelation: 'vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'office_vehicles_trash_batch_id_fkey'
            columns: ['trash_batch_id']
            isOneToOne: false
            referencedRelation: 'trash_batches'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'office_vehicles_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      opportunities: {
        Row: {
          advisor_id: string
          created_at: string
          created_by: string
          deleted_at: string | null
          id: string
          last_activity_at: string | null
          lead_id: string
          notes: string | null
          pipeline_id: string
          stage_id: string
          status: string
          title: string | null
          updated_at: string
          vehicle_id: string | null
        }
        Insert: {
          advisor_id: string
          created_at?: string
          created_by: string
          deleted_at?: string | null
          id?: string
          last_activity_at?: string | null
          lead_id: string
          notes?: string | null
          pipeline_id: string
          stage_id: string
          status?: string
          title?: string | null
          updated_at?: string
          vehicle_id?: string | null
        }
        Update: {
          advisor_id?: string
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          id?: string
          last_activity_at?: string | null
          lead_id?: string
          notes?: string | null
          pipeline_id?: string
          stage_id?: string
          status?: string
          title?: string | null
          updated_at?: string
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'opportunities_advisor_id_fkey'
            columns: ['advisor_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'opportunities_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'opportunities_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'opportunities_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads_safe'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'opportunities_pipeline_id_fkey'
            columns: ['pipeline_id']
            isOneToOne: false
            referencedRelation: 'pipelines'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'opportunities_stage_id_fkey'
            columns: ['stage_id']
            isOneToOne: false
            referencedRelation: 'pipeline_stages'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'opportunities_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'opportunities_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles_scoped'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'opportunities_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'quote_picker_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'opportunities_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'vehicles'
            referencedColumns: ['id']
          },
        ]
      }
      opportunity_state_history: {
        Row: {
          changed_at: string
          changed_by: string
          from_state_id: string | null
          id: string
          note: string | null
          opportunity_id: string
          to_state_id: string
        }
        Insert: {
          changed_at?: string
          changed_by: string
          from_state_id?: string | null
          id?: string
          note?: string | null
          opportunity_id: string
          to_state_id: string
        }
        Update: {
          changed_at?: string
          changed_by?: string
          from_state_id?: string | null
          id?: string
          note?: string | null
          opportunity_id?: string
          to_state_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'opportunity_state_history_changed_by_fkey'
            columns: ['changed_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'opportunity_state_history_from_stage_id_fkey'
            columns: ['from_state_id']
            isOneToOne: false
            referencedRelation: 'pipeline_stages'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'opportunity_state_history_opportunity_id_fkey'
            columns: ['opportunity_id']
            isOneToOne: false
            referencedRelation: 'opportunities'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'opportunity_state_history_to_stage_id_fkey'
            columns: ['to_state_id']
            isOneToOne: false
            referencedRelation: 'pipeline_stages'
            referencedColumns: ['id']
          },
        ]
      }
      part_box_sizes: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          currency: string
          id: string
          is_active: boolean
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          is_active?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          is_active?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'part_box_sizes_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_box_sizes_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      part_conditions: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_active: boolean
          name: string
          sort_order: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'part_conditions_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_conditions_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      part_document_types: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_active: boolean
          name: string
          sort_order: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'part_document_types_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_document_types_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      part_item_documents: {
        Row: {
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          document_type_id: string
          filename: string | null
          id: string
          item_id: string
          mime_type: string | null
          notes: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          size_bytes: number | null
          status: string
          storage_path: string | null
          updated_at: string
          uploaded_by: string | null
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          document_type_id: string
          filename?: string | null
          id?: string
          item_id: string
          mime_type?: string | null
          notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          size_bytes?: number | null
          status?: string
          storage_path?: string | null
          updated_at?: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          document_type_id?: string
          filename?: string | null
          id?: string
          item_id?: string
          mime_type?: string | null
          notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          size_bytes?: number | null
          status?: string
          storage_path?: string | null
          updated_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'part_item_documents_deleted_by_fkey'
            columns: ['deleted_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_item_documents_document_type_id_fkey'
            columns: ['document_type_id']
            isOneToOne: false
            referencedRelation: 'part_document_types'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_item_documents_item_id_fkey'
            columns: ['item_id']
            isOneToOne: false
            referencedRelation: 'part_item_transport'
            referencedColumns: ['item_id']
          },
          {
            foreignKeyName: 'part_item_documents_item_id_fkey'
            columns: ['item_id']
            isOneToOne: false
            referencedRelation: 'part_items'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_item_documents_reviewed_by_fkey'
            columns: ['reviewed_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_item_documents_uploaded_by_fkey'
            columns: ['uploaded_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      part_item_notes: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          happened_on: string
          id: string
          item_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          body: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          happened_on?: string
          id?: string
          item_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          happened_on?: string
          id?: string
          item_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'part_item_notes_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_item_notes_deleted_by_fkey'
            columns: ['deleted_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_item_notes_item_id_fkey'
            columns: ['item_id']
            isOneToOne: false
            referencedRelation: 'part_item_transport'
            referencedColumns: ['item_id']
          },
          {
            foreignKeyName: 'part_item_notes_item_id_fkey'
            columns: ['item_id']
            isOneToOne: false
            referencedRelation: 'part_items'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_item_notes_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      part_item_state_history: {
        Row: {
          changed_at: string
          changed_by: string | null
          from_state_id: string | null
          id: string
          item_id: string
          note: string | null
          to_state_id: string
        }
        Insert: {
          changed_at?: string
          changed_by?: string | null
          from_state_id?: string | null
          id?: string
          item_id: string
          note?: string | null
          to_state_id: string
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          from_state_id?: string | null
          id?: string
          item_id?: string
          note?: string | null
          to_state_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'part_item_state_history_changed_by_fkey'
            columns: ['changed_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_item_state_history_from_state_id_fkey'
            columns: ['from_state_id']
            isOneToOne: false
            referencedRelation: 'part_states'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_item_state_history_item_id_fkey'
            columns: ['item_id']
            isOneToOne: false
            referencedRelation: 'part_item_transport'
            referencedColumns: ['item_id']
          },
          {
            foreignKeyName: 'part_item_state_history_item_id_fkey'
            columns: ['item_id']
            isOneToOne: false
            referencedRelation: 'part_items'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_item_state_history_to_state_id_fkey'
            columns: ['to_state_id']
            isOneToOne: false
            referencedRelation: 'part_states'
            referencedColumns: ['id']
          },
        ]
      }
      part_items: {
        Row: {
          ap_expires_at: string | null
          carrier_company_id: string | null
          condition_id: string | null
          container_number: string | null
          courier_company_id: string | null
          created_at: string
          created_by: string | null
          current_state_id: string
          departed_at: string | null
          description: string
          destination_port_id: string | null
          eta: string | null
          id: string
          notes: string | null
          ordered_at: string | null
          origin_country_id: string | null
          origin_order: string | null
          origin_port_id: string | null
          part_type_id: string | null
          price: number | null
          price_currency: string
          project_id: string
          quantity: number
          supplier_company_id: string | null
          surplus_at: string | null
          surplus_note: string | null
          tracking_number: string | null
          transport_follows: string
          transport_mode_id: string | null
          updated_at: string
          updated_by: string | null
          us_warehouse_company_id: string | null
          workshop_arrived_at: string | null
          workshop_company_id: string | null
          part_item_transport: {
            carrier_company_id: string | null
            container_number: string | null
            current_state_id: string | null
            departed_at: string | null
            destination_port_id: string | null
            eta: string | null
            item_id: string | null
            origin_port_id: string | null
            project_id: string | null
            source: string | null
          } | null
        }
        Insert: {
          ap_expires_at?: string | null
          carrier_company_id?: string | null
          condition_id?: string | null
          container_number?: string | null
          courier_company_id?: string | null
          created_at?: string
          created_by?: string | null
          current_state_id: string
          departed_at?: string | null
          description: string
          destination_port_id?: string | null
          eta?: string | null
          id?: string
          notes?: string | null
          ordered_at?: string | null
          origin_country_id?: string | null
          origin_order?: string | null
          origin_port_id?: string | null
          part_type_id?: string | null
          price?: number | null
          price_currency?: string
          project_id: string
          quantity?: number
          supplier_company_id?: string | null
          surplus_at?: string | null
          surplus_note?: string | null
          tracking_number?: string | null
          transport_follows?: string
          transport_mode_id?: string | null
          updated_at?: string
          updated_by?: string | null
          us_warehouse_company_id?: string | null
          workshop_arrived_at?: string | null
          workshop_company_id?: string | null
        }
        Update: {
          ap_expires_at?: string | null
          carrier_company_id?: string | null
          condition_id?: string | null
          container_number?: string | null
          courier_company_id?: string | null
          created_at?: string
          created_by?: string | null
          current_state_id?: string
          departed_at?: string | null
          description?: string
          destination_port_id?: string | null
          eta?: string | null
          id?: string
          notes?: string | null
          ordered_at?: string | null
          origin_country_id?: string | null
          origin_order?: string | null
          origin_port_id?: string | null
          part_type_id?: string | null
          price?: number | null
          price_currency?: string
          project_id?: string
          quantity?: number
          supplier_company_id?: string | null
          surplus_at?: string | null
          surplus_note?: string | null
          tracking_number?: string | null
          transport_follows?: string
          transport_mode_id?: string | null
          updated_at?: string
          updated_by?: string | null
          us_warehouse_company_id?: string | null
          workshop_arrived_at?: string | null
          workshop_company_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'part_items_carrier_company_id_fkey'
            columns: ['carrier_company_id']
            isOneToOne: false
            referencedRelation: 'contact_companies'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_items_condition_id_fkey'
            columns: ['condition_id']
            isOneToOne: false
            referencedRelation: 'part_conditions'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_items_courier_company_id_fkey'
            columns: ['courier_company_id']
            isOneToOne: false
            referencedRelation: 'contact_companies'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_items_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_items_current_state_id_fkey'
            columns: ['current_state_id']
            isOneToOne: false
            referencedRelation: 'part_states'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_items_destination_port_id_fkey'
            columns: ['destination_port_id']
            isOneToOne: false
            referencedRelation: 'ports'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_items_origin_country_id_fkey'
            columns: ['origin_country_id']
            isOneToOne: false
            referencedRelation: 'part_origin_countries'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_items_origin_port_id_fkey'
            columns: ['origin_port_id']
            isOneToOne: false
            referencedRelation: 'ports'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_items_part_type_id_fkey'
            columns: ['part_type_id']
            isOneToOne: false
            referencedRelation: 'part_types'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_items_project_id_fkey'
            columns: ['project_id']
            isOneToOne: false
            referencedRelation: 'part_projects'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_items_supplier_company_id_fkey'
            columns: ['supplier_company_id']
            isOneToOne: false
            referencedRelation: 'contact_companies'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_items_transport_mode_id_fkey'
            columns: ['transport_mode_id']
            isOneToOne: false
            referencedRelation: 'part_transport_modes'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_items_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_items_us_warehouse_company_id_fkey'
            columns: ['us_warehouse_company_id']
            isOneToOne: false
            referencedRelation: 'contact_companies'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_items_workshop_company_id_fkey'
            columns: ['workshop_company_id']
            isOneToOne: false
            referencedRelation: 'contact_companies'
            referencedColumns: ['id']
          },
        ]
      }
      part_logistics_brackets: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          currency: string
          id: string
          is_active: boolean
          max_cost: number
          min_cost: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          is_active?: boolean
          max_cost: number
          min_cost: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          is_active?: boolean
          max_cost?: number
          min_cost?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'part_logistics_brackets_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_logistics_brackets_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      part_origin_countries: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_active: boolean
          name: string
          sort_order: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'part_origin_countries_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_origin_countries_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      part_project_payments: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          currency: string
          id: string
          notes: string | null
          paid_on: string
          project_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          notes?: string | null
          paid_on?: string
          project_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          notes?: string | null
          paid_on?: string
          project_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'part_project_payments_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_project_payments_project_id_fkey'
            columns: ['project_id']
            isOneToOne: false
            referencedRelation: 'part_projects'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_project_payments_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      part_projects: {
        Row: {
          china_unit_id: string | null
          client_name: string
          client_phone: string | null
          closed_at: string | null
          created_at: string
          created_by: string | null
          id: string
          kind: string
          lead_id: string | null
          notes: string | null
          updated_at: string
          updated_by: string | null
          vehicle_arrived_on: string | null
          vehicle_id: string | null
          vehicle_label: string
          vin: string | null
        }
        Insert: {
          china_unit_id?: string | null
          client_name: string
          client_phone?: string | null
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          lead_id?: string | null
          notes?: string | null
          updated_at?: string
          updated_by?: string | null
          vehicle_arrived_on?: string | null
          vehicle_id?: string | null
          vehicle_label: string
          vin?: string | null
        }
        Update: {
          china_unit_id?: string | null
          client_name?: string
          client_phone?: string | null
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          lead_id?: string | null
          notes?: string | null
          updated_at?: string
          updated_by?: string | null
          vehicle_arrived_on?: string | null
          vehicle_id?: string | null
          vehicle_label?: string
          vin?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'part_projects_china_unit_id_fkey'
            columns: ['china_unit_id']
            isOneToOne: false
            referencedRelation: 'china_units'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_projects_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_projects_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_projects_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads_safe'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_projects_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_projects_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_projects_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles_scoped'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_projects_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'quote_picker_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_projects_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'vehicles'
            referencedColumns: ['id']
          },
        ]
      }
      part_purchases: {
        Row: {
          created_at: string
          created_by: string | null
          currency: string
          description: string
          id: string
          item_id: string | null
          notes: string | null
          project_id: string
          purchased_on: string
          quantity: number
          supplier_company_id: string | null
          total: number | null
          unit_cost: number | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          currency?: string
          description: string
          id?: string
          item_id?: string | null
          notes?: string | null
          project_id: string
          purchased_on?: string
          quantity?: number
          supplier_company_id?: string | null
          total?: number | null
          unit_cost?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          currency?: string
          description?: string
          id?: string
          item_id?: string | null
          notes?: string | null
          project_id?: string
          purchased_on?: string
          quantity?: number
          supplier_company_id?: string | null
          total?: number | null
          unit_cost?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'part_purchases_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_purchases_item_id_fkey'
            columns: ['item_id']
            isOneToOne: false
            referencedRelation: 'part_item_transport'
            referencedColumns: ['item_id']
          },
          {
            foreignKeyName: 'part_purchases_item_id_fkey'
            columns: ['item_id']
            isOneToOne: false
            referencedRelation: 'part_items'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_purchases_project_id_fkey'
            columns: ['project_id']
            isOneToOne: false
            referencedRelation: 'part_projects'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_purchases_supplier_company_id_fkey'
            columns: ['supplier_company_id']
            isOneToOne: false
            referencedRelation: 'contact_companies'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_purchases_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      part_quote_lines: {
        Row: {
          block: string
          box_suggested: number | null
          box_used: number | null
          condition_id: string | null
          cost: number
          created_at: string
          created_by: string | null
          description: string
          id: string
          logistics_suggested: number | null
          logistics_used: number | null
          part_item_id: string | null
          part_type_id: string | null
          position: number
          quantity: number
          quote_id: string
          total: number | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          block: string
          box_suggested?: number | null
          box_used?: number | null
          condition_id?: string | null
          cost: number
          created_at?: string
          created_by?: string | null
          description: string
          id?: string
          logistics_suggested?: number | null
          logistics_used?: number | null
          part_item_id?: string | null
          part_type_id?: string | null
          position?: number
          quantity?: number
          quote_id: string
          total?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          block?: string
          box_suggested?: number | null
          box_used?: number | null
          condition_id?: string | null
          cost?: number
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          logistics_suggested?: number | null
          logistics_used?: number | null
          part_item_id?: string | null
          part_type_id?: string | null
          position?: number
          quantity?: number
          quote_id?: string
          total?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'part_quote_lines_condition_id_fkey'
            columns: ['condition_id']
            isOneToOne: false
            referencedRelation: 'part_conditions'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_quote_lines_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_quote_lines_part_item_id_fkey'
            columns: ['part_item_id']
            isOneToOne: false
            referencedRelation: 'part_item_transport'
            referencedColumns: ['item_id']
          },
          {
            foreignKeyName: 'part_quote_lines_part_item_id_fkey'
            columns: ['part_item_id']
            isOneToOne: false
            referencedRelation: 'part_items'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_quote_lines_part_type_id_fkey'
            columns: ['part_type_id']
            isOneToOne: false
            referencedRelation: 'part_types'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_quote_lines_quote_id_fkey'
            columns: ['quote_id']
            isOneToOne: false
            referencedRelation: 'part_quotes'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_quote_lines_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      part_quote_settings: {
        Row: {
          created_at: string
          created_by: string | null
          id: number
          import_factor: number
          local_rounding: string
          local_surcharge: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: never
          import_factor: number
          local_rounding?: string
          local_surcharge: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: never
          import_factor?: number
          local_rounding?: string
          local_surcharge?: number
        }
        Relationships: [
          {
            foreignKeyName: 'part_quote_settings_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      part_quotes: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          config_snapshot: Json
          created_at: string
          created_by: string | null
          currency: string
          id: string
          notes: string | null
          project_id: string
          status: string
          updated_at: string
          updated_by: string | null
          warehouse_company_id: string | null
        }
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          config_snapshot: Json
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          notes?: string | null
          project_id: string
          status?: string
          updated_at?: string
          updated_by?: string | null
          warehouse_company_id?: string | null
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          config_snapshot?: Json
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          notes?: string | null
          project_id?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
          warehouse_company_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'part_quotes_accepted_by_fkey'
            columns: ['accepted_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_quotes_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_quotes_project_id_fkey'
            columns: ['project_id']
            isOneToOne: false
            referencedRelation: 'part_projects'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_quotes_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_quotes_warehouse_company_id_fkey'
            columns: ['warehouse_company_id']
            isOneToOne: false
            referencedRelation: 'contact_companies'
            referencedColumns: ['id']
          },
        ]
      }
      part_state_allowed_roles: {
        Row: {
          created_at: string
          created_by: string | null
          role_id: string
          state_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          role_id: string
          state_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          role_id?: string
          state_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'part_state_allowed_roles_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_state_allowed_roles_role_id_fkey'
            columns: ['role_id']
            isOneToOne: false
            referencedRelation: 'roles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_state_allowed_roles_state_id_fkey'
            columns: ['state_id']
            isOneToOne: false
            referencedRelation: 'part_states'
            referencedColumns: ['id']
          },
        ]
      }
      part_state_requirements: {
        Row: {
          allowed_mime_types: string[] | null
          created_at: string
          created_by: string | null
          document_type_id: string | null
          field_key: string | null
          id: string
          is_blocking: boolean
          kind: string
          max_files: number | null
          min_files: number
          notes: string | null
          state_id: string
          wait_china_state_id: string | null
          wait_vehicle_state_id: string | null
        }
        Insert: {
          allowed_mime_types?: string[] | null
          created_at?: string
          created_by?: string | null
          document_type_id?: string | null
          field_key?: string | null
          id?: string
          is_blocking?: boolean
          kind?: string
          max_files?: number | null
          min_files?: number
          notes?: string | null
          state_id: string
          wait_china_state_id?: string | null
          wait_vehicle_state_id?: string | null
        }
        Update: {
          allowed_mime_types?: string[] | null
          created_at?: string
          created_by?: string | null
          document_type_id?: string | null
          field_key?: string | null
          id?: string
          is_blocking?: boolean
          kind?: string
          max_files?: number | null
          min_files?: number
          notes?: string | null
          state_id?: string
          wait_china_state_id?: string | null
          wait_vehicle_state_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'part_state_requirements_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_state_requirements_document_type_id_fkey'
            columns: ['document_type_id']
            isOneToOne: false
            referencedRelation: 'part_document_types'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_state_requirements_state_id_fkey'
            columns: ['state_id']
            isOneToOne: false
            referencedRelation: 'part_states'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_state_requirements_wait_china_state_id_fkey'
            columns: ['wait_china_state_id']
            isOneToOne: false
            referencedRelation: 'china_unit_states'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_state_requirements_wait_vehicle_state_id_fkey'
            columns: ['wait_vehicle_state_id']
            isOneToOne: false
            referencedRelation: 'logistics_state_durations'
            referencedColumns: ['state_id']
          },
          {
            foreignKeyName: 'part_state_requirements_wait_vehicle_state_id_fkey'
            columns: ['wait_vehicle_state_id']
            isOneToOne: false
            referencedRelation: 'vehicle_states'
            referencedColumns: ['id']
          },
        ]
      }
      part_state_transitions: {
        Row: {
          created_at: string
          created_by: string | null
          from_state_id: string
          id: string
          to_state_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          from_state_id: string
          id?: string
          to_state_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          from_state_id?: string
          id?: string
          to_state_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'part_state_transitions_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_state_transitions_from_state_id_fkey'
            columns: ['from_state_id']
            isOneToOne: false
            referencedRelation: 'part_states'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_state_transitions_to_state_id_fkey'
            columns: ['to_state_id']
            isOneToOne: false
            referencedRelation: 'part_states'
            referencedColumns: ['id']
          },
        ]
      }
      part_states: {
        Row: {
          allows_container_assignment: boolean
          color: string
          created_at: string
          created_by: string | null
          description: string | null
          icon: string | null
          id: string
          is_active: boolean
          is_final: boolean
          is_initial: boolean
          name: string
          sort_order: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          allows_container_assignment?: boolean
          color?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          is_active?: boolean
          is_final?: boolean
          is_initial?: boolean
          name: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          allows_container_assignment?: boolean
          color?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          is_active?: boolean
          is_final?: boolean
          is_initial?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'part_states_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_states_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      part_transport_modes: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_active: boolean
          name: string
          sort_order: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'part_transport_modes_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_transport_modes_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      part_type_box_rates: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          currency: string
          id: string
          part_type_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          part_type_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          part_type_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'part_type_box_rates_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_type_box_rates_part_type_id_fkey'
            columns: ['part_type_id']
            isOneToOne: false
            referencedRelation: 'part_types'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_type_box_rates_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      part_types: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_active: boolean
          name: string
          sort_order: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'part_types_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_types_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      permissions: {
        Row: {
          action: string
          description: string
          enforced_at: string
          key: string
          module: string
          name: string
          resource: string
          sort_order: number
        }
        Insert: {
          action: string
          description: string
          enforced_at: string
          key: string
          module: string
          name: string
          resource: string
          sort_order?: number
        }
        Update: {
          action?: string
          description?: string
          enforced_at?: string
          key?: string
          module?: string
          name?: string
          resource?: string
          sort_order?: number
        }
        Relationships: []
      }
      pipeline_stages: {
        Row: {
          color: string
          created_at: string
          description: string | null
          icon: string | null
          id: string
          is_initial: boolean
          is_lost: boolean
          is_won: boolean
          name: string
          pipeline_id: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          color?: string
          created_at?: string
          description?: string | null
          icon?: string | null
          id?: string
          is_initial?: boolean
          is_lost?: boolean
          is_won?: boolean
          name: string
          pipeline_id: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          color?: string
          created_at?: string
          description?: string | null
          icon?: string | null
          id?: string
          is_initial?: boolean
          is_lost?: boolean
          is_won?: boolean
          name?: string
          pipeline_id?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'pipeline_stages_pipeline_id_fkey'
            columns: ['pipeline_id']
            isOneToOne: false
            referencedRelation: 'pipelines'
            referencedColumns: ['id']
          },
        ]
      }
      pipeline_transitions: {
        Row: {
          created_at: string
          created_by: string | null
          from_stage_id: string
          id: string
          pipeline_id: string
          to_stage_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          from_stage_id: string
          id?: string
          pipeline_id: string
          to_stage_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          from_stage_id?: string
          id?: string
          pipeline_id?: string
          to_stage_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'pipeline_transitions_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'pipeline_transitions_from_stage_id_fkey'
            columns: ['from_stage_id']
            isOneToOne: false
            referencedRelation: 'pipeline_stages'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'pipeline_transitions_pipeline_id_fkey'
            columns: ['pipeline_id']
            isOneToOne: false
            referencedRelation: 'pipelines'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'pipeline_transitions_to_stage_id_fkey'
            columns: ['to_stage_id']
            isOneToOne: false
            referencedRelation: 'pipeline_stages'
            referencedColumns: ['id']
          },
        ]
      }
      pipelines: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_default: boolean
          name: string
          owner_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_default?: boolean
          name: string
          owner_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_default?: boolean
          name?: string
          owner_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'pipelines_owner_id_fkey'
            columns: ['owner_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      ports: {
        Row: {
          address: string | null
          area: Json | null
          city: string | null
          code: string | null
          color: string
          country: string | null
          created_at: string
          created_by: string
          id: string
          is_available: boolean
          latitude: number
          longitude: number
          name: string
          notes: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          address?: string | null
          area?: Json | null
          city?: string | null
          code?: string | null
          color?: string
          country?: string | null
          created_at?: string
          created_by: string
          id?: string
          is_available?: boolean
          latitude: number
          longitude: number
          name: string
          notes?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          address?: string | null
          area?: Json | null
          city?: string | null
          code?: string | null
          color?: string
          country?: string | null
          created_at?: string
          created_by?: string
          id?: string
          is_available?: boolean
          latitude?: number
          longitude?: number
          name?: string
          notes?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'ports_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'ports_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      profiles: {
        Row: {
          address: string | null
          avatar_url: string | null
          bio: string | null
          blocked_at: string | null
          blocked_by: string | null
          blocked_reason: string | null
          created_at: string
          email: string
          full_name: string
          handle: string | null
          id: string
          is_active: boolean
          is_blocked: boolean
          is_public_profile: boolean
          phone: string | null
          public_sort_order: number
          public_specialties: string[]
          public_started_at: string | null
          public_title: string | null
          public_whatsapp: string | null
          role: Database['public']['Enums']['user_role']
          social_fb: string | null
          social_ig: string | null
          social_tiktok: string | null
          social_wa: string | null
          social_x: string | null
          social_yt: string | null
          updated_at: string
          website: string | null
        }
        Insert: {
          address?: string | null
          avatar_url?: string | null
          bio?: string | null
          blocked_at?: string | null
          blocked_by?: string | null
          blocked_reason?: string | null
          created_at?: string
          email: string
          full_name: string
          handle?: string | null
          id: string
          is_active?: boolean
          is_blocked?: boolean
          is_public_profile?: boolean
          phone?: string | null
          public_sort_order?: number
          public_specialties?: string[]
          public_started_at?: string | null
          public_title?: string | null
          public_whatsapp?: string | null
          role?: Database['public']['Enums']['user_role']
          social_fb?: string | null
          social_ig?: string | null
          social_tiktok?: string | null
          social_wa?: string | null
          social_x?: string | null
          social_yt?: string | null
          updated_at?: string
          website?: string | null
        }
        Update: {
          address?: string | null
          avatar_url?: string | null
          bio?: string | null
          blocked_at?: string | null
          blocked_by?: string | null
          blocked_reason?: string | null
          created_at?: string
          email?: string
          full_name?: string
          handle?: string | null
          id?: string
          is_active?: boolean
          is_blocked?: boolean
          is_public_profile?: boolean
          phone?: string | null
          public_sort_order?: number
          public_specialties?: string[]
          public_started_at?: string | null
          public_title?: string | null
          public_whatsapp?: string | null
          role?: Database['public']['Enums']['user_role']
          social_fb?: string | null
          social_ig?: string | null
          social_tiktok?: string | null
          social_wa?: string | null
          social_x?: string | null
          social_yt?: string | null
          updated_at?: string
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'profiles_blocked_by_fkey'
            columns: ['blocked_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          user_id: string
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'push_subscriptions_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      quote_attachments: {
        Row: {
          created_at: string
          filename: string | null
          id: string
          kind: string
          mime_type: string | null
          quote_id: string
          size_bytes: number | null
          storage_path: string
          uploaded_by: string | null
          url: string | null
        }
        Insert: {
          created_at?: string
          filename?: string | null
          id?: string
          kind?: string
          mime_type?: string | null
          quote_id: string
          size_bytes?: number | null
          storage_path: string
          uploaded_by?: string | null
          url?: string | null
        }
        Update: {
          created_at?: string
          filename?: string | null
          id?: string
          kind?: string
          mime_type?: string | null
          quote_id?: string
          size_bytes?: number | null
          storage_path?: string
          uploaded_by?: string | null
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'quote_attachments_quote_id_fkey'
            columns: ['quote_id']
            isOneToOne: false
            referencedRelation: 'quotes'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quote_attachments_uploaded_by_fkey'
            columns: ['uploaded_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      quote_card_template_versions: {
        Row: {
          created_at: string
          created_by: string | null
          definition: Json
          id: string
          import_source: string
          label: string | null
          note: string | null
          published_at: string | null
          published_by: string | null
          source_version_id: string | null
          status: string
          superseded_at: string | null
          version: number | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          definition: Json
          id?: string
          import_source: string
          label?: string | null
          note?: string | null
          published_at?: string | null
          published_by?: string | null
          source_version_id?: string | null
          status?: string
          superseded_at?: string | null
          version?: number | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          definition?: Json
          id?: string
          import_source?: string
          label?: string | null
          note?: string | null
          published_at?: string | null
          published_by?: string | null
          source_version_id?: string | null
          status?: string
          superseded_at?: string | null
          version?: number | null
        }
        Relationships: [
          {
            foreignKeyName: 'quote_card_template_versions_source_version_id_fkey'
            columns: ['source_version_id']
            isOneToOne: false
            referencedRelation: 'quote_card_template_versions'
            referencedColumns: ['id']
          },
        ]
      }
      quote_comments: {
        Row: {
          author_id: string
          body: string
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          id: string
          is_deleted: boolean
          parent_id: string | null
          quote_id: string
          updated_at: string
        }
        Insert: {
          author_id: string
          body: string
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          is_deleted?: boolean
          parent_id?: string | null
          quote_id: string
          updated_at?: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          is_deleted?: boolean
          parent_id?: string | null
          quote_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'quote_comments_author_id_fkey'
            columns: ['author_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quote_comments_deleted_by_fkey'
            columns: ['deleted_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quote_comments_parent_id_fkey'
            columns: ['parent_id']
            isOneToOne: false
            referencedRelation: 'quote_comments'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quote_comments_quote_id_fkey'
            columns: ['quote_id']
            isOneToOne: false
            referencedRelation: 'quotes'
            referencedColumns: ['id']
          },
        ]
      }
      quote_depreciation_factors: {
        Row: {
          created_at: string
          created_by: string | null
          factor: number
          id: string
          is_active: boolean
          scope: string
          sort_order: number
          updated_at: string
          updated_by: string | null
          year: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          factor: number
          id?: string
          is_active?: boolean
          scope: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
          year: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          factor?: number
          id?: string
          is_active?: boolean
          scope?: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: 'quote_depreciation_factors_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quote_depreciation_factors_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      quote_favorites: {
        Row: {
          created_at: string
          id: string
          quote_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          quote_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          quote_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'quote_favorites_quote_id_fkey'
            columns: ['quote_id']
            isOneToOne: false
            referencedRelation: 'quotes'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quote_favorites_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      quote_formula_versions: {
        Row: {
          created_at: string
          created_by: string | null
          flags: Json
          id: string
          import_source: string
          label: string | null
          note: string | null
          params: Json
          published_at: string | null
          published_by: string | null
          source_version_id: string | null
          status: string
          superseded_at: string | null
          version: number | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          flags?: Json
          id?: string
          import_source: string
          label?: string | null
          note?: string | null
          params: Json
          published_at?: string | null
          published_by?: string | null
          source_version_id?: string | null
          status?: string
          superseded_at?: string | null
          version?: number | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          flags?: Json
          id?: string
          import_source?: string
          label?: string | null
          note?: string | null
          params?: Json
          published_at?: string | null
          published_by?: string | null
          source_version_id?: string | null
          status?: string
          superseded_at?: string | null
          version?: number | null
        }
        Relationships: [
          {
            foreignKeyName: 'quote_formula_versions_source_version_id_fkey'
            columns: ['source_version_id']
            isOneToOne: false
            referencedRelation: 'quote_formula_versions'
            referencedColumns: ['id']
          },
        ]
      }
      quote_invoices: {
        Row: {
          amount_bob: number | null
          amount_usd: number
          created_at: string
          created_by: string | null
          customer_name: string
          customer_tax_id: string | null
          exchange_rate: number | null
          id: string
          issued_at: string
          notes: string | null
          number: number
          quote_id: string
          series: string
          storage_path: string | null
          url: string | null
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          amount_bob?: number | null
          amount_usd: number
          created_at?: string
          created_by?: string | null
          customer_name: string
          customer_tax_id?: string | null
          exchange_rate?: number | null
          id?: string
          issued_at?: string
          notes?: string | null
          number: number
          quote_id: string
          series?: string
          storage_path?: string | null
          url?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amount_bob?: number | null
          amount_usd?: number
          created_at?: string
          created_by?: string | null
          customer_name?: string
          customer_tax_id?: string | null
          exchange_rate?: number | null
          id?: string
          issued_at?: string
          notes?: string | null
          number?: number
          quote_id?: string
          series?: string
          storage_path?: string | null
          url?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'quote_invoices_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quote_invoices_quote_id_fkey'
            columns: ['quote_id']
            isOneToOne: false
            referencedRelation: 'quotes'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quote_invoices_voided_by_fkey'
            columns: ['voided_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      quote_reports: {
        Row: {
          created_at: string
          id: string
          quote_id: string
          reason: string | null
          reporter_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          quote_id: string
          reason?: string | null
          reporter_id: string
        }
        Update: {
          created_at?: string
          id?: string
          quote_id?: string
          reason?: string | null
          reporter_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'quote_reports_quote_id_fkey'
            columns: ['quote_id']
            isOneToOne: false
            referencedRelation: 'quotes'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quote_reports_reporter_id_fkey'
            columns: ['reporter_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      quote_revisions: {
        Row: {
          changed_at: string
          changed_by: string | null
          changes: Json
          id: string
          note: string | null
          quote_id: string
        }
        Insert: {
          changed_at?: string
          changed_by?: string | null
          changes: Json
          id?: string
          note?: string | null
          quote_id: string
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          changes?: Json
          id?: string
          note?: string | null
          quote_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'quote_revisions_changed_by_fkey'
            columns: ['changed_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quote_revisions_quote_id_fkey'
            columns: ['quote_id']
            isOneToOne: false
            referencedRelation: 'quotes'
            referencedColumns: ['id']
          },
        ]
      }
      quotes: {
        Row: {
          auction: number
          blue_dollar: number
          card_template_version_id: string | null
          catalog_vehicle_id: string | null
          china_snapshot: Json | null
          commission: number
          computed_cif: number | null
          computed_fees: number | null
          computed_policy: number | null
          computed_tax_ga: number | null
          computed_tax_ice: number | null
          computed_tax_iva: number | null
          computed_tax_total: number | null
          computed_total_bob: number | null
          computed_total_unified: number | null
          computed_total_usd: number | null
          computed_total_usd_blue: number | null
          computed_transfer_usa: number | null
          constants_snapshot: Json | null
          crane: number
          created_at: string
          created_by: string
          dealer_container: number | null
          dealer_destination: string | null
          dealer_pair_id: string | null
          dealer_vehicle_id: string | null
          deleted_at: string | null
          deleted_by: string | null
          discount_usd: number | null
          documentation: number
          exchange_mode: string | null
          favorites_count: number
          fees_percent: number
          fob_or_msrp: number
          formula_version_id: string | null
          hybrid_export_cost: number
          id: string
          import_source: string
          invoice_amount_usd: number | null
          invoice_date: string | null
          invoice_number: string | null
          invoice_url: string | null
          kind: string
          last_viewed_at: string | null
          lead_id: string | null
          office_vehicle_id: string | null
          official_dollar: number
          participation_guarantee: number
          participation_guarantee_percent: number
          reference_url: string | null
          report_reason: string | null
          reported_at: string | null
          reported_by: string | null
          reports_count: number
          show_bob: boolean
          show_participation_guarantee: boolean
          special_usa_account: number | null
          special_usa_account_enabled: boolean | null
          status: string
          title: string | null
          transfer_percent: number
          transport: number
          trash_batch_id: string | null
          unified_dollar: number
          updated_at: string
          vehicle_id: string | null
          view_count: number
        }
        Insert: {
          auction?: number
          blue_dollar?: number
          card_template_version_id?: string | null
          catalog_vehicle_id?: string | null
          china_snapshot?: Json | null
          commission?: number
          computed_cif?: number | null
          computed_fees?: number | null
          computed_policy?: number | null
          computed_tax_ga?: number | null
          computed_tax_ice?: number | null
          computed_tax_iva?: number | null
          computed_tax_total?: number | null
          computed_total_bob?: number | null
          computed_total_unified?: number | null
          computed_total_usd?: number | null
          computed_total_usd_blue?: number | null
          computed_transfer_usa?: number | null
          constants_snapshot?: Json | null
          crane?: number
          created_at?: string
          created_by: string
          dealer_container?: number | null
          dealer_destination?: string | null
          dealer_pair_id?: string | null
          dealer_vehicle_id?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          discount_usd?: number | null
          documentation?: number
          exchange_mode?: string | null
          favorites_count?: number
          fees_percent?: number
          fob_or_msrp?: number
          formula_version_id?: string | null
          hybrid_export_cost?: number
          id?: string
          import_source?: string
          invoice_amount_usd?: number | null
          invoice_date?: string | null
          invoice_number?: string | null
          invoice_url?: string | null
          kind?: string
          last_viewed_at?: string | null
          lead_id?: string | null
          office_vehicle_id?: string | null
          official_dollar?: number
          participation_guarantee?: number
          participation_guarantee_percent?: number
          reference_url?: string | null
          report_reason?: string | null
          reported_at?: string | null
          reported_by?: string | null
          reports_count?: number
          show_bob?: boolean
          show_participation_guarantee?: boolean
          special_usa_account?: number | null
          special_usa_account_enabled?: boolean | null
          status?: string
          title?: string | null
          transfer_percent?: number
          transport?: number
          trash_batch_id?: string | null
          unified_dollar?: number
          updated_at?: string
          vehicle_id?: string | null
          view_count?: number
        }
        Update: {
          auction?: number
          blue_dollar?: number
          card_template_version_id?: string | null
          catalog_vehicle_id?: string | null
          china_snapshot?: Json | null
          commission?: number
          computed_cif?: number | null
          computed_fees?: number | null
          computed_policy?: number | null
          computed_tax_ga?: number | null
          computed_tax_ice?: number | null
          computed_tax_iva?: number | null
          computed_tax_total?: number | null
          computed_total_bob?: number | null
          computed_total_unified?: number | null
          computed_total_usd?: number | null
          computed_total_usd_blue?: number | null
          computed_transfer_usa?: number | null
          constants_snapshot?: Json | null
          crane?: number
          created_at?: string
          created_by?: string
          dealer_container?: number | null
          dealer_destination?: string | null
          dealer_pair_id?: string | null
          dealer_vehicle_id?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          discount_usd?: number | null
          documentation?: number
          exchange_mode?: string | null
          favorites_count?: number
          fees_percent?: number
          fob_or_msrp?: number
          formula_version_id?: string | null
          hybrid_export_cost?: number
          id?: string
          import_source?: string
          invoice_amount_usd?: number | null
          invoice_date?: string | null
          invoice_number?: string | null
          invoice_url?: string | null
          kind?: string
          last_viewed_at?: string | null
          lead_id?: string | null
          office_vehicle_id?: string | null
          official_dollar?: number
          participation_guarantee?: number
          participation_guarantee_percent?: number
          reference_url?: string | null
          report_reason?: string | null
          reported_at?: string | null
          reported_by?: string | null
          reports_count?: number
          show_bob?: boolean
          show_participation_guarantee?: boolean
          special_usa_account?: number | null
          special_usa_account_enabled?: boolean | null
          status?: string
          title?: string | null
          transfer_percent?: number
          transport?: number
          trash_batch_id?: string | null
          unified_dollar?: number
          updated_at?: string
          vehicle_id?: string | null
          view_count?: number
        }
        Relationships: [
          {
            foreignKeyName: 'quotes_card_template_version_fk'
            columns: ['card_template_version_id', 'import_source']
            isOneToOne: false
            referencedRelation: 'quote_card_template_versions'
            referencedColumns: ['id', 'import_source']
          },
          {
            foreignKeyName: 'quotes_catalog_vehicle_id_fkey'
            columns: ['catalog_vehicle_id']
            isOneToOne: false
            referencedRelation: 'catalog_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quotes_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quotes_dealer_vehicle_fkey'
            columns: ['dealer_vehicle_id']
            isOneToOne: false
            referencedRelation: 'dealer_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quotes_deleted_by_fkey'
            columns: ['deleted_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quotes_formula_version_fk'
            columns: ['formula_version_id', 'import_source']
            isOneToOne: false
            referencedRelation: 'quote_formula_versions'
            referencedColumns: ['id', 'import_source']
          },
          {
            foreignKeyName: 'quotes_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quotes_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads_safe'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quotes_office_vehicle_id_fkey'
            columns: ['office_vehicle_id']
            isOneToOne: false
            referencedRelation: 'office_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quotes_reported_by_fkey'
            columns: ['reported_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quotes_trash_batch_id_fkey'
            columns: ['trash_batch_id']
            isOneToOne: false
            referencedRelation: 'trash_batches'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quotes_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quotes_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles_scoped'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quotes_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'quote_picker_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quotes_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'vehicles'
            referencedColumns: ['id']
          },
        ]
      }
      role_permissions: {
        Row: {
          granted_at: string
          granted_by: string | null
          permission_key: string
          role_id: string
        }
        Insert: {
          granted_at?: string
          granted_by?: string | null
          permission_key: string
          role_id: string
        }
        Update: {
          granted_at?: string
          granted_by?: string | null
          permission_key?: string
          role_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'role_permissions_permission_key_fkey'
            columns: ['permission_key']
            isOneToOne: false
            referencedRelation: 'permissions'
            referencedColumns: ['key']
          },
          {
            foreignKeyName: 'role_permissions_role_id_fkey'
            columns: ['role_id']
            isOneToOne: false
            referencedRelation: 'roles'
            referencedColumns: ['id']
          },
        ]
      }
      roles: {
        Row: {
          color: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_system: boolean
          key: string
          name: string
          sort_order: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          color?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_system?: boolean
          key: string
          name: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          color?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_system?: boolean
          key?: string
          name?: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      sales: {
        Row: {
          advisor_id: string
          created_at: string
          created_by: string
          deleted_at: string | null
          id: string
          lead_id: string
          notes: string | null
          sale_date: string
          sale_price_bob: number | null
          sale_price_usd: number | null
          updated_at: string
          vehicle_id: string | null
        }
        Insert: {
          advisor_id: string
          created_at?: string
          created_by: string
          deleted_at?: string | null
          id?: string
          lead_id: string
          notes?: string | null
          sale_date?: string
          sale_price_bob?: number | null
          sale_price_usd?: number | null
          updated_at?: string
          vehicle_id?: string | null
        }
        Update: {
          advisor_id?: string
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          id?: string
          lead_id?: string
          notes?: string | null
          sale_date?: string
          sale_price_bob?: number | null
          sale_price_usd?: number | null
          updated_at?: string
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'sales_advisor_id_fkey'
            columns: ['advisor_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'sales_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'sales_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'sales_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads_safe'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'sales_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'sales_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles_scoped'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'sales_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'quote_picker_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'sales_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'vehicles'
            referencedColumns: ['id']
          },
        ]
      }
      share_templates: {
        Row: {
          created_at: string
          doc: Json
          id: string
          name: string
          owner_id: string
          thumbnail: string | null
          updated_at: string
          visibility: string
        }
        Insert: {
          created_at?: string
          doc: Json
          id?: string
          name: string
          owner_id: string
          thumbnail?: string | null
          updated_at?: string
          visibility?: string
        }
        Update: {
          created_at?: string
          doc?: Json
          id?: string
          name?: string
          owner_id?: string
          thumbnail?: string | null
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: 'share_templates_owner_id_fkey'
            columns: ['owner_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      shipment_vehicles: {
        Row: {
          added_at: string
          added_by: string | null
          id: string
          removed_at: string | null
          shipment_id: string
          vehicle_id: string
        }
        Insert: {
          added_at?: string
          added_by?: string | null
          id?: string
          removed_at?: string | null
          shipment_id: string
          vehicle_id: string
        }
        Update: {
          added_at?: string
          added_by?: string | null
          id?: string
          removed_at?: string | null
          shipment_id?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'shipment_vehicles_added_by_fkey'
            columns: ['added_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'shipment_vehicles_shipment_id_fkey'
            columns: ['shipment_id']
            isOneToOne: false
            referencedRelation: 'shipments'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'shipment_vehicles_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'shipment_vehicles_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles_scoped'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'shipment_vehicles_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'quote_picker_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'shipment_vehicles_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'vehicles'
            referencedColumns: ['id']
          },
        ]
      }
      shipments: {
        Row: {
          arrived_at: string | null
          carrier_company_id: string | null
          created_at: string
          created_by: string | null
          departure_at: string | null
          destination_port_id: string | null
          eta: string | null
          id: string
          notes: string | null
          origin_port_id: string | null
          reference: string | null
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          arrived_at?: string | null
          carrier_company_id?: string | null
          created_at?: string
          created_by?: string | null
          departure_at?: string | null
          destination_port_id?: string | null
          eta?: string | null
          id?: string
          notes?: string | null
          origin_port_id?: string | null
          reference?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          arrived_at?: string | null
          carrier_company_id?: string | null
          created_at?: string
          created_by?: string | null
          departure_at?: string | null
          destination_port_id?: string | null
          eta?: string | null
          id?: string
          notes?: string | null
          origin_port_id?: string | null
          reference?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'shipments_carrier_company_id_fkey'
            columns: ['carrier_company_id']
            isOneToOne: false
            referencedRelation: 'contact_companies'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'shipments_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'shipments_destination_port_id_fkey'
            columns: ['destination_port_id']
            isOneToOne: false
            referencedRelation: 'ports'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'shipments_origin_port_id_fkey'
            columns: ['origin_port_id']
            isOneToOne: false
            referencedRelation: 'ports'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'shipments_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      storage_gc_queue: {
        Row: {
          attempts: number
          batch_id: string
          bucket: string
          created_at: string
          id: string
          last_error: string | null
          path: string
        }
        Insert: {
          attempts?: number
          batch_id: string
          bucket: string
          created_at?: string
          id?: string
          last_error?: string | null
          path: string
        }
        Update: {
          attempts?: number
          batch_id?: string
          bucket?: string
          created_at?: string
          id?: string
          last_error?: string | null
          path?: string
        }
        Relationships: []
      }
      tasks: {
        Row: {
          assignee_id: string
          created_at: string
          created_by: string
          deleted_at: string | null
          description: string | null
          due_at: string | null
          id: string
          status: Database['public']['Enums']['follow_up_status']
          title: string
          updated_at: string
        }
        Insert: {
          assignee_id: string
          created_at?: string
          created_by: string
          deleted_at?: string | null
          description?: string | null
          due_at?: string | null
          id?: string
          status?: Database['public']['Enums']['follow_up_status']
          title: string
          updated_at?: string
        }
        Update: {
          assignee_id?: string
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          description?: string | null
          due_at?: string | null
          id?: string
          status?: Database['public']['Enums']['follow_up_status']
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'tasks_assignee_id_fkey'
            columns: ['assignee_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'tasks_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      tax_ice_brackets: {
        Row: {
          created_at: string
          created_by: string | null
          displacement: string
          ice: number
          id: string
          is_active: boolean
          sort_order: number
          updated_at: string
          updated_by: string | null
          year_offset: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          displacement: string
          ice: number
          id?: string
          is_active?: boolean
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
          year_offset: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          displacement?: string
          ice?: number
          id?: string
          is_active?: boolean
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
          year_offset?: number
        }
        Relationships: [
          {
            foreignKeyName: 'tax_ice_brackets_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'tax_ice_brackets_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      tax_vehicle_types: {
        Row: {
          body_styles: Database['public']['Enums']['catalog_body_style'][]
          created_at: string
          created_by: string | null
          fuel_types: Database['public']['Enums']['catalog_fuel_type'][]
          ga: number
          ice: number | null
          id: string
          is_active: boolean
          iva: number
          label: string
          sort_order: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          body_styles?: Database['public']['Enums']['catalog_body_style'][]
          created_at?: string
          created_by?: string | null
          fuel_types?: Database['public']['Enums']['catalog_fuel_type'][]
          ga: number
          ice?: number | null
          id?: string
          is_active?: boolean
          iva: number
          label: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          body_styles?: Database['public']['Enums']['catalog_body_style'][]
          created_at?: string
          created_by?: string | null
          fuel_types?: Database['public']['Enums']['catalog_fuel_type'][]
          ga?: number
          ice?: number | null
          id?: string
          is_active?: boolean
          iva?: number
          label?: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'tax_vehicle_types_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'tax_vehicle_types_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      team_invitations: {
        Row: {
          accepted_at: string | null
          created_at: string
          email: string
          id: string
          invited_by: string | null
          last_sent_at: string
          revoke_reason: string | null
          revoked_at: string | null
          revoked_by: string | null
          role_id: string
          send_count: number
          status: string
          user_id: string | null
        }
        Insert: {
          accepted_at?: string | null
          created_at?: string
          email: string
          id?: string
          invited_by?: string | null
          last_sent_at?: string
          revoke_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          role_id: string
          send_count?: number
          status?: string
          user_id?: string | null
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          email?: string
          id?: string
          invited_by?: string | null
          last_sent_at?: string
          revoke_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          role_id?: string
          send_count?: number
          status?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'team_invitations_invited_by_fkey'
            columns: ['invited_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'team_invitations_revoked_by_fkey'
            columns: ['revoked_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'team_invitations_role_id_fkey'
            columns: ['role_id']
            isOneToOne: false
            referencedRelation: 'roles'
            referencedColumns: ['id']
          },
        ]
      }
      transport_rates: {
        Row: {
          body_styles: Database['public']['Enums']['catalog_body_style'][]
          category: string
          client_price: number | null
          created_at: string
          id: string
          is_active: boolean
          office_price: number | null
          price_20: number | null
          price_40: number | null
          route_id: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          body_styles?: Database['public']['Enums']['catalog_body_style'][]
          category: string
          client_price?: number | null
          created_at?: string
          id?: string
          is_active?: boolean
          office_price?: number | null
          price_20?: number | null
          price_40?: number | null
          route_id: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          body_styles?: Database['public']['Enums']['catalog_body_style'][]
          category?: string
          client_price?: number | null
          created_at?: string
          id?: string
          is_active?: boolean
          office_price?: number | null
          price_20?: number | null
          price_40?: number | null
          route_id?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'transport_rates_route_id_fkey'
            columns: ['route_id']
            isOneToOne: false
            referencedRelation: 'transport_routes'
            referencedColumns: ['id']
          },
        ]
      }
      transport_routes: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          key: string
          name: string
          note: string | null
          origins: string[]
          sort_order: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          key: string
          name: string
          note?: string | null
          origins?: string[]
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          key?: string
          name?: string
          note?: string | null
          origins?: string[]
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'transport_routes_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'transport_routes_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      trash_batches: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          kind: string
          links: Json
          note: string | null
          purge_after: string
          purge_attempts: number
          purge_error: string | null
          purged_at: string | null
          purged_by: string | null
          restored_at: string | null
          restored_by: string | null
          status: string
          summary: Json
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          links?: Json
          note?: string | null
          purge_after: string
          purge_attempts?: number
          purge_error?: string | null
          purged_at?: string | null
          purged_by?: string | null
          restored_at?: string | null
          restored_by?: string | null
          status?: string
          summary?: Json
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          links?: Json
          note?: string | null
          purge_after?: string
          purge_attempts?: number
          purge_error?: string | null
          purged_at?: string | null
          purged_by?: string | null
          restored_at?: string | null
          restored_by?: string | null
          status?: string
          summary?: Json
        }
        Relationships: [
          {
            foreignKeyName: 'trash_batches_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'trash_batches_purged_by_fkey'
            columns: ['purged_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'trash_batches_restored_by_fkey'
            columns: ['restored_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      user_roles: {
        Row: {
          granted_at: string
          granted_by: string | null
          is_primary: boolean
          role_id: string
          user_id: string
        }
        Insert: {
          granted_at?: string
          granted_by?: string | null
          is_primary?: boolean
          role_id: string
          user_id: string
        }
        Update: {
          granted_at?: string
          granted_by?: string | null
          is_primary?: boolean
          role_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'user_roles_granted_by_fkey'
            columns: ['granted_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'user_roles_role_id_fkey'
            columns: ['role_id']
            isOneToOne: false
            referencedRelation: 'roles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'user_roles_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      vehicle_bodywork: {
        Row: {
          budget_amount: number | null
          budget_currency: string
          created_at: string
          notes: string | null
          shop_company_id: string | null
          updated_at: string
          updated_by: string | null
          vehicle_id: string
        }
        Insert: {
          budget_amount?: number | null
          budget_currency?: string
          created_at?: string
          notes?: string | null
          shop_company_id?: string | null
          updated_at?: string
          updated_by?: string | null
          vehicle_id: string
        }
        Update: {
          budget_amount?: number | null
          budget_currency?: string
          created_at?: string
          notes?: string | null
          shop_company_id?: string | null
          updated_at?: string
          updated_by?: string | null
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'vehicle_bodywork_shop_company_id_fkey'
            columns: ['shop_company_id']
            isOneToOne: false
            referencedRelation: 'contact_companies'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_bodywork_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_bodywork_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: true
            referencedRelation: 'logistics_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_bodywork_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: true
            referencedRelation: 'logistics_vehicles_scoped'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_bodywork_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: true
            referencedRelation: 'quote_picker_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_bodywork_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: true
            referencedRelation: 'vehicles'
            referencedColumns: ['id']
          },
        ]
      }
      vehicle_documents: {
        Row: {
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          document_type_id: string
          expires_on: string | null
          filename: string | null
          id: string
          is_client_visible: boolean
          issued_at: string | null
          mime_type: string | null
          notes: string | null
          received_at: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          size_bytes: number | null
          status: string
          storage_path: string | null
          updated_at: string
          uploaded_by: string | null
          url: string | null
          vehicle_id: string
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          document_type_id: string
          expires_on?: string | null
          filename?: string | null
          id?: string
          is_client_visible?: boolean
          issued_at?: string | null
          mime_type?: string | null
          notes?: string | null
          received_at?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          size_bytes?: number | null
          status?: string
          storage_path?: string | null
          updated_at?: string
          uploaded_by?: string | null
          url?: string | null
          vehicle_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          document_type_id?: string
          expires_on?: string | null
          filename?: string | null
          id?: string
          is_client_visible?: boolean
          issued_at?: string | null
          mime_type?: string | null
          notes?: string | null
          received_at?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          size_bytes?: number | null
          status?: string
          storage_path?: string | null
          updated_at?: string
          uploaded_by?: string | null
          url?: string | null
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'vehicle_documents_deleted_by_fkey'
            columns: ['deleted_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_documents_document_type_id_fkey'
            columns: ['document_type_id']
            isOneToOne: false
            referencedRelation: 'document_types'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_documents_reviewed_by_fkey'
            columns: ['reviewed_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_documents_uploaded_by_fkey'
            columns: ['uploaded_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_documents_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_documents_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles_scoped'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_documents_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'quote_picker_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_documents_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'vehicles'
            referencedColumns: ['id']
          },
        ]
      }
      vehicle_expenses: {
        Row: {
          amount: number
          amount_usd: number | null
          contact_company_id: string | null
          created_at: string
          created_by: string | null
          currency: string
          deleted_at: string | null
          exchange_rate_applied: number | null
          expense_category_id: string
          expense_date: string
          id: string
          kind: string
          notes: string | null
          receipt_storage_path: string | null
          receipt_url: string | null
          updated_at: string
          updated_by: string | null
          vehicle_id: string
        }
        Insert: {
          amount: number
          amount_usd?: number | null
          contact_company_id?: string | null
          created_at?: string
          created_by?: string | null
          currency: string
          deleted_at?: string | null
          exchange_rate_applied?: number | null
          expense_category_id: string
          expense_date?: string
          id?: string
          kind: string
          notes?: string | null
          receipt_storage_path?: string | null
          receipt_url?: string | null
          updated_at?: string
          updated_by?: string | null
          vehicle_id: string
        }
        Update: {
          amount?: number
          amount_usd?: number | null
          contact_company_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          deleted_at?: string | null
          exchange_rate_applied?: number | null
          expense_category_id?: string
          expense_date?: string
          id?: string
          kind?: string
          notes?: string | null
          receipt_storage_path?: string | null
          receipt_url?: string | null
          updated_at?: string
          updated_by?: string | null
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'vehicle_expenses_contact_company_id_fkey'
            columns: ['contact_company_id']
            isOneToOne: false
            referencedRelation: 'contact_companies'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_expenses_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_expenses_expense_category_id_fkey'
            columns: ['expense_category_id']
            isOneToOne: false
            referencedRelation: 'expense_categories'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_expenses_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_expenses_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_expenses_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles_scoped'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_expenses_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'quote_picker_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_expenses_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'vehicles'
            referencedColumns: ['id']
          },
        ]
      }
      vehicle_follow_ups: {
        Row: {
          created_at: string
          created_by: string
          deleted_at: string | null
          detail: string | null
          happened_at: string
          id: string
          is_client_visible: boolean
          is_reminder: boolean
          reminder_at: string | null
          reminder_sent: boolean
          status: Database['public']['Enums']['follow_up_status']
          summary: string
          type: Database['public']['Enums']['follow_up_type']
          updated_at: string
          vehicle_id: string
          visibility: Database['public']['Enums']['follow_up_visibility']
        }
        Insert: {
          created_at?: string
          created_by: string
          deleted_at?: string | null
          detail?: string | null
          happened_at?: string
          id?: string
          is_client_visible?: boolean
          is_reminder?: boolean
          reminder_at?: string | null
          reminder_sent?: boolean
          status?: Database['public']['Enums']['follow_up_status']
          summary: string
          type?: Database['public']['Enums']['follow_up_type']
          updated_at?: string
          vehicle_id: string
          visibility?: Database['public']['Enums']['follow_up_visibility']
        }
        Update: {
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          detail?: string | null
          happened_at?: string
          id?: string
          is_client_visible?: boolean
          is_reminder?: boolean
          reminder_at?: string | null
          reminder_sent?: boolean
          status?: Database['public']['Enums']['follow_up_status']
          summary?: string
          type?: Database['public']['Enums']['follow_up_type']
          updated_at?: string
          vehicle_id?: string
          visibility?: Database['public']['Enums']['follow_up_visibility']
        }
        Relationships: [
          {
            foreignKeyName: 'vehicle_follow_ups_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_follow_ups_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_follow_ups_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles_scoped'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_follow_ups_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'quote_picker_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_follow_ups_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'vehicles'
            referencedColumns: ['id']
          },
        ]
      }
      vehicle_interests: {
        Row: {
          advisor_id: string
          created_at: string
          id: string
          is_active: boolean
          lead_id: string
          note: string | null
          updated_at: string
          vehicle_id: string
        }
        Insert: {
          advisor_id: string
          created_at?: string
          id?: string
          is_active?: boolean
          lead_id: string
          note?: string | null
          updated_at?: string
          vehicle_id: string
        }
        Update: {
          advisor_id?: string
          created_at?: string
          id?: string
          is_active?: boolean
          lead_id?: string
          note?: string | null
          updated_at?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'vehicle_interests_advisor_id_fkey'
            columns: ['advisor_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_interests_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_interests_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads_safe'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_interests_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_interests_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles_scoped'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_interests_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'quote_picker_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_interests_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'vehicles'
            referencedColumns: ['id']
          },
        ]
      }
      vehicle_leads: {
        Row: {
          id: string
          is_active: boolean
          lead_id: string
          linked_at: string
          linked_by: string
          notes: string | null
          unlinked_at: string | null
          unlinked_by: string | null
          vehicle_id: string
        }
        Insert: {
          id?: string
          is_active?: boolean
          lead_id: string
          linked_at?: string
          linked_by: string
          notes?: string | null
          unlinked_at?: string | null
          unlinked_by?: string | null
          vehicle_id: string
        }
        Update: {
          id?: string
          is_active?: boolean
          lead_id?: string
          linked_at?: string
          linked_by?: string
          notes?: string | null
          unlinked_at?: string | null
          unlinked_by?: string | null
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'vehicle_leads_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_leads_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads_safe'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_leads_linked_by_fkey'
            columns: ['linked_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_leads_unlinked_by_fkey'
            columns: ['unlinked_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_leads_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_leads_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles_scoped'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_leads_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'quote_picker_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_leads_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'vehicles'
            referencedColumns: ['id']
          },
        ]
      }
      vehicle_note_documents: {
        Row: {
          created_at: string
          created_by: string | null
          document_id: string
          note_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          document_id: string
          note_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          document_id?: string
          note_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'vehicle_note_documents_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_note_documents_document_id_fkey'
            columns: ['document_id']
            isOneToOne: true
            referencedRelation: 'vehicle_documents'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_note_documents_note_id_fkey'
            columns: ['note_id']
            isOneToOne: false
            referencedRelation: 'vehicle_notes'
            referencedColumns: ['id']
          },
        ]
      }
      vehicle_notes: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          history_id: string | null
          id: string
          updated_at: string
          updated_by: string | null
          vehicle_id: string
        }
        Insert: {
          body: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          history_id?: string | null
          id?: string
          updated_at?: string
          updated_by?: string | null
          vehicle_id: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          history_id?: string | null
          id?: string
          updated_at?: string
          updated_by?: string | null
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'vehicle_notes_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_notes_deleted_by_fkey'
            columns: ['deleted_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_notes_history_id_fkey'
            columns: ['history_id']
            isOneToOne: false
            referencedRelation: 'vehicle_state_history'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_notes_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_notes_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_notes_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles_scoped'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_notes_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'quote_picker_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_notes_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'vehicles'
            referencedColumns: ['id']
          },
        ]
      }
      vehicle_payments: {
        Row: {
          amount_bob: number | null
          amount_usd: number | null
          concept: string
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          created_by: string
          deleted_at: string | null
          id: string
          is_confirmed: boolean
          lead_id: string
          note: string | null
          payment_date: string
          payment_method: Database['public']['Enums']['payment_method']
          purpose: string
          reference: string | null
          refund_amount_bob: number | null
          refund_amount_usd: number | null
          refund_method: Database['public']['Enums']['payment_method'] | null
          refund_reason: string | null
          refund_reference: string | null
          refund_status: string
          refunded_at: string | null
          refunded_by: string | null
          updated_at: string
          updated_by: string | null
          vehicle_id: string
        }
        Insert: {
          amount_bob?: number | null
          amount_usd?: number | null
          concept: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          created_by: string
          deleted_at?: string | null
          id?: string
          is_confirmed?: boolean
          lead_id: string
          note?: string | null
          payment_date?: string
          payment_method?: Database['public']['Enums']['payment_method']
          purpose?: string
          reference?: string | null
          refund_amount_bob?: number | null
          refund_amount_usd?: number | null
          refund_method?: Database['public']['Enums']['payment_method'] | null
          refund_reason?: string | null
          refund_reference?: string | null
          refund_status?: string
          refunded_at?: string | null
          refunded_by?: string | null
          updated_at?: string
          updated_by?: string | null
          vehicle_id: string
        }
        Update: {
          amount_bob?: number | null
          amount_usd?: number | null
          concept?: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          id?: string
          is_confirmed?: boolean
          lead_id?: string
          note?: string | null
          payment_date?: string
          payment_method?: Database['public']['Enums']['payment_method']
          purpose?: string
          reference?: string | null
          refund_amount_bob?: number | null
          refund_amount_usd?: number | null
          refund_method?: Database['public']['Enums']['payment_method'] | null
          refund_reason?: string | null
          refund_reference?: string | null
          refund_status?: string
          refunded_at?: string | null
          refunded_by?: string | null
          updated_at?: string
          updated_by?: string | null
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'vehicle_payments_confirmed_by_fkey'
            columns: ['confirmed_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_payments_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_payments_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_payments_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads_safe'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_payments_refunded_by_fkey'
            columns: ['refunded_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_payments_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_payments_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_payments_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles_scoped'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_payments_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'quote_picker_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_payments_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'vehicles'
            referencedColumns: ['id']
          },
        ]
      }
      vehicle_reservations: {
        Row: {
          advisor_id: string
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          created_by: string
          deposit_amount_bob: number | null
          deposit_amount_usd: number | null
          deposit_method: Database['public']['Enums']['payment_method'] | null
          deposit_paid_at: string | null
          deposit_payment_id: string | null
          deposit_reference: string | null
          id: string
          lead_id: string
          notes: string | null
          released_at: string | null
          status: string
          updated_at: string
          vehicle_id: string
          win_reported_at: string | null
          win_reported_by: string | null
        }
        Insert: {
          advisor_id: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          created_by: string
          deposit_amount_bob?: number | null
          deposit_amount_usd?: number | null
          deposit_method?: Database['public']['Enums']['payment_method'] | null
          deposit_paid_at?: string | null
          deposit_payment_id?: string | null
          deposit_reference?: string | null
          id?: string
          lead_id: string
          notes?: string | null
          released_at?: string | null
          status?: string
          updated_at?: string
          vehicle_id: string
          win_reported_at?: string | null
          win_reported_by?: string | null
        }
        Update: {
          advisor_id?: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          created_by?: string
          deposit_amount_bob?: number | null
          deposit_amount_usd?: number | null
          deposit_method?: Database['public']['Enums']['payment_method'] | null
          deposit_paid_at?: string | null
          deposit_payment_id?: string | null
          deposit_reference?: string | null
          id?: string
          lead_id?: string
          notes?: string | null
          released_at?: string | null
          status?: string
          updated_at?: string
          vehicle_id?: string
          win_reported_at?: string | null
          win_reported_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'vehicle_reservations_advisor_id_fkey'
            columns: ['advisor_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_reservations_confirmed_by_fkey'
            columns: ['confirmed_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_reservations_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_reservations_deposit_payment_id_fkey'
            columns: ['deposit_payment_id']
            isOneToOne: false
            referencedRelation: 'vehicle_payments'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_reservations_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_reservations_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads_safe'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_reservations_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_reservations_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles_scoped'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_reservations_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'quote_picker_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_reservations_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_reservations_win_reported_by_fkey'
            columns: ['win_reported_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      vehicle_state_allowed_roles: {
        Row: {
          created_at: string
          created_by: string | null
          role_id: string
          state_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          role_id: string
          state_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          role_id?: string
          state_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'vehicle_state_allowed_roles_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_state_allowed_roles_role_id_fkey'
            columns: ['role_id']
            isOneToOne: false
            referencedRelation: 'roles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_state_allowed_roles_state_id_fkey'
            columns: ['state_id']
            isOneToOne: false
            referencedRelation: 'logistics_state_durations'
            referencedColumns: ['state_id']
          },
          {
            foreignKeyName: 'vehicle_state_allowed_roles_state_id_fkey'
            columns: ['state_id']
            isOneToOne: false
            referencedRelation: 'vehicle_states'
            referencedColumns: ['id']
          },
        ]
      }
      vehicle_state_history: {
        Row: {
          changed_at: string
          changed_by: string | null
          from_state_id: string | null
          id: string
          note: string | null
          to_state_id: string
          vehicle_id: string
        }
        Insert: {
          changed_at?: string
          changed_by?: string | null
          from_state_id?: string | null
          id?: string
          note?: string | null
          to_state_id: string
          vehicle_id: string
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          from_state_id?: string | null
          id?: string
          note?: string | null
          to_state_id?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'vehicle_state_history_changed_by_fkey'
            columns: ['changed_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_state_history_from_state_id_fkey'
            columns: ['from_state_id']
            isOneToOne: false
            referencedRelation: 'logistics_state_durations'
            referencedColumns: ['state_id']
          },
          {
            foreignKeyName: 'vehicle_state_history_from_state_id_fkey'
            columns: ['from_state_id']
            isOneToOne: false
            referencedRelation: 'vehicle_states'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_state_history_to_state_id_fkey'
            columns: ['to_state_id']
            isOneToOne: false
            referencedRelation: 'logistics_state_durations'
            referencedColumns: ['state_id']
          },
          {
            foreignKeyName: 'vehicle_state_history_to_state_id_fkey'
            columns: ['to_state_id']
            isOneToOne: false
            referencedRelation: 'vehicle_states'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_state_history_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_state_history_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles_scoped'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_state_history_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'quote_picker_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_state_history_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'vehicles'
            referencedColumns: ['id']
          },
        ]
      }
      vehicle_state_requirements: {
        Row: {
          allowed_mime_types: string[] | null
          created_at: string
          created_by: string | null
          document_type_id: string | null
          field_key: string | null
          id: string
          is_blocking: boolean
          kind: string
          max_files: number | null
          min_files: number
          notes: string | null
          state_id: string
          threshold_pct: number | null
          wait_part_state_id: string | null
        }
        Insert: {
          allowed_mime_types?: string[] | null
          created_at?: string
          created_by?: string | null
          document_type_id?: string | null
          field_key?: string | null
          id?: string
          is_blocking?: boolean
          kind?: string
          max_files?: number | null
          min_files?: number
          notes?: string | null
          state_id: string
          threshold_pct?: number | null
          wait_part_state_id?: string | null
        }
        Update: {
          allowed_mime_types?: string[] | null
          created_at?: string
          created_by?: string | null
          document_type_id?: string | null
          field_key?: string | null
          id?: string
          is_blocking?: boolean
          kind?: string
          max_files?: number | null
          min_files?: number
          notes?: string | null
          state_id?: string
          threshold_pct?: number | null
          wait_part_state_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'vehicle_state_requirements_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_state_requirements_document_type_id_fkey'
            columns: ['document_type_id']
            isOneToOne: false
            referencedRelation: 'document_types'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_state_requirements_state_id_fkey'
            columns: ['state_id']
            isOneToOne: false
            referencedRelation: 'logistics_state_durations'
            referencedColumns: ['state_id']
          },
          {
            foreignKeyName: 'vehicle_state_requirements_state_id_fkey'
            columns: ['state_id']
            isOneToOne: false
            referencedRelation: 'vehicle_states'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_state_requirements_wait_part_state_id_fkey'
            columns: ['wait_part_state_id']
            isOneToOne: false
            referencedRelation: 'part_states'
            referencedColumns: ['id']
          },
        ]
      }
      vehicle_state_transition_allowed_roles: {
        Row: {
          created_at: string
          created_by: string | null
          role_id: string
          transition_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          role_id: string
          transition_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          role_id?: string
          transition_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'vehicle_state_transition_allowed_roles_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_state_transition_allowed_roles_role_id_fkey'
            columns: ['role_id']
            isOneToOne: false
            referencedRelation: 'roles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_state_transition_allowed_roles_transition_id_fkey'
            columns: ['transition_id']
            isOneToOne: false
            referencedRelation: 'vehicle_state_transitions'
            referencedColumns: ['id']
          },
        ]
      }
      vehicle_state_transitions: {
        Row: {
          allowed_roles: Database['public']['Enums']['user_role'][] | null
          created_at: string
          created_by: string
          from_state_id: string
          id: string
          to_state_id: string
        }
        Insert: {
          allowed_roles?: Database['public']['Enums']['user_role'][] | null
          created_at?: string
          created_by: string
          from_state_id: string
          id?: string
          to_state_id: string
        }
        Update: {
          allowed_roles?: Database['public']['Enums']['user_role'][] | null
          created_at?: string
          created_by?: string
          from_state_id?: string
          id?: string
          to_state_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'vehicle_state_transitions_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_state_transitions_from_state_id_fkey'
            columns: ['from_state_id']
            isOneToOne: false
            referencedRelation: 'logistics_state_durations'
            referencedColumns: ['state_id']
          },
          {
            foreignKeyName: 'vehicle_state_transitions_from_state_id_fkey'
            columns: ['from_state_id']
            isOneToOne: false
            referencedRelation: 'vehicle_states'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_state_transitions_to_state_id_fkey'
            columns: ['to_state_id']
            isOneToOne: false
            referencedRelation: 'logistics_state_durations'
            referencedColumns: ['state_id']
          },
          {
            foreignKeyName: 'vehicle_state_transitions_to_state_id_fkey'
            columns: ['to_state_id']
            isOneToOne: false
            referencedRelation: 'vehicle_states'
            referencedColumns: ['id']
          },
        ]
      }
      vehicle_states: {
        Row: {
          allowed_roles: Database['public']['Enums']['user_role'][]
          allows_container_assignment: boolean
          allows_customs_declaration: boolean
          client_description: string | null
          client_label: string | null
          color: string
          counts_as_parts_arrival: boolean
          created_at: string
          created_by: string
          description: string | null
          icon: string | null
          id: string
          is_active: boolean
          is_client_visible: boolean
          is_final: boolean
          is_initial: boolean
          is_logistics_phase: boolean
          is_public_listing: boolean
          name: string
          sort_order: number
          stale_after_days: number | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          allowed_roles?: Database['public']['Enums']['user_role'][]
          allows_container_assignment?: boolean
          allows_customs_declaration?: boolean
          client_description?: string | null
          client_label?: string | null
          color?: string
          counts_as_parts_arrival?: boolean
          created_at?: string
          created_by: string
          description?: string | null
          icon?: string | null
          id?: string
          is_active?: boolean
          is_client_visible?: boolean
          is_final?: boolean
          is_initial?: boolean
          is_logistics_phase?: boolean
          is_public_listing?: boolean
          name: string
          sort_order?: number
          stale_after_days?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          allowed_roles?: Database['public']['Enums']['user_role'][]
          allows_container_assignment?: boolean
          allows_customs_declaration?: boolean
          client_description?: string | null
          client_label?: string | null
          color?: string
          counts_as_parts_arrival?: boolean
          created_at?: string
          created_by?: string
          description?: string | null
          icon?: string | null
          id?: string
          is_active?: boolean
          is_client_visible?: boolean
          is_final?: boolean
          is_initial?: boolean
          is_logistics_phase?: boolean
          is_public_listing?: boolean
          name?: string
          sort_order?: number
          stale_after_days?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'vehicle_states_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_states_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      vehicle_transport: {
        Row: {
          booking_reference: string | null
          carrier_company_id: string | null
          chile_arrived_at: string | null
          container_number: string | null
          created_at: string
          departed_at: string | null
          destination_port_id: string | null
          eta: string | null
          notes: string | null
          origin_port_id: string | null
          updated_at: string
          updated_by: string | null
          vehicle_id: string
          workshop_arrived_at: string | null
        }
        Insert: {
          booking_reference?: string | null
          carrier_company_id?: string | null
          chile_arrived_at?: string | null
          container_number?: string | null
          created_at?: string
          departed_at?: string | null
          destination_port_id?: string | null
          eta?: string | null
          notes?: string | null
          origin_port_id?: string | null
          updated_at?: string
          updated_by?: string | null
          vehicle_id: string
          workshop_arrived_at?: string | null
        }
        Update: {
          booking_reference?: string | null
          carrier_company_id?: string | null
          chile_arrived_at?: string | null
          container_number?: string | null
          created_at?: string
          departed_at?: string | null
          destination_port_id?: string | null
          eta?: string | null
          notes?: string | null
          origin_port_id?: string | null
          updated_at?: string
          updated_by?: string | null
          vehicle_id?: string
          workshop_arrived_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'vehicle_transport_carrier_company_id_fkey'
            columns: ['carrier_company_id']
            isOneToOne: false
            referencedRelation: 'contact_companies'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_transport_destination_port_id_fkey'
            columns: ['destination_port_id']
            isOneToOne: false
            referencedRelation: 'ports'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_transport_origin_port_id_fkey'
            columns: ['origin_port_id']
            isOneToOne: false
            referencedRelation: 'ports'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_transport_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_transport_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: true
            referencedRelation: 'logistics_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_transport_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: true
            referencedRelation: 'logistics_vehicles_scoped'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_transport_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: true
            referencedRelation: 'quote_picker_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_transport_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: true
            referencedRelation: 'vehicles'
            referencedColumns: ['id']
          },
        ]
      }
      vehicles: {
        Row: {
          auction_auto_state_id: string | null
          auction_date: string | null
          auction_end_at: string | null
          auction_end_utc: string | null
          auction_instant_utc: string | null
          auction_note: string | null
          auction_processed_at: string | null
          body_style: string | null
          brand: string | null
          buy_now_price: number | null
          color: string | null
          created_at: string
          created_by: string
          current_lead_id: string | null
          current_state_id: string | null
          cylinders: string | null
          deleted_at: string | null
          deleted_by: string | null
          drivetrain: string | null
          engine_type: string | null
          estimated_retail_value: number | null
          fuel_type: string | null
          has_key: boolean | null
          id: string
          image_url: string | null
          image_url_2: string | null
          image_url_3: string | null
          image_url_4: string | null
          image_url_5: string | null
          is_public: boolean
          last_scraped_at: string | null
          location: string | null
          lot: string
          mileage: number | null
          model: string | null
          name: string
          platform: Database['public']['Enums']['auction_platform'] | null
          port_id: string | null
          primary_damage: string | null
          public_highlight: boolean
          public_price_at: string | null
          public_price_blue: number | null
          public_price_from_usd: number | null
          public_price_note: string | null
          public_price_official: number | null
          public_price_to_usd: number | null
          public_price_usd: number | null
          public_price_version_id: string | null
          public_slug: string | null
          run_and_drive: boolean | null
          sale_flags: string[]
          sale_status: Database['public']['Enums']['sale_status']
          secondary_damage: string | null
          source_key: string | null
          source_url: string | null
          title_code: string | null
          transmission: Database['public']['Enums']['transmission_type'] | null
          trash_batch_id: string | null
          updated_at: string
          updated_by: string | null
          vehicle_type: string | null
          vin: string | null
          yard_time_zone: string | null
          year: number | null
        }
        Insert: {
          auction_auto_state_id?: string | null
          auction_date?: string | null
          auction_end_at?: string | null
          auction_end_utc?: string | null
          auction_instant_utc?: string | null
          auction_note?: string | null
          auction_processed_at?: string | null
          body_style?: string | null
          brand?: string | null
          buy_now_price?: number | null
          color?: string | null
          created_at?: string
          created_by: string
          current_lead_id?: string | null
          current_state_id?: string | null
          cylinders?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          drivetrain?: string | null
          engine_type?: string | null
          estimated_retail_value?: number | null
          fuel_type?: string | null
          has_key?: boolean | null
          id?: string
          image_url?: string | null
          image_url_2?: string | null
          image_url_3?: string | null
          image_url_4?: string | null
          image_url_5?: string | null
          is_public?: boolean
          last_scraped_at?: string | null
          location?: string | null
          lot: string
          mileage?: number | null
          model?: string | null
          name: string
          platform?: Database['public']['Enums']['auction_platform'] | null
          port_id?: string | null
          primary_damage?: string | null
          public_highlight?: boolean
          public_price_at?: string | null
          public_price_blue?: number | null
          public_price_from_usd?: number | null
          public_price_note?: string | null
          public_price_official?: number | null
          public_price_to_usd?: number | null
          public_price_usd?: number | null
          public_price_version_id?: string | null
          public_slug?: string | null
          run_and_drive?: boolean | null
          sale_flags?: string[]
          sale_status?: Database['public']['Enums']['sale_status']
          secondary_damage?: string | null
          source_key?: string | null
          source_url?: string | null
          title_code?: string | null
          transmission?: Database['public']['Enums']['transmission_type'] | null
          trash_batch_id?: string | null
          updated_at?: string
          updated_by?: string | null
          vehicle_type?: string | null
          vin?: string | null
          yard_time_zone?: string | null
          year?: number | null
        }
        Update: {
          auction_auto_state_id?: string | null
          auction_date?: string | null
          auction_end_at?: string | null
          auction_end_utc?: string | null
          auction_instant_utc?: string | null
          auction_note?: string | null
          auction_processed_at?: string | null
          body_style?: string | null
          brand?: string | null
          buy_now_price?: number | null
          color?: string | null
          created_at?: string
          created_by?: string
          current_lead_id?: string | null
          current_state_id?: string | null
          cylinders?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          drivetrain?: string | null
          engine_type?: string | null
          estimated_retail_value?: number | null
          fuel_type?: string | null
          has_key?: boolean | null
          id?: string
          image_url?: string | null
          image_url_2?: string | null
          image_url_3?: string | null
          image_url_4?: string | null
          image_url_5?: string | null
          is_public?: boolean
          last_scraped_at?: string | null
          location?: string | null
          lot?: string
          mileage?: number | null
          model?: string | null
          name?: string
          platform?: Database['public']['Enums']['auction_platform'] | null
          port_id?: string | null
          primary_damage?: string | null
          public_highlight?: boolean
          public_price_at?: string | null
          public_price_blue?: number | null
          public_price_from_usd?: number | null
          public_price_note?: string | null
          public_price_official?: number | null
          public_price_to_usd?: number | null
          public_price_usd?: number | null
          public_price_version_id?: string | null
          public_slug?: string | null
          run_and_drive?: boolean | null
          sale_flags?: string[]
          sale_status?: Database['public']['Enums']['sale_status']
          secondary_damage?: string | null
          source_key?: string | null
          source_url?: string | null
          title_code?: string | null
          transmission?: Database['public']['Enums']['transmission_type'] | null
          trash_batch_id?: string | null
          updated_at?: string
          updated_by?: string | null
          vehicle_type?: string | null
          vin?: string | null
          yard_time_zone?: string | null
          year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: 'vehicles_auction_auto_state_fk'
            columns: ['auction_auto_state_id']
            isOneToOne: false
            referencedRelation: 'logistics_state_durations'
            referencedColumns: ['state_id']
          },
          {
            foreignKeyName: 'vehicles_auction_auto_state_fk'
            columns: ['auction_auto_state_id']
            isOneToOne: false
            referencedRelation: 'vehicle_states'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicles_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicles_current_lead_fk'
            columns: ['current_lead_id']
            isOneToOne: false
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicles_current_lead_fk'
            columns: ['current_lead_id']
            isOneToOne: false
            referencedRelation: 'leads_safe'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicles_current_state_fk'
            columns: ['current_state_id']
            isOneToOne: false
            referencedRelation: 'logistics_state_durations'
            referencedColumns: ['state_id']
          },
          {
            foreignKeyName: 'vehicles_current_state_fk'
            columns: ['current_state_id']
            isOneToOne: false
            referencedRelation: 'vehicle_states'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicles_deleted_by_fkey'
            columns: ['deleted_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicles_port_id_fkey'
            columns: ['port_id']
            isOneToOne: false
            referencedRelation: 'ports'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicles_public_price_version_id_fkey'
            columns: ['public_price_version_id']
            isOneToOne: false
            referencedRelation: 'quote_formula_versions'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicles_trash_batch_id_fkey'
            columns: ['trash_batch_id']
            isOneToOne: false
            referencedRelation: 'trash_batches'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicles_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      visited_items: {
        Row: {
          entity_id: string
          kind: string
          user_id: string
          visited_at: string
        }
        Insert: {
          entity_id: string
          kind: string
          user_id: string
          visited_at?: string
        }
        Update: {
          entity_id?: string
          kind?: string
          user_id?: string
          visited_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'visited_items_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      web_advisor_queue: {
        Row: {
          advisor_id: string
          assigned_total: number
          contacted_total: number
          created_at: string
          expired_total: number
          is_available: boolean
          is_enabled: boolean
          last_assigned_at: string | null
          max_open_requests: number | null
          sort_order: number
          updated_at: string
        }
        Insert: {
          advisor_id: string
          assigned_total?: number
          contacted_total?: number
          created_at?: string
          expired_total?: number
          is_available?: boolean
          is_enabled?: boolean
          last_assigned_at?: string | null
          max_open_requests?: number | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          advisor_id?: string
          assigned_total?: number
          contacted_total?: number
          created_at?: string
          expired_total?: number
          is_available?: boolean
          is_enabled?: boolean
          last_assigned_at?: string | null
          max_open_requests?: number | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'web_advisor_queue_advisor_id_fkey'
            columns: ['advisor_id']
            isOneToOne: true
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      web_article_categories: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          label: string
          slug: string
          sort_order: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          label: string
          slug: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          label?: string
          slug?: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      web_articles: {
        Row: {
          author_id: string | null
          body_html: string
          category_id: string
          cover_url: string | null
          created_at: string
          created_by: string | null
          excerpt: string | null
          id: string
          is_published: boolean
          published_at: string | null
          reading_minutes: number | null
          seo_description: string | null
          seo_title: string | null
          slug: string
          sort_order: number
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          author_id?: string | null
          body_html: string
          category_id: string
          cover_url?: string | null
          created_at?: string
          created_by?: string | null
          excerpt?: string | null
          id?: string
          is_published?: boolean
          published_at?: string | null
          reading_minutes?: number | null
          seo_description?: string | null
          seo_title?: string | null
          slug: string
          sort_order?: number
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          author_id?: string | null
          body_html?: string
          category_id?: string
          cover_url?: string | null
          created_at?: string
          created_by?: string | null
          excerpt?: string | null
          id?: string
          is_published?: boolean
          published_at?: string | null
          reading_minutes?: number | null
          seo_description?: string | null
          seo_title?: string | null
          slug?: string
          sort_order?: number
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'web_articles_author_id_fkey'
            columns: ['author_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'web_articles_category_id_fkey'
            columns: ['category_id']
            isOneToOne: false
            referencedRelation: 'web_article_categories'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'web_articles_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'web_articles_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      web_contact_requests: {
        Row: {
          advisor_id: string | null
          assigned_at: string
          attempt: number
          catalog_vehicle_id: string | null
          contact_signal: string | null
          contacted_at: string | null
          contacted_by: string | null
          created_at: string
          expires_at: string | null
          id: string
          is_direct: boolean
          lead_id: string | null
          office_vehicle_id: string | null
          previous_request_id: string | null
          ref_code: string
          source: string
          source_path: string | null
          status: string
          utm: Json
          vehicle_id: string | null
          visitor_token: string
        }
        Insert: {
          advisor_id?: string | null
          assigned_at?: string
          attempt?: number
          catalog_vehicle_id?: string | null
          contact_signal?: string | null
          contacted_at?: string | null
          contacted_by?: string | null
          created_at?: string
          expires_at?: string | null
          id?: string
          is_direct?: boolean
          lead_id?: string | null
          office_vehicle_id?: string | null
          previous_request_id?: string | null
          ref_code: string
          source?: string
          source_path?: string | null
          status?: string
          utm?: Json
          vehicle_id?: string | null
          visitor_token: string
        }
        Update: {
          advisor_id?: string | null
          assigned_at?: string
          attempt?: number
          catalog_vehicle_id?: string | null
          contact_signal?: string | null
          contacted_at?: string | null
          contacted_by?: string | null
          created_at?: string
          expires_at?: string | null
          id?: string
          is_direct?: boolean
          lead_id?: string | null
          office_vehicle_id?: string | null
          previous_request_id?: string | null
          ref_code?: string
          source?: string
          source_path?: string | null
          status?: string
          utm?: Json
          vehicle_id?: string | null
          visitor_token?: string
        }
        Relationships: [
          {
            foreignKeyName: 'web_contact_requests_advisor_id_fkey'
            columns: ['advisor_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'web_contact_requests_catalog_vehicle_id_fkey'
            columns: ['catalog_vehicle_id']
            isOneToOne: false
            referencedRelation: 'catalog_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'web_contact_requests_contacted_by_fkey'
            columns: ['contacted_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'web_contact_requests_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'web_contact_requests_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads_safe'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'web_contact_requests_office_vehicle_id_fkey'
            columns: ['office_vehicle_id']
            isOneToOne: false
            referencedRelation: 'office_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'web_contact_requests_previous_request_id_fkey'
            columns: ['previous_request_id']
            isOneToOne: false
            referencedRelation: 'web_contact_requests'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'web_contact_requests_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'web_contact_requests_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles_scoped'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'web_contact_requests_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'quote_picker_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'web_contact_requests_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'vehicles'
            referencedColumns: ['id']
          },
        ]
      }
      web_events: {
        Row: {
          created_at: string
          event: string
          id: number
          origen: string | null
          path: string | null
          ref_id: string | null
          utm: Json
          visitor_token: string | null
        }
        Insert: {
          created_at?: string
          event: string
          id?: number
          origen?: string | null
          path?: string | null
          ref_id?: string | null
          utm?: Json
          visitor_token?: string | null
        }
        Update: {
          created_at?: string
          event?: string
          id?: number
          origen?: string | null
          path?: string | null
          ref_id?: string | null
          utm?: Json
          visitor_token?: string | null
        }
        Relationships: []
      }
      web_faqs: {
        Row: {
          answer: string
          category: string
          created_at: string
          id: string
          is_published: boolean
          question: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          answer: string
          category?: string
          created_at?: string
          id?: string
          is_published?: boolean
          question: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          answer?: string
          category?: string
          created_at?: string
          id?: string
          is_published?: boolean
          question?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      web_settings: {
        Row: {
          contact_ttl_minutes: number
          facebook_url: string | null
          id: number
          legal_business_name: string | null
          max_open_requests_default: number
          office_address: string | null
          office_city: string | null
          office_hours: string | null
          price_range_slack_china: number
          price_range_slack_office: number
          price_range_slack_usa: number
          queue_enabled: boolean
          show_china: boolean
          show_office: boolean
          show_price_ranges: boolean
          show_prices_bob: boolean
          show_usa: boolean
          site_name: string
          site_tagline: string | null
          sticky_days: number
          tax_id: string | null
          tiktok_url: string | null
          updated_at: string
          updated_by: string | null
          whatsapp_fallback: string | null
        }
        Insert: {
          contact_ttl_minutes?: number
          facebook_url?: string | null
          id?: number
          legal_business_name?: string | null
          max_open_requests_default?: number
          office_address?: string | null
          office_city?: string | null
          office_hours?: string | null
          price_range_slack_china?: number
          price_range_slack_office?: number
          price_range_slack_usa?: number
          queue_enabled?: boolean
          show_china?: boolean
          show_office?: boolean
          show_price_ranges?: boolean
          show_prices_bob?: boolean
          show_usa?: boolean
          site_name?: string
          site_tagline?: string | null
          sticky_days?: number
          tax_id?: string | null
          tiktok_url?: string | null
          updated_at?: string
          updated_by?: string | null
          whatsapp_fallback?: string | null
        }
        Update: {
          contact_ttl_minutes?: number
          facebook_url?: string | null
          id?: number
          legal_business_name?: string | null
          max_open_requests_default?: number
          office_address?: string | null
          office_city?: string | null
          office_hours?: string | null
          price_range_slack_china?: number
          price_range_slack_office?: number
          price_range_slack_usa?: number
          queue_enabled?: boolean
          show_china?: boolean
          show_office?: boolean
          show_price_ranges?: boolean
          show_prices_bob?: boolean
          show_usa?: boolean
          site_name?: string
          site_tagline?: string | null
          sticky_days?: number
          tax_id?: string | null
          tiktok_url?: string | null
          updated_at?: string
          updated_by?: string | null
          whatsapp_fallback?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'web_settings_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      web_testimonials: {
        Row: {
          city: string | null
          client_name: string
          consent_channel: string | null
          consent_given_at: string | null
          consent_given_by: string | null
          consent_scope_city: boolean
          consent_scope_photo: boolean
          consent_scope_vehicle: boolean
          consent_withdrawn_at: string | null
          created_at: string
          created_by: string | null
          id: string
          is_published: boolean
          lead_id: string | null
          photo_url: string | null
          quote: string
          sort_order: number
          updated_at: string
          vehicle_label: string | null
        }
        Insert: {
          city?: string | null
          client_name: string
          consent_channel?: string | null
          consent_given_at?: string | null
          consent_given_by?: string | null
          consent_scope_city?: boolean
          consent_scope_photo?: boolean
          consent_scope_vehicle?: boolean
          consent_withdrawn_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_published?: boolean
          lead_id?: string | null
          photo_url?: string | null
          quote: string
          sort_order?: number
          updated_at?: string
          vehicle_label?: string | null
        }
        Update: {
          city?: string | null
          client_name?: string
          consent_channel?: string | null
          consent_given_at?: string | null
          consent_given_by?: string | null
          consent_scope_city?: boolean
          consent_scope_photo?: boolean
          consent_scope_vehicle?: boolean
          consent_withdrawn_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_published?: boolean
          lead_id?: string | null
          photo_url?: string | null
          quote?: string
          sort_order?: number
          updated_at?: string
          vehicle_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'web_testimonials_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'web_testimonials_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'web_testimonials_lead_id_fkey'
            columns: ['lead_id']
            isOneToOne: false
            referencedRelation: 'leads_safe'
            referencedColumns: ['id']
          },
        ]
      }
    }
    Views: {
      chat_conversation_summaries: {
        Row: {
          counterpart_id: string | null
          counterpart_name: string | null
          created_at: string | null
          created_by: string | null
          id: string | null
          is_everyone: boolean | null
          kind: string | null
          last_activity_at: string | null
          last_message_body: string | null
          last_message_created_at: string | null
          last_message_id: string | null
          last_message_kind: string | null
          last_message_sender_id: string | null
          name: string | null
          unread_count: number | null
        }
        Relationships: [
          {
            foreignKeyName: 'chat_conversation_members_member_id_fkey'
            columns: ['counterpart_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'chat_conversations_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'chat_messages_sender_id_fkey'
            columns: ['last_message_sender_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      events_agenda: {
        Row: {
          created_at: string | null
          created_by: string | null
          deleted_at: string | null
          description: string | null
          ends_at: string | null
          id: string | null
          location: string | null
          starts_at: string | null
          status: Database['public']['Enums']['follow_up_status'] | null
          title: string | null
          updated_at: string | null
          updated_by: string | null
          visibility: Database['public']['Enums']['event_visibility'] | null
        }
        Insert: {
          created_at?: string | null
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          ends_at?: string | null
          id?: string | null
          location?: string | null
          starts_at?: string | null
          status?: Database['public']['Enums']['follow_up_status'] | null
          title?: string | null
          updated_at?: string | null
          updated_by?: string | null
          visibility?: Database['public']['Enums']['event_visibility'] | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          ends_at?: string | null
          id?: string | null
          location?: string | null
          starts_at?: string | null
          status?: Database['public']['Enums']['follow_up_status'] | null
          title?: string | null
          updated_at?: string | null
          updated_by?: string | null
          visibility?: Database['public']['Enums']['event_visibility'] | null
        }
        Relationships: [
          {
            foreignKeyName: 'events_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'events_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      leads_safe: {
        Row: {
          address: string | null
          age: number | null
          city: string | null
          country: string | null
          created_at: string | null
          created_by: string | null
          creator_seq: number | null
          full_name: string | null
          gender: string | null
          id: string | null
          is_favorite_by_me: boolean | null
          is_struck_by_me: boolean | null
          last_follow_up_at: string | null
          last_follow_up_summary: string | null
          last_follow_up_type:
            Database['public']['Enums']['follow_up_type'] | null
          notes: string | null
          origin: string | null
          origin_color: string | null
          origin_icon_name: string | null
          origin_label: string | null
          phone_visible: boolean | null
          primary_phone: string | null
          type: Database['public']['Enums']['lead_type'] | null
          updated_at: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'leads_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'leads_origin_fkey'
            columns: ['origin']
            isOneToOne: false
            referencedRelation: 'lead_origins'
            referencedColumns: ['key']
          },
        ]
      }
      logistics_state_durations: {
        Row: {
          avg_days: number | null
          closed_spans: number | null
          color: string | null
          is_active: boolean | null
          is_logistics_phase: boolean | null
          max_days: number | null
          median_days: number | null
          open_spans: number | null
          p90_days: number | null
          sort_order: number | null
          stale_after_days: number | null
          state_id: string | null
          state_name: string | null
        }
        Relationships: []
      }
      logistics_state_spans: {
        Row: {
          duration_days: number | null
          entered_at: string | null
          exited_at: string | null
          is_open: boolean | null
          state_id: string | null
          vehicle_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'vehicle_state_history_to_state_id_fkey'
            columns: ['state_id']
            isOneToOne: false
            referencedRelation: 'logistics_state_durations'
            referencedColumns: ['state_id']
          },
          {
            foreignKeyName: 'vehicle_state_history_to_state_id_fkey'
            columns: ['state_id']
            isOneToOne: false
            referencedRelation: 'vehicle_states'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_state_history_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_state_history_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'logistics_vehicles_scoped'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_state_history_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'quote_picker_vehicles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicle_state_history_vehicle_id_fkey'
            columns: ['vehicle_id']
            isOneToOne: false
            referencedRelation: 'vehicles'
            referencedColumns: ['id']
          },
        ]
      }
      logistics_vehicles: {
        Row: {
          active_declaration_aforo: string | null
          active_declaration_id: string | null
          created_at: string | null
          created_by: string | null
          current_lead_id: string | null
          current_state_id: string | null
          deleted_at: string | null
          id: string | null
          lot: string | null
          name: string | null
          pending_docs_count: number | null
          shipment_reference: string | null
          state_entered_at: string | null
          state_is_active: boolean | null
          state_sort_order: number | null
          vin: string | null
          year: number | null
        }
        Relationships: [
          {
            foreignKeyName: 'customs_declaration_vehicles_declaration_id_fkey'
            columns: ['active_declaration_id']
            isOneToOne: false
            referencedRelation: 'customs_declarations'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicles_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicles_current_lead_fk'
            columns: ['current_lead_id']
            isOneToOne: false
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicles_current_lead_fk'
            columns: ['current_lead_id']
            isOneToOne: false
            referencedRelation: 'leads_safe'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicles_current_state_fk'
            columns: ['current_state_id']
            isOneToOne: false
            referencedRelation: 'logistics_state_durations'
            referencedColumns: ['state_id']
          },
          {
            foreignKeyName: 'vehicles_current_state_fk'
            columns: ['current_state_id']
            isOneToOne: false
            referencedRelation: 'vehicle_states'
            referencedColumns: ['id']
          },
        ]
      }
      logistics_vehicles_scoped: {
        Row: {
          active_declaration_aforo: string | null
          active_declaration_id: string | null
          created_at: string | null
          created_by: string | null
          current_lead_id: string | null
          current_state_id: string | null
          deleted_at: string | null
          id: string | null
          lot: string | null
          name: string | null
          pending_docs_count: number | null
          shipment_reference: string | null
          state_entered_at: string | null
          state_is_active: boolean | null
          state_sort_order: number | null
          vin: string | null
          year: number | null
        }
        Relationships: [
          {
            foreignKeyName: 'customs_declaration_vehicles_declaration_id_fkey'
            columns: ['active_declaration_id']
            isOneToOne: false
            referencedRelation: 'customs_declarations'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicles_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicles_current_lead_fk'
            columns: ['current_lead_id']
            isOneToOne: false
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicles_current_lead_fk'
            columns: ['current_lead_id']
            isOneToOne: false
            referencedRelation: 'leads_safe'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicles_current_state_fk'
            columns: ['current_state_id']
            isOneToOne: false
            referencedRelation: 'logistics_state_durations'
            referencedColumns: ['state_id']
          },
          {
            foreignKeyName: 'vehicles_current_state_fk'
            columns: ['current_state_id']
            isOneToOne: false
            referencedRelation: 'vehicle_states'
            referencedColumns: ['id']
          },
        ]
      }
      part_item_transport: {
        Row: {
          carrier_company_id: string | null
          container_number: string | null
          current_state_id: string | null
          departed_at: string | null
          destination_port_id: string | null
          eta: string | null
          item_id: string | null
          origin_port_id: string | null
          project_id: string | null
          source: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'part_items_current_state_id_fkey'
            columns: ['current_state_id']
            isOneToOne: false
            referencedRelation: 'part_states'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'part_items_project_id_fkey'
            columns: ['project_id']
            isOneToOne: false
            referencedRelation: 'part_projects'
            referencedColumns: ['id']
          },
        ]
      }
      quote_picker_vehicles: {
        Row: {
          auction_date: string | null
          auction_end_at: string | null
          auction_end_utc: string | null
          auction_instant_utc: string | null
          auction_sort_at: string | null
          buy_now_price: number | null
          color: string | null
          created_at: string | null
          current_lead_id: string | null
          current_state_id: string | null
          deleted_at: string | null
          estimated_retail_value: number | null
          id: string | null
          image_url: string | null
          last_quoted_at: string | null
          location: string | null
          lot: string | null
          mileage: number | null
          name: string | null
          port_id: string | null
          sale_flags: string[] | null
          sale_status: Database['public']['Enums']['sale_status'] | null
          search_text: string | null
          updated_at: string | null
          vin: string | null
          yard_time_zone: string | null
          year: number | null
        }
        Relationships: [
          {
            foreignKeyName: 'vehicles_current_lead_fk'
            columns: ['current_lead_id']
            isOneToOne: false
            referencedRelation: 'leads'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicles_current_lead_fk'
            columns: ['current_lead_id']
            isOneToOne: false
            referencedRelation: 'leads_safe'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicles_current_state_fk'
            columns: ['current_state_id']
            isOneToOne: false
            referencedRelation: 'logistics_state_durations'
            referencedColumns: ['state_id']
          },
          {
            foreignKeyName: 'vehicles_current_state_fk'
            columns: ['current_state_id']
            isOneToOne: false
            referencedRelation: 'vehicle_states'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vehicles_port_id_fkey'
            columns: ['port_id']
            isOneToOne: false
            referencedRelation: 'ports'
            referencedColumns: ['id']
          },
        ]
      }
      web_funnel_diario: {
        Row: {
          clics_contacto: number | null
          dia: string | null
          fichas_vistas: number | null
          guias_leidas: number | null
          visitantes: number | null
          visitas: number | null
        }
        Relationships: []
      }
      web_queue_status: {
        Row: {
          abiertas: number | null
          advisor_id: string | null
          assigned_total: number | null
          avatar_url: string | null
          contacted_total: number | null
          cupo: number | null
          expired_total: number | null
          full_name: string | null
          is_available: boolean | null
          is_enabled: boolean | null
          is_public_profile: boolean | null
          last_assigned_at: string | null
          tasa_contacto_pct: number | null
          tiene_whatsapp_publico: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: 'web_advisor_queue_advisor_id_fkey'
            columns: ['advisor_id']
            isOneToOne: true
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
    }
    Functions: {
      _accept_team_invitation: {
        Args: { p_email: string; p_meta: Json; p_user_id: string }
        Returns: undefined
      }
      _app_bob_per_usd: { Args: never; Returns: number }
      _china_quote_units_blocker: {
        Args: {
          p_import_source: string
          p_kind: string
          p_office_vehicle_id: string
          p_status: string
        }
        Returns: string
      }
      _china_unit_doc_matching_count: {
        Args: {
          p_allowed_mime_types: string[]
          p_document_type_id: string
          p_unit_id: string
        }
        Returns: number
      }
      _china_unit_doc_requirement_counts: {
        Args: { p_state_id: string; p_unit_id: string }
        Returns: {
          allowed_mime_types: string[]
          doc_name: string
          max_files: number
          min_files: number
          n_matching: number
          requirement_id: string
        }[]
      }
      _china_unit_field_is_set: {
        Args: { p_field_key: string; p_unit_id: string }
        Returns: boolean
      }
      _china_unit_out_of_rule_missing: {
        Args: { p_unit_id: string }
        Returns: {
          missing_docs: string[]
          missing_fields: string[]
        }[]
      }
      _china_unit_parts_wait_facts: {
        Args: { p_part_state_id: string; p_unit_id: string }
        Returns: {
          applies: boolean
          arrived: number
          ended: number
          pending: number
          total: number
        }[]
      }
      _china_unit_phase_keep_check: {
        Args: { p_before: string; p_unit_id: string }
        Returns: undefined
      }
      _china_unit_phase_kept: { Args: { p_unit_id: string }; Returns: Json }
      _china_unit_reached_state: {
        Args: { p_state_id: string; p_unit_id: string }
        Returns: {
          ended_in: string
          reached_on: string
          status: string
        }[]
      }
      _china_unit_requirement_unmet: {
        Args: {
          p_allowed_mime_types: string[]
          p_document_type_id: string
          p_field_key: string
          p_kind: string
          p_max_files: number
          p_min_files: number
          p_unit_id: string
        }
        Returns: string
      }
      _china_unit_state_requirement_fields: {
        Args: never
        Returns: {
          field_key: string
          label: string
        }[]
      }
      _container_window_message: {
        Args: {
          p_actions: string[]
          p_pron: string
          p_state: string
          p_subject: string
        }
        Returns: string
      }
      _container_window_verb: {
        Args: { p_new: string; p_old: string }
        Returns: string
      }
      _customs_keep_check: { Args: { p_before: Json }; Returns: undefined }
      _customs_keep_snapshot: { Args: never; Returns: Json }
      _customs_tax_category_id: { Args: never; Returns: string }
      _customs_window_assert: {
        Args: { p_action: string; p_vehicle_id: string }
        Returns: undefined
      }
      _customs_window_message: {
        Args: { p_action: string; p_state: string; p_subject: string }
        Returns: string
      }
      _doc_requirement_shortfall: {
        Args: {
          p_allowed_mime_types: string[]
          p_doc_name: string
          p_max_files: number
          p_min_files: number
          p_n_matching: number
        }
        Returns: string
      }
      _document_renewal_recipient_ok: {
        Args: { p_user_id: string; p_vehicle_id: string }
        Returns: boolean
      }
      _flow_rule_default: {
        Args: { p_flow: string; p_rule: string }
        Returns: boolean
      }
      _flow_supports: {
        Args: { p_flow: string; p_rule: string }
        Returns: boolean
      }
      _log_parts_wait_lift: {
        Args: {
          p_cause: string
          p_extra: Json
          p_item_id: string
          p_project_id: string
        }
        Returns: undefined
      }
      _part_item_doc_matching_count: {
        Args: {
          p_allowed_mime_types: string[]
          p_document_type_id: string
          p_item_id: string
        }
        Returns: number
      }
      _part_item_doc_requirement_counts: {
        Args: { p_item_id: string; p_state_id: string }
        Returns: {
          allowed_mime_types: string[]
          doc_name: string
          max_files: number
          min_files: number
          n_matching: number
          requirement_id: string
        }[]
      }
      _part_item_field_is_set: {
        Args: { p_field_key: string; p_item_id: string }
        Returns: boolean
      }
      _part_item_out_of_rule_missing: {
        Args: { p_item_id: string }
        Returns: {
          missing_docs: string[]
          missing_fields: string[]
        }[]
      }
      _part_item_phase_keep_check: {
        Args: { p_before: string; p_item_id: string }
        Returns: undefined
      }
      _part_item_phase_kept: { Args: { p_item_id: string }; Returns: Json }
      _part_item_reached_state: {
        Args: { p_item_id: string; p_state_id: string }
        Returns: {
          ended_in: string
          reached_on: string
          status: string
        }[]
      }
      _part_item_requirement_unmet: {
        Args: {
          p_allowed_mime_types: string[]
          p_document_type_id: string
          p_field_key: string
          p_item_id: string
          p_kind: string
          p_max_files: number
          p_min_files: number
        }
        Returns: string
      }
      _part_project_container: {
        Args: { p_project_id: string }
        Returns: string
      }
      _part_state_requirement_fields: {
        Args: never
        Returns: {
          field_key: string
          label: string
        }[]
      }
      _parts_catalog_meta: {
        Args: { p_catalog: string }
        Returns: Record<string, unknown>
      }
      _parts_catalog_reference_sql: { Args: { p_tbl: string }; Returns: string }
      _parts_wait_label: {
        Args: {
          p_arrived: number
          p_ended: number
          p_state_name: string
          p_total: number
        }
        Returns: string
      }
      _parts_wait_lift_rows: {
        Args: { p_item_id: string; p_project_id: string }
        Returns: {
          arrived: number
          ended: number
          entity_id: string
          entity_kind: string
          entity_label: string
          pending: number
          state_id: string
          state_name: string
          total: number
          wait_state_id: string
          wait_state_name: string
        }[]
      }
      _phase_keep_lost: {
        Args: { p_after: Json; p_before: string }
        Returns: string[]
      }
      _phase_keep_merge: {
        Args: { p_now: Json; p_pending: string }
        Returns: string
      }
      _phase_keep_message: {
        Args: {
          p_docs: string[]
          p_entity: string
          p_fields: string[]
          p_kind: string
          p_phase: string
        }
        Returns: string
      }
      _project_china_wait: {
        Args: { p_china_state_id: string; p_project_id: string }
        Returns: {
          ended_in: string
          status: string
        }[]
      }
      _project_vehicle_wait: {
        Args: { p_project_id: string; p_vehicle_state_id: string }
        Returns: {
          ended_in: string
          status: string
        }[]
      }
      _trash_preview: { Args: { p_roots: Json }; Returns: Json }
      _trash_purge_one: {
        Args: { p_actor?: string; p_batch_id: string }
        Returns: Json
      }
      _trash_traveling_quote_ids: {
        Args: { p_roots: Json }
        Returns: {
          quote_id: string
        }[]
      }
      _user_can_access_vehicle_logistics: {
        Args: { p_user_id: string; p_vehicle_id: string }
        Returns: boolean
      }
      _user_has_permission: {
        Args: { p_key: string; p_user_id: string }
        Returns: boolean
      }
      _vehicle_bodywork_amounts_visible: {
        Args: { p_vehicle_id: string }
        Returns: boolean
      }
      _vehicle_bodywork_fact: {
        Args: {
          p_field_key: string
          p_threshold?: number
          p_vehicle_id: string
        }
        Returns: boolean
      }
      _vehicle_bodywork_truth: {
        Args: { p_vehicle_id: string }
        Returns: {
          bob_per_usd: number
          budget_amount: number
          budget_currency: string
          converted_count: number
          converted_source_amount: number
          paid_amount: number
          paid_pct: number
          payer_lead_ids: string[]
          unconverted_count: number
          unconverted_source_amount: number
        }[]
      }
      _vehicle_customs_fact: {
        Args: { p_key: string; p_vehicle_id: string }
        Returns: boolean
      }
      _vehicle_customs_truth: {
        Args: { p_key: string; p_vehicle_id: string }
        Returns: boolean
      }
      _vehicle_doc_matching_count: {
        Args: {
          p_allowed_mime_types: string[]
          p_document_type_id: string
          p_vehicle_id: string
        }
        Returns: number
      }
      _vehicle_doc_requirement_counts: {
        Args: { p_state_id: string; p_vehicle_id: string }
        Returns: {
          allowed_mime_types: string[]
          doc_name: string
          max_files: number
          min_files: number
          n_matching: number
          requirement_id: string
        }[]
      }
      _vehicle_field_is_set: {
        Args: {
          p_field_key: string
          p_threshold?: number
          p_vehicle_id: string
        }
        Returns: boolean
      }
      _vehicle_out_of_rule_missing: {
        Args: { p_vehicle_id: string }
        Returns: {
          missing_docs: string[]
          missing_fields: string[]
        }[]
      }
      _vehicle_parts_wait: {
        Args: { p_part_state_id: string; p_vehicle_id: string }
        Returns: {
          applies: boolean
          arrived: number
          ended: number
          pending: number
          total: number
        }[]
      }
      _vehicle_parts_wait_facts: {
        Args: { p_part_state_id: string; p_vehicle_id: string }
        Returns: {
          applies: boolean
          arrived: number
          ended: number
          pending: number
          total: number
        }[]
      }
      _vehicle_phase_keep_check: {
        Args: { p_before: string; p_vehicle_id: string }
        Returns: undefined
      }
      _vehicle_phase_kept: { Args: { p_vehicle_id: string }; Returns: Json }
      _vehicle_reached_state: {
        Args: { p_state_id: string; p_vehicle_id: string }
        Returns: {
          ended_in: string
          reached_on: string
          status: string
        }[]
      }
      _vehicle_requirement_unmet: {
        Args: {
          p_allowed_mime_types: string[]
          p_document_type_id: string
          p_field_key: string
          p_kind: string
          p_max_files: number
          p_min_files: number
          p_threshold_pct?: number
          p_vehicle_id: string
        }
        Returns: string
      }
      _vehicle_state_requirement_fields: {
        Args: never
        Returns: {
          field_key: string
          label: string
        }[]
      }
      _vehicle_state_requirement_threshold_fields: {
        Args: never
        Returns: {
          field_key: string
        }[]
      }
      _vehicle_trash_wait_lift_rows: {
        Args: { p_vehicle_id: string }
        Returns: {
          items: number
          state_name: string
          wait_state_name: string
        }[]
      }
      _vehicle_wait_label: {
        Args: { p_ended_in: string; p_state_name: string; p_status: string }
        Returns: string
      }
      accept_part_quote: {
        Args: { p_quote_id: string; p_state_id?: string }
        Returns: Json
      }
      acquire_inactive_lead: { Args: { p_lead_id: string }; Returns: undefined }
      add_china_unit_state_requirement: {
        Args: {
          p_allowed_mime_types?: string[]
          p_document_type_id?: string
          p_field_key?: string
          p_is_blocking?: boolean
          p_kind?: string
          p_max_files?: number
          p_min_files?: number
          p_notes?: string
          p_state_id: string
          p_threshold_pct?: number
        }
        Returns: string
      }
      add_china_unit_state_transition: {
        Args: { p_from_state_id: string; p_to_state_id: string }
        Returns: string
      }
      add_china_unit_state_wait: {
        Args: {
          p_is_blocking?: boolean
          p_notes?: string
          p_state_id: string
          p_wait_state_id: string
        }
        Returns: string
      }
      add_part_state_requirement: {
        Args: {
          p_allowed_mime_types?: string[]
          p_document_type_id?: string
          p_field_key?: string
          p_is_blocking?: boolean
          p_kind?: string
          p_max_files?: number
          p_min_files?: number
          p_notes?: string
          p_state_id: string
          p_threshold_pct?: number
        }
        Returns: string
      }
      add_part_state_transition: {
        Args: { p_from_state_id: string; p_to_state_id: string }
        Returns: string
      }
      add_part_state_wait: {
        Args: {
          p_is_blocking?: boolean
          p_notes?: string
          p_state_id: string
          p_wait_state_id: string
        }
        Returns: string
      }
      add_state_requirement: {
        Args: {
          p_allowed_mime_types?: string[]
          p_document_type_id?: string
          p_field_key?: string
          p_is_blocking?: boolean
          p_kind?: string
          p_max_files?: number
          p_min_files?: number
          p_notes?: string
          p_state_id: string
          p_threshold_pct?: number
        }
        Returns: string
      }
      add_vehicle_state_transition: {
        Args: { p_from_state_id: string; p_to_state_id: string }
        Returns: string
      }
      add_vehicle_state_wait: {
        Args: {
          p_is_blocking?: boolean
          p_notes?: string
          p_state_id: string
          p_wait_state_id: string
        }
        Returns: string
      }
      apply_vehicle_public_price: {
        Args: {
          p_blue?: number
          p_from?: number
          p_id: string
          p_official?: number
          p_origin: string
          p_to?: number
          p_version_id?: string
        }
        Returns: undefined
      }
      apply_vehicle_public_prices: {
        Args: { p_origin: string; p_rows: Json }
        Returns: number
      }
      assert_authenticated: { Args: never; Returns: undefined }
      assert_not_blocked: { Args: never; Returns: undefined }
      caller_is_blocked: { Args: never; Returns: boolean }
      can_access_contact_company: {
        Args: { p_company_id: string }
        Returns: boolean
      }
      can_access_contact_person: {
        Args: { p_person_id: string }
        Returns: boolean
      }
      can_access_event: { Args: { p_event_id: string }; Returns: boolean }
      can_access_lead: { Args: { p_lead_id: string }; Returns: boolean }
      can_access_task: { Args: { p_task_id: string }; Returns: boolean }
      can_access_vehicle_logistics: {
        Args: { p_vehicle_id: string }
        Returns: boolean
      }
      can_see_event_directly: { Args: { p_event_id: string }; Returns: boolean }
      can_see_lead_directly: { Args: { p_lead_id: string }; Returns: boolean }
      can_see_quote_directly: { Args: { p_quote_id: string }; Returns: boolean }
      can_see_task_directly: { Args: { p_task_id: string }; Returns: boolean }
      can_see_vehicle_directly: {
        Args: { p_vehicle_id: string }
        Returns: boolean
      }
      can_write_lead: { Args: { p_lead_id: string }; Returns: boolean }
      catalog_body_style_label: {
        Args: { p_value: Database['public']['Enums']['catalog_body_style'] }
        Returns: string
      }
      catalog_drivetrain_label: {
        Args: { p_value: Database['public']['Enums']['catalog_drivetrain'] }
        Returns: string
      }
      change_china_unit_state: {
        Args: {
          p_expected_state_id?: string
          p_note?: string
          p_to_state_id: string
          p_unit_id: string
        }
        Returns: undefined
      }
      change_china_units_state: {
        Args: {
          p_expected_state_ids?: string[]
          p_note?: string
          p_to_state_id: string
          p_unit_ids: string[]
        }
        Returns: {
          error_code: string
          ok: boolean
          reason: string
          unit_id: string
        }[]
      }
      change_opportunity_stage: {
        Args: {
          p_note?: string
          p_opportunity_id: string
          p_to_stage_id: string
        }
        Returns: undefined
      }
      change_part_item_state: {
        Args: {
          p_expected_state_id?: string
          p_item_id: string
          p_note?: string
          p_to_state_id: string
        }
        Returns: undefined
      }
      change_part_items_state: {
        Args: {
          p_expected_state_ids?: string[]
          p_item_ids: string[]
          p_note?: string
          p_to_state_id: string
        }
        Returns: {
          error_code: string
          item_id: string
          ok: boolean
          reason: string
        }[]
      }
      change_vehicle_state: {
        Args: { p_note?: string; p_to_state_id: string; p_vehicle_id: string }
        Returns: undefined
      }
      chat_unread_total: { Args: never; Returns: number }
      check_lead_phone: { Args: { p_phone: string }; Returns: Json }
      china_contact_names: {
        Args: { p_ids: string[] }
        Returns: {
          id: string
          name: string
        }[]
      }
      china_container_groups: {
        Args: {
          p_limit: number
          p_offset: number
          p_pattern: string
          p_state_ids: string[]
        }
        Returns: {
          container: string
          editable_count: number
          first_departed: string
          first_eta: string
          last_departed: string
          last_eta: string
          last_updated_at: string
          numbers: string[]
          part_count: number
          total_count: number
          unit_count: number
        }[]
      }
      china_flow_counts: {
        Args: never
        Returns: {
          history_count: number
          state_id: string
          unit_count: number
        }[]
      }
      china_unit_out_of_rule: {
        Args: { p_limit?: number; p_state_id?: string; p_unit_ids?: string[] }
        Returns: {
          missing_docs: string[]
          missing_fields: string[]
          model_label: string
          state_id: string
          total: number
          unit_id: string
          vin: string
        }[]
      }
      china_unit_requirement_impact: {
        Args: {
          p_allowed_mime_types?: string[]
          p_document_type_id?: string
          p_field_key?: string
          p_kind: string
          p_max_files?: number
          p_min_files?: number
          p_state_id: string
        }
        Returns: {
          checked: number
          unmet: number
        }[]
      }
      china_unit_wait_status: {
        Args: { p_unit_ids: string[] }
        Returns: {
          applies: boolean
          arrived: number
          closed_at: string
          closed_by_name: string
          ended: number
          event_at: string
          event_by_name: string
          is_blocking: boolean
          label: string
          pending: number
          reached: string
          reason: string
          requirement_id: string
          state_id: string
          state_name: string
          stock_count: number
          total: number
          unit_id: string
          wait_state_id: string
          wait_state_name: string
        }[]
      }
      china_unit_waits: {
        Args: { p_unit_ids: string[] }
        Returns: {
          arrived: number
          ended: number
          is_blocking: boolean
          label: string
          pending: number
          requirement_id: string
          state_id: string
          total: number
          unit_id: string
          wait_state_id: string
          wait_state_name: string
        }[]
      }
      claim_lead_by_phone: { Args: { p_phone: string }; Returns: undefined }
      confirm_reservation: {
        Args: { p_create_payment?: boolean; p_reservation_id: string }
        Returns: undefined
      }
      confirm_web_contact: { Args: { p_ref_code: string }; Returns: string }
      convert_quote_to_sale: {
        Args: { p_quote_id: string }
        Returns: undefined
      }
      create_chat_conversation: {
        Args: {
          p_is_everyone?: boolean
          p_kind: string
          p_member_ids: string[]
          p_name: string
        }
        Returns: string
      }
      create_chat_event: {
        Args: {
          p_conversation_id: string
          p_description: string
          p_ends_at: string
          p_location: string
          p_selected_member_ids: string[]
          p_starts_at: string
          p_title: string
        }
        Returns: string
      }
      create_chat_task: {
        Args: {
          p_assignee_id?: string
          p_conversation_id: string
          p_description: string
          p_due_at: string
          p_title: string
        }
        Returns: string
      }
      create_china_document_type: {
        Args: { p_description?: string; p_name: string }
        Returns: string
      }
      create_china_unit_state: {
        Args: {
          p_color?: string
          p_description?: string
          p_is_final?: boolean
          p_is_initial?: boolean
          p_name: string
          p_sort_order?: number
        }
        Returns: string
      }
      create_china_units_from_quote: {
        Args: {
          p_client_name?: string
          p_count: number
          p_quote_id: string
          p_state_id?: string
        }
        Returns: string[]
      }
      create_customs_declaration_with_vehicle: {
        Args: {
          p_accepted_at?: string
          p_aforo_channel?: string
          p_broker_company_id?: string
          p_customs_warehouse?: string
          p_dui_number?: string
          p_notes?: string
          p_tax_due_date?: string
          p_vehicle_id: string
        }
        Returns: string
      }
      create_document_type: {
        Args: { p_description?: string; p_name: string }
        Returns: string
      }
      create_lead: {
        Args: {
          p_address?: string
          p_age?: number
          p_city?: string
          p_country?: string
          p_full_name: string
          p_gender?: string
          p_notes?: string
          p_origin?: string
          p_primary_phone: string
          p_type?: Database['public']['Enums']['lead_type']
        }
        Returns: Json
      }
      create_opportunity: {
        Args: {
          p_lead_id: string
          p_notes?: string
          p_pipeline_id?: string
          p_title?: string
          p_vehicle_id?: string
        }
        Returns: string
      }
      create_part_quote: {
        Args: { p_currency?: string; p_notes?: string; p_project_id: string }
        Returns: string
      }
      create_part_state: {
        Args: {
          p_color?: string
          p_description?: string
          p_is_final?: boolean
          p_is_initial?: boolean
          p_name: string
          p_sort_order?: number
        }
        Returns: string
      }
      create_parts_catalog_entry: {
        Args: { p_catalog: string; p_description?: string; p_name: string }
        Returns: string
      }
      create_reservation: {
        Args: {
          p_deposit_bob?: number
          p_deposit_usd?: number
          p_lead_id: string
          p_method?: Database['public']['Enums']['payment_method']
          p_notes?: string
          p_reference?: string
          p_vehicle_id: string
        }
        Returns: string
      }
      create_vehicle_state: {
        Args: {
          p_color?: string
          p_description?: string
          p_is_final?: boolean
          p_is_initial?: boolean
          p_name: string
          p_sort_order?: number
        }
        Returns: string
      }
      customs_declaration_in_full_scope: {
        Args: { p_declaration_id: string }
        Returns: boolean
      }
      customs_declaration_list: {
        Args: {
          p_aforo?: string
          p_include_finished?: boolean
          p_limit?: number
          p_q?: string
        }
        Returns: {
          accepted_at: string
          aforo_channel: string
          broker_name: string
          customs_warehouse: string
          dui_number: string
          finished_count: number
          id: string
          list_group: string
          tax_due_date: string
          total_count: number
        }[]
      }
      dealer_filter_facets: {
        Args: never
        Returns: {
          brands: string[]
          colors: string[]
          dealers: string[]
          locations: string[]
          models: string[]
        }[]
      }
      delete_chat_message: {
        Args: { p_message_id: string }
        Returns: undefined
      }
      delete_china_document_type: { Args: { p_id: string }; Returns: undefined }
      delete_china_unit: { Args: { p_id: string }; Returns: undefined }
      delete_china_unit_document: {
        Args: { p_document_id: string }
        Returns: undefined
      }
      delete_china_unit_state: { Args: { p_id: string }; Returns: undefined }
      delete_document_type: { Args: { p_id: string }; Returns: undefined }
      delete_event: { Args: { p_event_id: string }; Returns: undefined }
      delete_part_item: { Args: { p_id: string }; Returns: undefined }
      delete_part_item_document: {
        Args: { p_document_id: string }
        Returns: undefined
      }
      delete_part_project: { Args: { p_id: string }; Returns: undefined }
      delete_part_state: { Args: { p_id: string }; Returns: undefined }
      delete_parts_catalog_entry: {
        Args: { p_catalog: string; p_id: string }
        Returns: undefined
      }
      delete_quote: { Args: { p_quote_id: string }; Returns: undefined }
      delete_quote_comment: {
        Args: { p_comment_id: string }
        Returns: undefined
      }
      delete_task: { Args: { p_task_id: string }; Returns: undefined }
      delete_vehicle: { Args: { p_vehicle_id: string }; Returns: Json }
      delete_vehicle_document: {
        Args: { p_document_id: string }
        Returns: undefined
      }
      delete_vehicle_expense: {
        Args: { p_expense_id: string; p_vehicle_id: string }
        Returns: undefined
      }
      delete_vehicle_state: { Args: { p_id: string }; Returns: undefined }
      f_unaccent: { Args: { '': string }; Returns: string }
      flow_rule_enabled: {
        Args: { p_flow: string; p_rule: string }
        Returns: boolean
      }
      flow_stale_threshold: {
        Args: { p_flow: string; p_own: number }
        Returns: number
      }
      flow_transport_carrier_candidates: {
        Args: { p_flow: string }
        Returns: Json
      }
      flow_transport_options: { Args: { p_flow: string }; Returns: Json }
      get_analytics: { Args: { p_from?: string; p_to?: string }; Returns: Json }
      get_china_document_type_reference_counts: {
        Args: never
        Returns: {
          entry_id: string
          reference_count: number
        }[]
      }
      get_document_type_reference_counts: {
        Args: never
        Returns: {
          document_type_id: string
          reference_count: number
        }[]
      }
      get_lead_phone: { Args: { p_lead_id: string }; Returns: string }
      get_lead_phones: { Args: { p_lead_id: string }; Returns: Json }
      get_my_role: {
        Args: never
        Returns: Database['public']['Enums']['user_role']
      }
      get_owner_id: { Args: never; Returns: string }
      get_parts_catalog_reference_counts: {
        Args: { p_catalog: string }
        Returns: {
          entry_id: string
          reference_count: number
        }[]
      }
      get_vehicle_estimate: { Args: { p_vehicle_id: string }; Returns: Json }
      get_vehicle_margin: { Args: { p_vehicle_id: string }; Returns: Json }
      grant_lead_portal_access: {
        Args: { p_lead_id: string; p_password: string }
        Returns: string
      }
      has_permission: { Args: { p_key: string }; Returns: boolean }
      is_chat_conversation_creator: {
        Args: { p_conversation_id: string }
        Returns: boolean
      }
      is_chat_member: { Args: { p_conversation_id: string }; Returns: boolean }
      is_event_creator: { Args: { p_event_id: string }; Returns: boolean }
      is_event_recipient: { Args: { p_event_id: string }; Returns: boolean }
      is_lead_dormant: { Args: { p_lead_id: string }; Returns: boolean }
      is_lead_owner: { Args: { p_lead_id: string }; Returns: boolean }
      is_standalone_task: { Args: { p_task_id: string }; Returns: boolean }
      link_vehicle_to_lead: {
        Args: { p_lead_id: string; p_notes?: string; p_vehicle_id: string }
        Returns: undefined
      }
      link_web_contact_to_lead: {
        Args: { p_lead_id: string; p_ref_code: string }
        Returns: string
      }
      logistics_admin_operations_facts: {
        Args: { p_scan_limit?: number }
        Returns: {
          approved_document_type_ids: string[]
          created_at: string
          current_state_id: string
          lot: string
          name: string
          pending_docs_count: number
          state_entered_at: string
          total_in_phase: number
          vehicle_id: string
        }[]
      }
      logistics_chain_scope: {
        Args: {
          p_aforo?: string[]
          p_declaration_id?: string
          p_min_days?: number
          p_pending_docs_only?: boolean
          p_q?: string
          p_scoped?: boolean
          p_shipment_id?: string
          p_state_ids?: string[]
        }
        Returns: {
          vehicle_id: string
          vehicle_state_id: string
        }[]
      }
      logistics_chain_summary: {
        Args: {
          p_aforo?: string[]
          p_declaration_id?: string
          p_min_days?: number
          p_pending_docs_only?: boolean
          p_q?: string
          p_scoped?: boolean
          p_shipment_id?: string
          p_state_ids?: string[]
        }
        Returns: {
          approved_docs: number
          blocked_count: number
          expected_docs: number
          state_id: string
          vehicle_count: number
        }[]
      }
      logistics_contact_names: {
        Args: { p_ids: string[] }
        Returns: {
          id: string
          name: string
        }[]
      }
      logistics_contact_options: {
        Args: never
        Returns: {
          id: string
          name: string
        }[]
      }
      logistics_customs_overdue_count: {
        Args: { p_today?: string }
        Returns: number
      }
      logistics_customs_tax_status: {
        Args: { p_declaration_ids?: string[] }
        Returns: {
          active_vehicles: number
          amount_usd: number
          declaration_id: string
          last_payment_date: string
          paid_vehicles: number
          status: string
          tax_due_date: string
          vehicles_with_receipt: number
        }[]
      }
      logistics_document_coverage: {
        Args: {
          p_aforo?: string[]
          p_declaration_id?: string
          p_min_days?: number
          p_pending_docs_only?: boolean
          p_q?: string
          p_scoped?: boolean
          p_shipment_id?: string
          p_state_ids?: string[]
        }
        Returns: {
          approved_docs: number
          expected_docs: number
          scope_vehicles: number
          state_id: string
          vehicles: number
        }[]
      }
      logistics_document_task_facts: {
        Args: { p_scoped?: boolean }
        Returns: {
          current_state_color: string
          current_state_id: string
          current_state_name: string
          doc_status: string
          document_id: string
          document_type_id: string
          document_type_name: string
          is_blocking: boolean
          notes: string
          reference_at: string
          target_state_id: string
          target_state_name: string
          uploaded_by: string
          vehicle_id: string
          vehicle_lot: string
          vehicle_name: string
        }[]
      }
      logistics_document_task_rows: {
        Args: { p_limit?: number; p_scoped?: boolean }
        Returns: {
          current_state_color: string
          current_state_id: string
          current_state_name: string
          doc_status: string
          document_id: string
          document_type_id: string
          document_type_name: string
          is_blocking: boolean
          notes: string
          reference_at: string
          target_state_id: string
          target_state_name: string
          uploaded_by: string
          vehicle_id: string
          vehicle_lot: string
          vehicle_name: string
        }[]
      }
      logistics_document_task_summary: {
        Args: { p_scoped?: boolean }
        Returns: {
          doc_status: string
          is_blocking: boolean
          item_count: number
        }[]
      }
      logistics_inbox_facts: {
        Args: { p_eta_warn_days?: number; p_scoped?: boolean; p_today?: string }
        Returns: {
          has_next: boolean
          in_chain: boolean
          is_blocked: boolean
          lot: string
          missing_blocking_docs: string[]
          name: string
          next_state_id: string
          next_state_name: string
          state_color: string
          state_entered_at: string
          state_id: string
          state_name: string
          vehicle_id: string
        }[]
      }
      logistics_inbox_rows: {
        Args: {
          p_eta_warn_days?: number
          p_limit?: number
          p_scoped?: boolean
          p_today?: string
        }
        Returns: {
          has_next: boolean
          in_chain: boolean
          is_blocked: boolean
          lot: string
          missing_blocking_docs: string[]
          name: string
          next_state_id: string
          next_state_name: string
          state_color: string
          state_entered_at: string
          state_id: string
          state_name: string
          vehicle_id: string
        }[]
      }
      logistics_inbox_summary: {
        Args: { p_eta_warn_days?: number; p_scoped?: boolean; p_today?: string }
        Returns: {
          has_next: boolean
          in_chain: boolean
          is_blocked: boolean
          vehicle_count: number
        }[]
      }
      mark_all_notifications_read: { Args: never; Returns: undefined }
      mark_notification_read: {
        Args: { p_notification_id: string }
        Returns: undefined
      }
      mark_part_item_surplus: {
        Args: { p_item_id: string; p_note: string }
        Returns: undefined
      }
      mark_visited: {
        Args: { p_entity_id: string; p_kind: string }
        Returns: undefined
      }
      mask_phone: { Args: { p_phone: string }; Returns: string }
      move_part_item_to_project: {
        Args: {
          p_expected_project_id: string
          p_item_id: string
          p_new_client_name?: string
          p_new_client_phone?: string
          p_note?: string
          p_price?: number
          p_price_currency?: string
          p_target_project_id?: string
        }
        Returns: Json
      }
      my_effective_permissions: {
        Args: { p_perspective_role?: string }
        Returns: string[]
      }
      my_permissions: { Args: never; Returns: string[] }
      my_role_context: {
        Args: never
        Returns: {
          is_assigned: boolean
          is_primary: boolean
          is_selectable: boolean
          is_system: boolean
          role_color: string
          role_key: string
          role_name: string
          sort_order: number
        }[]
      }
      next_invoice_number: { Args: { p_series: string }; Returns: number }
      notify_auction_ended: {
        Args: { p_vehicle_id: string }
        Returns: undefined
      }
      notify_auctions_ending_soon: { Args: never; Returns: undefined }
      notify_customs_tax_due: { Args: never; Returns: undefined }
      notify_document_expiry: { Args: never; Returns: undefined }
      notify_duplicate_lead_attempt: {
        Args: { p_caller: string; p_existing_lead_id: string }
        Returns: Json
      }
      notify_reservation_win: {
        Args: { p_note?: string; p_reservation_id: string }
        Returns: undefined
      }
      notify_stalled_china_units: { Args: never; Returns: undefined }
      notify_stalled_logistics_vehicles: { Args: never; Returns: undefined }
      notify_vehicle_state_change: {
        Args: {
          p_from_state_id: string
          p_to_state_id: string
          p_vehicle_id: string
        }
        Returns: undefined
      }
      owns_pipeline: { Args: { p_pipeline_id: string }; Returns: boolean }
      part_company_purchase_count: {
        Args: { p_company_id: string }
        Returns: number
      }
      part_container_groups: {
        Args: {
          p_limit: number
          p_offset: number
          p_pattern: string
          p_state_ids: string[]
        }
        Returns: {
          container: string
          first_departed: string
          first_eta: string
          item_count: number
          last_departed: string
          last_eta: string
          numbers: string[]
          total_count: number
        }[]
      }
      part_flow_counts: {
        Args: never
        Returns: {
          history_count: number
          item_count: number
          state_id: string
        }[]
      }
      part_item_out_of_rule: {
        Args: { p_item_ids?: string[]; p_limit?: number; p_state_id?: string }
        Returns: {
          description: string
          item_id: string
          missing_docs: string[]
          missing_fields: string[]
          project_id: string
          state_id: string
          total: number
        }[]
      }
      part_item_requirement_impact: {
        Args: {
          p_allowed_mime_types?: string[]
          p_document_type_id?: string
          p_field_key?: string
          p_kind: string
          p_max_files?: number
          p_min_files?: number
          p_state_id: string
        }
        Returns: {
          checked: number
          unmet: number
        }[]
      }
      part_item_transport: {
        Args: { '': Database['public']['Tables']['part_items']['Row'] }
        Returns: {
          carrier_company_id: string | null
          container_number: string | null
          current_state_id: string | null
          departed_at: string | null
          destination_port_id: string | null
          eta: string | null
          item_id: string | null
          origin_port_id: string | null
          project_id: string | null
          source: string | null
        }
        SetofOptions: {
          from: 'part_items'
          to: 'part_item_transport'
          isOneToOne: true
          isSetofReturn: true
        }
      }
      part_project_waits: {
        Args: { p_project_ids: string[] }
        Returns: {
          ended_in: string
          is_blocking: boolean
          label: string
          project_id: string
          requirement_id: string
          state_id: string
          status: string
          wait_state_id: string
          wait_state_name: string
        }[]
      }
      part_projects_margin: {
        Args: { p_project_ids: string[] }
        Returns: {
          currency: string
          margin: number
          payments: number
          project_id: string
          purchases: number
          sales: number
        }[]
      }
      part_projects_vehicle_status: {
        Args: { p_project_ids: string[] }
        Returns: {
          arrived_on: string
          basis: string
          ended_in: string
          eta: string
          flow: string
          phase_name: string
          project_id: string
          status: string
        }[]
      }
      part_wait_lift_preview: {
        Args: { p_item_id?: string; p_project_id: string }
        Returns: {
          arrived: number
          entity_id: string
          entity_kind: string
          entity_label: string
          label: string
          pending: number
          state_name: string
          total: number
          wait_state_name: string
        }[]
      }
      parts_contact_names: {
        Args: { p_ids: string[] }
        Returns: {
          id: string
          name: string
        }[]
      }
      parts_contact_options: { Args: { p_purpose: string }; Returns: Json }
      preview_vehicle_state_changes: {
        Args: { p_to_state_ids: string[]; p_vehicle_id: string }
        Returns: {
          message: string
          to_state_id: string
        }[]
      }
      process_ended_auctions: { Args: never; Returns: undefined }
      quote_card_template_discard_draft: {
        Args: { p_draft_id: string; p_expected_published_id: string }
        Returns: undefined
      }
      quote_card_template_publish: {
        Args: {
          p_draft_id: string
          p_expected_published_id: string
          p_note?: string
        }
        Returns: {
          created_at: string
          created_by: string | null
          definition: Json
          id: string
          import_source: string
          label: string | null
          note: string | null
          published_at: string | null
          published_by: string | null
          source_version_id: string | null
          status: string
          superseded_at: string | null
          version: number | null
        }
        SetofOptions: {
          from: '*'
          to: 'quote_card_template_versions'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      quote_card_template_save_draft: {
        Args: {
          p_definition: Json
          p_label?: string
          p_note?: string
          p_source: string
          p_source_version_id?: string
        }
        Returns: string
      }
      quote_formula_discard_draft: {
        Args: { p_draft_id: string; p_expected_published_id: string }
        Returns: undefined
      }
      quote_formula_publish: {
        Args: {
          p_draft_id: string
          p_expected_published_id: string
          p_note?: string
        }
        Returns: {
          created_at: string
          created_by: string | null
          flags: Json
          id: string
          import_source: string
          label: string | null
          note: string | null
          params: Json
          published_at: string | null
          published_by: string | null
          source_version_id: string | null
          status: string
          superseded_at: string | null
          version: number | null
        }
        SetofOptions: {
          from: '*'
          to: 'quote_formula_versions'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      quote_formula_save_draft: {
        Args: {
          p_flags?: Json
          p_label?: string
          p_note?: string
          p_params: Json
          p_source: string
          p_source_version_id?: string
        }
        Returns: string
      }
      rbac_assert_dominates_keys: {
        Args: { p_action: string; p_keys: string[] }
        Returns: undefined
      }
      rbac_assert_permission: { Args: { p_key: string }; Returns: undefined }
      rbac_assert_permission_admin_remains: {
        Args: { p_self: boolean }
        Returns: undefined
      }
      rbac_create_role: {
        Args: {
          p_color?: string
          p_description?: string
          p_key: string
          p_name: string
          p_permission_keys?: string[]
          p_sort_order?: number
        }
        Returns: string
      }
      rbac_delete_role: { Args: { p_role_id: string }; Returns: undefined }
      rbac_grant_role: {
        Args: { p_role_id: string; p_user_id: string }
        Returns: undefined
      }
      rbac_permission_admin_count: { Args: never; Returns: number }
      rbac_permissions_i_lack: { Args: { p_keys: string[] }; Returns: string[] }
      rbac_revoke_role: {
        Args: { p_role_id: string; p_user_id: string }
        Returns: undefined
      }
      rbac_role_is_dominated_by_me: {
        Args: { p_role_id: string }
        Returns: boolean
      }
      rbac_set_role_permissions: {
        Args: { p_permission_keys: string[]; p_role_id: string }
        Returns: undefined
      }
      rbac_update_role: {
        Args: {
          p_color?: string
          p_description?: string
          p_name: string
          p_role_id: string
          p_sort_order?: number
        }
        Returns: undefined
      }
      reassign_advisor: {
        Args: { p_advisor_id: string; p_to_advisor_id?: string }
        Returns: Json
      }
      reassign_task: {
        Args: { p_assignee_id: string; p_task_id: string }
        Returns: undefined
      }
      release_reservation: {
        Args: { p_notes?: string; p_reservation_id: string }
        Returns: undefined
      }
      remove_china_unit_state_requirement: {
        Args: { p_id: string }
        Returns: undefined
      }
      remove_china_unit_state_transition: {
        Args: { p_id: string }
        Returns: undefined
      }
      remove_part_state_requirement: {
        Args: { p_id: string }
        Returns: undefined
      }
      remove_part_state_transition: {
        Args: { p_id: string }
        Returns: undefined
      }
      remove_state_requirement: { Args: { p_id: string }; Returns: undefined }
      remove_vehicle_state_transition: {
        Args: { p_id: string }
        Returns: undefined
      }
      rename_document_type: {
        Args: { p_id: string; p_name: string }
        Returns: undefined
      }
      reorder_china_unit_states: {
        Args: { p_expected_updated_at?: string; p_ids: string[] }
        Returns: undefined
      }
      reorder_part_states: {
        Args: { p_expected_updated_at?: string; p_ids: string[] }
        Returns: undefined
      }
      reorder_vehicle_states: {
        Args: { p_expected_updated_at?: string; p_ids: string[] }
        Returns: undefined
      }
      reply_target_in_conversation: {
        Args: { p_conversation_id: string; p_reply_to_message_id: string }
        Returns: boolean
      }
      report_quote: {
        Args: { p_quote_id: string; p_reason?: string }
        Returns: undefined
      }
      request_vehicle_document_renewal: {
        Args: {
          p_document_type_id: string
          p_note?: string
          p_recipient_id: string
          p_vehicle_id: string
        }
        Returns: Json
      }
      revoke_lead_portal_access: {
        Args: { p_lead_id: string }
        Returns: undefined
      }
      search_catalog_vehicles: {
        Args: { p_include_inactive?: boolean; p_limit?: number; p_q: string }
        Returns: {
          description: string
          id: string
          image_url: string
          is_active: boolean
          model: string
          year: number
        }[]
      }
      search_dealer_vehicles: {
        Args: {
          p_after_created_at?: string
          p_after_id?: string
          p_brands?: string[]
          p_colors?: string[]
          p_dealers?: string[]
          p_limit?: number
          p_locations?: string[]
          p_mileage_max?: number
          p_mileage_min?: number
          p_models?: string[]
          p_price_condition?: string
          p_price_max?: number
          p_price_min?: number
          p_q?: string
          p_status?: string
          p_type?: string
          p_year_max?: number
          p_year_min?: number
        }
        Returns: {
          brand: string
          cover_url: string
          created_at: string
          dealer_name: string
          dealer_price_at: string
          dealer_price_new_usd: number
          dealer_price_used_usd: number
          id: string
          is_active: boolean
          model: string
          title: string
          vehicle_type: string
          year: number
        }[]
      }
      search_leads: {
        Args: { p_limit?: number; p_q: string }
        Returns: {
          address: string | null
          age: number | null
          city: string | null
          country: string | null
          created_at: string | null
          created_by: string | null
          creator_seq: number | null
          full_name: string | null
          gender: string | null
          id: string | null
          is_favorite_by_me: boolean | null
          is_struck_by_me: boolean | null
          last_follow_up_at: string | null
          last_follow_up_summary: string | null
          last_follow_up_type:
            Database['public']['Enums']['follow_up_type'] | null
          notes: string | null
          origin: string | null
          origin_color: string | null
          origin_icon_name: string | null
          origin_label: string | null
          phone_visible: boolean | null
          primary_phone: string | null
          type: Database['public']['Enums']['lead_type'] | null
          updated_at: string | null
        }[]
        SetofOptions: {
          from: '*'
          to: 'leads_safe'
          isOneToOne: false
          isSetofReturn: true
        }
      }
      search_leads_scoped: {
        Args: { p_limit?: number; p_own_only?: boolean; p_q: string }
        Returns: {
          city: string
          creator_seq: number
          full_name: string
          id: string
          origin_color: string
          origin_icon_name: string
          origin_label: string
        }[]
      }
      search_office_vehicles: {
        Args: { p_limit?: number; p_q: string }
        Returns: {
          brand: string
          id: string
          image_url: string
          model: string
          price_usd: number
          status: string
          title: string
          year: number
        }[]
      }
      search_pattern: { Args: { p_q: string }; Returns: string }
      search_quote_vehicles: {
        Args: {
          p_orden?: string
          p_page?: number
          p_page_size?: number
          p_q?: string
        }
        Returns: {
          auction_end_at: string
          auction_end_utc: string
          auction_sort_at: string
          buy_now_price: number
          current_state_id: string
          estimated_retail_value: number
          id: string
          image_url: string
          last_quoted_at: string
          lot: string
          name: string
          sale_status: Database['public']['Enums']['sale_status']
          total_count: number
          yard_time_zone: string
        }[]
      }
      search_vehicles_global: {
        Args: { p_limit?: number; p_q: string }
        Returns: {
          id: string
          image_url: string
          lot: string
          name: string
          vin: string
          year: number
        }[]
      }
      seed_default_pipeline: { Args: { p_owner_id: string }; Returns: string }
      set_china_container_transport: {
        Args: {
          p_container: string
          p_expected_updated_at: string
          p_patch: Json
        }
        Returns: number
      }
      set_china_document_type_active: {
        Args: { p_id: string; p_is_active: boolean }
        Returns: undefined
      }
      set_china_quote_units: {
        Args: { p_quote_id: string; p_units_count: number }
        Returns: undefined
      }
      set_china_unit_state_allowed_roles: {
        Args: { p_role_ids: string[]; p_state_id: string }
        Returns: undefined
      }
      set_china_unit_state_requirement_blocking: {
        Args: { p_id: string; p_is_blocking: boolean }
        Returns: undefined
      }
      set_china_unit_state_requirement_shape: {
        Args: {
          p_allowed_mime_types?: string[]
          p_id: string
          p_max_files?: number
          p_min_files: number
        }
        Returns: undefined
      }
      set_document_type_active: {
        Args: { p_id: string; p_is_active: boolean }
        Returns: undefined
      }
      set_document_type_expiry: {
        Args: {
          p_expected_updated_at?: string
          p_id: string
          p_mode: string
          p_validity_days?: number
          p_warn_days?: number
        }
        Returns: undefined
      }
      set_document_type_purpose: {
        Args: { p_id: string; p_purpose: string }
        Returns: undefined
      }
      set_expense_category_purpose: {
        Args: { p_id: string; p_purpose: string }
        Returns: undefined
      }
      set_flow_client_arrival: {
        Args: {
          p_expected_updated_at?: string
          p_flow: string
          p_state_id: string
        }
        Returns: undefined
      }
      set_flow_rule: {
        Args: {
          p_enabled: boolean
          p_expected_updated_at?: string
          p_flow: string
          p_rule: string
        }
        Returns: undefined
      }
      set_flow_transport_offer: {
        Args: {
          p_carrier_ids: string[]
          p_destination_port_ids: string[]
          p_expected_updated_at?: string
          p_flow: string
          p_origin_port_ids: string[]
          p_share_from?: string
        }
        Returns: undefined
      }
      set_part_state_allowed_roles: {
        Args: { p_role_ids: string[]; p_state_id: string }
        Returns: undefined
      }
      set_part_state_requirement_blocking: {
        Args: { p_id: string; p_is_blocking: boolean }
        Returns: undefined
      }
      set_part_state_requirement_shape: {
        Args: {
          p_allowed_mime_types?: string[]
          p_id: string
          p_max_files?: number
          p_min_files: number
        }
        Returns: undefined
      }
      set_parts_catalog_entry_active: {
        Args: { p_catalog: string; p_id: string; p_is_active: boolean }
        Returns: undefined
      }
      set_payment_refund: {
        Args: {
          p_amount_bob?: number
          p_amount_usd?: number
          p_method?: Database['public']['Enums']['payment_method']
          p_payment_id: string
          p_reason?: string
          p_reference?: string
          p_refund_status: string
        }
        Returns: undefined
      }
      set_phase_container_window: {
        Args: {
          p_allows: boolean
          p_expected_updated_at?: string
          p_flow: string
          p_state_id: string
        }
        Returns: undefined
      }
      set_phase_customs_window: {
        Args: {
          p_allows: boolean
          p_expected_updated_at?: string
          p_state_id: string
        }
        Returns: undefined
      }
      set_quote_status: {
        Args: { p_quote_id: string; p_status: string }
        Returns: undefined
      }
      set_state_requirement_blocking: {
        Args: { p_id: string; p_is_blocking: boolean }
        Returns: undefined
      }
      set_state_requirement_shape: {
        Args: {
          p_allowed_mime_types?: string[]
          p_id: string
          p_max_files?: number
          p_min_files: number
        }
        Returns: undefined
      }
      set_state_requirement_threshold: {
        Args: {
          p_expected_threshold_pct: number
          p_id: string
          p_threshold_pct: number
        }
        Returns: undefined
      }
      set_user_blocked: {
        Args: { p_blocked: boolean; p_reason?: string; p_user_id: string }
        Returns: boolean
      }
      set_vehicle_bodywork: {
        Args: {
          p_budget_amount?: number
          p_budget_currency?: string
          p_expected_updated_at?: string
          p_notes?: string
          p_shop_company_id?: string
          p_vehicle_id: string
        }
        Returns: undefined
      }
      set_vehicle_shipment_transport: {
        Args: {
          p_expected_updated_at: string
          p_patch: Json
          p_reference: string
        }
        Returns: number
      }
      set_vehicle_showcase: {
        Args: { p_id: string; p_origin: string; p_patch: Json }
        Returns: undefined
      }
      set_vehicle_state_allowed_roles: {
        Args: { p_role_ids: string[]; p_state_id: string }
        Returns: undefined
      }
      set_vehicle_transition_roles: {
        Args: {
          p_allowed_roles: Database['public']['Enums']['user_role'][]
          p_id: string
          p_role_ids: string[]
        }
        Returns: undefined
      }
      share_lead: {
        Args: { p_advisor_id: string; p_lead_id: string }
        Returns: undefined
      }
      storage_object_refcount: {
        Args: { p_bucket: string; p_path: string }
        Returns: number
      }
      storage_path_from_public_url: {
        Args: { p_bucket: string; p_url: string }
        Returns: string
      }
      swap_china_document_type_sort_order: {
        Args: { p_id_a: string; p_id_b: string }
        Returns: undefined
      }
      swap_document_type_sort_order: {
        Args: { p_id_a: string; p_id_b: string }
        Returns: undefined
      }
      swap_parts_catalog_sort_order: {
        Args: { p_catalog: string; p_id_a: string; p_id_b: string }
        Returns: undefined
      }
      team_invitation_create: {
        Args: { p_email: string; p_role_id: string }
        Returns: string
      }
      team_invitation_mark_sent: { Args: { p_id: string }; Returns: undefined }
      team_invitation_resend: { Args: { p_id: string }; Returns: string }
      team_invitation_revoke: {
        Args: { p_id: string; p_reason?: string }
        Returns: string
      }
      toggle_lead_favorite: { Args: { p_lead_id: string }; Returns: Json }
      toggle_lead_strikethrough: { Args: { p_lead_id: string }; Returns: Json }
      toggle_quote_favorite: { Args: { p_quote_id: string }; Returns: Json }
      transfer_lead_ownership: {
        Args: { p_lead_id: string; p_to_advisor_id: string }
        Returns: Json
      }
      transmission_type_label: {
        Args: { p_value: Database['public']['Enums']['transmission_type'] }
        Returns: string
      }
      trash_bulk_candidates: { Args: { p_origin: string }; Returns: Json }
      trash_preview: { Args: { p_roots: Json }; Returns: Json }
      trash_purge_batch: { Args: { p_batch_id: string }; Returns: Json }
      trash_purge_due: { Args: { p_max_batches?: number }; Returns: Json }
      trash_restore: {
        Args: { p_batch_id: string; p_roots?: Json }
        Returns: Json
      }
      trash_restore_preview: { Args: { p_batch_id: string }; Returns: Json }
      trash_storage_gc_dispatch: { Args: never; Returns: undefined }
      trash_vehicles: {
        Args: {
          p_confirm_warnings?: boolean
          p_expected_fingerprint?: string
          p_kind?: string
          p_note?: string
          p_roots: Json
        }
        Returns: Json
      }
      unaccent: { Args: { '': string }; Returns: string }
      unlink_vehicle_from_lead: {
        Args: { p_notes?: string; p_vehicle_id: string }
        Returns: undefined
      }
      unshare_lead: {
        Args: { p_advisor_id: string; p_lead_id: string }
        Returns: undefined
      }
      update_china_document_type: {
        Args: { p_description?: string; p_id: string; p_name: string }
        Returns: undefined
      }
      update_china_unit_state: {
        Args: { p_expected_updated_at?: string; p_id: string; p_patch: Json }
        Returns: undefined
      }
      update_dealer_quote_pair: {
        Args: {
          p_expected_updated_at: string
          p_pair_id: string
          p_per_container: Json
          p_shared: Json
        }
        Returns: Json
      }
      update_lead_phone: {
        Args: { p_lead_id: string; p_new_phone: string }
        Returns: Json
      }
      update_part_state: {
        Args: { p_expected_updated_at?: string; p_id: string; p_patch: Json }
        Returns: undefined
      }
      update_parts_catalog_entry: {
        Args: {
          p_catalog: string
          p_description?: string
          p_id: string
          p_name: string
        }
        Returns: undefined
      }
      update_quote_constants: {
        Args: { p_constants: Json }
        Returns: undefined
      }
      update_vehicle_state: {
        Args: { p_expected_updated_at?: string; p_id: string; p_patch: Json }
        Returns: undefined
      }
      update_visited_ttl: { Args: { p_hours: number }; Returns: undefined }
      validate_quote_card_definition: {
        Args: { p_definition: Json; p_source: string }
        Returns: string
      }
      validate_quote_formula_params: {
        Args: { p_params: Json; p_source: string }
        Returns: string
      }
      vehicle_bodywork_facts: {
        Args: { p_vehicle_ids: string[] }
        Returns: {
          has_budget: boolean
          has_shop: boolean
          threshold_met: Json
          vehicle_id: string
        }[]
      }
      vehicle_bodywork_shop_options: {
        Args: never
        Returns: {
          id: string
          name: string
          phone: string
        }[]
      }
      vehicle_bodywork_status: {
        Args: { p_vehicle_ids: string[] }
        Returns: {
          bob_per_usd: number
          budget_amount: number
          budget_currency: string
          can_read_amounts: boolean
          converted_count: number
          converted_source_amount: number
          has_row: boolean
          notes: string
          paid_amount: number
          paid_pct: number
          shop_company_id: string
          shop_name: string
          shop_phone: string
          thresholds: Json
          unconverted_count: number
          unconverted_source_amount: number
          updated_at: string
          vehicle_id: string
          workshop_arrived_at: string
        }[]
      }
      vehicle_customs_facts: {
        Args: { p_vehicle_ids: string[] }
        Returns: {
          has_dui: boolean
          taxes_paid: boolean
          vehicle_id: string
        }[]
      }
      vehicle_document_renewal_recipients: {
        Args: { p_vehicle_id: string }
        Returns: {
          full_name: string
          id: string
          is_vehicle_creator: boolean
        }[]
      }
      vehicle_filter_facets: {
        Args: never
        Returns: {
          drivetrains: string[]
          fuel_types: string[]
          title_codes: string[]
        }[]
      }
      vehicle_out_of_rule: {
        Args: {
          p_limit?: number
          p_state_id?: string
          p_vehicle_ids?: string[]
        }
        Returns: {
          lot: string
          missing_docs: string[]
          missing_fields: string[]
          state_id: string
          total: number
          vehicle_id: string
          vehicle_name: string
        }[]
      }
      vehicle_out_of_rule_expired_docs: {
        Args: { p_vehicle_id: string }
        Returns: {
          doc_name: string
          expired_on: string
          missing_doc: string
        }[]
      }
      vehicle_requirement_impact: {
        Args: {
          p_allowed_mime_types?: string[]
          p_document_type_id?: string
          p_field_key?: string
          p_kind: string
          p_max_files?: number
          p_min_files?: number
          p_state_id: string
          p_threshold_pct?: number
        }
        Returns: {
          checked: number
          unmet: number
        }[]
      }
      vehicle_reservation_summary: {
        Args: { p_vehicle_id: string }
        Returns: Json
      }
      vehicle_shipment_groups: {
        Args: {
          p_limit: number
          p_offset: number
          p_pattern: string
          p_state_ids: string[]
        }
        Returns: {
          editable_count: number
          first_departed: string
          first_eta: string
          last_departed: string
          last_eta: string
          last_updated_at: string
          reference: string
          refs: string[]
          total_count: number
          vehicle_count: number
        }[]
      }
      vehicle_source_key: { Args: { p_url: string }; Returns: string }
      vehicle_transport_contact_name: {
        Args: { p_vehicle_id: string }
        Returns: {
          id: string
          name: string
        }[]
      }
      vehicle_transport_contact_options: {
        Args: { p_purpose: string }
        Returns: Json
      }
      vehicle_trash_lookup: {
        Args: {
          p_lot?: string
          p_platform?: Database['public']['Enums']['auction_platform']
          p_source_key?: string
        }
        Returns: {
          batch_id: string
          can_restore: boolean
          image_url: string
          lot: string
          match_count: number
          name: string
          vehicle_id: string
        }[]
      }
      vehicle_trash_wait_preview: {
        Args: { p_vehicle_ids: string[] }
        Returns: {
          items: number
          state_name: string
          vehicle_id: string
          wait_state_name: string
        }[]
      }
      vehicle_wait_status: {
        Args: { p_vehicle_ids: string[] }
        Returns: {
          applies: boolean
          arrived: number
          closed_at: string
          closed_by_name: string
          ended: number
          event_at: string
          event_by_name: string
          is_blocking: boolean
          label: string
          pending: number
          reached: string
          reason: string
          requirement_id: string
          state_id: string
          state_name: string
          stock_count: number
          total: number
          vehicle_id: string
          wait_state_id: string
          wait_state_name: string
        }[]
      }
      vehicle_waits: {
        Args: { p_vehicle_ids: string[] }
        Returns: {
          arrived: number
          ended: number
          is_blocking: boolean
          label: string
          pending: number
          requirement_id: string
          state_id: string
          total: number
          vehicle_id: string
          wait_state_id: string
          wait_state_name: string
        }[]
      }
      web_anonymize_stale_contact_requests: { Args: never; Returns: number }
      web_expire_stale_requests: { Args: { p_limit?: number }; Returns: number }
      web_new_ref_code: { Args: never; Returns: string }
      web_partir_nombre_vehiculo: {
        Args: { p_name: string }
        Returns: {
          marca: string
          modelo: string
        }[]
      }
      web_purge_old_events: { Args: never; Returns: number }
      web_slugify: { Args: { p_text: string }; Returns: string }
      web_unique_slug: {
        Args: { p_base: string; p_table: string }
        Returns: string
      }
    }
    Enums: {
      auction_platform: 'copart' | 'iaai'
      catalog_body_style:
        | 'auto'
        | 'crossover'
        | 'vagoneta'
        | 'vagoneta_grande'
        | 'camioneta'
        | 'camioneta_grande'
        | 'camion'
        | 'tracto_camion'
        | 'utv'
        | 'atv'
        | 'motocicleta'
      catalog_drivetrain:
        'delantera' | 'trasera' | 'awd' | '4x4' | '6x6' | 'otra'
      catalog_fuel_type:
        | 'gasoline'
        | 'hybrid'
        | 'plugin_hybrid'
        | 'diesel'
        | 'electric'
        | 'other'
        | 'gnv'
        | 'glp'
        | 'hidrogeno'
      event_visibility: 'private' | 'public' | 'selected'
      follow_up_detail_format: 'text' | 'html'
      follow_up_status: 'pending' | 'completed' | 'cancelled'
      follow_up_type:
        'meeting' | 'call' | 'whatsapp' | 'email' | 'visit' | 'note' | 'other'
      follow_up_visibility: 'private' | 'public'
      lead_type: 'lead' | 'prospect' | 'client'
      log_action:
        | 'lead_created'
        | 'lead_updated'
        | 'lead_deleted'
        | 'lead_transferred'
        | 'lead_shared'
        | 'lead_unshared'
        | 'lead_state_changed'
        | 'lead_password_changed'
        | 'lead_viewed_profile'
        | 'follow_up_created'
        | 'follow_up_updated'
        | 'follow_up_deleted'
        | 'vehicle_created'
        | 'vehicle_updated'
        | 'vehicle_deleted'
        | 'vehicle_state_changed'
        | 'vehicle_lead_linked'
        | 'vehicle_lead_unlinked'
        | 'vehicle_payment_created'
        | 'vehicle_payment_updated'
        | 'vehicle_payment_deleted'
        | 'quote_created'
        | 'quote_viewed'
        | 'state_created'
        | 'state_updated'
        | 'state_deleted'
        | 'transition_created'
        | 'transition_deleted'
        | 'event_created'
        | 'event_updated'
        | 'event_deleted'
        | 'user_blocked'
        | 'user_unblocked'
        | 'user_role_changed'
        | 'profile_updated'
        | 'login'
        | 'logout'
        | 'quote_constants_updated'
        | 'tag_created'
        | 'tag_updated'
        | 'tag_deleted'
        | 'lead_tagged'
        | 'lead_untagged'
        | 'role_created'
        | 'role_updated'
        | 'role_deleted'
        | 'role_permissions_changed'
        | 'user_role_granted'
        | 'user_role_revoked'
        | 'visited_ttl_updated'
        | 'web_contact_assigned'
        | 'web_contact_confirmed'
        | 'web_contact_expired'
        | 'portal_access_granted'
        | 'portal_access_revoked'
        | 'portal_login'
        | 'state_requirement_created'
        | 'state_requirement_updated'
        | 'state_requirement_deleted'
        | 'document_type_updated'
        | 'document_type_created'
        | 'state_order_updated'
        | 'quote_card_template_updated'
        | 'vehicle_restored'
        | 'vehicle_purged'
        | 'document_type_deleted'
        | 'transition_updated'
        | 'parts_catalog_created'
        | 'parts_catalog_updated'
        | 'parts_catalog_deleted'
        | 'part_project_deleted'
        | 'part_item_state_changed'
        | 'part_item_deleted'
        | 'part_item_surplus_marked'
        | 'part_item_project_moved'
        | 'part_quote_accepted'
        | 'flow_settings_updated'
        | 'flow_transport_offer_updated'
        | 'china_unit_created'
        | 'china_unit_deleted'
        | 'china_quote_units_set'
        | 'china_unit_state_changed'
        | 'china_container_transport_updated'
        | 'vehicle_shipment_transport_updated'
        | 'expense_category_updated'
        | 'flow_wait_lifted'
        | 'team_invitation_created'
        | 'team_invitation_resent'
        | 'team_invitation_revoked'
        | 'team_invitation_accepted'
      notification_type:
        | 'auction_ended'
        | 'auction_ending_soon'
        | 'vehicle_state_changed'
        | 'lead_state_changed'
        | 'lead_inactive'
        | 'payment_confirmed'
        | 'follow_up_reminder'
        | 'lead_shared'
        | 'general'
        | 'expense_over_budget'
        | 'customs_tax_due'
        | 'vehicle_stalled'
        | 'shipment_eta_due'
        | 'web_contact_assigned'
        | 'web_contact_expiring'
        | 'web_contact_lost'
        | 'china_unit_stalled'
        | 'document_expiring'
        | 'document_renewal_requested'
      payment_method: 'cash' | 'transfer' | 'card' | 'check' | 'other'
      sale_status:
        | 'FUTURE'
        | 'PRE_BID'
        | 'LIVE'
        | 'SOLD'
        | 'NO_SALE'
        | 'PENDING'
        | 'CANCELLED'
        | 'UNKNOWN'
      transmission_type:
        'automatic' | 'manual' | 'cvt' | 'other' | 'robotizada' | 'secuencial'
      user_role: 'owner' | 'admin' | 'advisor'
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] &
        DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] &
        DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema['CompositeTypes']
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      auction_platform: ['copart', 'iaai'],
      catalog_body_style: [
        'auto',
        'crossover',
        'vagoneta',
        'vagoneta_grande',
        'camioneta',
        'camioneta_grande',
        'camion',
        'tracto_camion',
        'utv',
        'atv',
        'motocicleta',
      ],
      catalog_drivetrain: ['delantera', 'trasera', 'awd', '4x4', '6x6', 'otra'],
      catalog_fuel_type: [
        'gasoline',
        'hybrid',
        'plugin_hybrid',
        'diesel',
        'electric',
        'other',
        'gnv',
        'glp',
        'hidrogeno',
      ],
      event_visibility: ['private', 'public', 'selected'],
      follow_up_detail_format: ['text', 'html'],
      follow_up_status: ['pending', 'completed', 'cancelled'],
      follow_up_type: [
        'meeting',
        'call',
        'whatsapp',
        'email',
        'visit',
        'note',
        'other',
      ],
      follow_up_visibility: ['private', 'public'],
      lead_type: ['lead', 'prospect', 'client'],
      log_action: [
        'lead_created',
        'lead_updated',
        'lead_deleted',
        'lead_transferred',
        'lead_shared',
        'lead_unshared',
        'lead_state_changed',
        'lead_password_changed',
        'lead_viewed_profile',
        'follow_up_created',
        'follow_up_updated',
        'follow_up_deleted',
        'vehicle_created',
        'vehicle_updated',
        'vehicle_deleted',
        'vehicle_state_changed',
        'vehicle_lead_linked',
        'vehicle_lead_unlinked',
        'vehicle_payment_created',
        'vehicle_payment_updated',
        'vehicle_payment_deleted',
        'quote_created',
        'quote_viewed',
        'state_created',
        'state_updated',
        'state_deleted',
        'transition_created',
        'transition_deleted',
        'event_created',
        'event_updated',
        'event_deleted',
        'user_blocked',
        'user_unblocked',
        'user_role_changed',
        'profile_updated',
        'login',
        'logout',
        'quote_constants_updated',
        'tag_created',
        'tag_updated',
        'tag_deleted',
        'lead_tagged',
        'lead_untagged',
        'role_created',
        'role_updated',
        'role_deleted',
        'role_permissions_changed',
        'user_role_granted',
        'user_role_revoked',
        'visited_ttl_updated',
        'web_contact_assigned',
        'web_contact_confirmed',
        'web_contact_expired',
        'portal_access_granted',
        'portal_access_revoked',
        'portal_login',
        'state_requirement_created',
        'state_requirement_updated',
        'state_requirement_deleted',
        'document_type_updated',
        'document_type_created',
        'state_order_updated',
        'quote_card_template_updated',
        'vehicle_restored',
        'vehicle_purged',
        'document_type_deleted',
        'transition_updated',
        'parts_catalog_created',
        'parts_catalog_updated',
        'parts_catalog_deleted',
        'part_project_deleted',
        'part_item_state_changed',
        'part_item_deleted',
        'part_item_surplus_marked',
        'part_item_project_moved',
        'part_quote_accepted',
        'flow_settings_updated',
        'flow_transport_offer_updated',
        'china_unit_created',
        'china_unit_deleted',
        'china_quote_units_set',
        'china_unit_state_changed',
        'china_container_transport_updated',
        'vehicle_shipment_transport_updated',
        'expense_category_updated',
        'flow_wait_lifted',
        'team_invitation_created',
        'team_invitation_resent',
        'team_invitation_revoked',
        'team_invitation_accepted',
      ],
      notification_type: [
        'auction_ended',
        'auction_ending_soon',
        'vehicle_state_changed',
        'lead_state_changed',
        'lead_inactive',
        'payment_confirmed',
        'follow_up_reminder',
        'lead_shared',
        'general',
        'expense_over_budget',
        'customs_tax_due',
        'vehicle_stalled',
        'shipment_eta_due',
        'web_contact_assigned',
        'web_contact_expiring',
        'web_contact_lost',
        'china_unit_stalled',
        'document_expiring',
        'document_renewal_requested',
      ],
      payment_method: ['cash', 'transfer', 'card', 'check', 'other'],
      sale_status: [
        'FUTURE',
        'PRE_BID',
        'LIVE',
        'SOLD',
        'NO_SALE',
        'PENDING',
        'CANCELLED',
        'UNKNOWN',
      ],
      transmission_type: [
        'automatic',
        'manual',
        'cvt',
        'other',
        'robotizada',
        'secuencial',
      ],
      user_role: ['owner', 'admin', 'advisor'],
    },
  },
} as const
