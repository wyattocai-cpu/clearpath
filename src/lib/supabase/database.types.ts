
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: '17.1'
  }
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "affiliates": {
                  Row: {
                    "active": boolean,"created_at": string,"id": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"id"?: string,"name": string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"id"?: string,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"ai_prechecks": {
                  Row: {
                    "asset_id": string | null,"content_hash": string,"created_at": string,"created_by": string,"id": string,"model": string | null,"pitfall_ids": (string)[],"prompt_version": string | null,"results": NonNullable<Json>,"status": string,"status_reason": string | null,"storage_path": string
                  }
                  ComputedFields: never
                  Insert: {
                    "asset_id"?: string | null,"content_hash": string,"created_at"?: string,"created_by": string,"id"?: string,"model"?: string | null,"pitfall_ids"?: (string)[],"prompt_version"?: string | null,"results"?: NonNullable<Json>,"status": string,"status_reason"?: string | null,"storage_path": string
                  }
                  Update: {
                    "asset_id"?: string | null,"content_hash"?: string,"created_at"?: string,"created_by"?: string,"id"?: string,"model"?: string | null,"pitfall_ids"?: (string)[],"prompt_version"?: string | null,"results"?: NonNullable<Json>,"status"?: string,"status_reason"?: string | null,"storage_path"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_prechecks_asset_id_fkey"
      columns: ["asset_id"]
isOneToOne: false
      referencedRelation: "asset_queue"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_prechecks_asset_id_fkey"
      columns: ["asset_id"]
isOneToOne: false
      referencedRelation: "assets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_prechecks_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"asset_versions": {
                  Row: {
                    "asset_id": string,"change_summary": string | null,"change_type": Database["public"]['Enums']["change_type"],"content_hash": string,"created_at": string,"due_date": string | null,"file_name": string,"file_size": number,"id": string,"mime_type": string,"precheck_id": string | null,"precheck_overrides": Json | null,"reviewer_notes": string | null,"storage_path": string,"submitted_by": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "asset_id": string,"change_summary"?: string | null,"change_type": Database["public"]['Enums']["change_type"],"content_hash": string,"created_at"?: string,"due_date"?: string | null,"file_name": string,"file_size": number,"id"?: string,"mime_type": string,"precheck_id"?: string | null,"precheck_overrides"?: Json | null,"reviewer_notes"?: string | null,"storage_path": string,"submitted_by": string,"version": number
                  }
                  Update: {
                    "asset_id"?: string,"change_summary"?: string | null,"change_type"?: Database["public"]['Enums']["change_type"],"content_hash"?: string,"created_at"?: string,"due_date"?: string | null,"file_name"?: string,"file_size"?: number,"id"?: string,"mime_type"?: string,"precheck_id"?: string | null,"precheck_overrides"?: Json | null,"reviewer_notes"?: string | null,"storage_path"?: string,"submitted_by"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "asset_versions_asset_id_fkey"
      columns: ["asset_id"]
isOneToOne: false
      referencedRelation: "asset_queue"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "asset_versions_asset_id_fkey"
      columns: ["asset_id"]
isOneToOne: false
      referencedRelation: "assets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "asset_versions_precheck_id_fkey"
      columns: ["precheck_id"]
isOneToOne: false
      referencedRelation: "ai_prechecks"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "asset_versions_submitted_by_fkey"
      columns: ["submitted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"assets": {
                  Row: {
                    "affiliate_id": string | null,"channel": Database["public"]['Enums']["channel"],"code": string,"created_at": string,"current_version_id": string | null,"id": string,"owner_id": string,"product_id": string,"promo_end": string | null,"promo_start": string | null,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "affiliate_id"?: string | null,"channel": Database["public"]['Enums']["channel"],"code"?: string,"created_at"?: string,"current_version_id"?: string | null,"id"?: string,"owner_id": string,"product_id": string,"promo_end"?: string | null,"promo_start"?: string | null,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "affiliate_id"?: string | null,"channel"?: Database["public"]['Enums']["channel"],"code"?: string,"created_at"?: string,"current_version_id"?: string | null,"id"?: string,"owner_id"?: string,"product_id"?: string,"promo_end"?: string | null,"promo_start"?: string | null,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "assets_affiliate_id_fkey"
      columns: ["affiliate_id"]
isOneToOne: false
      referencedRelation: "affiliates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "assets_current_version_fk"
      columns: ["current_version_id"]
isOneToOne: false
      referencedRelation: "asset_queue"
      referencedColumns: ["version_id"]
    },{
      foreignKeyName: "assets_current_version_fk"
      columns: ["current_version_id"]
isOneToOne: false
      referencedRelation: "asset_versions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "assets_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "assets_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "asset_queue"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "assets_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_events": {
                  Row: {
                    "action": string,"actor_id": string | null,"actor_roles": (Database["public"]['Enums']["app_role"])[],"after": Json | null,"asset_id": string | null,"before": Json | null,"created_at": string,"id": number,"target": string | null,"version_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"actor_roles"?: (Database["public"]['Enums']["app_role"])[],"after"?: Json | null,"asset_id"?: string | null,"before"?: Json | null,"created_at"?: string,"id"?: never,"target"?: string | null,"version_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"actor_roles"?: (Database["public"]['Enums']["app_role"])[],"after"?: Json | null,"asset_id"?: string | null,"before"?: Json | null,"created_at"?: string,"id"?: never,"target"?: string | null,"version_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_events_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "audit_events_asset_id_fkey"
      columns: ["asset_id"]
isOneToOne: false
      referencedRelation: "asset_queue"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "audit_events_asset_id_fkey"
      columns: ["asset_id"]
isOneToOne: false
      referencedRelation: "assets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "audit_events_version_id_fkey"
      columns: ["version_id"]
isOneToOne: false
      referencedRelation: "asset_queue"
      referencedColumns: ["version_id"]
    },{
      foreignKeyName: "audit_events_version_id_fkey"
      columns: ["version_id"]
isOneToOne: false
      referencedRelation: "asset_versions"
      referencedColumns: ["id"]
    }
                  ]
                },"checklist_template_items": {
                  Row: {
                    "active": boolean,"code": string,"guidance": string,"id": string,"sort_order": number,"template_id": string,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"code": string,"guidance": string,"id"?: string,"sort_order"?: number,"template_id": string,"title": string
                  }
                  Update: {
                    "active"?: boolean,"code"?: string,"guidance"?: string,"id"?: string,"sort_order"?: number,"template_id"?: string,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "checklist_template_items_template_id_fkey"
      columns: ["template_id"]
isOneToOne: false
      referencedRelation: "checklist_templates"
      referencedColumns: ["id"]
    }
                  ]
                },"checklist_templates": {
                  Row: {
                    "active": boolean,"affiliate_only": boolean,"applies_channels": (Database["public"]['Enums']["channel"])[] | null,"applies_products": (Database["public"]['Enums']["product_category"])[] | null,"code": string,"id": string,"name": string,"regulation": string,"sort_order": number,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"affiliate_only"?: boolean,"applies_channels"?: (Database["public"]['Enums']["channel"])[] | null,"applies_products"?: (Database["public"]['Enums']["product_category"])[] | null,"code": string,"id"?: string,"name": string,"regulation": string,"sort_order"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "active"?: boolean,"affiliate_only"?: boolean,"applies_channels"?: (Database["public"]['Enums']["channel"])[] | null,"applies_products"?: (Database["public"]['Enums']["product_category"])[] | null,"code"?: string,"id"?: string,"name"?: string,"regulation"?: string,"sort_order"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "checklist_templates_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"comments": {
                  Row: {
                    "anchor": Json | null,"asset_id": string,"author_id": string,"body": string,"checklist_item_id": string | null,"created_at": string,"id": string,"mentions": (string)[],"parent_id": string | null,"resolved_at": string | null,"resolved_by": string | null,"version_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "anchor"?: Json | null,"asset_id": string,"author_id": string,"body": string,"checklist_item_id"?: string | null,"created_at"?: string,"id"?: string,"mentions"?: (string)[],"parent_id"?: string | null,"resolved_at"?: string | null,"resolved_by"?: string | null,"version_id": string
                  }
                  Update: {
                    "anchor"?: Json | null,"asset_id"?: string,"author_id"?: string,"body"?: string,"checklist_item_id"?: string | null,"created_at"?: string,"id"?: string,"mentions"?: (string)[],"parent_id"?: string | null,"resolved_at"?: string | null,"resolved_by"?: string | null,"version_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "comments_asset_id_fkey"
      columns: ["asset_id"]
isOneToOne: false
      referencedRelation: "asset_queue"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_asset_id_fkey"
      columns: ["asset_id"]
isOneToOne: false
      referencedRelation: "assets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_checklist_item_id_fkey"
      columns: ["checklist_item_id"]
isOneToOne: false
      referencedRelation: "review_checklist_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "comments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_resolved_by_fkey"
      columns: ["resolved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_version_id_fkey"
      columns: ["version_id"]
isOneToOne: false
      referencedRelation: "asset_queue"
      referencedColumns: ["version_id"]
    },{
      foreignKeyName: "comments_version_id_fkey"
      columns: ["version_id"]
isOneToOne: false
      referencedRelation: "asset_versions"
      referencedColumns: ["id"]
    }
                  ]
                },"disclosure_kinds": {
                  Row: {
                    "affiliate_only": boolean,"applies_channels": (Database["public"]['Enums']["channel"])[] | null,"applies_products": (Database["public"]['Enums']["product_category"])[] | null,"code": string,"default_text": string | null,"id": string,"name": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "affiliate_only"?: boolean,"applies_channels"?: (Database["public"]['Enums']["channel"])[] | null,"applies_products"?: (Database["public"]['Enums']["product_category"])[] | null,"code": string,"default_text"?: string | null,"id"?: string,"name": string,"sort_order"?: number
                  }
                  Update: {
                    "affiliate_only"?: boolean,"applies_channels"?: (Database["public"]['Enums']["channel"])[] | null,"applies_products"?: (Database["public"]['Enums']["product_category"])[] | null,"code"?: string,"default_text"?: string | null,"id"?: string,"name"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"fixed_permission_rules": {
                  Row: {
                    "permission_key": string,"reason": string,"role": Database["public"]['Enums']["app_role"]
                  }
                  ComputedFields: never
                  Insert: {
                    "permission_key": string,"reason": string,"role": Database["public"]['Enums']["app_role"]
                  }
                  Update: {
                    "permission_key"?: string,"reason"?: string,"role"?: Database["public"]['Enums']["app_role"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "fixed_permission_rules_permission_key_fkey"
      columns: ["permission_key"]
isOneToOne: false
      referencedRelation: "permissions"
      referencedColumns: ["key"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "asset_id": string | null,"body": string,"created_at": string,"email_attempts": number,"email_claimed_at": string | null,"email_error": string | null,"email_status": string,"emailed_at": string | null,"id": string,"kind": Database["public"]['Enums']["notification_kind"],"read_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "asset_id"?: string | null,"body": string,"created_at"?: string,"email_attempts"?: number,"email_claimed_at"?: string | null,"email_error"?: string | null,"email_status"?: string,"emailed_at"?: string | null,"id"?: string,"kind": Database["public"]['Enums']["notification_kind"],"read_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "asset_id"?: string | null,"body"?: string,"created_at"?: string,"email_attempts"?: number,"email_claimed_at"?: string | null,"email_error"?: string | null,"email_status"?: string,"emailed_at"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["notification_kind"],"read_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_asset_id_fkey"
      columns: ["asset_id"]
isOneToOne: false
      referencedRelation: "asset_queue"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_asset_id_fkey"
      columns: ["asset_id"]
isOneToOne: false
      referencedRelation: "assets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"permissions": {
                  Row: {
                    "grp": string,"key": string,"name": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "grp": string,"key": string,"name": string,"sort_order": number
                  }
                  Update: {
                    "grp"?: string,"key"?: string,"name"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"pitfall_sightings": {
                  Row: {
                    "checklist_item_id": string,"pitfall_id": string,"seen_at": string,"seen_by": string
                  }
                  ComputedFields: never
                  Insert: {
                    "checklist_item_id": string,"pitfall_id": string,"seen_at"?: string,"seen_by"?: string
                  }
                  Update: {
                    "checklist_item_id"?: string,"pitfall_id"?: string,"seen_at"?: string,"seen_by"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pitfall_sightings_checklist_item_id_fkey"
      columns: ["checklist_item_id"]
isOneToOne: false
      referencedRelation: "review_checklist_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pitfall_sightings_pitfall_id_fkey"
      columns: ["pitfall_id"]
isOneToOne: false
      referencedRelation: "pitfalls"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pitfall_sightings_seen_by_fkey"
      columns: ["seen_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"pitfalls": {
                  Row: {
                    "decided_at": string | null,"decided_by": string | null,"decision_note": string | null,"example": string | null,"guidance": string,"id": string,"proposed_at": string,"proposed_by": string,"source_item_id": string | null,"status": Database["public"]['Enums']["pitfall_status"],"template_item_id": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "decided_at"?: string | null,"decided_by"?: string | null,"decision_note"?: string | null,"example"?: string | null,"guidance": string,"id"?: string,"proposed_at"?: string,"proposed_by"?: string,"source_item_id"?: string | null,"status"?: Database["public"]['Enums']["pitfall_status"],"template_item_id": string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "decided_at"?: string | null,"decided_by"?: string | null,"decision_note"?: string | null,"example"?: string | null,"guidance"?: string,"id"?: string,"proposed_at"?: string,"proposed_by"?: string,"source_item_id"?: string | null,"status"?: Database["public"]['Enums']["pitfall_status"],"template_item_id"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pitfalls_decided_by_fkey"
      columns: ["decided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pitfalls_proposed_by_fkey"
      columns: ["proposed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pitfalls_source_item_id_fkey"
      columns: ["source_item_id"]
isOneToOne: false
      referencedRelation: "review_checklist_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pitfalls_template_item_id_fkey"
      columns: ["template_item_id"]
isOneToOne: false
      referencedRelation: "checklist_template_items"
      referencedColumns: ["id"]
    }
                  ]
                },"products": {
                  Row: {
                    "active": boolean,"category": Database["public"]['Enums']["product_category"],"id": string,"name": string,"slug": string,"state": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"category": Database["public"]['Enums']["product_category"],"id"?: string,"name": string,"slug": string,"state"?: string | null
                  }
                  Update: {
                    "active"?: boolean,"category"?: Database["public"]['Enums']["product_category"],"id"?: string,"name"?: string,"slug"?: string,"state"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "active": boolean,"affiliate_id": string | null,"created_at": string,"email": string,"full_name": string,"id": string,"last_active_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"affiliate_id"?: string | null,"created_at"?: string,"email": string,"full_name": string,"id": string,"last_active_at"?: string | null
                  }
                  Update: {
                    "active"?: boolean,"affiliate_id"?: string | null,"created_at"?: string,"email"?: string,"full_name"?: string,"id"?: string,"last_active_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_affiliate_id_fkey"
      columns: ["affiliate_id"]
isOneToOne: false
      referencedRelation: "affiliates"
      referencedColumns: ["id"]
    }
                  ]
                },"review_checklist_items": {
                  Row: {
                    "ai_finding": string | null,"ai_override": string | null,"ai_verdict": Database["public"]['Enums']["ai_verdict"] | null,"carried_from": number | null,"code": string,"completed_at": string | null,"completed_by": string | null,"guidance": string,"id": string,"note": string | null,"regulation": string,"result": Database["public"]['Enums']["check_result"],"review_id": string,"sort_order": number,"template_item_id": string,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ai_finding"?: string | null,"ai_override"?: string | null,"ai_verdict"?: Database["public"]['Enums']["ai_verdict"] | null,"carried_from"?: number | null,"code": string,"completed_at"?: string | null,"completed_by"?: string | null,"guidance": string,"id"?: string,"note"?: string | null,"regulation": string,"result"?: Database["public"]['Enums']["check_result"],"review_id": string,"sort_order": number,"template_item_id": string,"title": string
                  }
                  Update: {
                    "ai_finding"?: string | null,"ai_override"?: string | null,"ai_verdict"?: Database["public"]['Enums']["ai_verdict"] | null,"carried_from"?: number | null,"code"?: string,"completed_at"?: string | null,"completed_by"?: string | null,"guidance"?: string,"id"?: string,"note"?: string | null,"regulation"?: string,"result"?: Database["public"]['Enums']["check_result"],"review_id"?: string,"sort_order"?: number,"template_item_id"?: string,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "review_checklist_items_completed_by_fkey"
      columns: ["completed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "review_checklist_items_review_id_fkey"
      columns: ["review_id"]
isOneToOne: false
      referencedRelation: "asset_queue"
      referencedColumns: ["review_id"]
    },{
      foreignKeyName: "review_checklist_items_review_id_fkey"
      columns: ["review_id"]
isOneToOne: false
      referencedRelation: "reviews"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "review_checklist_items_template_item_id_fkey"
      columns: ["template_item_id"]
isOneToOne: false
      referencedRelation: "checklist_template_items"
      referencedColumns: ["id"]
    }
                  ]
                },"reviews": {
                  Row: {
                    "asset_id": string,"assignee_id": string | null,"brand_approved_at": string | null,"brand_approved_by": string | null,"created_at": string,"due_date": string | null,"escalation_reason": string | null,"final_signoff_at": string | null,"final_signoff_by": string | null,"id": string,"nudged_at": string | null,"nudged_by": string | null,"published_at": string | null,"published_by": string | null,"pulled_at": string | null,"pulled_by": string | null,"revision_note": string | null,"revision_requested_by": string | null,"risk_tier": Database["public"]['Enums']["risk_tier"],"stage": Database["public"]['Enums']["workflow_stage"],"stage_entered_at": string,"version_id": string,"visited_stages": (Database["public"]['Enums']["workflow_stage"])[]
                  }
                  ComputedFields: never
                  Insert: {
                    "asset_id": string,"assignee_id"?: string | null,"brand_approved_at"?: string | null,"brand_approved_by"?: string | null,"created_at"?: string,"due_date"?: string | null,"escalation_reason"?: string | null,"final_signoff_at"?: string | null,"final_signoff_by"?: string | null,"id"?: string,"nudged_at"?: string | null,"nudged_by"?: string | null,"published_at"?: string | null,"published_by"?: string | null,"pulled_at"?: string | null,"pulled_by"?: string | null,"revision_note"?: string | null,"revision_requested_by"?: string | null,"risk_tier"?: Database["public"]['Enums']["risk_tier"],"stage"?: Database["public"]['Enums']["workflow_stage"],"stage_entered_at"?: string,"version_id": string,"visited_stages"?: (Database["public"]['Enums']["workflow_stage"])[]
                  }
                  Update: {
                    "asset_id"?: string,"assignee_id"?: string | null,"brand_approved_at"?: string | null,"brand_approved_by"?: string | null,"created_at"?: string,"due_date"?: string | null,"escalation_reason"?: string | null,"final_signoff_at"?: string | null,"final_signoff_by"?: string | null,"id"?: string,"nudged_at"?: string | null,"nudged_by"?: string | null,"published_at"?: string | null,"published_by"?: string | null,"pulled_at"?: string | null,"pulled_by"?: string | null,"revision_note"?: string | null,"revision_requested_by"?: string | null,"risk_tier"?: Database["public"]['Enums']["risk_tier"],"stage"?: Database["public"]['Enums']["workflow_stage"],"stage_entered_at"?: string,"version_id"?: string,"visited_stages"?: (Database["public"]['Enums']["workflow_stage"])[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "reviews_asset_id_fkey"
      columns: ["asset_id"]
isOneToOne: false
      referencedRelation: "asset_queue"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_asset_id_fkey"
      columns: ["asset_id"]
isOneToOne: false
      referencedRelation: "assets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_assignee_id_fkey"
      columns: ["assignee_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_brand_approved_by_fkey"
      columns: ["brand_approved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_final_signoff_by_fkey"
      columns: ["final_signoff_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_nudged_by_fkey"
      columns: ["nudged_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_published_by_fkey"
      columns: ["published_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_pulled_by_fkey"
      columns: ["pulled_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_revision_requested_by_fkey"
      columns: ["revision_requested_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_version_id_fkey"
      columns: ["version_id"]
isOneToOne: true
      referencedRelation: "asset_queue"
      referencedColumns: ["version_id"]
    },{
      foreignKeyName: "reviews_version_id_fkey"
      columns: ["version_id"]
isOneToOne: true
      referencedRelation: "asset_versions"
      referencedColumns: ["id"]
    }
                  ]
                },"role_permissions": {
                  Row: {
                    "permission_key": string,"role": Database["public"]['Enums']["app_role"],"scope": Database["public"]['Enums']["perm_scope"],"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "permission_key": string,"role": Database["public"]['Enums']["app_role"],"scope"?: Database["public"]['Enums']["perm_scope"],"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "permission_key"?: string,"role"?: Database["public"]['Enums']["app_role"],"scope"?: Database["public"]['Enums']["perm_scope"],"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "role_permissions_permission_key_fkey"
      columns: ["permission_key"]
isOneToOne: false
      referencedRelation: "permissions"
      referencedColumns: ["key"]
    },{
      foreignKeyName: "role_permissions_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"saved_views": {
                  Row: {
                    "created_at": string,"filters": NonNullable<Json>,"id": string,"name": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"filters"?: NonNullable<Json>,"id"?: string,"name": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"filters"?: NonNullable<Json>,"id"?: string,"name"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "saved_views_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"user_preferences": {
                  Row: {
                    "email_muted": (Database["public"]['Enums']["notification_kind"])[],"library_layout": string,"queue_view": string,"sidebar_collapsed": NonNullable<Json>,"text_size": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "email_muted"?: (Database["public"]['Enums']["notification_kind"])[],"library_layout"?: string,"queue_view"?: string,"sidebar_collapsed"?: NonNullable<Json>,"text_size"?: string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "email_muted"?: (Database["public"]['Enums']["notification_kind"])[],"library_layout"?: string,"queue_view"?: string,"sidebar_collapsed"?: NonNullable<Json>,"text_size"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_preferences_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"user_roles": {
                  Row: {
                    "granted_at": string,"granted_by": string | null,"role": Database["public"]['Enums']["app_role"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "granted_at"?: string,"granted_by"?: string | null,"role": Database["public"]['Enums']["app_role"],"user_id": string
                  }
                  Update: {
                    "granted_at"?: string,"granted_by"?: string | null,"role"?: Database["public"]['Enums']["app_role"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_roles_granted_by_fkey"
      columns: ["granted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "user_roles_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"version_disclosures": {
                  Row: {
                    "id": string,"kind_id": string,"placement": string,"text": string,"version_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"kind_id": string,"placement": string,"text": string,"version_id": string
                  }
                  Update: {
                    "id"?: string,"kind_id"?: string,"placement"?: string,"text"?: string,"version_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "version_disclosures_kind_id_fkey"
      columns: ["kind_id"]
isOneToOne: false
      referencedRelation: "disclosure_kinds"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "version_disclosures_version_id_fkey"
      columns: ["version_id"]
isOneToOne: false
      referencedRelation: "asset_queue"
      referencedColumns: ["version_id"]
    },{
      foreignKeyName: "version_disclosures_version_id_fkey"
      columns: ["version_id"]
isOneToOne: false
      referencedRelation: "asset_versions"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "asset_queue": {
                  Row: {
                    "affiliate_id": string | null,"assignee_id": string | null,"brand_approved_by": string | null,"change_type": Database["public"]['Enums']["change_type"],"channel": Database["public"]['Enums']["channel"],"code": string,"due_date": string | null,"final_signoff_by": string | null,"id": string,"is_stuck": boolean | null,"nudged_at": string | null,"nudged_by": string | null,"owner_id": string,"product_category": Database["public"]['Enums']["product_category"],"product_id": string,"product_name": string,"promo_end": string | null,"promo_expiring": boolean | null,"promo_start": string | null,"review_id": string,"risk_tier": Database["public"]['Enums']["risk_tier"],"stage": Database["public"]['Enums']["workflow_stage"],"stage_entered_at": string,"title": string,"updated_at": string,"version": number,"version_created_at": string,"version_id": string,"version_submitted_by": string,"visited_stages": (Database["public"]['Enums']["workflow_stage"])[]
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "asset_versions_submitted_by_fkey"
      columns: ["version_submitted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "assets_affiliate_id_fkey"
      columns: ["affiliate_id"]
isOneToOne: false
      referencedRelation: "affiliates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "assets_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_assignee_id_fkey"
      columns: ["assignee_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_brand_approved_by_fkey"
      columns: ["brand_approved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_final_signoff_by_fkey"
      columns: ["final_signoff_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_nudged_by_fkey"
      columns: ["nudged_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "can":
{ Args: { "p_asset_id"?: string,"perm": string }; Returns: boolean
                           },
"claim_notification_emails":
{ Args: { "max_rows"?: number }; Returns: {
              "asset_id": string | null,
"body": string,
"created_at": string,
"email_attempts": number,
"email_claimed_at": string | null,
"email_error": string | null,
"email_status": string,
"emailed_at": string | null,
"id": string,
"kind": Database["public"]['Enums']["notification_kind"],
"read_at": string | null,
"user_id": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "notifications"
        isOneToOne: false
        isSetofReturn: true
      } },
"enqueue_promo_expiry_alerts":
{ Args: { "days_ahead"?: number }; Returns: number
                           },
"is_mine":
{ Args: { "p_asset_id": string }; Returns: boolean
                           },
"my_roles":
{ Args: Record<PropertyKey, never>; Returns: (Database["public"]['Enums']["app_role"])[]
                           },
"my_scope":
{ Args: { "perm": string }; Returns: Database["public"]['Enums']["perm_scope"]
                           },
"nudge_review":
{ Args: { "p_review_id": string }; Returns: string
                           },
"write_audit":
{ Args: { "p_action": string,"p_after"?: Json,"p_asset_id": string,"p_before"?: Json,"p_target"?: string,"p_version_id": string }; Returns: undefined
                           }
          }
          Enums: {
            "ai_verdict": "ok"|"flagged"|"unsure","app_role": "submitter"|"affiliate"|"reviewer"|"legal"|"principal"|"brand"|"admin","change_type": "new"|"material"|"minor"|"renewal","channel": "email"|"display"|"social"|"web"|"sms"|"affiliate_page"|"direct_mail"|"video","check_result": "pending"|"pass"|"fail"|"na","notification_kind": "promo_expiring"|"mention"|"assignment"|"escalation"|"changes_requested"|"nudge"|"submitted"|"new_submission"|"approval_needed"|"approved","perm_scope": "none"|"own"|"allowed","pitfall_status": "pending"|"active"|"rejected"|"retired","product_category": "credit_card"|"personal_loan"|"mortgage_prequal","risk_tier": "high"|"standard"|"low","workflow_stage": "submitted"|"triage"|"checklist_review"|"revisions"|"escalation"|"principal_signoff"|"locked"|"published"|"expired"|"withdrawn"|"superseded"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "ai_verdict": ["ok", "flagged", "unsure"],"app_role": ["submitter", "affiliate", "reviewer", "legal", "principal", "brand", "admin"],"change_type": ["new", "material", "minor", "renewal"],"channel": ["email", "display", "social", "web", "sms", "affiliate_page", "direct_mail", "video"],"check_result": ["pending", "pass", "fail", "na"],"notification_kind": ["promo_expiring", "mention", "assignment", "escalation", "changes_requested", "nudge", "submitted", "new_submission", "approval_needed", "approved"],"perm_scope": ["none", "own", "allowed"],"pitfall_status": ["pending", "active", "rejected", "retired"],"product_category": ["credit_card", "personal_loan", "mortgage_prequal"],"risk_tier": ["high", "standard", "low"],"workflow_stage": ["submitted", "triage", "checklist_review", "revisions", "escalation", "principal_signoff", "locked", "published", "expired", "withdrawn", "superseded"]
          }
        }
} as const
